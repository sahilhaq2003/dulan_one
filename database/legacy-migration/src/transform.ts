/**
 * Legacy (PHP, dulanpro_dp1) → Dulan One 2.0 transformation.
 *
 * Pure function: legacy rows in, target rows out. Nothing is read from or
 * written to any database here, so it can be unit-tested and dry-run safely.
 *
 * Identifier policy: every legacy row keeps its numeric ID as the primary key
 * of the table it lands in (legacy `records` IDs are globally unique, so
 * clients/leads/projects/tasks can keep them even though they are split into
 * separate tables). Each mapping is also written to `legacy_id_map`.
 */
import {
  DEFAULT_ROLES, DEFAULT_PIPELINE, DEFAULT_CONTENT_TYPES, DEFAULT_SERVICE_CATEGORIES, LEGACY_CATEGORY_MAP, LEGACY_ROLE_MAP,
  expandGrants, mapLegacyStage, fromMinor, roleId, stageId, contentTypeId, serviceCategoryId, SOCIAL_CONTENT_WORKFLOW, TASK_WORKFLOW,
} from '@dulan/domain';
import { LegacyDump, LegacyRow, rowsOf } from './dump-parser.js';

export type Row = Record<string, unknown>;
export interface TargetTable { table: string; conflict: string[]; rows: Row[] }
export interface IdMapEntry { legacyTable: string; legacyId: string; legacyType?: string | null; newTable: string; newId: string }
export interface TransformResult {
  tables: Map<string, TargetTable>;
  idMap: IdMapEntry[];
  warnings: string[];
  skipped: { table: string; rows: number; reason: string }[];
  stats: Record<string, number>;
}

// ------------------------------------------------------------------ helpers
const str = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};
const int = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const json = (v: unknown): Record<string, any> => {
  if (typeof v !== 'string' || !v.trim()) return {};
  try {
    const x = JSON.parse(v);
    return x && typeof x === 'object' ? x : {};
  } catch {
    return {};
  }
};
/** Legacy timestamps are ISO-8601 with offset ("2026-11-09T05:55:58+05:30"). */
export const ts = (v: unknown): Date | null => {
  const s = str(v);
  if (!s) return null;
  if (/^\d{9,11}$/.test(s)) return new Date(Number(s) * 1000);
  const d = new Date(s.length === 10 ? `${s}T00:00:00+05:30` : s);
  return isNaN(d.getTime()) ? null : d;
};
export const date = (v: unknown): string | null => {
  const s = str(v);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};
/** "50000" or "50,000.5" (major units) → "50000.00" */
const major = (v: unknown): string | null => {
  const s = str(v)?.replace(/,/g, '');
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s).toFixed(2);
};
const minorToDec = (v: unknown): string => fromMinor(Number(v ?? 0));
const ids = (v: unknown): number[] => (Array.isArray(v) ? v : typeof v === 'string' && v.startsWith('[') ? json(`{"a":${v}}`).a ?? [] : []).map(Number).filter((n: number) => Number.isInteger(n) && n > 0);
/** Combine a date and HH:MM in Asia/Colombo. */
const colombo = (d: unknown, t: unknown): Date | null => {
  const ds = date(d);
  if (!ds) return null;
  const tm = str(t) && /^\d{2}:\d{2}$/.test(String(t)) ? String(t) : '09:00';
  return new Date(`${ds}T${tm}:00+05:30`);
};
const truncate = (s: string | null, n: number): string | null => (s && s.length > n ? s.slice(0, n) : s);

