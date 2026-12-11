/**
 * Client services: assign a package (or a custom one made on the spot) to an
 * existing client, renew it as a new service cycle, keep previous cycles,
 * manage the cycle's billing schedule, agreements and ad budget ledger.
 * Assigning or renewing can generate the cycle's project and an editable task
 * plan; that project stays "Pending" until the agreement is accepted and the
 * payment confirmed (when the cycle requires them).
 */
import { Router } from 'express';
import { z } from 'zod';
import { REFERENCE_PREFIXES, allocate, toMinor, planServiceCycle, cycleEnd, cycleReady, adBudgetTotals, CYCLE_TASK_KEYS, BILLING_CYCLES, type CycleTaskKind } from '@dulan/domain';
import { prisma, route, intParam, notFound, badRequest, forbidden, conflict, dec, toDec, dateOnly, ymd, Tx } from '../../lib/core.js';
import { audit, activity, nextNumber, notify } from '../../lib/services.js';
import { currentUser, can, staffOnly } from '../../middleware/auth.js';
import { resourceDef, scopeWhere } from '../resources/router.js';
import { createProject } from '../projects/service.js';

export const clientServicesRouter = Router();
clientServicesRouter.use(['/clients/:id/services', '/clients/:id/ad-budget', '/client-services', '/ad-budget'], staffOnly);

type U = ReturnType<typeof currentUser>;
/** Resolved lazily: the files router imports this module, so avoid work at import time. */
const clientDef = () => resourceDef('clients');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const money = z.string().trim().regex(/^\d+(\.\d{1,2})?$/, 'Enter an amount like 15000 or 15000.00');
const PROJECT_TYPES = ['website', 'software', 'business_system', 'social_media', 'digital_marketing', 'automation', 'custom'] as const;

export const canManageServices = (u: U) => can(u, 'packages.manage') || can(u, 'sales.deals.manage');
const canConfirmPayment = (u: U) => canManageServices(u) || can(u, 'finance.receipts.manage') || can(u, 'finance.invoices.manage');
const canManageAds = (u: U) => canManageServices(u) || can(u, 'social.ads.manage') || can(u, 'finance.invoices.manage');

async function visibleClient(u: U, id: number) {
  const c = await prisma.client.findFirst({ where: { AND: [{ id }, scopeWhere(clientDef(), u)] }, select: { id: true, name: true, accountManagerId: true } });
  if (!c) throw notFound();
  return c;
}
async function visibleSubscription(u: U, id: number) {
  const s = await prisma.clientSubscription.findUnique({ where: { id }, include: { package: { select: { id: true, name: true } } } });
  if (!s) throw notFound();
  await visibleClient(u, s.clientId);
  return s;
}

/** Files on a service cycle (agreements): visible with the client; managed by service managers. */
export async function canAccessSubscriptionFile(u: U, subscriptionId: number, write: boolean): Promise<boolean> {
  if (u.kind === 'CLIENT') return false;
  const s = await prisma.clientSubscription.findUnique({ where: { id: subscriptionId }, select: { clientId: true } });
  if (!s) return false;
  if (!(await prisma.client.count({ where: { AND: [{ id: s.clientId }, scopeWhere(clientDef(), u)] } }))) return false;
  return !write || canManageServices(u) || can(u, 'clients.edit');
}

