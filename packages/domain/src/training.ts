/**
 * Self-paced sales training. A programme is split into days; Day N opens on
 * the Nth calendar day after the trainee starts AND once every earlier
 * module is complete, so the programme is finished day by day.
 */
import { addDays } from './time.js';

export const TRAINING_TRACKS = ['all', 'inbound', 'outbound'] as const;
export type TrainingTrack = (typeof TRAINING_TRACKS)[number];
export const TRAINING_ENROLLMENT_STATUSES = ['Assigned', 'In progress', 'Awaiting review', 'Completed', 'Changes requested'] as const;

export interface QuizQuestion { q: string; choices: string[]; correct: number; explain?: string }
export interface ModuleLike { id: number; day: number; position: number; track: string; quiz?: unknown; practical?: string | null }

/** Modules a trainee on `track` must complete, in order. */
export function modulesForTrack<T extends ModuleLike>(modules: T[], track: string): T[] {
  return modules.filter((m) => m.track === 'all' || m.track === track).sort((a, b) => a.day - b.day || a.position - b.position);
}

export function parseQuiz(v: unknown): QuizQuestion[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is QuizQuestion => !!x && typeof x === 'object' && typeof (x as QuizQuestion).q === 'string' && Array.isArray((x as QuizQuestion).choices) && Number.isInteger((x as QuizQuestion).correct));
}

/** Percentage of correct answers (0–100). Unanswered questions count as wrong. */
export function scoreQuiz(quiz: QuizQuestion[], answers: (number | null | undefined)[]): number {
  if (!quiz.length) return 100;
  const right = quiz.filter((q, i) => answers[i] === q.correct).length;
  return Math.round((right / quiz.length) * 100);
}

/** First calendar day a programme day opens. */
export const dayOpensOn = (startDate: string, day: number): string => addDays(startDate, day - 1);
/** Last day to finish (inclusive). */
export const trainingDueDate = (startDate: string, durationDays: number): string => addDays(startDate, Math.max(1, durationDays) - 1);

export type ModuleState = 'done' | 'open' | 'locked_date' | 'locked_order';
/**
 * State of each module. A module is open when its day has arrived and every
 * earlier module (lower day/position) is complete.
 */
export function moduleStates<T extends ModuleLike>(ordered: T[], completedIds: Set<number>, startDate: string, today: string): Map<number, ModuleState> {
  const out = new Map<number, ModuleState>();
  let blocked = false;
  for (const m of ordered) {
    if (completedIds.has(m.id)) { out.set(m.id, 'done'); continue; }
    if (blocked) { out.set(m.id, 'locked_order'); continue; }
    if (today < dayOpensOn(startDate, m.day)) { out.set(m.id, 'locked_date'); blocked = true; continue; }
    out.set(m.id, 'open');
    blocked = true;
  }
  return out;
}

export function progressPct(total: number, done: number): number {
  return total ? Math.round((done / total) * 100) : 0;
}
