/** Project planning rules: progress, scheduling from templates, dependencies, finance. */
import { Minor, sum } from './money.js';
import { addDays, isoWeekday } from './time.js';

export interface ProgressTask { status: string; weight?: number; completionPct?: number; parentId?: number | null; milestoneId?: number | null; archived?: boolean }
export interface ProgressMilestone { id: number; weight: number; status: string }

const DONE = new Set(['Done', 'Completed', 'done', 'completed']);

/** Weighted average of task completion (top-level tasks only). */
export function taskProgress(tasks: ProgressTask[]): number {
  const list = tasks.filter((t) => !t.parentId && !t.archived);
  const total = sum(list.map((t) => t.weight ?? 1));
  if (!total) return 0;
  const done = list.reduce((a, t) => a + (t.weight ?? 1) * (DONE.has(t.status) ? 100 : Math.min(100, Math.max(0, t.completionPct ?? 0))), 0);
  return Math.round((done / total) * 100) / 100;
}

/**
 * Project progress: when milestones exist, each milestone contributes its weight
 * × the progress of its tasks (or 100% when completed); otherwise task progress.
 */
export function projectProgress(tasks: ProgressTask[], milestones: ProgressMilestone[]): number {
  if (!milestones.length) return taskProgress(tasks);
  const total = sum(milestones.map((m) => m.weight));
  if (!total) return taskProgress(tasks);
  let acc = 0;
  for (const m of milestones) {
    const p = ['Completed', 'Approved'].includes(m.status) ? 100 : taskProgress(tasks.filter((t) => t.milestoneId === m.id));
    acc += m.weight * p;
  }
  const unassigned = tasks.filter((t) => !t.milestoneId);
  const milestonePart = acc / total;
  // Tasks outside milestones count as one extra milestone with average weight.
  if (unassigned.filter((t) => !t.parentId).length) {
    const avg = total / milestones.length;
    return Math.round(((milestonePart * total + taskProgress(unassigned) * avg) / (total + avg)) * 100) / 100;
  }
  return Math.round(milestonePart * 100) / 100;
}

/** Adds working days (Mon–Fri by default) to a date. */
export function addWorkingDays(date: string, days: number, workdays = [1, 2, 3, 4, 5], holidays: Set<string> = new Set()): string {
  let d = date;
  const isWork = (x: string) => workdays.includes(isoWeekday(x)) && !holidays.has(x);
  while (!isWork(d)) d = addDays(d, 1);
  let left = days;
  while (left > 0) {
    d = addDays(d, 1);
    if (isWork(d)) left--;
  }
  return d;
}

export interface TemplateTask { position: number; title: string; phase?: string | null; offsetDays: number; durationDays: number; estimatedHours: string | number; weight: number; isMilestone: boolean; requiresApproval?: boolean; roleKey?: string | null; dependsOn?: number[] | null }
export interface PlannedTask { position: number; title: string; phase: string | null; startDate: string; dueDate: string; estimatedHours: number; weight: number; isMilestone: boolean; requiresApproval: boolean; roleKey: string | null; dependsOn: number[] }

/** Turns template tasks into dated tasks starting at projectStart (working days). */
export function planFromTemplate(tasks: TemplateTask[], projectStart: string, holidays?: Set<string>): PlannedTask[] {
  return [...tasks].sort((a, b) => a.position - b.position).map((t) => {
    const startDate = addWorkingDays(projectStart, t.offsetDays, undefined, holidays);
    const dueDate = addWorkingDays(startDate, Math.max(0, t.durationDays - 1), undefined, holidays);
    return {
      position: t.position, title: t.title, phase: t.phase ?? null, startDate, dueDate,
      estimatedHours: Number(t.estimatedHours), weight: t.weight, isMilestone: t.isMilestone,
      requiresApproval: !!t.requiresApproval, roleKey: t.roleKey ?? null, dependsOn: t.dependsOn ?? [],
    };
  });
}

/** Detects a cycle if `taskId` were to depend on `dependsOnId`. */
export function wouldCreateCycle(edges: { taskId: number; dependsOnId: number }[], taskId: number, dependsOnId: number): boolean {
  if (taskId === dependsOnId) return true;
  const adj = new Map<number, number[]>();
  for (const e of edges) adj.set(e.taskId, [...(adj.get(e.taskId) ?? []), e.dependsOnId]);
  // Is taskId reachable from dependsOnId by following "depends on"?
  const stack = [dependsOnId];
  const seen = new Set<number>();
  while (stack.length) {
    const n = stack.pop()!;
    if (n === taskId) return true;
    if (seen.has(n)) continue;
    seen.add(n);
    stack.push(...(adj.get(n) ?? []));
  }
  return false;
}

