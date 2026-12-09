/**
 * Dashboards. Every figure is computed from database records at request time
 * and filtered by the viewer's permissions; nothing is hard-coded.
 */
import { Router } from 'express';
import { z } from 'zod';
import { outstanding, weightedPipeline, addDays, localDate } from '@dulan/domain';
import { prisma, route, dec, toDec, dateOnly, ymd, forbidden } from '../../lib/core.js';
import { currentUser, can, staffOnly } from '../../middleware/auth.js';
import { resourceDef, scopeWhere } from '../resources/router.js';
import { roleDashboardRouter } from './roles.js';

export const dashboardRouter = Router();
dashboardRouter.use(['/dashboard', '/search'], staffOnly);
dashboardRouter.use(roleDashboardRouter);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const TZ = 'Asia/Colombo';

dashboardRouter.get('/dashboard/company', route(async (req, res) => {
  const u = currentUser(req);
  // Company-wide figures need the dashboard permission (research executives do not have it).
  if (!can(u, 'dashboard.view')) throw forbidden('The company dashboard is not part of your role.');
  const todayStr = localDate(new Date(), TZ);
  const q = z.object({ from: isoDate.default(`${todayStr.slice(0, 7)}-01`), to: isoDate.default(todayStr), departmentId: z.coerce.number().int().optional(), clientId: z.coerce.number().int().optional(), projectId: z.coerce.number().int().optional(), userId: z.coerce.number().int().optional() }).parse(req.query);
  const from = new Date(`${q.from}T00:00:00+05:30`), to = new Date(`${addDays(q.to, 1)}T00:00:00+05:30`);
  const projectScope = can(u, 'projects.view') ? scopeWhere(resourceDef('projects'), u) : { id: -1 };
  const projectWhere = { AND: [projectScope, { archived: false, clientId: q.clientId, departmentId: q.departmentId, id: q.projectId }] };
  const today = dateOnly(todayStr);

  const [activeClients, projectsByStatus, overdueProjects, pendingApprovals, upcomingTasks, meetings, activities, notifications] = await Promise.all([
    can(u, 'clients.view') ? prisma.client.count({ where: { AND: [scopeWhere(resourceDef('clients'), u), { archived: false, status: 'Active' }] } }) : null,
    prisma.project.groupBy({ by: ['status'], where: projectWhere, _count: true }),
    prisma.project.count({ where: { AND: [projectWhere, { dueDate: { lt: today }, status: { notIn: ['Completed', 'Closed', 'Cancelled'] } }] } }),
    prisma.approvalStep.count({ where: { decision: 'PENDING', request: { status: 'PENDING' }, OR: [{ assigneeId: u.id }, { assigneeId: null, roleKey: u.roleKey }] } }),
    prisma.task.findMany({ where: { AND: [can(u, 'projects.view') ? scopeWhere(resourceDef('tasks'), u) : { id: -1 }, { archived: false, status: { not: 'Done' }, dueDate: { gte: today, lte: dateOnly(addDays(todayStr, 14)) }, projectId: q.projectId }] }, select: { id: true, title: true, dueDate: true, priority: true, project: { select: { id: true, name: true } } }, orderBy: { dueDate: 'asc' }, take: 10 }),
    prisma.meeting.findMany({ where: { startAt: { gte: new Date() }, OR: [{ organizerId: u.id }, { attendees: { some: { userId: u.id } } }, ...(can(u, 'clients.view') ? [{ clientId: q.clientId ?? undefined }] : [])] }, orderBy: { startAt: 'asc' }, take: 8, select: { id: true, title: true, startAt: true, client: { select: { name: true } } } }),
    can(u, 'admin.audit') || u.isAdmin ? prisma.auditLog.findMany({ where: { createdAt: { gte: from, lt: to }, action: { notIn: ['auth.login', 'auth.login_failed'] } }, orderBy: { createdAt: 'desc' }, take: 15, include: { user: { select: { name: true } } } }) : [],
    prisma.notification.findMany({ where: { userId: u.id, readAt: null }, orderBy: { createdAt: 'desc' }, take: 8 }),
  ]);
  const count = (s: string[]) => projectsByStatus.filter((p) => s.includes(p.status)).reduce((a, p) => a + p._count, 0);

  // Social
  const social = can(u, 'social.view') ? await (async () => {
    const cw = scopeWhere(resourceDef('content-items'), u);
    const [campaigns, scheduled, awaiting, failed] = await Promise.all([
      prisma.campaign.count({ where: { status: 'Active', clientId: q.clientId } }),
      prisma.contentItem.count({ where: { AND: [cw, { statusKey: 'scheduled', clientId: q.clientId }] } }),
      prisma.contentItem.count({ where: { AND: [cw, { statusKey: { in: ['internal_review', 'client_review'] }, clientId: q.clientId }] } }),
      prisma.publishJob.count({ where: { status: 'FAILED' } }),
    ]);
    return { activeCampaigns: campaigns, scheduledContent: scheduled, awaitingApproval: awaiting, failedPublishing: failed };
  })() : null;

  // Sales
  const sales = can(u, 'sales.pipeline.view') ? await (async () => {
    const leads = await prisma.lead.findMany({ where: { AND: [scopeWhere(resourceDef('leads'), u), { archived: false, stage: { isWon: false, isLost: false } }] }, select: { budget: true, winProbability: true, stage: { select: { probability: true } } } });
    return { openLeads: leads.length, pipelineValue: toDec(leads.reduce((a, l) => a + dec(l.budget), 0)), weightedValue: toDec(weightedPipeline(leads.map((l) => ({ value: dec(l.budget), probability: l.winProbability ?? l.stage.probability })))) };
  })() : null;

  // Finance (only with permission)
  const finance = can(u, 'dashboard.finance') || can(u, 'finance.view') ? await (async () => {
    const lines = await prisma.journalLine.findMany({ where: { journal: { entryDate: { gte: dateOnly(q.from), lte: dateOnly(q.to) } }, account: { type: { in: ['INCOME', 'EXPENSE'] } }, ...(q.clientId ? { clientId: q.clientId } : {}), ...(q.projectId ? { projectId: q.projectId } : {}) }, select: { debit: true, credit: true, account: { select: { type: true } } } });
    const revenue = lines.filter((l) => l.account.type === 'INCOME').reduce((a, l) => a + dec(l.credit) - dec(l.debit), 0);
    const expenses = lines.filter((l) => l.account.type === 'EXPENSE').reduce((a, l) => a + dec(l.debit) - dec(l.credit), 0);
    const open = await prisma.invoice.findMany({ where: { status: { in: ['ISSUED', 'PARTIAL'] }, clientId: q.clientId, projectId: q.projectId }, include: { receipts: true } });
    const out = open.reduce((a, i) => a + outstanding(dec(i.total), i.receipts.map((r) => ({ amount: dec(r.amount), voided: !!r.voidJournalId }))), 0);
    const trend = await prisma.journalLine.findMany({ where: { journal: { entryDate: { gte: dateOnly(addDays(q.to, -365)), lte: dateOnly(q.to) } }, account: { type: { in: ['INCOME', 'EXPENSE'] } } }, select: { debit: true, credit: true, account: { select: { type: true } }, journal: { select: { entryDate: true } } } });
    const months = new Map<string, { revenue: number; expenses: number }>();
    for (const l of trend) {
      const m = ymd(l.journal.entryDate)!.slice(0, 7);
      const r = months.get(m) ?? { revenue: 0, expenses: 0 };
      if (l.account.type === 'INCOME') r.revenue += dec(l.credit) - dec(l.debit); else r.expenses += dec(l.debit) - dec(l.credit);
      months.set(m, r);
    }
    return { revenue: toDec(revenue), expenses: toDec(expenses), estimatedProfit: toDec(revenue - expenses), outstanding: toDec(out), overdueInvoices: open.filter((i) => ymd(i.dueDate)! < todayStr).length, trend: [...months].sort().map(([month, v]) => ({ month, revenue: toDec(v.revenue), expenses: toDec(v.expenses) })) };
  })() : null;

  // Time & utilisation (team permission)
  const time = can(u, 'time.view_team') ? await (async () => {
    const entries = await prisma.timeEntry.groupBy({ by: ['departmentId'], where: { status: 'STOPPED', startedAt: { gte: from, lt: to }, userId: q.userId, departmentId: q.departmentId }, _sum: { durationMinutes: true } });
    const billable = await prisma.timeEntry.aggregate({ where: { status: 'STOPPED', billable: true, startedAt: { gte: from, lt: to }, userId: q.userId, departmentId: q.departmentId }, _sum: { durationMinutes: true } });
    const depts = await prisma.department.findMany({ select: { id: true, name: true } });
    const total = entries.reduce((a, e) => a + (e._sum.durationMinutes ?? 0), 0);
    return { hours: Math.round((total / 60) * 10) / 10, billableHours: Math.round(((billable._sum.durationMinutes ?? 0) / 60) * 10) / 10, byDepartment: entries.map((e) => ({ department: depts.find((d) => d.id === e.departmentId)?.name ?? 'Unassigned', hours: Math.round(((e._sum.durationMinutes ?? 0) / 60) * 10) / 10 })) };
  })() : null;

  // Department performance: tasks completed vs overdue, per department.
  const departmentPerformance = can(u, 'reports.view') ? await (async () => {
    const depts = await prisma.department.findMany({ where: { active: true, id: q.departmentId }, select: { id: true, name: true } });
    return Promise.all(depts.map(async (d) => ({
      department: d.name,
      completed: await prisma.task.count({ where: { project: { departmentId: d.id }, completedAt: { gte: from, lt: to } } }),
      overdue: await prisma.task.count({ where: { project: { departmentId: d.id }, archived: false, status: { not: 'Done' }, dueDate: { lt: today } } }),
      activeProjects: await prisma.project.count({ where: { departmentId: d.id, archived: false, status: { in: ['Planning', 'In progress'] } } }),
    })));
  })() : null;

  const progress = await prisma.project.findMany({ where: { AND: [projectWhere, { status: { in: ['Planning', 'In progress', 'On hold'] } }] }, select: { id: true, name: true, progress: true, dueDate: true, status: true }, orderBy: { dueDate: 'asc' }, take: 8 });
  res.json({
    data: {
      period: { from: q.from, to: q.to },
      kpis: { activeClients, activeProjects: count(['Planning', 'In progress', 'On hold']), completedProjects: count(['Completed', 'Closed']), overdueProjects, pendingApprovals },
      finance, sales, social, time, departmentPerformance, projectProgress: progress, upcomingDeadlines: upcomingTasks, upcomingMeetings: meetings, recentActivity: activities, notifications,
    },
  });
}));

