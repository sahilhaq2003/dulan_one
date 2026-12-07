/**
 * Time tracking rules. Timers are sequences of server-timestamped segments so
 * pause/resume survives browser refreshes and disconnections; duration is
 * always derived from timestamps, never from a client-side counter.
 */
import { Minor, roundHalfAway, toMinor } from './money.js';

export class TimeError extends Error {}

export interface Segment { startedAt: Date; endedAt: Date | null }
export type TimerStatus = 'RUNNING' | 'PAUSED' | 'STOPPED';
export type TimerAction = 'pause' | 'resume' | 'stop';

export function segmentSeconds(segments: Segment[], now: Date = new Date()): number {
  let total = 0;
  for (const s of segments) {
    const end = s.endedAt ?? now;
    const d = (end.getTime() - s.startedAt.getTime()) / 1000;
    if (d < 0) throw new TimeError('A time segment ends before it starts.');
    total += d;
  }
  return Math.floor(total);
}

export const secondsToMinutes = (s: number): number => Math.round(s / 60);

/** Validates a timer state change and returns the new status. */
export function timerTransition(status: TimerStatus, action: TimerAction): TimerStatus {
  const allowed: Record<TimerStatus, TimerAction[]> = { RUNNING: ['pause', 'stop'], PAUSED: ['resume', 'stop'], STOPPED: [] };
  if (!allowed[status].includes(action)) throw new TimeError(`Cannot ${action} a ${status.toLowerCase()} timer.`);
  return action === 'pause' ? 'PAUSED' : action === 'resume' ? 'RUNNING' : 'STOPPED';
}

export interface Interval { id?: number; start: Date; end: Date | null }

/** Returns entries that overlap [start, end). Open-ended intervals extend to `now`. */
export function findOverlaps(candidate: Interval, existing: Interval[], now: Date = new Date()): Interval[] {
  const cs = candidate.start.getTime();
  const ce = (candidate.end ?? now).getTime();
  if (ce <= cs) throw new TimeError('End time must be after start time.');
  return existing.filter((e) => e.id !== candidate.id && e.start.getTime() < ce && (e.end ?? now).getTime() > cs);
}

/** Validates a manual entry. */
export function validateManualEntry(start: Date, end: Date, now: Date = new Date(), maxHours = 16): number {
  if (!(start instanceof Date) || isNaN(start.getTime()) || isNaN(end.getTime())) throw new TimeError('Enter valid start and end times.');
  if (end <= start) throw new TimeError('End time must be after start time.');
  if (end.getTime() > now.getTime() + 60_000) throw new TimeError('Time cannot be recorded in the future.');
  const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
  if (minutes > maxHours * 60) throw new TimeError(`A single entry cannot exceed ${maxHours} hours.`);
  return minutes;
}

/** Calendar date (YYYY-MM-DD) of an instant in a timezone. */
export function localDate(instant: Date, timeZone = 'Asia/Colombo'): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ISO weekday 1=Mon..7=Sun for a YYYY-MM-DD date. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export type PeriodType = 'daily' | 'weekly' | 'monthly';
export function periodRange(date: string, type: PeriodType): { start: string; end: string } {
  if (type === 'daily') return { start: date, end: date };
  if (type === 'weekly') {
    const start = addDays(date, 1 - isoWeekday(date));
    return { start, end: addDays(start, 6) };
  }
  const [y, m] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${date.slice(0, 7)}-01`, end: `${date.slice(0, 7)}-${String(last).padStart(2, '0')}` };
}

export interface EntryLike { startedAt: Date; durationMinutes: number; billable: boolean; userId?: number }
export interface TimeSummary { total: number; billable: number; nonBillable: number; overtime: number; byDay: Record<string, number> }

/** Overtime = minutes beyond the scheduled daily minutes on each local day. */
export function summarize(entries: EntryLike[], dailyStandardMinutes = 480, timeZone = 'Asia/Colombo'): TimeSummary {
  const byDay: Record<string, number> = {};
  let billable = 0;
  let total = 0;
  for (const e of entries) {
    const day = localDate(e.startedAt, timeZone);
    byDay[day] = (byDay[day] ?? 0) + e.durationMinutes;
    total += e.durationMinutes;
    if (e.billable) billable += e.durationMinutes;
  }
  const overtime = Object.values(byDay).reduce((a, m) => a + Math.max(0, m - dailyStandardMinutes), 0);
  return { total, billable, nonBillable: total - billable, overtime, byDay };
}

export interface RateRow { effectiveFrom: string; hourlyCost: string; billingRate?: string | null; overtimeMultiplier?: string }

/** The rate in force on a date (latest effectiveFrom <= date). */
export function rateOn(rates: RateRow[], date: string): RateRow | null {
  const sorted = [...rates].filter((r) => r.effectiveFrom <= date).sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1));
  return sorted[0] ?? null;
}

/** Cost in minor units for minutes at an hourly rate (decimal string). */
export function costForMinutes(minutes: number, hourlyRate: string, multiplier = '1'): Minor {
  const rate = toMinor(hourlyRate);
  const mult = Number(multiplier);
  if (!Number.isFinite(mult) || mult <= 0) throw new TimeError('Invalid overtime multiplier.');
  return roundHalfAway((rate * minutes * mult) / 60);
}

/** Working minutes available between two dates (inclusive), excluding holidays and leave. */
export function availableMinutes(
  from: string,
  to: string,
  schedule: { weekdays: number[]; dailyMinutes: number },
  holidays: Set<string> = new Set(),
  leaveDays: Set<string> = new Set(),
): number {
  let total = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!schedule.weekdays.includes(isoWeekday(d))) continue;
    if (holidays.has(d) || leaveDays.has(d)) continue;
    total += schedule.dailyMinutes;
  }
  return total;
}

export function utilisationPct(actualMinutes: number, availableMins: number): number | null {
  if (availableMins <= 0) return null;
  return Math.round((actualMinutes / availableMins) * 1000) / 10;
}

export type WorkloadBand = 'under' | 'balanced' | 'over';
export function workloadBand(allocatedMinutes: number, availableMins: number, low = 60, high = 100): WorkloadBand {
  const pct = utilisationPct(allocatedMinutes, availableMins);
  if (pct === null) return allocatedMinutes > 0 ? 'over' : 'under';
  if (pct > high) return 'over';
  if (pct < low) return 'under';
  return 'balanced';
}

/** A timesheet period is editable only when draft/rejected/correction requested. */
export function timesheetEditable(status: string): boolean {
  return ['DRAFT', 'REJECTED', 'CORRECTION_REQUESTED'].includes(status);
}

export function timesheetTransition(from: string, action: 'submit' | 'approve' | 'reject' | 'request_correction' | 'reopen'): string {
  const map: Record<string, Record<string, string>> = {
    DRAFT: { submit: 'SUBMITTED' },
    REJECTED: { submit: 'SUBMITTED' },
    CORRECTION_REQUESTED: { submit: 'SUBMITTED' },
    SUBMITTED: { approve: 'APPROVED', reject: 'REJECTED', request_correction: 'CORRECTION_REQUESTED' },
    APPROVED: { request_correction: 'CORRECTION_REQUESTED' },
  };
  const to = map[from]?.[action];
  if (!to) throw new TimeError(`Cannot ${action.replace('_', ' ')} a ${from.toLowerCase()} timesheet.`);
  return to;
}