// ------------------------------------------------------------------ main
export function transform(dump: LegacyDump, opts: { runAt?: Date } = {}): TransformResult {
  const runAt = opts.runAt ?? new Date();
  const tables = new Map<string, TargetTable>();
  const idMap: IdMapEntry[] = [];
  const warnings: string[] = [];
  const skipped: TransformResult['skipped'] = [];
  const out = (table: string, row: Row, conflict: string[] = ['id']) => {
    const t = tables.get(table) ?? { table, conflict, rows: [] };
    tables.set(table, t);
    t.rows.push(row);
  };
  const mapId = (legacyTable: string, legacyId: unknown, newTable: string, newId: unknown, legacyType: string | null = null) =>
    idMap.push({ legacyTable, legacyId: String(legacyId), legacyType, newTable, newId: String(newId) });

  // ---------------------------------------------------------- reference data (deterministic IDs)
  DEFAULT_ROLES.forEach((r, i) => {
    out('roles', { id: i + 1, key: r.key, name: r.name, isSystem: true, createdAt: runAt, updatedAt: runAt });
    expandGrants(r).forEach((g) => out('role_permissions', { roleId: i + 1, permission: g.permission, scope: g.scope }, ['roleId', 'permission']));
  });
  DEFAULT_PIPELINE.forEach((s, i) => out('pipeline_stages', { id: i + 1, key: s.key, name: s.name, position: i + 1, probability: s.probability, isWon: !!s.isWon, isLost: !!s.isLost }));
  DEFAULT_CONTENT_TYPES.forEach((c, i) => out('content_types', { id: i + 1, key: c.key, name: c.name, defaultHours: c.hours.toFixed(2), active: true }));
  DEFAULT_SERVICE_CATEGORIES.forEach((n, i) => out('service_categories', { id: i + 1, name: n, position: i + 1, active: true }));
  [SOCIAL_CONTENT_WORKFLOW, TASK_WORKFLOW].forEach((w, wi) => {
    const wid = wi + 1;
    out('workflows', { id: wid, key: w.key, entityType: w.entityType, name: w.name, isDefault: true });
    w.states.forEach((s, i) => out('workflow_states', { id: wid * 100 + i + 1, workflowId: wid, key: s.key, label: s.label, position: i + 1, category: s.category, isInitial: !!s.initial, isTerminal: !!s.terminal }));
    w.transitions.forEach((t, i) => out('workflow_transitions', { id: wid * 1000 + i + 1, workflowId: wid, fromKey: t.from, toKey: t.to, permission: t.permission, requiresComment: !!t.requiresComment }));
  });

  // ---------------------------------------------------------- lookups
  const records = rowsOf(dump, 'records');
  const recordType = new Map<number, string>(records.map((r) => [Number(r.id), String(r.type)]));
  const recordNo = new Map<number, string>(rowsOf(dump, 'record_numbers').map((r) => [Number(r.record_id), String(r.number)]));
  const byType = (t: string) => records.filter((r) => r.type === t);
  const users = rowsOf(dump, 'users');
  const userIds = new Set(users.map((u) => Number(u.id)));
  const validUser = (v: unknown) => { const n = int(v); return n && userIds.has(n) ? n : null; };
  const entities = rowsOf(dump, 'company_entities170');
  const entityData = (e: LegacyRow) => json(e.data);
  const legacyRoles = new Map(rowsOf(dump, 'roles').map((r) => [String(r.name), String(r.permissions)]));

  // ---------------------------------------------------------- users & settings
  for (const u of users) {
    const legacyRole = String(u.role);
    const key = LEGACY_ROLE_MAP[legacyRole] ?? 'employee';
    if (!LEGACY_ROLE_MAP[legacyRole]) warnings.push(`User ${u.id}: unknown legacy role "${legacyRole}" mapped to Employee.`);
    const hash = String(u.password);
    const bcrypt = /^\$2[aby]\$\d{2}\$/.test(hash);
    if (!bcrypt) warnings.push(`User ${u.id}: password hash is not bcrypt — user must reset password.`);
    out('users', {
      id: u.id, name: u.name, email: String(u.email).toLowerCase(), passwordHash: bcrypt ? hash : '!', passwordAlgo: 'bcrypt',
      mustResetPassword: !bcrypt, kind: 'STAFF', roleId: roleId(key), managerId: validUser(u.manager_id), active: Number(u.active) === 1,
      sessionVersion: Number(u.session_version ?? 1), createdAt: ts(u.created_at) ?? runAt, updatedAt: ts(u.created_at) ?? runAt,
    });
    mapId('users', u.id, 'users', u.id, legacyRole);
  }
  for (const [name, perms] of legacyRoles) mapId('roles', name, 'roles', roleId(LEGACY_ROLE_MAP[name] ?? 'employee'), perms);

  const settingsSkip = new Set(['workflow_last_tick']);
  for (const s of rowsOf(dump, 'settings')) {
    if (settingsSkip.has(String(s.name))) continue;
    out('settings', { key: `legacy.${s.name}`, value: String(s.value ?? ''), isSecret: false, updatedAt: runAt }, ['key']);
  }
  // Promote the settings the new system reads directly.
  const st = new Map(rowsOf(dump, 'settings').map((s) => [String(s.name), String(s.value ?? '')]));
  const promote: Record<string, string> = {
    company_name: 'company.name', tagline: 'company.tagline', address: 'company.address', email: 'company.email', phone: 'company.phone', website: 'company.website', tin: 'company.tin',
    epf_employee: 'payroll.epfEmployeePct', epf_employer: 'payroll.epfEmployerPct', etf_employer: 'payroll.etfEmployerPct', fiscal_start_month: 'finance.fiscalStartMonth',
    closed_through: 'finance.closedThrough', vat_enabled: 'tax.vatEnabled', vat_number: 'tax.vatNumber', vat_rate: 'tax.vatRate', workflow_timezone: 'system.timezone', lost_hold_months: 'sales.lostHoldMonths',
  };
  for (const [from, to] of Object.entries(promote)) if (st.has(from)) out('settings', { key: to, value: st.get(from)!, isSecret: false, updatedAt: runAt }, ['key']);
  const profile = byType('company_profile')[0];
  if (profile) out('settings', { key: 'company.profile', value: String(json(profile.data).body ?? ''), isSecret: false, updatedAt: runAt }, ['key']);
  for (const n of rowsOf(dump, 'number_sequences')) out('number_sequences', { name: n.name, nextValue: n.next_value }, ['name']);

  // ---------------------------------------------------------- departments (company hub)
  const deptEntities = entities.filter((e) => e.kind === 'department');
  const deptByTitle = new Map<string, number>();
  for (const e of deptEntities) {
    const d = entityData(e);
    deptByTitle.set(String(d.title ?? '').toLowerCase(), Number(e.id));
  }

  // ---------------------------------------------------------- employees
  const employees = byType('employees');
  const employeeByUser = new Map<number, number>();
  const employmentByEmployee = new Map<number, Record<string, any>>();
  for (const e of entities.filter((x) => x.kind === 'employment')) {
    const d = entityData(e);
    if (int(d.employee_id)) employmentByEmployee.set(int(d.employee_id)!, { ...d, _entityId: e.id, _status: e.status });
  }
  const TYPE_MAP: Record<string, string> = { Employee: 'FULL_TIME', 'Full-time': 'FULL_TIME', 'Part-time': 'PART_TIME', Intern: 'INTERN', Contractor: 'CONTRACT', 'Commission only': 'FREELANCE', Freelance: 'FREELANCE' };
  for (const r of employees) {
    const d = json(r.data);
    const id = Number(r.id);
    let userId = validUser(d.user_id);
    if (userId && employeeByUser.has(userId)) {
      warnings.push(`Employee ${id}: user ${userId} already linked to employee ${employeeByUser.get(userId)}; link dropped.`);
      userId = null;
    }
    if (userId) employeeByUser.set(userId, id);
    const legacyType = String(d.employment_type ?? '');
    const employmentType = TYPE_MAP[legacyType] ?? 'FULL_TIME';
    if (!TYPE_MAP[legacyType]) warnings.push(`Employee ${id}: employment type "${legacyType}" mapped to FULL_TIME.`);
    const emp = employmentByEmployee.get(id);
    const notes = [str(d.notes), legacyType && TYPE_MAP[legacyType] !== legacyType ? `Legacy employment type: ${legacyType}` : null].filter(Boolean).join('\n\n');
    out('employees', {
      id, employeeNo: `DP-EMP-${String(id).padStart(4, '0')}`, userId, name: d.name ?? `Employee ${id}`, email: str(d.email), phone: str(d.phone), designation: str(d.position),
      employmentType, departmentId: emp ? int(emp.department_id) : null, startDate: date(emp?.start) ?? date(d.start_date), probationEnd: date(emp?.probation_end), endDate: date(emp?.end_date),
      status: emp?._status === 'Probation' ? 'Probation' : str(d.status) ?? 'Active', commissionRate: major(d.commission_rate), notes: notes || null,
      archived: Number(r.archived) === 1, createdAt: ts(r.created_at) ?? runAt, updatedAt: ts(r.updated_at) ?? runAt,
    });
    out('employee_private', { employeeId: id, nic: str(d.nic), epfNumber: str(d.epf_number), bankDetails: str(d.bank_details), baseSalary: major(d.salary), updatedAt: runAt }, ['employeeId']);
    mapId('records', id, 'employees', id, 'employees');
  }
  const empIds = new Set(employees.map((e) => Number(e.id)));
  const empForUser = (u: unknown) => { const n = int(u); return n ? employeeByUser.get(n) ?? null : null; };

  for (const e of deptEntities) {
    const d = entityData(e);
    out('departments', { id: e.id, name: truncate(String(d.title ?? `Department ${e.id}`), 120), headId: empForUser(d.head_id), active: e.status !== 'Archived', createdAt: ts(e.created_at) ?? runAt, updatedAt: ts(e.updated_at) ?? runAt });
    mapId('company_entities170', e.id, 'departments', e.id, 'department');
  }
  // employment → reporting line + work schedule
  for (const [empId, d] of employmentByEmployee) {
    if (!empIds.has(empId)) { warnings.push(`Employment ${d._entityId}: employee ${empId} not found.`); continue; }
    const managerEmp = empForUser(d.manager_id);
    const row = tables.get('employees')!.rows.find((x) => x.id === empId)!;
    row.reportsToId = managerEmp && managerEmp !== empId ? managerEmp : null;
    out('work_schedules', {
      id: d._entityId, employeeId: empId, effectiveFrom: date(d.start) ?? '2026-01-01', weekdays: ids(d.weekdays).length ? ids(d.weekdays) : [1, 2, 3, 4, 5],
      startTime: str(d.start_time), endTime: str(d.end_time), breakMinutes: Number(d.break_minutes ?? 30), dailyMinutes: Number(d.target_minutes ?? 480), workMode: str(d.work_mode) ?? 'Fixed hours',
    });
    mapId('company_entities170', d._entityId, 'work_schedules', d._entityId, 'employment');
  }
  for (const e of entities.filter((x) => x.kind === 'hr_profile')) {
    const d = entityData(e);
    const empId = empForUser(e.user_id);
    if (!empId) { warnings.push(`HR profile ${e.id}: no employee for user ${e.user_id}; skipped.`); continue; }
    const priv = tables.get('employee_private')!.rows.find((x) => x.employeeId === empId)!;
    Object.assign(priv, {
      legalName: str(d.legal_name), nic: str(d.nic) ?? priv.nic, birthDate: date(d.birth_date), address: str(d.address), emergencyName: str(d.emergency_name), emergencyRel: str(d.emergency_relationship),
      emergencyPhone: str(d.emergency_phone), education: str(d.education), experience: str(d.experience), languages: str(d.languages), bankName: str(d.bank_name), bankBranch: str(d.bank_branch),
      accountName: str(d.account_name), accountNumber: str(d.account_number), epfNumber: str(d.epf_number) ?? priv.epfNumber, verifiedById: validUser(d.verified_by),
    });
    if (str(d.checklist)) String(d.checklist).split('\n').filter((l) => l.trim()).forEach((line, i) =>
      out('employee_checklist_items', { id: Number(e.id) * 1000 + i + 1, employeeId: empId, kind: 'onboarding', title: truncate(line.trim(), 190), done: /created|done|completed|verified|linked/i.test(line) }));
    mapId('company_entities170', e.id, 'employee_private', empId, 'hr_profile');
  }

  // ---------------------------------------------------------- catalogue
  const categoryFor = (v: unknown): number | null => {
    const s = str(v);
    if (!s) return null;
    const name = LEGACY_CATEGORY_MAP[s] ?? (DEFAULT_SERVICE_CATEGORIES as readonly string[]).find((c) => c.toLowerCase() === s.toLowerCase());
    if (!name) { warnings.push(`Unknown service category "${s}" — left blank.`); return null; }
    return serviceCategoryId(name);
  };
  const industryIds = new Set(byType('industries').map((r) => Number(r.id)));
  const industry = (v: unknown) => { const n = int(v); return n && industryIds.has(n) ? n : null; };
  for (const r of byType('industries')) {
    const d = json(r.data);
    out('industries', { id: r.id, name: d.name, catalogueKey: str(d.catalogue_key), subtypes: str(d.subtypes), notes: str(d.notes), createdAt: ts(r.created_at) ?? runAt });
    mapId('records', r.id, 'industries', r.id, 'industries');
  }
  const codes = new Set<string>();
  const uniqueCode = (c: unknown, id: unknown) => {
    let s = str(c);
    if (!s) return null;
    if (codes.has(s)) { warnings.push(`Duplicate catalogue code ${s} on record ${id}; suffixed.`); s = `${s}-${id}`; }
    codes.add(s);
    return s;
  };
  const BILLING: Record<string, string> = { 'per 4-week cycle': 'monthly', 'one-time': 'one-time', 'one-time implementation': 'one-time', 'starting one-time implementation': 'one-time', 'Quotation required': 'one-time' };
  for (const r of byType('features')) {
    const d = json(r.data);
    const rawBasis = str(d.basis);
    out('services', {
      id: r.id, code: uniqueCode(d.code, r.id), name: d.name, categoryId: categoryFor(d.service_category), industryId: industry(d.industry_id), description: str(d.notes),
      basis: rawBasis ? BILLING[rawBasis] ?? truncate(rawBasis, 20) : 'one-time', standardPrice: major(d.price) ?? '0.00', isAddon: true, status: d.catalogue_status === 'Published' ? 'Active' : str(d.catalogue_status) ?? 'Active',
      createdAt: ts(r.created_at) ?? runAt, updatedAt: ts(r.updated_at) ?? runAt,
    });
    mapId('records', r.id, 'services', r.id, 'features');
  }
  const serviceIds = new Set(byType('features').map((r) => Number(r.id)));
  for (const r of byType('packages')) {
    const d = json(r.data);
    const basis = str(d.basis);
    out('service_packages', {
      id: r.id, code: uniqueCode(d.code, r.id), name: d.name, kind: 'standard', industryId: industry(d.industry_id), serviceCategory: str(d.service_category), tier: str(d.tier),
      billingCycle: basis ? BILLING[basis] ?? 'one-time' : 'one-time', priceType: basis === 'Quotation required' ? 'Custom quote' : str(d.price_type) ?? 'Fixed', price: major(d.price) ?? '0.00',
      features: str(d.features), idealFor: str(d.ideal), exclusions: str(d.exclusions), terms: str(d.terms), priceVersion: str(d.price_version),
      status: str(d.catalogue_status) ?? 'Active', createdAt: ts(r.created_at) ?? runAt, updatedAt: ts(r.updated_at) ?? runAt,
    });
    for (const a of ids(d.addon_ids)) {
      if (serviceIds.has(a)) out('service_package_items', { packageId: r.id, serviceId: a, quantity: '1.000', isAddon: true }, ['packageId', 'serviceId']);
      else warnings.push(`Package ${r.id}: add-on ${a} not found.`);
    }
    mapId('records', r.id, 'service_packages', r.id, 'packages');
  }
  const packageIds = new Set(byType('packages').map((r) => Number(r.id)));
  const pkg = (v: unknown) => { const n = int(v); return n && packageIds.has(n) ? n : null; };

  for (const r of byType('demos')) { const d = json(r.data); out('demos', { id: r.id, name: d.name, industryId: industry(d.industry_id), url: str(d.url) ?? '', notes: str(d.notes) }); mapId('records', r.id, 'demos', r.id, 'demos'); }
  for (const r of byType('suppliers')) { const d = json(r.data); out('suppliers', { id: r.id, name: d.name, email: str(d.email), phone: str(d.phone), tin: str(d.tin), address: str(d.address), bankDetails: str(d.bank_details), notes: str(d.notes), archived: Number(r.archived) === 1, createdAt: ts(r.created_at) ?? runAt }); mapId('records', r.id, 'suppliers', r.id, 'suppliers'); }
  for (const r of byType('library_items')) { const d = json(r.data); out('library_items', { id: r.id, name: d.name, category: str(d.category), industryId: industry(d.industry_id), serviceCategory: str(d.service_category), audience: str(d.audience), body: str(d.body), url: str(d.url), createdAt: ts(r.created_at) ?? runAt }); mapId('records', r.id, 'library_items', r.id, 'library_items'); }
  for (const r of byType('message_templates')) { const d = json(r.data); out('message_templates', { id: r.id, name: d.name, channel: 'whatsapp', body: str(d.body) ?? '', createdAt: ts(r.created_at) ?? runAt }); mapId('records', r.id, 'message_templates', r.id, 'message_templates'); }

  // ---------------------------------------------------------- CRM
  const ref = (r: LegacyRow, d: Record<string, any>, prefix: string) => str(d.reference_no) ?? recordNo.get(Number(r.id)) ?? `${prefix}-LEGACY-${r.id}`;
  const clientIds = new Set(byType('clients').map((r) => Number(r.id)));
  const client = (v: unknown) => { const n = int(v); return n && clientIds.has(n) ? n : null; };
  const leadIds = new Set(byType('leads').map((r) => Number(r.id)));
  for (const r of byType('leads')) {
    const d = json(r.data);
    const stage = mapLegacyStage(String(d.stage ?? 'New'));
    out('leads', {
      id: r.id, referenceNo: ref(r, d, 'DP-LD'), name: d.name ?? `Lead ${r.id}`, contactPerson: str(d.contact_person), phone: str(d.phone), email: str(d.email),
      industryId: industry(d.industry_id), packageId: pkg(d.package_id), stageId: stageId(stage), source: str(d.source), department: str(d.department), budget: major(d.budget),
      winProbability: int(d.win_probability), requirements: str(d.features), nextFollowUpAt: colombo(d.next_followup, d.next_followup_time), lostReason: str(d.lost_reason),
      lostAt: date(d.lost_at), holdUntil: date(d.hold_until), ownerId: validUser(r.owner_id), clientId: client(d.client_id), notes: str(d.notes),
      selectedServices: ids(d.selected_feature_ids), archived: Number(r.archived) === 1, createdAt: ts(r.created_at) ?? runAt, updatedAt: ts(r.updated_at) ?? runAt,
    });
    if (String(d.stage ?? '').startsWith('Follow-up'))
      out('activities', { id: 900000000 + Number(r.id), entityType: 'lead', entityId: r.id, userId: null, kind: 'migration', body: `Legacy stage was "${d.stage}" (mapped to Qualification).`, createdAt: runAt });
    mapId('records', r.id, 'leads', r.id, 'leads');
  }
  const seenSourceLead = new Set<number>();
  for (const r of byType('clients')) {
    const d = json(r.data);
    let src = int(d.source_lead_id);
    if (src && (!leadIds.has(src) || seenSourceLead.has(src))) src = null;
    if (src) seenSourceLead.add(src);
    out('clients', {
      id: r.id, referenceNo: ref(r, d, 'DP-CL'), name: d.name, industryId: industry(d.industry_id), email: str(d.email), phone: str(d.phone), address: str(d.address), tin: str(d.tin),
      billingType: str(d.billing_type), billingNotes: str(d.billing_notes), budget: major(d.budget), requirements: str(d.requirements), accountManagerId: validUser(r.owner_id),
      sourceLeadId: src, status: str(d.status) ?? 'Active', notes: str(d.notes), archived: Number(r.archived) === 1, createdAt: ts(r.created_at) ?? runAt, updatedAt: ts(r.updated_at) ?? runAt,
    });
    if (str(d.contact_person)) out('client_contacts', { id: Number(r.id), clientId: r.id, name: truncate(str(d.contact_person), 160), email: str(d.email), phone: str(d.phone), isPrimary: true, isApprover: true });
    mapId('records', r.id, 'clients', r.id, 'clients');
  }
  for (const r of byType('proposals')) {
    const d = json(r.data);
    out('proposals', {
      id: r.id, referenceNo: ref(r, d, 'DP-PROP'), name: d.name, leadId: int(d.lead_id) && leadIds.has(int(d.lead_id)!) ? int(d.lead_id) : null, clientId: client(d.client_id), packageId: pkg(d.package_id),
      industryId: industry(d.industry_id), proposalUrl: str(d.proposal_url), amount: major(d.amount), status: str(d.status) ?? 'Draft', validUntil: date(d.valid_until), scope: str(d.scope),
      paymentTerms: str(d.payment_terms), department: str(d.department), serviceCategory: str(d.service_category), notes: str(d.notes), selectedServices: ids(d.selected_feature_ids),
      createdAt: ts(r.created_at) ?? runAt, updatedAt: ts(r.updated_at) ?? runAt,
    });
    mapId('records', r.id, 'proposals', r.id, 'proposals');
  }

  // ---------------------------------------------------------- projects, tasks, boards
  const proposalIds = new Set(byType('proposals').map((r) => Number(r.id)));
  const typeFromDept = (dept: string | null) => (dept && /social/i.test(dept) ? 'social_media' : dept && /web/i.test(dept) ? 'website' : 'custom');
  for (const r of byType('projects')) {
    const d = json(r.data);
    const dept = str(d.department);
    out('projects', {
      id: r.id, referenceNo: ref(r, d, 'DP-PRJ'), name: d.name, projectType: typeFromDept(dept), clientId: client(d.client_id), managerId: validUser(r.owner_id),
      departmentId: dept ? deptByTitle.get(dept.toLowerCase()) ?? null : null, proposalId: int(d.proposal_id) && proposalIds.has(int(d.proposal_id)!) ? int(d.proposal_id) : null,
      requirements: str(d.requirements), description: str(d.milestones) ? `Milestones (legacy): ${d.milestones}` : null, startDate: date(d.start_date), dueDate: date(d.due_date),
      contractValue: major(d.budget) ?? '0.00', budget: major(d.budget) ?? '0.00', status: str(d.status) ?? 'Planning', progress: (Number(d.progress) || 0).toFixed(2), notes: str(d.notes),
      archived: Number(r.archived) === 1, createdAt: ts(r.created_at) ?? runAt, updatedAt: ts(r.updated_at) ?? runAt,
    });
    for (const u of ids(d.assigned_user_ids)) if (userIds.has(u)) out('project_members', { projectId: r.id, userId: u, role: 'member', allocationPct: 100 }, ['projectId', 'userId']);
    mapId('records', r.id, 'projects', r.id, 'projects');
  }
  for (const r of byType('board175')) {
    const d = json(r.data);
    out('projects', {
      id: r.id, referenceNo: `DP-BRD-${r.id}`, name: d.name ?? `Board ${r.id}`, projectType: 'internal', managerId: validUser(ids(d.managers)[0] ?? r.owner_id),
      boardLists: Array.isArray(d.lists) ? d.lists : [], status: d.archived ? 'Closed' : 'In progress', notes: 'Migrated from legacy Team Board (Trello import).',
      archived: !!d.archived, createdAt: ts(r.created_at) ?? runAt, updatedAt: ts(r.updated_at) ?? runAt,
    });
    const roles = new Map<number, string>();
    for (const u of ids(d.viewers)) roles.set(u, 'viewer');
    for (const u of ids(d.members)) roles.set(u, 'member');
    for (const u of ids(d.managers)) roles.set(u, 'manager');
    for (const [u, role] of roles) if (userIds.has(u)) out('project_members', { projectId: r.id, userId: u, role, allocationPct: 100 }, ['projectId', 'userId']);
    mapId('records', r.id, 'projects', r.id, 'board175');
  }
  const projectIds = new Set([...byType('projects'), ...byType('board175')].map((r) => Number(r.id)));
  const project = (v: unknown) => { const n = int(v); return n && projectIds.has(n) ? n : null; };
  const PRIORITY: Record<string, string> = { Low: 'LOW', Normal: 'NORMAL', Medium: 'NORMAL', High: 'HIGH', Urgent: 'URGENT' };
  for (const r of byType('tasks')) {
    const d = json(r.data);
    out('tasks', {
      id: r.id, referenceNo: ref(r, d, 'DP-TSK'), projectId: project(d.project_id), title: truncate(String(d.name ?? `Task ${r.id}`), 255), description: str(d.notes),
      status: ['To do', 'In progress', 'In review', 'Blocked', 'Done'].includes(String(d.status)) ? d.status : d.status === 'Completed' ? 'Done' : 'To do',
      priority: PRIORITY[String(d.priority)] ?? 'NORMAL', dueDate: date(d.due_date), dueTime: str(d.due_time),
      legacyMeta: { content_type: str(d.content_type), delivery_week: str(d.delivery_week), publish_url: str(d.publish_url), completion_notes: str(d.completion_notes), social_plan_id: int(d.social_plan_id), legacy_status: d.status },
      completedAt: d.status === 'Done' ? ts(r.updated_at) : null, createdById: validUser(r.owner_id), archived: Number(r.archived) === 1,
      createdAt: ts(r.created_at) ?? runAt, updatedAt: ts(r.updated_at) ?? runAt,
    });
    for (const u of ids(d.assigned_user_ids)) if (userIds.has(u)) out('task_assignees', { taskId: r.id, userId: u, role: 'assignee' }, ['taskId', 'userId', 'role']);
    mapId('records', r.id, 'tasks', r.id, 'tasks');
  }
  const boardIds = new Set(byType('board175').map((r) => Number(r.id)));
  for (const r of byType('card175')) {
    const d = json(r.data);
    const boardId = int(d.board);
    if (!boardId || !boardIds.has(boardId)) { warnings.push(`Card ${r.id}: board ${d.board} not found; skipped.`); continue; }
    const checklist = Array.isArray(d.checklist) ? d.checklist : [];
    out('tasks', {
      id: r.id, referenceNo: `DP-CRD-${r.id}`, projectId: boardId, title: truncate(String(d.title ?? `Card ${r.id}`), 255), description: str(d.description), boardColumn: truncate(str(d.list), 120),
      status: d.complete ? 'Done' : 'To do', priority: PRIORITY[String(d.priority)] ?? 'NORMAL', dueDate: date(String(d.due ?? '').slice(0, 10)), position: Number(d.order ?? 0),
      tags: str(d.labels) ? String(d.labels).split(',').map((s) => s.trim()).filter(Boolean) : [], checklist, legacyMeta: { comments: d.comments ?? [], trello: d.trello176 ?? null },
      completedAt: d.complete ? ts(r.updated_at) : null, createdById: validUser(r.owner_id), archived: !!d.archived || Number(r.archived) === 1,
      createdAt: ts(r.created_at) ?? runAt, updatedAt: ts(r.updated_at) ?? runAt,
    });
    for (const u of ids(d.members)) if (userIds.has(u)) out('task_assignees', { taskId: r.id, userId: u, role: 'assignee' }, ['taskId', 'userId', 'role']);
    mapId('records', r.id, 'tasks', r.id, 'card175');
  }

  // ---------------------------------------------------------- social plans → marketing plans
  for (const p of rowsOf(dump, 'social_plans')) {
    const prj = tables.get('projects')?.rows.find((x) => x.id === Number(p.project_id));
    if (!prj || !prj.clientId) { warnings.push(`Social plan ${p.id}: project ${p.project_id} has no client; skipped.`); continue; }
    const weeks = Number(p.weeks);
    out('marketing_plans', {
      id: p.id, clientId: prj.clientId, projectId: prj.id, month: String(p.cycle_start).slice(0, 7), cycleStart: date(p.cycle_start), weeks,
      postingFrequency: `${p.posts} posts and ${p.videos} video(s) per week`, status: 'Active', createdAt: ts(p.created_at) ?? runAt, updatedAt: ts(p.created_at) ?? runAt,
    });
    if (Number(p.posts)) out('plan_deliverables', { id: Number(p.id) * 100 + 1, planId: p.id, contentTypeId: contentTypeId('static_post'), quantity: Number(p.posts) * weeks });
    if (Number(p.videos)) out('plan_deliverables', { id: Number(p.id) * 100 + 2, planId: p.id, contentTypeId: contentTypeId('ai_video'), quantity: Number(p.videos) * weeks });
    mapId('social_plans', p.id, 'marketing_plans', p.id);
  }

  // ---------------------------------------------------------- company hub: files, folders, training, policies, contracts, plans, agreements
  for (const e of entities.filter((x) => x.kind === 'folder')) {
    const d = entityData(e);
    out('folders', { id: e.id, title: truncate(String(d.title ?? 'Folder'), 190), parentId: int(e.parent_id), scope: str(d.scope) ?? 'Company', memberIds: ids(d.members), seedKey: str(d.seed), status: e.status === 'Trashed' ? 'Trashed' : 'Active', createdAt: ts(e.created_at) ?? runAt, updatedAt: ts(e.updated_at) ?? runAt });
    mapId('company_entities170', e.id, 'folders', e.id, 'folder');
  }
  const folderIds = new Set(entities.filter((x) => x.kind === 'folder').map((x) => Number(x.id)));
  for (const f of tables.get('folders')?.rows ?? []) if (f.parentId && !folderIds.has(f.parentId as number)) f.parentId = null;
  let fileSeq = 1;
  const fileRow = (o: Row) => out('files', { id: fileSeq++, storage: 'legacy', visibility: 'internal', ...o });
  for (const e of entities.filter((x) => x.kind === 'file')) {
    const d = entityData(e);
    fileRow({ entityType: 'folder', entityId: int(e.parent_id), folderId: folderIds.has(Number(e.parent_id)) ? Number(e.parent_id) : null, filename: truncate(String(d.title ?? 'file'), 255), storageKey: `legacy/company170/${d.stored_name}`, mime: str(d.mime) ?? 'application/octet-stream', sizeBytes: Number(d.size_bytes ?? 0), uploadedById: validUser(d.uploaded_by), createdAt: ts(e.created_at) ?? runAt });
    mapId('company_entities170', e.id, 'files', fileSeq - 1, 'file');
  }
  const ENTITY_TYPE: Record<string, string> = { clients: 'client', leads: 'lead', proposals: 'proposal', projects: 'project', tasks: 'task', employees: 'employee', suppliers: 'supplier' };
  const journalIds = new Set(rowsOf(dump, 'journals').map((j) => Number(j.id)));
  for (const doc of rowsOf(dump, 'documents')) {
    const rid = Number(doc.record_id);
    let entityType: string | null = null;
    let entityId: number | null = null;
    if (rid < 0 && journalIds.has(-rid)) { entityType = 'journal'; entityId = -rid; }
    else if (recordType.has(rid)) { entityType = ENTITY_TYPE[recordType.get(rid)!] ?? recordType.get(rid)!; entityId = rid; }
    if (!entityType) { warnings.push(`Document ${doc.id}: record ${rid} not found; kept unattached.`); entityType = 'orphan'; }
    fileRow({ entityType, entityId, filename: truncate(String(doc.filename), 255), storageKey: `legacy/documents/${doc.stored_name}`, mime: doc.mime, sizeBytes: doc.size_bytes, uploadedById: validUser(doc.user_id), createdAt: ts(doc.created_at) ?? runAt });
    mapId('documents', doc.id, 'files', fileSeq - 1, entityType);
  }
  for (const p of rowsOf(dump, 'user_profiles')) {
    if (!userIds.has(Number(p.user_id))) continue;
    fileRow({ entityType: 'user_avatar', entityId: p.user_id, filename: `avatar-${p.user_id}`, storageKey: `legacy/profiles/${p.avatar_name}`, mime: p.avatar_mime, sizeBytes: 0, uploadedById: p.user_id, createdAt: ts(p.updated_at) ?? runAt });
    tables.get('users')!.rows.find((u) => u.id === Number(p.user_id))!.avatarFileId = fileSeq - 1;
  }
  for (const f of rowsOf(dump, 'cheque_files')) fileRow({ entityType: 'cheque', entityId: f.cheque_id, filename: f.filename, storageKey: `legacy/cheques/${f.stored_name}`, mime: f.mime, sizeBytes: f.size_bytes, createdAt: ts(f.created_at) ?? runAt });
  for (const f of rowsOf(dump, 'chat_files165')) fileRow({ entityType: 'chat_message', entityId: f.message_id, filename: f.filename, storageKey: `legacy/chat/${f.stored_name}`, mime: f.mime, sizeBytes: f.size_bytes, createdAt: runAt });
  for (const f of rowsOf(dump, 'sales_proofs166')) fileRow({ entityType: 'sales_call', entityId: f.call_id, filename: f.filename, storageKey: `legacy/sales/${f.stored_name}`, mime: f.mime, sizeBytes: f.size_bytes, createdAt: ts(f.created_at) ?? runAt });

  for (const e of entities.filter((x) => x.kind === 'course')) {
    const d = entityData(e);
    out('courses', { id: e.id, title: truncate(String(d.title), 190), material: str(d.material), videoUrl: truncate(str(d.video_url), 255), question: str(d.question), choices: Array.isArray(d.choices) ? d.choices : [], correct: Number.isInteger(Number(d.correct)) ? Number(d.correct) : null, practical: str(d.practical), version: Number(e.version ?? 1), status: str(e.status) ?? 'Active', createdAt: ts(e.created_at) ?? runAt });
    mapId('company_entities170', e.id, 'courses', e.id, 'course');
  }
  for (const e of entities.filter((x) => x.kind === 'assignment')) {
    const d = entityData(e);
    const empId = empForUser(e.user_id);
    if (!empId) { warnings.push(`Training assignment ${e.id}: no employee for user ${e.user_id}.`); continue; }
    out('course_assignments', { id: e.id, courseId: int(d.course_id), employeeId: empId, dueDate: date(d.due), required: d.required !== false, status: str(e.status) ?? 'Assigned', attempts: Number(d.attempts ?? 0), startedAt: ts(d.started_at) });
    mapId('company_entities170', e.id, 'course_assignments', e.id, 'assignment');
  }
  for (const e of entities.filter((x) => x.kind === 'policy')) {
    const d = entityData(e);
    const { title, notes, enabled, ...settings } = d;
    out('company_policies', { id: e.id, title: String(title ?? 'Policy'), body: str(notes), settings, enabled: !!enabled, createdAt: ts(e.created_at) ?? runAt, updatedAt: ts(e.updated_at) ?? runAt });
    mapId('company_entities170', e.id, 'company_policies', e.id, 'policy');
  }
  for (const e of entities.filter((x) => x.kind === 'contract')) {
    const d = entityData(e);
    const prj = tables.get('projects')?.rows.find((x) => x.id === Number(e.project_id));
    out('contracts', {
      id: e.id, clientId: (prj?.clientId as number) ?? null, projectId: prj ? prj.id : null, title: truncate(String(d.title), 190), department: str(d.department), startDate: date(d.from), endDate: date(d.to),
      serviceFee: d.service_fee_minor != null ? minorToDec(d.service_fee_minor) : null, adBudget: d.ad_budget_minor != null ? minorToDec(d.ad_budget_minor) : null, terms: str(d.terms), evidenceRef: str(d.evidence),
      assignedUserIds: ids(d.assigned_ids), status: str(e.status) ?? 'Draft', createdAt: ts(e.created_at) ?? runAt, updatedAt: ts(e.updated_at) ?? runAt,
    });
    mapId('company_entities170', e.id, 'contracts', e.id, 'contract');
  }

  // ---------------------------------------------------------- accounting
  const accounts = [...rowsOf(dump, 'accounts')].sort((a, b) => String(a.code).localeCompare(String(b.code)));
  const accountId = new Map<string, number>();
  accounts.forEach((a, i) => {
    accountId.set(String(a.code), i + 1);
    out('accounts', { id: i + 1, code: a.code, name: a.name, type: String(a.type).toUpperCase(), isBank: Number(a.bank) === 1, active: Number(a.active) === 1, details: str(a.details) });
    mapId('accounts', a.code, 'accounts', i + 1);
  });
  const docNo = new Map(rowsOf(dump, 'document_numbers').map((d) => [Number(d.journal_id), String(d.number)]));
  const supplierIds = new Set(byType('suppliers').map((r) => Number(r.id)));
  for (const j of rowsOf(dump, 'journals')) {
    const rid = int(j.record_id);
    const rt = rid ? recordType.get(rid) : undefined;
    out('journals', {
      id: j.id, number: docNo.get(Number(j.id)) ?? null, entryDate: date(j.entry_date), description: String(j.description ?? ''), reference: truncate(String(j.reference ?? ''), 190), kind: j.kind,
      clientId: rt === 'clients' && clientIds.has(rid!) ? rid : null, employeeId: rt === 'employees' && empIds.has(rid!) ? rid : null, supplierId: rt === 'suppliers' && supplierIds.has(rid!) ? rid : null,
      currency: j.currency ?? 'LKR', originalAmount: minorToDec(j.original_minor), fxRate: String(j.fx_rate ?? '1'), createdById: validUser(j.user_id) ?? 1,
      reversalOfId: int(j.reversal_of), requestKey: String(j.request_key), createdAt: ts(j.created_at) ?? runAt,
    });
    if (rid && !rt) warnings.push(`Journal ${j.id}: record ${rid} not found; party link dropped.`);
    mapId('journals', j.id, 'journals', j.id);
  }
  // Sort reversals after originals is unnecessary (FK checks deferred), but keep uniqueness of reversalOfId.
  const projectByClient = new Map<number, number>();
  for (const p of tables.get('projects')?.rows ?? []) if (p.clientId && !projectByClient.has(p.clientId as number)) projectByClient.set(p.clientId as number, p.id as number);
  for (const l of rowsOf(dump, 'journal_lines')) {
    const acc = accountId.get(String(l.account_code));
    if (!acc) { warnings.push(`Journal line ${l.id}: unknown account ${l.account_code}.`); continue; }
    out('journal_lines', { id: l.id, journalId: l.journal_id, accountId: acc, debit: minorToDec(l.debit), credit: minorToDec(l.credit), reconciled: Number(l.reconciled) === 1, statementRef: String(l.statement_ref ?? '') });
  }
  // Tag invoice/receipt journal lines with client & project for project finance.
  const receipts = rowsOf(dump, 'receipts');
  const invoices = rowsOf(dump, 'invoices');
  for (const inv of invoices) {
    for (const l of tables.get('journal_lines')!.rows.filter((x) => x.journalId === inv.journal_id || receipts.some((r) => r.invoice_id === inv.id && r.journal_id === x.journalId))) {
      l.clientId = client(inv.client_id);
      l.projectId = project(inv.project_id);
    }
  }
  const voidJournal = new Map<number, number>(); // invoice/receipt voided_by
  const paidByInvoice = new Map<number, number>();
  for (const r of receipts) if (!r.voided_by) paidByInvoice.set(Number(r.invoice_id), (paidByInvoice.get(Number(r.invoice_id)) ?? 0) + Number(r.amount_minor));
  const details = new Map(rowsOf(dump, 'invoice_details').map((d) => [Number(d.invoice_id), json(d.data)]));
  for (const inv of invoices) {
    const d = details.get(Number(inv.id)) ?? {};
    const paid = paidByInvoice.get(Number(inv.id)) ?? 0;
    const total = Number(inv.total_minor);
    const status = inv.voided_by ? 'VOID' : paid <= 0 ? 'ISSUED' : paid >= total ? 'PAID' : 'PARTIAL';
    const { bank, client: clientSnapshot, ...rest } = d;
    out('invoices', {
      id: inv.id, number: inv.number, clientId: inv.client_id, projectId: project(inv.project_id), issueDate: date(inv.issue_date), dueDate: date(inv.due_date), description: String(inv.description),
      currency: inv.currency, fxRate: String(inv.fx_rate), originalAmount: minorToDec(inv.original_minor), subtotal: minorToDec(inv.net_minor), discount: minorToDec(d.discount_minor ?? 0),
      taxAmount: minorToDec(inv.tax_minor), total: minorToDec(inv.total_minor), status, journalId: inv.journal_id, voidJournalId: int(inv.voided_by),
      paymentTerms: str(d.payment_terms), servicePeriod: truncate(str(d.service_period), 190), projectRef: truncate(str(d.project_ref), 120),
      details: { ...rest, clientSnapshot: clientSnapshot ?? null, bankSnapshot: bank ?? null }, createdAt: ts(inv.created_at) ?? runAt,
    });
    if (inv.voided_by) voidJournal.set(Number(inv.id), Number(inv.voided_by));
    out('invoice_items', {
      id: inv.id, invoiceId: inv.id, description: truncate(String(inv.description), 255), quantity: Number(d.quantity ?? 1).toFixed(3),
      unitPrice: minorToDec(d.rate_minor ?? inv.original_minor), discount: minorToDec(d.discount_minor ?? 0), taxRate: '0.00', taxAmount: minorToDec(inv.tax_minor), lineTotal: minorToDec(inv.total_minor),
    });
    if (!clientIds.has(Number(inv.client_id))) warnings.push(`Invoice ${inv.number}: client ${inv.client_id} missing.`);
    mapId('invoices', inv.id, 'invoices', inv.id);
  }
  const journalDate = new Map(rowsOf(dump, 'journals').map((j) => [Number(j.id), date(j.entry_date)]));
  for (const r of receipts) {
    out('receipts', { id: r.id, invoiceId: r.invoice_id, journalId: r.journal_id, amount: minorToDec(r.amount_minor), receivedDate: journalDate.get(Number(r.journal_id)) ?? date(String(r.created_at).slice(0, 10)), voidJournalId: int(r.voided_by), createdAt: ts(r.created_at) ?? runAt });
    mapId('receipts', r.id, 'receipts', r.id);
  }
  for (const l of rowsOf(dump, 'invoice_links')) out('invoice_links', { id: `${l.invoice_id}`.length ? undefined : undefined, invoiceId: l.invoice_id, tokenHash: l.token_hash, expiresAt: ts(l.expires_at), revoked: Number(l.revoked) === 1, createdAt: ts(l.created_at) ?? runAt }, ['tokenHash']);
  for (const s of rowsOf(dump, 'payment_submissions')) {
    out('payment_submissions', { id: s.id, invoiceId: s.invoice_id, amount: minorToDec(s.amount_minor), paymentDate: date(s.payment_date), reference: s.reference, payer: s.payer, clientEmail: s.client_email, note: str(s.note), status: s.status, reviewNote: str(s.review_note), requestKey: s.request_key, reviewedById: validUser(s.reviewed_by), reviewedAt: ts(s.reviewed_at), createdAt: ts(s.created_at) ?? runAt });
  }
  for (const p of rowsOf(dump, 'payroll')) {
    const d = json(p.data);
    out('payslips', {
      id: p.id, employeeId: p.employee_id, period: p.period, revision: p.revision, base: minorToDec(d.base), allowances: minorToDec(d.allow), commission: minorToDec(d.commission), gross: minorToDec(d.gross),
      epfEarnings: minorToDec(d.epfBase), epfEmployee: minorToDec(d.ee), epfEmployer: minorToDec(d.er), etfEmployer: minorToDec(d.etf), apit: minorToDec(d.apit), deductions: minorToDec(d.ded), net: minorToDec(d.net),
      status: p.voided_by ? 'Voided' : p.paid_journal_id ? 'Paid' : 'Posted', journalId: p.journal_id, paidJournalId: int(p.paid_journal_id), voidJournalId: int(p.voided_by),
    });
  }
  for (const c of rowsOf(dump, 'cheques')) {
    out('cheques', { id: c.id, bankAccountCode: c.bank_account, number: c.number, payee: c.payee, issueDate: date(c.issue_date), chequeDate: date(c.cheque_date), purpose: c.purpose, targetId: int(c.target_id), amount: minorToDec(c.amount_minor), status: c.status, journalId: int(c.journal_id), data: json(c.data), requestKey: c.request_key, createdAt: ts(c.created_at) ?? runAt });
  }
  for (const a of rowsOf(dump, 'team_awards')) {
    const d = json(a.data);
    if (!empIds.has(Number(a.employee_id))) { warnings.push(`Team fee ${a.id}: employee ${a.employee_id} missing.`); continue; }
    out('team_fees', {
      id: a.id, employeeId: a.employee_id, projectId: project(a.project_id), title: truncate(String(d.title ?? 'Team fee'), 190), kind: String(d.kind ?? 'Fee'), basisType: str(d.basis_type) ?? 'Fixed',
      basis: minorToDec(d.basis_minor ?? 0), percentage: (Number(d.percentage) || 0).toFixed(4), gross: minorToDec(d.gross_minor ?? 0), expenseAccount: String(d.expense_account ?? '5010'),
      payableAccount: String(d.payable ?? '2350'), period: str(d.period), feeDate: date(d.date), notes: str(d.notes), status: a.status, journalId: int(a.journal_id), createdAt: ts(a.created_at) ?? runAt,
    });
    mapId('team_awards', a.id, 'team_fees', a.id);
  }
  const feeIds = new Set(rowsOf(dump, 'team_awards').map((a) => Number(a.id)));
  for (const p of rowsOf(dump, 'team_payments')) {
    const d = json(p.data);
    const { company, recipient, ...rest } = d;
    out('team_payments', {
      id: p.id, number: p.number, employeeId: p.employee_id, feeId: feeIds.has(Number(p.award_id)) ? p.award_id : null, projectId: project(p.project_id), kind: p.kind, paymentDate: date(p.payment_date),
      amount: minorToDec(p.amount_minor), clearedAmount: minorToDec(p.cleared_minor), journalId: p.journal_id, voidJournalId: int(p.voided_by), replacesId: int(p.replaces_id),
      method: str(d.method), reference: truncate(str(d.reference), 190), data: { ...rest, recipientSnapshot: recipient ? { name: recipient.name ?? null } : null }, requestKey: p.request_key, createdAt: ts(p.created_at) ?? runAt,
    });
    mapId('team_payments', p.id, 'team_payments', p.id);
  }
  for (const a of rowsOf(dump, 'team_allocations')) out('team_payment_allocations', { id: a.id, advanceId: a.advance_id, paymentId: a.payment_id, amount: minorToDec(a.amount_minor) });
  for (const c of rowsOf(dump, 'commission_links')) out('sales_commissions', { id: Number(c.record_id), sourceType: 'legacy_commission', sourceId: c.record_id, amount: '0.00', journalId: c.journal_id, paidJournalId: int(c.paid_journal_id), voidJournalId: int(c.voided_by), status: c.voided_by ? 'Voided' : c.paid_journal_id ? 'Paid' : 'Accrued' });

  for (const e of entities.filter((x) => x.kind === 'plan')) {
    const d = entityData(e);
    const prj = tables.get('projects')?.rows.find((x) => x.id === Number(e.project_id));
    if (!prj?.clientId) { warnings.push(`Instalment plan ${e.id}: project has no client; skipped.`); continue; }
    out('billing_schedules', { id: e.id, title: truncate(String(d.title), 190), clientId: prj.clientId, projectId: prj.id, basis: minorToDec(d.basis_minor ?? 0), currency: str(d.currency) ?? 'LKR', reason: str(d.reason), status: str(e.status) ?? 'Approved', createdAt: ts(e.created_at) ?? runAt });
    const rows: any[] = Array.isArray(d.rows) ? d.rows : [];
    // Link instalments to invoices of the same project, in date order, when amounts match exactly.
    const prjInvoices = invoices.filter((i) => Number(i.project_id) === Number(prj.id) && !i.voided_by).sort((a, b) => String(a.issue_date).localeCompare(String(b.issue_date)));
    rows.forEach((row, i) => {
      const itemId = Number(e.id) * 100 + i + 1;
      out('billing_schedule_items', { id: itemId, scheduleId: e.id, label: truncate(String(row.label), 190), dueDate: date(row.due), amount: minorToDec(row.amount_minor), position: i + 1 });
      const inv = prjInvoices[i];
      if (inv && Number(inv.total_minor) === Number(row.amount_minor)) tables.get('invoices')!.rows.find((x) => x.id === inv.id)!.billingItemId = itemId;
    });
    mapId('company_entities170', e.id, 'billing_schedules', e.id, 'plan');
  }
  for (const e of entities.filter((x) => x.kind === 'agreement')) {
    const d = entityData(e);
    const empId = int(d.employee_id);
    if (!empId || !empIds.has(empId)) { warnings.push(`Agreement ${e.id}: employee ${d.employee_id} missing.`); continue; }
    out('commission_agreements', {
      id: e.id, employeeId: empId, projectId: project(e.project_id), billingScheduleId: int(d.plan_id), title: truncate(String(d.title), 190), purpose: String(d.purpose ?? ''), basis: minorToDec(d.basis_minor ?? 0),
      rateBp: Number(d.rate_bp ?? 0), eligibleReceiptsBp: Number(d.eligible_receipts_bp ?? 10000), rule: str(d.rule), steps: d.steps ?? null, coverage: str(d.coverage), settlement: str(d.settlement),
      effectiveDate: date(d.effective), notes: str(d.notes), status: str(e.status) ?? 'Draft', approvedById: validUser(d.approved_by), approvedAt: ts(d.approved_at), createdAt: ts(e.created_at) ?? runAt,
    });
    mapId('company_entities170', e.id, 'commission_agreements', e.id, 'agreement');
  }
  for (const v of rowsOf(dump, 'company_versions170')) {
    const kind = entities.find((e) => e.id === v.entity_id)?.kind ?? 'unknown';
    out('record_versions', { id: v.id, entityType: `company_entity.${kind}`, entityId: v.entity_id, version: v.version, actorId: validUser(v.actor_id), snapshot: json(v.snapshot), createdAt: ts(v.created_at) ?? runAt });
  }

  // ---------------------------------------------------------- sales
  for (const r of rowsOf(dump, 'sales_rates166')) {
    if (Number(r.deleted)) continue;
    const d = json(r.data);
    out('sales_rates', { id: r.id, userId: r.user_id, startDate: date(r.start_date), ratePerCall: minorToDec(d.rate_minor ?? 0), target: int(d.target), hours: d.hours != null ? Number(d.hours).toFixed(2) : null, cycle: str(d.cycle) ?? 'Weekly', note: str(d.note) });
  }
  for (const s of rowsOf(dump, 'sales_shifts166')) {
    if (Number(s.deleted)) continue;
    const start = ts(s.start_at)!;
    const end = s.end_at ? ts(s.end_at) : null;
    // Local work date in Asia/Colombo (UTC+05:30, no DST).
    const workDate = new Date(start.getTime() + 330 * 60000).toISOString().slice(0, 10);
    out('attendance_records', { id: s.id, userId: s.user_id, workDate, clockInAt: start, clockOutAt: end, source: 'sales_shift', note: str(s.note), createdAt: start });
    mapId('sales_shifts166', s.id, 'attendance_records', s.id);
  }
  for (const c of rowsOf(dump, 'sales_calls166')) {
    if (Number(c.deleted)) continue;
    const d = json(c.data);
    out('sales_calls', { id: c.id, userId: c.user_id, leadId: leadIds.has(Number(c.lead_id)) ? c.lead_id : null, callAt: ts(c.call_at), duration: c.duration, outcome: str(d.outcome), notes: str(d.notes), status: c.status, reviewNote: str(c.review_note), rate: minorToDec(c.rate_minor), reviewerId: validUser(c.reviewer_id), data: d, createdAt: ts(c.created_at) ?? runAt });
  }
  for (const s of rowsOf(dump, 'sales_deals166')) {
    if (Number(s.deleted)) continue;
    const d = json(s.data);
    out('sales_deals', { id: s.id, title: String(d.title ?? `Deal ${s.id}`), ownerUserId: validUser(s.user_id), employeeId: int(s.employee_id), projectId: project(s.project_id), value: minorToDec(d.amount_minor ?? 0), status: 'Won', data: d, createdAt: runAt, updatedAt: runAt });
  }

  // ---------------------------------------------------------- activity, audit, notifications
  for (const a of rowsOf(dump, 'activities')) {
    const t = recordType.get(Number(a.record_id));
    out('activities', { id: a.id, entityType: t ? ENTITY_TYPE[t] ?? t : 'record', entityId: a.record_id, userId: validUser(a.user_id), kind: 'note', body: String(a.body ?? ''), createdAt: ts(a.created_at) ?? runAt });
  }
  for (const a of rowsOf(dump, 'audit')) {
    const [type, id] = String(a.target ?? '').split(':');
    out('audit_logs', { id: a.id, userId: validUser(a.user_id), action: truncate(String(a.action), 100), entityType: truncate(type || 'system', 60), entityId: id ?? null, details: json(a.details), createdAt: ts(a.created_at) ?? runAt });
  }
  const alertByNotification = new Map(rowsOf(dump, 'workflow_alerts').map((w) => [Number(w.notification_id), w]));
  for (const n of rowsOf(dump, 'notifications')) {
    if (!userIds.has(Number(n.user_id))) continue;
    const w = alertByNotification.get(Number(n.id));
    out('notifications', {
      id: n.id, userId: n.user_id, type: w ? `workflow.${w.target_type}` : n.journal_id ? 'finance' : 'general', title: truncate(String(n.title), 190), body: String(n.body ?? ''),
      entityType: w ? (w.target_type === 'record' ? ENTITY_TYPE[recordType.get(Number(w.target_id)) ?? ''] ?? 'record' : String(w.target_type)) : n.journal_id ? 'journal' : null,
      entityId: w ? int(w.target_id) : int(n.journal_id), dedupeKey: w ? String(w.event_key) : null, readAt: ts(n.read_at), createdAt: ts(n.created_at) ?? runAt,
    });
  }
  for (const e of rowsOf(dump, 'payment_emails')) out('email_outbox', { id: e.id, eventKey: e.event_key, recipient: e.recipient, subject: e.subject, body: e.body, status: e.status, attempts: e.attempts, lastError: str(e.last_error), sentAt: e.status === 'sent' ? ts(e.updated_at) : null, createdAt: ts(e.created_at) ?? runAt, updatedAt: ts(e.updated_at) ?? runAt });

  // ---------------------------------------------------------- chat
  for (const t of rowsOf(dump, 'chat_threads165')) out('chat_threads', { id: t.id, kind: t.kind === 'direct' ? 'direct' : 'group', title: String(t.title ?? ''), directKey: str(t.direct_key), createdById: t.created_by, createdAt: ts(t.created_at) ?? runAt, updatedAt: ts(t.updated_at) ?? runAt });
  for (const m of rowsOf(dump, 'chat_members165')) out('chat_members', { threadId: m.thread_id, userId: m.user_id, lastReadId: m.read_id ?? 0, role: 'member' }, ['threadId', 'userId']);
  for (const m of rowsOf(dump, 'chat_messages165')) out('chat_messages', { id: m.id, threadId: m.thread_id, userId: m.user_id, body: Number(m.deleted) ? '' : String(m.body ?? ''), replyToId: int(m.reply_id), editedAt: ts(m.edited_at), deletedAt: Number(m.deleted) ? ts(m.edited_at) ?? runAt : null, requestKey: m.request_key, createdAt: ts(m.created_at) ?? runAt });
  for (const r of rowsOf(dump, 'chat_reactions165')) out('chat_reactions', { messageId: r.message_id, userId: r.user_id, emoji: r.emoji }, ['messageId', 'userId', 'emoji']);

  // ---------------------------------------------------------- intentionally not migrated
  const skip = (table: string, reason: string) => { const n = rowsOf(dump, table).length; skipped.push({ table, rows: n, reason }); };
  skip('login_attempts', 'Transient brute-force counters; new system keeps its own.');
  skip('remembered_devices', 'Legacy remember-me tokens are not portable; users sign in again (passwords preserved).');
  skip('payment_limits', 'Transient rate-limit buckets.');
  skip('contact_keys', 'Derived duplicate-detection index; rebuilt from lead email/phone.');
  skip('lead_import_batches', 'Expired import previews.');
  skip('lead_import_entries', 'Import de-duplication keys; leads themselves are migrated.');
  skip('company_events170', 'One-off event de-duplication keys.');
  skip('company_claims170', 'Claim de-duplication keys for agreements (no rows in this dump).');
  skip('sales_items166', 'Statement line keys (no rows in this dump).');
  skip('sales_statements166', 'Statement snapshots (no rows in this dump); figures live in journals.');
  skip('workflow_alerts', 'Merged into notifications.dedupeKey.');
  skip('record_numbers', 'Merged into referenceNo columns.');
  skip('document_numbers', 'Merged into journals.number.');
  skip('invoice_details', 'Merged into invoices.details / invoice_items.');
  skip('user_profiles', 'Merged into files + users.avatarFileId.');

  // legacy_id_map rows
  idMap.forEach((m, i) => out('legacy_id_map', { ...m, legacyType: m.legacyType ? truncate(m.legacyType, 60) : null, migratedAt: runAt }, ['legacyTable', 'legacyId', 'newTable']));

  // clean helper-only fields
  for (const r of tables.get('invoice_links')?.rows ?? []) delete r.id;

  const stats: Record<string, number> = {};
  for (const [name, t] of tables) stats[name] = t.rows.length;
  return { tables, idMap, warnings, skipped, stats };
}