// ------------------------------------------------------------------ shared pieces
const generateSchema = z.object({
  project: z.boolean().default(true),
  projectName: z.string().trim().min(3).max(190).optional(),
  projectType: z.enum(PROJECT_TYPES).default('social_media'),
  managerId: z.number().int().positive().nullish(),
  memberIds: z.array(z.number().int().positive()).max(30).default([]),
  kinds: z.array(z.enum(CYCLE_TASK_KEYS as [CycleTaskKind, ...CycleTaskKind[]])).max(20).default([]),
  weeks: z.number().int().min(1).max(26).optional(),
  /** Who gets each kind of generated task (all editable afterwards). */
  assignees: z.record(z.string(), z.number().int().positive().nullable()).default({}),
});
const cycleSchema = z.object({
  price: money,
  billingCycle: z.enum(BILLING_CYCLES),
  startDate: isoDate,
  autoRenew: z.boolean().default(false),
  adBudget: money.nullish(),
  notes: z.string().max(5000).nullish(),
  requiresAgreement: z.boolean().default(true),
  requiresPayment: z.boolean().default(true),
  instalments: z.array(z.object({ label: z.string().trim().min(1).max(190), dueDate: isoDate, percent: z.number().positive().max(100) })).max(24).default([]),
  generate: generateSchema.default({}),
});
type CycleInput = z.infer<typeof cycleSchema>;

/** Creates one service cycle: subscription, optional billing schedule, optional project + task plan. */
async function createCycle(tx: Tx, u: U, client: { id: number; name: string; accountManagerId: number | null }, pkg: { id: number; name: string }, b: CycleInput, prev?: { id: number; cycleNo: number }) {
  if (b.instalments.length && Math.abs(b.instalments.reduce((a, i) => a + i.percent, 0) - 100) > 0.001) throw badRequest('Instalments must add up to 100%.');
  const end = cycleEnd(b.startDate, b.billingCycle);
  const sub = await tx.clientSubscription.create({
    data: {
      clientId: client.id, packageId: pkg.id, billingCycle: b.billingCycle, price: b.price, startDate: dateOnly(b.startDate), renewalDate: end ? dateOnly(end) : null, status: 'Active', autoRenew: b.autoRenew,
      replacesId: prev?.id ?? null, cycleNo: prev ? prev.cycleNo + 1 : 1, requiresAgreement: b.requiresAgreement, requiresPayment: b.requiresPayment, adBudget: b.adBudget || null, notes: b.notes || null, createdById: u.id,
    },
  });
  const ready = cycleReady(sub);
  const cycleLabel = `cycle ${sub.cycleNo}`;
  let projectId: number | null = null;
  let generated = 0;
  if (b.generate.project) {
    const g = b.generate;
    const plan = planServiceCycle({ start: b.startDate, billingCycle: b.billingCycle, kinds: g.kinds, weeks: g.weeks, packageName: pkg.name, instalments: b.instalments });
    const managerId = g.managerId ?? client.accountManagerId ?? u.id;
    const project = await createProject(tx, {
      name: g.projectName ?? `${client.name} — ${pkg.name} (${cycleLabel})`, projectType: g.projectType, clientId: client.id, managerId, packageId: pkg.id, subscriptionId: sub.id,
      startDate: b.startDate, dueDate: plan.length ? plan.reduce((m, p) => (p.dueDate > m ? p.dueDate : m), b.startDate) : end ? ymd(new Date(Date.parse(`${end}T00:00:00Z`) - 86400_000)) : null,
      contractValue: b.price, budget: b.price, memberIds: [...g.memberIds, ...Object.values(g.assignees).filter((x): x is number => !!x)], description: `Service ${cycleLabel} for ${pkg.name}.`,
    }, u.id);
    projectId = project.id;
    if (!ready) await tx.project.update({ where: { id: project.id }, data: { status: 'Pending', notes: 'Waiting for the agreement to be accepted and/or payment to be confirmed. It starts automatically once both are done.' } });
    const milestones = new Map<number, number>();
    let position = 0;
    for (const p of plan) {
      if (p.isMilestone && p.week) {
        const m = await tx.milestone.create({ data: { projectId: project.id, name: p.title, dueDate: dateOnly(p.dueDate), position: p.week } });
        milestones.set(p.week, m.id);
        continue;
      }
      const assignee = g.assignees[p.kind] ?? null;
      await tx.task.create({
        data: {
          referenceNo: await nextNumber(tx, 'task', REFERENCE_PREFIXES.task), projectId: project.id, milestoneId: p.week ? milestones.get(p.week) ?? null : null, title: p.title, status: 'To do', boardColumn: p.phase,
          startDate: dateOnly(p.startDate), dueDate: dateOnly(p.dueDate), priority: p.priority, requiresApproval: p.requiresApproval, position: position++, createdById: u.id, tags: ['service-cycle', p.kind],
          assignees: assignee ? { create: { userId: assignee } } : undefined,
        },
      });
      generated++;
    }
  }
  let scheduleId: number | null = null;
  if (b.instalments.length) {
    const amounts = allocate(toMinor(b.price), b.instalments.map((i) => Math.round(i.percent * 1000)));
    const s = await tx.billingSchedule.create({ data: { title: `${client.name} — ${pkg.name} (${cycleLabel})`, clientId: client.id, projectId, subscriptionId: sub.id, basis: b.price, items: { create: b.instalments.map((i, k) => ({ label: i.label, dueDate: dateOnly(i.dueDate), amount: toDec(amounts[k]), position: k + 1 })) } } });
    scheduleId = s.id;
  }
  await activity(tx, 'client', client.id, u.id, `${prev ? 'Renewed' : 'Assigned'} ${pkg.name} (${cycleLabel}, ${b.billingCycle}, LKR ${b.price})${projectId ? ` — project created with ${generated} tasks${ready ? '' : ', pending agreement/payment'}` : ''}`, 'service');
  return { subscriptionId: sub.id, projectId, scheduleId, generatedTasks: generated, ready };
}