/** Personal workspace: today's work for the signed-in employee. */
dashboardRouter.get('/dashboard/me', route(async (req, res) => {
  const u = currentUser(req);
  const todayStr = localDate(new Date(), TZ);
  const today = dateOnly(todayStr);
  const weekEnd = dateOnly(addDays(todayStr, 7));
  const [todayTasks, upcoming, overdue, timer, attendance, approvals, weekMinutes, doneRecently, schedule, content] = await Promise.all([
    prisma.task.findMany({ where: { archived: false, status: { not: 'Done' }, assignees: { some: { userId: u.id } }, OR: [{ dueDate: today }, { startDate: { lte: today }, dueDate: { gte: today } }] }, include: { project: { select: { id: true, name: true } } }, orderBy: { priority: 'desc' } }),
    prisma.task.findMany({ where: { archived: false, status: { not: 'Done' }, assignees: { some: { userId: u.id } }, dueDate: { gt: today, lte: weekEnd } }, include: { project: { select: { id: true, name: true } } }, orderBy: { dueDate: 'asc' } }),
    prisma.task.findMany({ where: { archived: false, status: { not: 'Done' }, assignees: { some: { userId: u.id } }, dueDate: { lt: today } }, include: { project: { select: { id: true, name: true } } }, orderBy: { dueDate: 'asc' } }),
    prisma.timeEntry.findFirst({ where: { userId: u.id, status: { in: ['RUNNING', 'PAUSED'] } }, include: { task: { select: { title: true } } } }),
    prisma.attendanceRecord.findFirst({ where: { userId: u.id, OR: [{ clockOutAt: null }, { workDate: today }] }, include: { breaks: true }, orderBy: { clockInAt: 'desc' } }),
    prisma.approvalStep.count({ where: { decision: 'PENDING', request: { status: 'PENDING' }, OR: [{ assigneeId: u.id }, { assigneeId: null, roleKey: u.roleKey }] } }),
    prisma.timeEntry.aggregate({ where: { userId: u.id, status: 'STOPPED', startedAt: { gte: new Date(`${addDays(todayStr, -6)}T00:00:00+05:30`) } }, _sum: { durationMinutes: true } }),
    prisma.task.count({ where: { assignees: { some: { userId: u.id } }, completedAt: { gte: new Date(Date.now() - 30 * 86400_000) } } }),
    u.employeeId ? prisma.workSchedule.findFirst({ where: { employeeId: u.employeeId }, orderBy: { effectiveFrom: 'desc' } }) : null,
    prisma.contentItem.findMany({ where: { archived: false, assignees: { some: { userId: u.id } }, statusKey: { notIn: ['published', 'monitoring', 'completed'] } }, select: { id: true, title: true, statusKey: true, internalDeadline: true, client: { select: { name: true } } }, orderBy: { internalDeadline: 'asc' }, take: 20 }),
  ]);
  res.json({ data: { today: todayStr, todayTasks, upcoming, overdue, timer, attendance, pendingApprovals: approvals, last7DaysHours: Math.round(((weekMinutes._sum.durationMinutes ?? 0) / 60) * 10) / 10, completedLast30Days: doneRecently, schedule, content } });
}));

