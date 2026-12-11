/**
 * Service cycles: when a package is assigned to (or renewed for) a client, the
 * cycle's project can be filled with a dated plan — weekly deliverables and the
 * production steps behind them, reporting, payment and renewal reminders.
 * Pure functions; the backend turns the plan into ordinary (editable) tasks.
 */
import { addDays } from './time.js';

export const BILLING_CYCLES = ['one-time', 'weekly', 'monthly', 'quarterly', 'yearly'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const CYCLE_TASK_KINDS = [
  { key: 'weekly', label: 'Weekly deliverables (milestones)' },
  { key: 'research', label: 'Content research tasks' },
  { key: 'creation', label: 'Content creation tasks' },
  { key: 'design', label: 'Design and video production tasks' },
  { key: 'review', label: 'Internal review tasks' },
  { key: 'approval', label: 'Client approval tasks' },
  { key: 'publishing', label: 'Publishing schedules' },
  { key: 'reporting', label: 'Performance reporting tasks' },
  { key: 'payment', label: 'Payment reminders' },
  { key: 'renewal', label: 'Renewal reminders' },
] as const;
export type CycleTaskKind = (typeof CYCLE_TASK_KINDS)[number]['key'];
export const CYCLE_TASK_KEYS = CYCLE_TASK_KINDS.map((k) => k.key) as CycleTaskKind[];

/** Most weeks generated for one cycle (a yearly cycle is planned a quarter at a time). */
export const MAX_CYCLE_WEEKS = 26;

/** Date the next cycle starts (and this one ends), or null for one-time services. */
export function cycleEnd(start: string, cycle: string): string | null {
  const d = new Date(`${start}T00:00:00Z`);
  if (cycle === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else if (cycle === 'monthly') d.setUTCMonth(d.getUTCMonth() + 1);
  else if (cycle === 'quarterly') d.setUTCMonth(d.getUTCMonth() + 3);
  else if (cycle === 'yearly') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else return null;
  return d.toISOString().slice(0, 10);
}

/** Weeks of work in a cycle (one-time services use the given duration, default 4 weeks). */
export function cycleWeeks(start: string, cycle: string, oneTimeWeeks = 4): number {
  const end = cycleEnd(start, cycle);
  if (!end) return Math.min(MAX_CYCLE_WEEKS, Math.max(1, oneTimeWeeks));
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400_000);
  return Math.min(MAX_CYCLE_WEEKS, Math.max(1, Math.ceil(days / 7)));
}

export interface CyclePlanItem {
  kind: CycleTaskKind;
  title: string;
  phase: string;
  startDate: string;
  dueDate: string;
  /** 1-based week the item belongs to; null for cycle-level items. */
  week: number | null;
  isMilestone: boolean;
  requiresApproval: boolean;
  priority: 'LOW' | 'NORMAL' | 'HIGH';
}

export interface CyclePlanInput {
  start: string;
  billingCycle: string;
  kinds: CycleTaskKind[];
  /** Overrides the number of weeks (one-time services, or a shorter plan). */
  weeks?: number;
  packageName?: string;
  /** Instalments due in this cycle: a payment reminder is created 3 days before each. */
  instalments?: { label: string; dueDate: string }[];
}

/** Weekly production steps: day offsets inside the week (Mon = day 0 when the cycle starts on a Monday). */
const WEEKLY_STEPS: { kind: CycleTaskKind; title: string; from: number; to: number; approval?: boolean }[] = [
  { kind: 'research', title: 'Content research', from: 0, to: 1 },
  { kind: 'creation', title: 'Content creation (copy & captions)', from: 1, to: 2 },
  { kind: 'design', title: 'Design and video production', from: 2, to: 3 },
  { kind: 'review', title: 'Internal review', from: 4, to: 4 },
  { kind: 'approval', title: 'Client approval', from: 4, to: 5, approval: true },
  { kind: 'publishing', title: 'Publishing schedule', from: 6, to: 6 },
];

/** Builds the dated task plan for one service cycle. */
export function planServiceCycle(input: CyclePlanInput): CyclePlanItem[] {
  const kinds = new Set(input.kinds);
  const weeks = input.weeks ? Math.min(MAX_CYCLE_WEEKS, Math.max(1, Math.round(input.weeks))) : cycleWeeks(input.start, input.billingCycle);
  const end = addDays(input.start, weeks * 7 - 1);
  const out: CyclePlanItem[] = [];
  for (let w = 0; w < weeks; w++) {
    const ws = addDays(input.start, w * 7);
    const label = `Week ${w + 1}`;
    if (kinds.has('weekly')) out.push({ kind: 'weekly', title: `${label} deliverables`, phase: label, startDate: ws, dueDate: addDays(ws, 6), week: w + 1, isMilestone: true, requiresApproval: false, priority: 'NORMAL' });
    for (const s of WEEKLY_STEPS) {
      if (!kinds.has(s.kind)) continue;
      out.push({ kind: s.kind, title: `${label} · ${s.title}`, phase: label, startDate: addDays(ws, s.from), dueDate: addDays(ws, s.to), week: w + 1, isMilestone: false, requiresApproval: !!s.approval, priority: 'NORMAL' });
    }
    // Performance report every 4 weeks, plus one at the end of the cycle.
    if (kinds.has('reporting') && ((w + 1) % 4 === 0 || w === weeks - 1)) {
      const final = w === weeks - 1;
      out.push({ kind: 'reporting', title: final ? 'Cycle performance report' : `Performance report (weeks ${w - 2}–${w + 1})`, phase: 'Reporting', startDate: addDays(ws, 5), dueDate: addDays(ws, 6), week: final ? null : w + 1, isMilestone: false, requiresApproval: false, priority: 'NORMAL' });
    }
  }
  if (kinds.has('payment')) {
    const due = input.instalments?.length ? input.instalments : [{ label: 'Service fee', dueDate: input.start }];
    for (const i of due) {
      const remind = addDays(i.dueDate, -3) < input.start ? input.start : addDays(i.dueDate, -3);
      out.push({ kind: 'payment', title: `Payment reminder: ${i.label}`, phase: 'Billing', startDate: remind, dueDate: i.dueDate < remind ? remind : i.dueDate, week: null, isMilestone: false, requiresApproval: false, priority: 'HIGH' });
    }
  }
  if (kinds.has('renewal') && input.billingCycle !== 'one-time') {
    const renewOn = cycleEnd(input.start, input.billingCycle) ?? addDays(end, 1);
    const remind = addDays(renewOn, -7) < input.start ? input.start : addDays(renewOn, -7);
    out.push({ kind: 'renewal', title: `Renewal reminder${input.packageName ? `: ${input.packageName}` : ''}`, phase: 'Billing', startDate: remind, dueDate: addDays(renewOn, -1) < remind ? remind : addDays(renewOn, -1), week: null, isMilestone: false, requiresApproval: false, priority: 'HIGH' });
  }
  return out;
}

/** A cycle's project waits ("Pending") until the agreement is accepted and payment confirmed, where required. */
export function cycleReady(s: { requiresAgreement: boolean; agreementAcceptedAt: Date | string | null; requiresPayment: boolean; paymentConfirmedAt: Date | string | null }): boolean {
  return (!s.requiresAgreement || !!s.agreementAcceptedAt) && (!s.requiresPayment || !!s.paymentConfirmedAt);
}

/** Ad budget ledger totals (amounts in minor units or any consistent unit). */
export function adBudgetTotals(entries: { kind: string; amount: number; charged?: number | null }[]) {
  let funded = 0, spent = 0, charged = 0;
  for (const e of entries) {
    if (e.kind === 'topup') funded += e.amount;
    else if (e.kind === 'refund') funded -= e.amount;
    else if (e.kind === 'spend') { spent += e.amount; charged += e.charged ?? 0; }
    else if (e.kind === 'adjustment') funded += e.amount;
  }
  return { funded, spent, charged, balance: funded - spent };
}