/** Starts a cycle's pending projects once its agreement/payment conditions are met. */
export async function activateIfReady(tx: Tx, subscriptionId: number, actorId: number | null) {
  const sub = await tx.clientSubscription.findUnique({ where: { id: subscriptionId }, include: { projects: { where: { status: 'Pending' }, select: { id: true, name: true, managerId: true } } } });
  if (!sub || !cycleReady(sub) || !sub.projects.length) return 0;
  for (const p of sub.projects) {
    await tx.project.update({ where: { id: p.id }, data: { status: 'Planning', notes: null } });
    await activity(tx, 'project', p.id, actorId, 'Agreement and payment conditions met — project started.', 'status');
    await notify({ userIds: [p.managerId], type: 'project.started', title: `Ready to start: ${p.name}`, body: 'Agreement and payment conditions are met.', entityType: 'project', entityId: p.id, link: `/projects/${p.id}` }, tx);
  }
  return sub.projects.length;
}

/** Called after a receipt is recorded: a paid invoice for a cycle confirms its payment condition. */
export async function onInvoicePayment(tx: Tx, invoiceId: number, actorId: number | null) {
  const inv = await tx.invoice.findUnique({ where: { id: invoiceId }, select: { subscriptionId: true, project: { select: { subscriptionId: true } }, billingItem: { select: { schedule: { select: { subscriptionId: true } } } } } });
  const subId = inv?.subscriptionId ?? inv?.billingItem?.schedule.subscriptionId ?? inv?.project?.subscriptionId ?? null;
  if (!subId) return;
  const sub = await tx.clientSubscription.findUnique({ where: { id: subId }, select: { id: true, requiresPayment: true, paymentConfirmedAt: true } });
  if (!sub || !sub.requiresPayment || sub.paymentConfirmedAt) return;
  await tx.clientSubscription.update({ where: { id: sub.id }, data: { paymentConfirmedAt: new Date() } });
  await activateIfReady(tx, sub.id, actorId);
}

