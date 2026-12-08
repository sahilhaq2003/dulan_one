/**
 * Generic, permission-checked CRUD for every resource in @dulan/domain RESOURCES.
 *   GET    /api/r/:resource           list (search, filters, sort, server-side pagination)
 *   GET    /api/r/:resource/:id       read
 *   POST   /api/r/:resource           create   (unless the resource is created via a domain endpoint)
 *   PATCH  /api/r/:resource/:id       update
 *   DELETE /api/r/:resource/:id       archive (soft delete) where supported
 *   GET    /api/lookup/:resource?q=   id/label pairs for pickers
 * Record-level access is enforced in the Prisma `where` clause, so list results
 * and direct ID access are filtered identically.
 */
import { Router } from 'express';
import { RESOURCE_MAP, ResourceDef, buildSchema, FieldDef, REFERENCE_PREFIXES } from '@dulan/domain';
import { prisma, route, notFound, forbidden, badRequest, pageQuery, paged, intParam, Prisma } from '../../lib/core.js';
import { audit, diff, nextNumber, enqueueJob, activity } from '../../lib/services.js';
import { AuthUser, can, scope, currentUser } from '../../middleware/auth.js';

const delegate = (def: ResourceDef) => (prisma as unknown as Record<string, any>)[def.model];

export function resourceDef(key: string): ResourceDef {
  const def = RESOURCE_MAP[key];
  if (!def) throw notFound('Unknown resource.');
  return def;
}

const PROJECT_CHILDREN = ['tasks', 'milestones', 'content-items', 'project-risks', 'change-requests', 'project-checklist'];

/** Prisma where-clause implementing the user's record scope for this resource. */
export function scopeWhere(def: ResourceDef, u: AuthUser, permission = def.permissions.view): Record<string, unknown> {
  const s = scope(u, permission);
  if (!s) throw forbidden();
  const projectChild = PROJECT_CHILDREN.includes(def.key);
  const rule = def.scope ?? (projectChild ? {} : undefined);
  if (u.kind === 'CLIENT') {
    if (!rule?.client || !u.clientId) return { id: -1 };
    return { [rule.client]: u.clientId };
  }
  if (s === 'all' || !rule) return {};
  const mine: Record<string, unknown>[] = (rule.owner ?? []).map((f) => ({ [f]: u.id }));
  const assigned: Record<string, unknown>[] = rule.assigneeRelation ? [{ [rule.assigneeRelation.relation]: { some: { [rule.assigneeRelation.userField]: u.id } } }] : [];
  // Members of a project can see all of its tasks, milestones and content.
  if (projectChild) assigned.push({ project: { members: { some: { userId: u.id } } } });
  let or: Record<string, unknown>[] = [];
  if (s === 'own') or = mine;
  if (s === 'assigned') or = [...mine, ...assigned];
  if (s === 'team') {
    const team = u.teamUserIds;
    or = [...mine, ...assigned, ...(rule.owner ?? []).map((f) => ({ [f]: { in: team } }))];
    if (rule.assigneeRelation) or.push({ [rule.assigneeRelation.relation]: { some: { [rule.assigneeRelation.userField]: { in: team } } } });
  }
  if (s === 'department') {
    or = [...mine, ...assigned];
    if (rule.department && u.departmentId) or.push({ [rule.department]: u.departmentId });
  }
  return or.length ? { OR: or } : { id: -1 };
}

function softDeleteWhere(def: ResourceDef, includeArchived: boolean): Record<string, unknown> {
  if (includeArchived || !def.softDelete) return {};
  if (def.softDelete === 'archived') return { archived: false };
  if (def.softDelete === 'active') return { active: true };
  return {};
}

/** Remove fields the user may not see. */
export function redact(def: ResourceDef, u: AuthUser, row: Record<string, unknown>): Record<string, unknown> {
  const out = { ...row };
  for (const f of def.fields) if (f.sensitive && !can(u, f.sensitive)) delete out[f.name];
  delete out.passwordHash; delete out.mfaSecret; delete out.tokenCipher; delete out.secretBlob; delete out.callbackToken;
  return out;
}

function toPrismaData(def: ResourceDef, data: Record<string, unknown>, u: AuthUser): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    const fd = def.fields.find((x) => x.name === k);
    if (!fd) continue;
    if (fd.sensitive && !can(u, fd.sensitive)) throw forbidden(`You cannot change ${fd.label}.`);
    out[k] = convert(fd, v);
  }
  return out;
}
function convert(fd: FieldDef, v: unknown): unknown {
  if (v === null || v === undefined) return v;
  if (fd.type === 'date') return new Date(`${v}T00:00:00.000Z`);
  if (fd.type === 'datetime') return new Date(String(v));
  return v;
}

const REF_PREFIX: Record<string, [string, string]> = {
  clients: ['client', REFERENCE_PREFIXES.client], leads: ['lead', REFERENCE_PREFIXES.lead], proposals: ['proposal', REFERENCE_PREFIXES.proposal],
  projects: ['project', REFERENCE_PREFIXES.project], tasks: ['task', REFERENCE_PREFIXES.task], quotations: ['quotation', REFERENCE_PREFIXES.quotation],
};

