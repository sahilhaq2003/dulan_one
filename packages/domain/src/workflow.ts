/**
 * Configurable workflow engine. A workflow is a set of states and allowed
 * transitions; every transition names the permission required to perform it.
 * Definitions are stored in the database (workflows / workflow_states /
 * workflow_transitions) and seeded from the defaults below.
 */
export interface WorkflowStateDef {
  key: string;
  label: string;
  category: 'backlog' | 'active' | 'review' | 'client' | 'ready' | 'done';
  initial?: boolean;
  terminal?: boolean;
}
export interface WorkflowTransitionDef {
  from: string;
  to: string;
  permission: string;
  requiresComment?: boolean;
}
export interface WorkflowDef {
  key: string;
  entityType: string;
  name: string;
  states: WorkflowStateDef[];
  transitions: WorkflowTransitionDef[];
}

export class WorkflowError extends Error {
  constructor(message: string, public code: 'INVALID_TRANSITION' | 'FORBIDDEN' | 'COMMENT_REQUIRED' | 'GUARD') {
    super(message);
  }
}

export interface TransitionContext {
  can: (permission: string) => boolean;
  comment?: string;
  /** Extra guards, e.g. "content must have an approved version before scheduling". */
  guards?: Record<string, () => string | null>;
}

export function assertTransition(def: WorkflowDef, from: string, to: string, ctx: TransitionContext): WorkflowTransitionDef {
  if (!def.states.find((s) => s.key === to)) throw new WorkflowError(`Unknown status "${to}".`, 'INVALID_TRANSITION');
  const t = def.transitions.find((x) => x.from === from && x.to === to);
  if (!t) {
    const fromLabel = def.states.find((s) => s.key === from)?.label ?? from;
    const toLabel = def.states.find((s) => s.key === to)?.label ?? to;
    throw new WorkflowError(`"${fromLabel}" cannot move to "${toLabel}".`, 'INVALID_TRANSITION');
  }
  if (!ctx.can(t.permission)) throw new WorkflowError('You do not have permission for this step.', 'FORBIDDEN');
  if (t.requiresComment && !ctx.comment?.trim()) throw new WorkflowError('A comment is required for this step.', 'COMMENT_REQUIRED');
  const guard = ctx.guards?.[to]?.();
  if (guard) throw new WorkflowError(guard, 'GUARD');
  return t;
}

export function nextStates(def: WorkflowDef, from: string, can: (p: string) => boolean): WorkflowStateDef[] {
  return def.transitions
    .filter((t) => t.from === from && can(t.permission))
    .map((t) => def.states.find((s) => s.key === t.to)!)
    .filter(Boolean);
}

/** Checks a definition is coherent (one initial state, reachable states, known keys). */
export function validateWorkflow(def: WorkflowDef): string[] {
  const problems: string[] = [];
  const keys = new Set(def.states.map((s) => s.key));
  if (def.states.filter((s) => s.initial).length !== 1) problems.push('Exactly one initial state is required.');
  for (const t of def.transitions) {
    if (!keys.has(t.from)) problems.push(`Transition from unknown state ${t.from}`);
    if (!keys.has(t.to)) problems.push(`Transition to unknown state ${t.to}`);
  }
  const start = def.states.find((s) => s.initial)?.key;
  if (start) {
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const k = queue.shift()!;
      for (const t of def.transitions) if (t.from === k && !seen.has(t.to)) { seen.add(t.to); queue.push(t.to); }
    }
    for (const s of def.states) if (!seen.has(s.key)) problems.push(`State ${s.key} is unreachable.`);
  }
  return problems;
}

const S = (key: string, label: string, category: WorkflowStateDef['category'], extra: Partial<WorkflowStateDef> = {}): WorkflowStateDef => ({ key, label, category, ...extra });