// ------------------------------------------------------------------ read
clientServicesRouter.get('/clients/:id/services', route(async (req, res) => {
  const u = currentUser(req);
  const client = await visibleClient(u, intParam(req.params.id));
  const finance = can(u, 'finance.view');
  const [subs, unassigned, entries] = await Promise.all([
    prisma.clientSubscription.findMany({
      where: { clientId: client.id },
      include: {
        package: { select: { id: true, name: true, code: true, kind: true, billingCycle: true } },
        projects: { select: { id: true, referenceNo: true, name: true, status: true, progress: true, _count: { select: { tasks: true } } } },
        billingSchedules: { include: { items: { include: { invoice: { select: { id: true, number: true, status: true } } }, orderBy: { position: 'asc' } } } },
        invoices: finance ? { select: { id: true, number: true, total: true, status: true } } : false,
      },
      orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
    }),
    prisma.servicePackage.findMany({ where: { clientId: client.id, subscriptions: { none: {} }, status: { notIn: ['Inactive'] } }, select: { id: true, code: true, name: true, price: true, discount: true, billingCycle: true, createdAt: true } }),
    prisma.adBudgetEntry.findMany({ where: { clientId: client.id }, orderBy: [{ date: 'desc' }, { id: 'desc' }], take: 500 }),
  ]);
  const files = subs.length ? await prisma.fileObject.findMany({ where: { entityType: 'subscription', entityId: { in: subs.map((s) => s.id) }, deletedAt: null }, select: { id: true, entityId: true, filename: true, mime: true, createdAt: true } }) : [];
  const totals = adBudgetTotals(entries.map((e) => ({ kind: e.kind, amount: dec(e.amount), charged: e.charged == null ? null : dec(e.charged) })));
  res.json({
    data: {
      subscriptions: subs.map((s) => ({ ...s, ready: cycleReady(s), agreements: files.filter((f) => f.entityId === s.id) })),
      unassignedPackages: unassigned.map((p) => ({ ...p, netPrice: toDec(dec(p.price) - dec(p.discount)) })),
      adBudget: { entries, totals: { funded: toDec(totals.funded), spent: toDec(totals.spent), charged: toDec(totals.charged), balance: toDec(totals.balance) } },
      permissions: { manage: canManageServices(u), payment: canConfirmPayment(u), ads: canManageAds(u), finance },
    },
  });
}));

// ------------------------------------------------------------------ assign (existing or custom package)
const assignSchema = cycleSchema.extend({
  packageId: z.number().int().positive().nullish(),
  custom: z.object({
    name: z.string().trim().min(3).max(190), serviceCategory: z.string().trim().max(60).nullish(), features: z.string().max(10000).nullish(), deliverables: z.array(z.string().trim().min(1).max(190)).max(50).default([]), terms: z.string().max(10000).nullish(),
  }).nullish(),
});
clientServicesRouter.post('/clients/:id/services', route(async (req, res) => {
  const u = currentUser(req);
  if (!canManageServices(u)) throw forbidden('You cannot assign services.');
  const client = await visibleClient(u, intParam(req.params.id));
  const b = assignSchema.parse(req.body);
  if (!b.packageId && !b.custom) throw badRequest('Choose a package or describe the custom service.');
  const out = await prisma.$transaction(async (tx) => {
    let pkg: { id: number; name: string };
    if (b.custom) {
      pkg = await tx.servicePackage.create({
        data: {
          code: await nextNumber(tx, 'package', 'PKG'), name: b.custom.name, kind: 'custom', clientId: client.id, serviceCategory: b.custom.serviceCategory || null, billingCycle: b.billingCycle, price: b.price,
          features: [b.custom.features, ...b.custom.deliverables.map((d) => `• ${d}`)].filter(Boolean).join('\n') || null, terms: b.custom.terms || null, status: 'Active',
        },
        select: { id: true, name: true },
      });
      await audit(tx, u.id, 'packages.created', 'packages', pkg.id, { custom: true, clientId: client.id }, req.ip);
    } else {
      const p = await tx.servicePackage.findUnique({ where: { id: b.packageId! }, select: { id: true, name: true, clientId: true } });
      if (!p) throw badRequest('Package not found.');
      if (p.clientId && p.clientId !== client.id) throw badRequest('That custom package belongs to another client.');
      pkg = p;
    }
    const r = await createCycle(tx, u, client, pkg, b);
    await audit(tx, u.id, 'services.assigned', 'subscription', r.subscriptionId, { clientId: client.id, packageId: pkg.id, ...r }, req.ip);
    return { ...r, packageId: pkg.id };
  }, { timeout: 120000 });
  res.status(201).json({ data: out });
}));