/**
 * Next employee ID in the company format DP-EMP-0001 (no year). The counter row
 * is locked for the transaction; on first use it starts after the highest
 * existing DP-EMP number so imported employees are never duplicated.
 */
export async function nextEmployeeNo(tx: Prisma.TransactionClient): Promise<string> {
  const name = 'employee-no';
  const rows = await tx.$queryRaw<{ nextValue: number }[]>`SELECT nextValue FROM number_sequences WHERE name = ${name} FOR UPDATE`;
  let value: number;
  if (rows.length) value = Number(rows[0]!.nextValue);
  else {
    const max = await tx.$queryRaw<{ m: number | bigint | null }[]>`SELECT MAX(CAST(SUBSTRING(employeeNo, 8) AS UNSIGNED)) AS m FROM employees WHERE employeeNo LIKE 'DP-EMP-%'`;
    value = Number(max[0]?.m ?? 0) + 1;
    await tx.numberSequence.create({ data: { name, nextValue: value } });
  }
  const format = (n: number) => `DP-EMP-${String(n).padStart(4, '0')}`;
  // Skip any number already taken (e.g. typed by hand before auto-numbering).
  while (await tx.employee.findUnique({ where: { employeeNo: format(value) }, select: { id: true } })) value++;
  await tx.numberSequence.update({ where: { name }, data: { nextValue: value + 1 } });
  return format(value);
}

/** Side effects after generic creates (kept small; domain workflows have their own endpoints). */
const AFTER_CREATE: Record<string, (tx: any, row: Record<string, any>, u: AuthUser) => Promise<void>> = {
  meetings: async (tx, row) => { await enqueueJob(tx, 'calendar.sync', { meetingId: row.id }, { uniqueKey: `calendar:${row.id}` }); },
  'social-profiles': async (tx, row, u) => { await activity(tx, 'client', row.clientId, u.id, 'Social media onboarding started', 'onboarding'); },
};

export const resourcesRouter = Router();