dashboardRouter.put('/dashboard/widgets', route(async (req, res) => {
  const u = currentUser(req);
  const items = z.array(z.object({ widgetKey: z.string().max(60), position: z.number().int().min(0).max(100), size: z.enum(['sm', 'md', 'lg']).default('md'), hidden: z.boolean().default(false) })).max(40).parse(req.body.widgets);
  await prisma.$transaction(async (tx) => {
    await tx.dashboardWidget.deleteMany({ where: { userId: u.id } });
    if (items.length) await tx.dashboardWidget.createMany({ data: items.map((i) => ({ ...i, userId: u.id })) });
  });
  res.json({ ok: true });
}));
dashboardRouter.get('/dashboard/widgets', route(async (req, res) => {
  const u = currentUser(req);
  res.json({ data: await prisma.dashboardWidget.findMany({ where: { userId: u.id }, orderBy: { position: 'asc' } }) });
}));

/** Global search across the records the user may see. */
dashboardRouter.get('/search', route(async (req, res) => {
  const u = currentUser(req);
  const q = z.string().trim().min(2).max(80).parse(req.query.q);
  const sources: [string, string, string, string][] = [['clients', 'name', 'client', '/clients/'], ['leads', 'name', 'lead', '/sales/leads/'], ['projects', 'name', 'project', '/projects/'], ['tasks', 'title', 'task', '/tasks/'], ['content-items', 'title', 'content', '/social/content/'], ['employees', 'name', 'employee', '/r/employees/'], ['invoices', 'number', 'invoice', '/finance/invoices/']];
  const out: { type: string; id: number; label: string; link: string }[] = [];
  for (const [key, field, type, link] of sources) {
    const def = resourceDef(key);
    if (!can(u, def.permissions.view)) continue;
    const rows = await (prisma as unknown as Record<string, any>)[def.model].findMany({ where: { AND: [scopeWhere(def, u), { OR: def.search.map((f) => ({ [f]: { contains: q } })) }] }, select: { id: true, [field]: true }, take: 5 });
    for (const r of rows) out.push({ type, id: r.id, label: String(r[field]), link: `${link}${r.id}` });
  }
  res.json({ data: out });
}));