// ------------------------------------------------------------------ renew (new cycle; the previous one is kept as history)
const renewSchema = cycleSchema.extend({ packageId: z.number().int().positive().nullish() });
clientServicesRouter.post('/client-services/:id/renew', route(async (req, res) => {
  const u = currentUser(req);
  if (!canManageServices(u)) throw forbidden('You cannot renew services.');
  const prev = await visibleSubscription(u, intParam(req.params.id));
  if (!['Active', 'Paused'].includes(prev.status)) throw conflict(`This cycle is already ${prev.status.toLowerCase()}; renew the latest cycle instead.`);
  const b = renewSchema.parse(req.body);
  const client = await visibleClient(u, prev.clientId);
  const out = await prisma.$transaction(async (tx) => {
    const pkg = b.packageId ? await tx.servicePackage.findUnique({ where: { id: b.packageId }, select: { id: true, name: true, clientId: true } }) : prev.package;
    if (!pkg) throw badRequest('Package not found.');
    if ('clientId' in pkg && pkg.clientId && pkg.clientId !== client.id) throw badRequest('That custom package belongs to another client.');
    const changed = pkg.id !== prev.packageId;
    await tx.clientSubscription.update({ where: { id: prev.id }, data: { status: changed ? 'Upgraded' : 'Renewed', endDate: dateOnly(b.startDate) } });
    const r = await createCycle(tx, u, client, { id: pkg.id, name: pkg.name }, b, prev);
    await audit(tx, u.id, 'services.renewed', 'subscription', r.subscriptionId, { from: prev.id, ...r }, req.ip);
    return r;
  }, { timeout: 120000 });
  res.status(201).json({ data: out });
}));

// ------------------------------------------------------------------ edit a cycle (price, dates, notes, status)
clientServicesRouter.patch('/client-services/:id', route(async (req, res) => {
  const u = currentUser(req);
  if (!canManageServices(u)) throw forbidden();
  const sub = await visibleSubscription(u, intParam(req.params.id));
  const b = z.object({
    price: money.optional(), renewalDate: isoDate.nullish(), endDate: isoDate.nullish(), autoRenew: z.boolean().optional(), adBudget: money.nullish(), notes: z.string().max(5000).nullish(),
    status: z.enum(['Active', 'Paused', 'Cancelled', 'Expired']).optional(), requiresAgreement: z.boolean().optional(), requiresPayment: z.boolean().optional(),
  }).parse(req.body);
  const out = await prisma.$transaction(async (tx) => {
    const r = await tx.clientSubscription.update({
      where: { id: sub.id },
      data: {
        price: b.price, autoRenew: b.autoRenew, status: b.status, requiresAgreement: b.requiresAgreement, requiresPayment: b.requiresPayment,
        renewalDate: b.renewalDate === undefined ? undefined : b.renewalDate ? dateOnly(b.renewalDate) : null,
        endDate: b.endDate === undefined ? (b.status === 'Cancelled' && !sub.endDate ? dateOnly(new Date().toISOString().slice(0, 10)) : undefined) : b.endDate ? dateOnly(b.endDate) : null,
        adBudget: b.adBudget === undefined ? undefined : b.adBudget || null, notes: b.notes === undefined ? undefined : b.notes || null,
        amendments: b.price && b.price !== String(sub.price) ? [...((sub.amendments as unknown[] | null) ?? []), { at: new Date().toISOString(), by: u.id, price: b.price, from: String(sub.price) }] as never : undefined,
      },
    });
    await activateIfReady(tx, sub.id, u.id);
    await audit(tx, u.id, 'services.updated', 'subscription', sub.id, b, req.ip);
    return r;
  });
  res.json({ data: out });
}));