resourcesRouter.get('/r/:resource', route(async (req, res) => {
  const u = currentUser(req);
  const def = resourceDef(req.params.resource);
  const q = pageQuery.parse(req.query);
  const where: Record<string, unknown>[] = [scopeWhere(def, u), softDeleteWhere(def, req.query.archived === 'true')];
  if (q.q && def.search.length) where.push({ OR: def.search.map((f) => ({ [f]: { contains: q.q } })) });
  for (const f of def.fields) {
    const raw = req.query[f.name];
    if (raw === undefined || raw === '' || !(f.filter || f.type === 'ref')) continue;
    if (f.type === 'ref' || f.type === 'number') where.push({ [f.name]: Number(raw) });
    else if (f.type === 'boolean') where.push({ [f.name]: raw === 'true' });
    else where.push({ [f.name]: String(raw) });
  }
  const sortField = q.sort && (def.fields.some((f) => f.name === q.sort) || ['createdAt', 'updatedAt', 'id'].includes(q.sort)) ? q.sort : def.defaultSort?.field ?? 'id';
  const orderBy = { [sortField]: q.dir ?? def.defaultSort?.dir ?? 'desc' };
  const d = delegate(def);
  const [rows, total] = await Promise.all([
    d.findMany({ where: { AND: where }, orderBy, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    d.count({ where: { AND: where } }),
  ]);
  res.json(paged(rows.map((r: Record<string, unknown>) => redact(def, u, r)), total, q.page, q.pageSize));
}));

resourcesRouter.get('/r/:resource/:id', route(async (req, res) => {
  const u = currentUser(req);
  const def = resourceDef(req.params.resource);
  const id = intParam(req.params.id);
  const idField = def.model === 'employeePrivate' ? 'employeeId' : 'id';
  const row = await delegate(def).findFirst({ where: { AND: [{ [idField]: id }, scopeWhere(def, u)] } });
  if (!row) throw notFound();
  res.json({ data: redact(def, u, row) });
}));

resourcesRouter.post('/r/:resource', route(async (req, res) => {
  const u = currentUser(req);
  const def = resourceDef(req.params.resource);
  if (def.readOnly || !def.permissions.create) throw forbidden('Records of this type are created through their own workflow.');
  if (def.createVia && def.createVia !== `/r/${def.key}`) throw badRequest(`Create ${def.plural.toLowerCase()} via ${def.createVia}.`);
  if (!can(u, def.permissions.create)) throw forbidden();
  const input = buildSchema(def, 'create').parse(req.body);
  const data = toPrismaData(def, input, u);
  if (def.stampUser && data[def.stampUser] == null) data[def.stampUser] = u.id;
  if (u.kind === 'CLIENT') throw forbidden();
  const created = await prisma.$transaction(async (tx) => {
    if (def.key === 'employees') data.employeeNo = await nextEmployeeNo(tx);
    if (REF_PREFIX[def.key] && def.fields.some((f) => f.name === 'referenceNo')) {
      const [kind, prefix] = REF_PREFIX[def.key];
      data.referenceNo = await nextNumber(tx, kind, prefix);
    }
    const row = await (tx as unknown as Record<string, any>)[def.model].create({ data });
    await audit(tx, u.id, `${def.key}.created`, def.key, row.id ?? row.employeeId, diff(null, data), req.ip);
    await AFTER_CREATE[def.key]?.(tx, row, u);
    return row;
  });
  res.status(201).json({ data: redact(def, u, created) });
}));

resourcesRouter.patch('/r/:resource/:id', route(async (req, res) => {
  const u = currentUser(req);
  const def = resourceDef(req.params.resource);
  if (def.readOnly || !def.permissions.edit) throw forbidden('These records change only through their workflow.');
  if (!can(u, def.permissions.edit)) throw forbidden();
  const id = intParam(req.params.id);
  const idField = def.model === 'employeePrivate' ? 'employeeId' : 'id';
  const input = buildSchema(def, 'update').parse(req.body);
  const data = toPrismaData(def, input, u);
  const updated = await prisma.$transaction(async (tx) => {
    const t = (tx as unknown as Record<string, any>)[def.model];
    const before = await t.findFirst({ where: { AND: [{ [idField]: id }, scopeWhere(def, u, def.permissions.edit)] } });
    if (!before) {
      if (def.model === 'employeePrivate') {
        const row = await t.create({ data: { ...data, employeeId: id } });
        await audit(tx, u.id, `${def.key}.created`, def.key, id, { fields: Object.keys(data) }, req.ip);
        return row;
      }
      throw notFound();
    }
    // Versioned records: a changed message body or package price is a new version (agreed terms keep the old snapshot).
    if (def.key === 'message-templates' && data.body !== undefined && data.body !== before.body) data.version = (before.version ?? 1) + 1;
    if (def.key === 'packages' && data.price !== undefined && String(data.price) !== String(before.price)) data.priceVersion = new Date().toISOString().slice(0, 10);
    const row = await t.update({ where: { [idField]: id }, data });
    // Sensitive resources are audited without values.
    const details = def.model === 'employeePrivate' ? { fields: Object.keys(data) } : diff(before, data);
    await audit(tx, u.id, `${def.key}.updated`, def.key, id, details, req.ip);
    return row;
  });
  res.json({ data: redact(def, u, updated) });
}));

resourcesRouter.delete('/r/:resource/:id', route(async (req, res) => {
  const u = currentUser(req);
  const def = resourceDef(req.params.resource);
  const perm = def.permissions.delete;
  if (def.readOnly || !perm) throw forbidden('These records cannot be deleted.');
  if (!can(u, perm)) throw forbidden();
  const id = intParam(req.params.id);
  await prisma.$transaction(async (tx) => {
    const t = (tx as unknown as Record<string, any>)[def.model];
    const before = await t.findFirst({ where: { AND: [{ id }, scopeWhere(def, u, perm)] } });
    if (!before) throw notFound();
    if (def.softDelete === 'archived') await t.update({ where: { id }, data: { archived: true } });
    else if (def.softDelete === 'active') await t.update({ where: { id }, data: { active: false } });
    else if (def.softDelete === 'status') await t.update({ where: { id }, data: { status: 'Inactive' } });
    else {
      try {
        await t.delete({ where: { id } });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') throw badRequest('This record is in use and cannot be deleted. Mark it inactive instead.');
        throw e;
      }
    }
    await audit(tx, u.id, `${def.key}.${def.softDelete ? 'archived' : 'deleted'}`, def.key, id, { snapshot: before }, req.ip);
  });
  res.status(204).end();
}));

const LABEL_FIELD: Record<string, string> = { users: 'name', employees: 'name', accounts: 'name', invoices: 'number', journals: 'number', 'pipeline-stages': 'name', 'marketing-plans': 'month', 'content-items': 'title', tasks: 'title', 'project-risks': 'title', folders: 'title', courses: 'title', policies: 'title', holidays: 'name', 'ad-campaigns': 'name', 'tax-rates': 'name' };

resourcesRouter.get('/lookup/:resource', route(async (req, res) => {
  const u = currentUser(req);
  const def = resourceDef(req.params.resource);
  const label = LABEL_FIELD[def.key] ?? (def.fields.find((f) => f.name === 'name') ? 'name' : def.fields.find((f) => f.name === 'title') ? 'title' : 'id');
  const q = String(req.query.q ?? '').slice(0, 80);
  const idsParam = String(req.query.ids ?? '').split(',').map(Number).filter((n) => n > 0).slice(0, 100);
  // Staff can pick colleagues for assignment without admin rights; only id/name are returned.
  const where: Record<string, unknown>[] = def.key === 'users' && u.kind !== 'CLIENT' ? [{ active: true, kind: { not: 'CLIENT' } }] : [scopeWhere(def, u), softDeleteWhere(def, false)];
  if (q && label !== 'id') where.push({ [label]: { contains: q } });
  if (idsParam.length) where.push({ id: { in: idsParam } });
  const rows = await delegate(def).findMany({ where: { AND: where }, select: { id: true, [label]: true }, orderBy: { [label]: 'asc' }, take: 50 });
  res.json({ data: rows.map((r: Record<string, unknown>) => ({ id: r.id, label: String(r[label] ?? r.id) })) });
}));