/** A task can start only when every prerequisite is done. */
export function blockedBy(prereqStatuses: string[]): boolean {
  return prereqStatuses.some((s) => !DONE.has(s));
}

export interface ProjectFinanceInput {
  contractValue: Minor; budget: Minor; estimatedExpenses: Minor;
  /** Non-labour expenses posted to the project (expenses flagged isLabour are excluded to avoid double counting payroll). */
  expenses: { amount: Minor; isLabour: boolean; kind: string }[];
  labourCost: Minor; // from approved time entries × effective-dated cost rates (management estimate, not a ledger posting)
  advertisingSpend: Minor;
  invoiced: Minor; received: Minor;
}
export interface ProjectFinance {
  contractValue: Minor; budget: Minor; estimatedExpenses: Minor; actualExpenses: Minor; contractorCosts: Minor; labourCost: Minor; advertisingSpend: Minor;
  invoiced: Minor; received: Minor; outstanding: Minor; estimatedProfit: Minor; recordedProfit: Minor; budgetVariance: Minor; totalCost: Minor;
}
export function projectFinance(i: ProjectFinanceInput): ProjectFinance {
  const nonLabour = i.expenses.filter((e) => !e.isLabour);
  const contractorCosts = sum(nonLabour.filter((e) => e.kind === 'contractor').map((e) => e.amount));
  const actualExpenses = sum(nonLabour.filter((e) => e.kind !== 'contractor' && e.kind !== 'advertising').map((e) => e.amount));
  const totalCost = actualExpenses + contractorCosts + i.labourCost + i.advertisingSpend;
  return {
    contractValue: i.contractValue, budget: i.budget, estimatedExpenses: i.estimatedExpenses, actualExpenses, contractorCosts,
    labourCost: i.labourCost, advertisingSpend: i.advertisingSpend, invoiced: i.invoiced, received: i.received,
    outstanding: i.invoiced - i.received,
    estimatedProfit: i.contractValue - i.estimatedExpenses,
    recordedProfit: i.received - totalCost,
    budgetVariance: i.budget - totalCost,
    totalCost,
  };
}

export function riskScore(severity: number, probability: number): { score: number; level: 'low' | 'medium' | 'high' | 'critical' } {
  const score = Math.max(1, Math.min(5, severity)) * Math.max(1, Math.min(5, probability));
  return { score, level: score >= 16 ? 'critical' : score >= 9 ? 'high' : score >= 4 ? 'medium' : 'low' };
}

/** Default project templates seeded from the specification. */
export const DEFAULT_TEMPLATES: { name: string; projectType: string; category: string; tasks: string[]; milestones: string[] }[] = [
  {
    name: 'Website development', projectType: 'website', category: 'Website development',
    tasks: ['Client onboarding', 'Requirement gathering', 'Competitor research', 'Sitemap', 'Wireframes', 'UI/UX design', 'Client design approval', 'Frontend development', 'Backend development', 'Content integration', 'SEO configuration', 'Testing', 'Deployment', 'Client training', 'Final handover', 'Maintenance'],
    milestones: ['Client design approval', 'Deployment', 'Final handover'],
  },
  {
    name: 'Software development', projectType: 'software', category: 'Software development',
    tasks: ['Requirement analysis', 'Scope confirmation', 'System architecture', 'Database design', 'UI/UX design', 'Sprint planning', 'Frontend development', 'Backend development', 'API development', 'Integration', 'Security testing', 'User acceptance testing', 'Deployment', 'Documentation', 'Training', 'Maintenance'],
    milestones: ['Scope confirmation', 'User acceptance testing', 'Deployment'],
  },
  {
    name: 'Social media marketing', projectType: 'social_media', category: 'Social media marketing',
    tasks: ['Client onboarding', 'Brand research', 'Competitor research', 'Marketing strategy', 'Monthly content plan', 'Content production', 'Internal approval', 'Client approval', 'Publishing', 'Advertising', 'Performance monitoring', 'Monthly reporting', "Next month's planning"],
    milestones: ['Monthly content plan', 'Client approval', 'Monthly reporting'],
  },
];
