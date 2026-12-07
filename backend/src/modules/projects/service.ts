/** Project domain services shared by several modules (sales conversion, packages, social). */
import { planFromTemplate, projectProgress, REFERENCE_PREFIXES, contentTypeId } from '@dulan/domain';
import { Tx, dateOnly, ymd, badRequest } from '../../lib/core.js';
import { nextNumber, activity, notify } from '../../lib/services.js';

export interface CreateProjectInput {
  name: string;
  projectType: string;
  clientId?: number | null;
  managerId?: number | null;
  departmentId?: number | null;
  packageId?: number | null;
  subscriptionId?: number | null;
  proposalId?: number | null;
  templateId?: number | null;
  description?: string | null;
  objectives?: string | null;
  scope?: string | null;
  acceptanceCriteria?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  contractValue?: string;
  budget?: string;
  estimatedHours?: string;
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  memberIds?: number[];
}

/** Creates a project and, when a template is given, its dated tasks and milestones. */
export async function createProject(tx: Tx, input: CreateProjectInput, actorId: number) {
  const referenceNo = await nextNumber(tx, 'project', REFERENCE_PREFIXES.project);
  const start = input.startDate ?? new Date().toISOString().slice(0, 10);
  const project = await tx.project.create({
    data: {
      referenceNo, name: input.name, projectType: input.projectType, clientId: input.clientId ?? null, managerId: input.managerId ?? actorId, departmentId: input.departmentId ?? null,
      packageId: input.packageId ?? null, subscriptionId: input.subscriptionId ?? null, proposalId: input.proposalId ?? null, templateId: input.templateId ?? null,
      description: input.description, objectives: input.objectives, scope: input.scope, acceptanceCriteria: input.acceptanceCriteria,
      startDate: dateOnly(start), dueDate: input.dueDate ? dateOnly(input.dueDate) : null, contractValue: input.contractValue ?? '0', budget: input.budget ?? '0',
      estimatedHours: input.estimatedHours ?? '0', priority: input.priority ?? 'NORMAL', status: 'Planning',
    },
  });
  const members = new Set([...(input.memberIds ?? []), project.managerId!].filter(Boolean));
  for (const userId of members) await tx.projectMember.create({ data: { projectId: project.id, userId, role: userId === project.managerId ? 'manager' : 'member' } });
  if (input.templateId) await applyTemplate(tx, project.id, input.templateId, start, actorId);
  await activity(tx, 'project', project.id, actorId, `Project ${referenceNo} created`);
  await notify({ userIds: [...members].filter((m) => m !== actorId), type: 'project.assigned', title: `Added to project ${project.name}`, body: referenceNo, entityType: 'project', entityId: project.id, link: `/projects/${project.id}` }, tx);
  return project;
}

export async function applyTemplate(tx: Tx, projectId: number, templateId: number, start: string, actorId: number) {
  const tpl = await tx.projectTemplate.findUnique({ where: { id: templateId }, include: { tasks: true } });
  if (!tpl) throw badRequest('Template not found.');
  const plan = planFromTemplate(tpl.tasks.map((t) => ({ ...t, estimatedHours: String(t.estimatedHours), dependsOn: (t.dependsOn as number[] | null) ?? [] })), start);
  const byPosition = new Map<number, number>();
  let milestone: { id: number } | null = null;
  let position = 0;
  for (const p of plan) {
    if (p.isMilestone) {
      milestone = await tx.milestone.create({ data: { projectId, name: p.title, dueDate: dateOnly(p.dueDate), requiresApproval: p.requiresApproval, weight: Math.max(1, p.weight), position: position++ } });
    }
    const ref = await nextNumber(tx, 'task', REFERENCE_PREFIXES.task);
    const task = await tx.task.create({
      data: {
        referenceNo: ref, projectId, milestoneId: milestone?.id ?? null, title: p.title, status: 'To do', boardColumn: p.phase, startDate: dateOnly(p.startDate), dueDate: dateOnly(p.dueDate),
        estimatedHours: String(p.estimatedHours), weight: p.weight, requiresApproval: p.requiresApproval, position: p.position, createdById: actorId, tags: p.roleKey ? [p.roleKey] : [],
      },
    });
    byPosition.set(p.position, task.id);
  }
  for (const p of plan) for (const dep of p.dependsOn) {
    const a = byPosition.get(p.position), b = byPosition.get(dep);
    if (a && b) await tx.taskDependency.create({ data: { taskId: a, dependsOnId: b } });
  }
  const last = plan.at(-1);
  if (last) await tx.project.update({ where: { id: projectId }, data: { dueDate: dateOnly(last.dueDate), estimatedHours: String(plan.reduce((a, t) => a + t.estimatedHours, 0)) } });
}

/** Recomputes weighted progress and actual task minutes; called after task/milestone changes. */
export async function recalcProject(tx: Tx, projectId: number) {
  const [tasks, milestones] = await Promise.all([
    tx.task.findMany({ where: { projectId, archived: false }, select: { status: true, weight: true, completionPct: true, parentId: true, milestoneId: true } }),
    tx.milestone.findMany({ where: { projectId }, select: { id: true, weight: true, status: true } }),
  ]);
  const progress = projectProgress(tasks, milestones);
  await tx.project.update({ where: { id: projectId }, data: { progress: progress.toFixed(2) } });
  return progress;
}

export async function recalcTaskTime(tx: Tx, taskId: number) {
  const agg = await tx.timeEntry.aggregate({ where: { taskId, status: 'STOPPED' }, _sum: { durationMinutes: true } });
  await tx.task.update({ where: { id: taskId }, data: { actualMinutes: agg._sum.durationMinutes ?? 0 } });
}

/** Generates monthly social content items + production tasks for a plan from its deliverables. */
export async function generateContentFromPlan(tx: Tx, planId: number, actorId: number, items: { title: string; contentTypeKey: string; suggestedDate: string }[]) {
  const plan = await tx.marketingPlan.findUniqueOrThrow({ where: { id: planId }, include: { client: true } });
  const created: number[] = [];
  for (const it of items) {
    const ci = await tx.contentItem.create({
      data: {
        clientId: plan.clientId, planId, projectId: plan.projectId, contentTypeId: contentTypeId(it.contentTypeKey), title: it.title.slice(0, 190), platforms: ['facebook', 'instagram'],
        publishAt: new Date(`${it.suggestedDate}T10:00:00+05:30`), internalDeadline: new Date(`${ymd(new Date(new Date(`${it.suggestedDate}T00:00:00Z`).getTime() - 3 * 86400_000))}T17:00:00+05:30`),
        statusKey: 'requested', createdById: actorId,
      },
    });
    await tx.contentVersion.create({ data: { contentItemId: ci.id, version: 1, note: 'Created from monthly plan', source: 'plan', createdById: actorId } });
    created.push(ci.id);
  }
  return created;
}