// ------------------------------------------------------------------ agreement / payment conditions
clientServicesRouter.post('/client-services/:id/conditions', route(async (req, res) => {
  const u = currentUser(req);
  const sub = await visibleSubscription(u, intParam(req.params.id));
  const b = z.object({ agreementAccepted: z.boolean().optional(), paymentConfirmed: z.boolean().optional() }).parse(req.body);
  if (b.agreementAccepted !== undefined && !canManageServices(u) && !can(u, 'clients.edit')) throw forbidden('You cannot record agreement acceptance.');
  if (b.paymentConfirmed !== undefined && !canConfirmPayment(u)) throw forbidden('You cannot confirm payments.');
  if (b.agreementAccepted && !(await prisma.fileObject.count({ where: { entityType: 'subscription', entityId: sub.id, deletedAt: null } }))) throw badRequest('Upload the signed agreement first.');
  const started = await prisma.$transaction(async (tx) => {
    await tx.clientSubscription.update({
      where: { id: sub.id },
      data: {
        agreementAcceptedAt: b.agreementAccepted === undefined ? undefined : b.agreementAccepted ? sub.agreementAcceptedAt ?? new Date() : null,
        paymentConfirmedAt: b.paymentConfirmed === undefined ? undefined : b.paymentConfirmed ? sub.paymentConfirmedAt ?? new Date() : null,
      },
    });
    const msgs = [b.agreementAccepted !== undefined && `agreement ${b.agreementAccepted ? 'accepted' : 'marked not accepted'}`, b.paymentConfirmed !== undefined && `payment ${b.paymentConfirmed ? 'confirmed' : 'marked unpaid'}`].filter(Boolean);
    if (msgs.length) await activity(tx, 'client', sub.clientId, u.id, `${sub.package.name} (cycle ${sub.cycleNo}): ${msgs.join(', ')}`, 'service');
    await audit(tx, u.id, 'services.conditions', 'subscription', sub.id, b, req.ip);
    return activateIfReady(tx, sub.id, u.id);
  });
  res.json({ data: { projectsStarted: started } });
}));

// ------------------------------------------------------------------ billing schedule for a cycle
clientServicesRouter.put('/client-services/:id/billing-schedule', route(async (req, res) => {
  const u = currentUser(req);
  if (!canManageServices(u) && !can(u, 'finance.invoices.manage')) throw forbidden('You cannot change billing schedules.');
  const sub = await visibleSubscription(u, intParam(req.params.id));
  const rows = z.array(z.object({ id: z.number().int().positive().optional(), label: z.string().trim().min(1).max(190), dueDate: isoDate, amount: money })).max(60).parse(req.body.rows);
  const out = await prisma.$transaction(async (tx) => {
    let schedule = await tx.billingSchedule.findFirst({ where: { subscriptionId: sub.id }, include: { items: { include: { invoice: { select: { id: true } } } } }, orderBy: { id: 'asc' } });
    if (!schedule) {
      const project = await tx.project.findFirst({ where: { subscriptionId: sub.id }, select: { id: true }, orderBy: { id: 'desc' } });
      const client = await tx.client.findUniqueOrThrow({ where: { id: sub.clientId }, select: { name: true } });
      schedule = await tx.billingSchedule.create({ data: { title: `${client.name} — ${sub.package.name} (cycle ${sub.cycleNo})`, clientId: sub.clientId, projectId: project?.id ?? null, subscriptionId: sub.id, basis: '0' }, include: { items: { include: { invoice: { select: { id: true } } } } } });
    }
    const invoiced = schedule.items.filter((i) => i.invoice);
    for (const r of rows) if (r.id && invoiced.some((i) => i.id === r.id)) {
      const cur = invoiced.find((i) => i.id === r.id)!;
      if (r.amount !== String(cur.amount) && dec(r.amount) !== dec(cur.amount)) throw badRequest(`"${cur.label}" is already invoiced; its amount cannot change.`);
    }
    const keep = new Set(rows.filter((r) => r.id).map((r) => r.id!));
    for (const i of schedule.items) if (!i.invoice && !keep.has(i.id)) await tx.billingScheduleItem.delete({ where: { id: i.id } });
    for (const i of invoiced) if (!keep.has(i.id)) throw badRequest(`"${i.label}" is already invoiced and cannot be removed.`);
    let position = 0;
    for (const r of rows) {
      position++;
      const own = r.id ? schedule.items.find((i) => i.id === r.id) : null;
      if (r.id && !own) throw badRequest('A schedule line no longer exists. Reload and try again.');
      if (own) await tx.billingScheduleItem.update({ where: { id: own.id }, data: own.invoice ? { label: r.label, position } : { label: r.label, dueDate: dateOnly(r.dueDate), amount: r.amount, position } });
      else await tx.billingScheduleItem.create({ data: { scheduleId: schedule.id, label: r.label, dueDate: dateOnly(r.dueDate), amount: r.amount, position } });
    }
    const basis = rows.reduce((a, r) => a + dec(r.amount), 0);
    await tx.billingSchedule.update({ where: { id: schedule.id }, data: { basis: toDec(basis) } });
    await audit(tx, u.id, 'services.billing_schedule', 'subscription', sub.id, { scheduleId: schedule.id, rows }, req.ip);
    return tx.billingSchedule.findUnique({ where: { id: schedule.id }, include: { items: { orderBy: { position: 'asc' } } } });
  });
  res.json({ data: out });
}));