/** The 17-step default content production workflow from the specification. */
export const SOCIAL_CONTENT_WORKFLOW: WorkflowDef = {
  key: 'social_content',
  entityType: 'content_item',
  name: 'Social media content production',
  states: [
    S('requested', 'Content requested', 'backlog', { initial: true }),
    S('research_pending', 'Research pending', 'backlog'),
    S('research_completed', 'Research completed', 'active'),
    S('concept', 'Concept development', 'active'),
    S('copywriting', 'Copywriting', 'active'),
    S('production', 'Design or video production', 'active'),
    S('internal_review', 'Internal review', 'review'),
    S('internal_revision', 'Internal revision', 'active'),
    S('internal_approved', 'Internal approval', 'review'),
    S('client_review', 'Client review', 'client'),
    S('client_revision', 'Client revision requested', 'active'),
    S('client_approved', 'Client approved', 'ready'),
    S('ready_to_schedule', 'Ready to schedule', 'ready'),
    S('scheduled', 'Scheduled', 'ready'),
    S('published', 'Published', 'done'),
    S('monitoring', 'Performance monitoring', 'done'),
    S('completed', 'Completed', 'done', { terminal: true }),
  ],
  transitions: [
    { from: 'requested', to: 'research_pending', permission: 'social.content.edit' },
    { from: 'requested', to: 'concept', permission: 'social.content.edit' },
    { from: 'research_pending', to: 'research_completed', permission: 'social.research.edit' },
    { from: 'research_completed', to: 'concept', permission: 'social.content.edit' },
    { from: 'concept', to: 'copywriting', permission: 'social.content.edit' },
    { from: 'copywriting', to: 'production', permission: 'social.content.edit' },
    { from: 'production', to: 'internal_review', permission: 'social.content.edit' },
    { from: 'internal_review', to: 'internal_revision', permission: 'social.content.approve', requiresComment: true },
    { from: 'internal_revision', to: 'internal_review', permission: 'social.content.edit' },
    { from: 'internal_review', to: 'internal_approved', permission: 'social.content.approve' },
    { from: 'internal_approved', to: 'client_review', permission: 'social.content.approve' },
    { from: 'client_review', to: 'client_revision', permission: 'social.content.client_review', requiresComment: true },
    { from: 'client_revision', to: 'internal_review', permission: 'social.content.edit' },
    { from: 'client_review', to: 'client_approved', permission: 'social.content.client_review' },
    { from: 'client_approved', to: 'ready_to_schedule', permission: 'social.content.edit' },
    { from: 'ready_to_schedule', to: 'scheduled', permission: 'social.publish' },
    { from: 'scheduled', to: 'ready_to_schedule', permission: 'social.publish' },
    { from: 'scheduled', to: 'published', permission: 'social.publish' },
    { from: 'published', to: 'monitoring', permission: 'social.content.edit' },
    { from: 'monitoring', to: 'completed', permission: 'social.content.edit' },
    // Any change after approval sends the item back for internal review.
    { from: 'client_approved', to: 'internal_review', permission: 'social.content.edit' },
    { from: 'ready_to_schedule', to: 'internal_review', permission: 'social.content.edit' },
  ],
};

export const TASK_WORKFLOW: WorkflowDef = {
  key: 'task',
  entityType: 'task',
  name: 'Task',
  states: [
    S('To do', 'To do', 'backlog', { initial: true }),
    S('In progress', 'In progress', 'active'),
    S('In review', 'In review', 'review'),
    S('Blocked', 'Blocked', 'active'),
    S('Done', 'Done', 'done', { terminal: true }),
  ],
  transitions: [
    ['To do', 'In progress'], ['In progress', 'In review'], ['In progress', 'Blocked'], ['Blocked', 'In progress'],
    ['In review', 'In progress'], ['In review', 'Done'], ['In progress', 'Done'], ['To do', 'Done'], ['Done', 'In progress'],
    ['To do', 'Blocked'], ['Blocked', 'To do'],
  ].map(([from, to]) => ({ from, to, permission: to === 'Done' || from === 'In review' ? 'projects.tasks.complete' : 'projects.tasks.edit' })),
};

export const DEFAULT_WORKFLOWS = [SOCIAL_CONTENT_WORKFLOW, TASK_WORKFLOW];

/**
 * Fields whose change invalidates an existing content approval (creative and
 * publishing configuration). Moving the publish date/time alone does not, so
 * approved items can be rescheduled by drag-and-drop; every reschedule is audited.
 */
export const APPROVAL_SENSITIVE_FIELDS = ['headline', 'caption', 'hashtags', 'callToAction', 'platforms', 'assetFileIds'] as const;

/** Deterministic JSON (sorted keys) so the same payload always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).sort().filter((k) => obj[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function approvalPayload(item: Record<string, unknown>): string {
  const pick: Record<string, unknown> = {};
  for (const f of APPROVAL_SENSITIVE_FIELDS) {
    let v = item[f] ?? null;
    if (Array.isArray(v)) v = [...v].map(String).sort();
    pick[f] = v;
  }
  return canonicalJson(pick);
}
