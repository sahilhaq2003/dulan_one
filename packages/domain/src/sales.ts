/** Sales pipeline, numbering and conversion helpers. */
export const DEFAULT_PIPELINE: { key: string; name: string; probability: number; isWon?: boolean; isLost?: boolean; legacy?: string[] }[] = [
  { key: 'new', name: 'New lead', probability: 5, legacy: ['New'] },
  { key: 'research', name: 'Research', probability: 10 },
  { key: 'contacted', name: 'Initial contact', probability: 15, legacy: ['Contacted'] },
  { key: 'qualification', name: 'Qualification', probability: 25, legacy: ['Follow-up 1', 'Follow-up 2', 'Follow-up 3'] },
  { key: 'meeting', name: 'Meeting', probability: 40 },
  { key: 'proposal', name: 'Proposal', probability: 55 },
  { key: 'negotiation', name: 'Negotiation', probability: 75 },
  { key: 'won', name: 'Won', probability: 100, isWon: true, legacy: ['Won'] },
  { key: 'lost', name: 'Lost', probability: 0, isLost: true, legacy: ['Lost'] },
];

/** Legacy free-text stage → new pipeline key. Follow-up stages are kept as a lead tag. */
export function mapLegacyStage(stage: string): string {
  return DEFAULT_PIPELINE.find((s) => s.legacy?.includes(stage))?.key ?? 'new';
}

/** Reference number format used by the legacy system: DP-INV-2026-1000. */
export function formatReference(prefix: string, year: number, seq: number, width = 4): string {
  return `${prefix}-${year}-${String(seq).padStart(width, '0')}`;
}

export const REFERENCE_PREFIXES = {
  invoice: 'DP-INV', client: 'DP-CL', lead: 'DP-LD', project: 'DP-PRJ', proposal: 'DP-PROP', task: 'DP-TSK', quotation: 'DP-QT', journal: 'DP-JV', advice: 'DP-PA', employee: 'DP-EMP',
} as const;

/** Weighted pipeline value: Σ value × probability. */
export function weightedPipeline(deals: { value: number; probability: number }[]): number {
  return Math.round(deals.reduce((a, d) => a + (d.value * Math.max(0, Math.min(100, d.probability))) / 100, 0));
}

export function conversionRate(won: number, closed: number): number | null {
  return closed ? Math.round((won / closed) * 1000) / 10 : null;
}

/** Normalise phone/email to a contact key for duplicate lead detection (legacy contact_keys). */
export function contactKeys(c: { email?: string | null; phone?: string | null }): string[] {
  const keys: string[] = [];
  if (c.email?.trim()) keys.push(`e:${c.email.trim().toLowerCase()}`);
  const digits = (c.phone ?? '').replace(/\D/g, '');
  if (digits.length >= 9) keys.push(`p:${digits.slice(-9)}`);
  return keys;
}
