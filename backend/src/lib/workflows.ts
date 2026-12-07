/** Loads workflow definitions from the database (editable under Administration), falling back to the seeded defaults. */
import { WorkflowDef, DEFAULT_WORKFLOWS } from '@dulan/domain';
import { prisma } from './core.js';

const cache = new Map<string, { def: WorkflowDef; at: number }>();
export const clearWorkflowCache = () => cache.clear();

export async function getWorkflow(key: string): Promise<WorkflowDef> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.def;
  const wf = await prisma.workflow.findUnique({ where: { key }, include: { states: { orderBy: { position: 'asc' } }, transitions: true } });
  const def: WorkflowDef = wf && wf.states.length
    ? {
        key: wf.key, entityType: wf.entityType, name: wf.name,
        states: wf.states.map((s) => ({ key: s.key, label: s.label, category: s.category as WorkflowDef['states'][number]['category'], initial: s.isInitial, terminal: s.isTerminal })),
        transitions: wf.transitions.map((t) => ({ from: t.fromKey, to: t.toKey, permission: t.permission, requiresComment: t.requiresComment })),
      }
    : DEFAULT_WORKFLOWS.find((w) => w.key === key)!;
  cache.set(key, { def, at: Date.now() });
  return def;
}