// ------------------------------------------------------------------ ad budget ledger
clientServicesRouter.post('/clients/:id/ad-budget', route(async (req, res) => {
  const u = currentUser(req);
  if (!canManageAds(u)) throw forbidden('You cannot update ad budgets.');
  const client = await visibleClient(u, intParam(req.params.id));
  const b = z.object({
    kind: z.enum(['topup', 'spend', 'refund', 'adjustment']), amount: money, charged: money.nullish(), platform: z.string().trim().max(30).nullish(), description: z.string().trim().max(255).nullish(), date: isoDate, subscriptionId: z.number().int().positive().nullish(),
  }).parse(req.body);
  if (dec(b.amount) <= 0) throw badRequest('Enter an amount above zero.');
  if (b.subscriptionId && !(await prisma.clientSubscription.count({ where: { id: b.subscriptionId, clientId: client.id } }))) throw badRequest('That service belongs to another client.');
  const e = await prisma.$transaction(async (tx) => {
    const row = await tx.adBudgetEntry.create({ data: { clientId: client.id, subscriptionId: b.subscriptionId ?? null, kind: b.kind, amount: b.amount, charged: b.kind === 'spend' ? b.charged || null : null, platform: b.platform || null, description: b.description || null, date: dateOnly(b.date), createdById: u.id } });
    const label = { topup: 'Ad budget added', spend: 'Ad spend recorded', refund: 'Ad budget refunded', adjustment: 'Ad budget adjusted' }[b.kind];
    await activity(tx, 'client', client.id, u.id, `${label}: LKR ${b.amount}${b.charged ? ` (charged LKR ${b.charged})` : ''}${b.platform ? ` · ${b.platform}` : ''}${b.description ? ` — ${b.description}` : ''}`, 'ad_budget');
    await audit(tx, u.id, 'ad_budget.entry', 'client', client.id, b, req.ip);
    return row;
  });
  res.status(201).json({ data: e });
}));
clientServicesRouter.delete('/ad-budget/:id', route(async (req, res) => {
  const u = currentUser(req);
  if (!canManageAds(u)) throw forbidden();
  const e = await prisma.adBudgetEntry.findUnique({ where: { id: intParam(req.params.id) } });
  if (!e) throw notFound();
  await visibleClient(u, e.clientId);
  await prisma.$transaction(async (tx) => {
    await tx.adBudgetEntry.delete({ where: { id: e.id } });
    await activity(tx, 'client', e.clientId, u.id, `Ad budget entry removed: ${e.kind} LKR ${String(e.amount)}`, 'ad_budget');
    await audit(tx, u.id, 'ad_budget.deleted', 'client', e.clientId, { entry: e }, req.ip);
  });
  res.json({ ok: true });
}));
