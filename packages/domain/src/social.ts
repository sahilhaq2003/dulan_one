/** Social media rules: deliverable generation, KPI maths, publishing safety. */
import { Minor } from './money.js';
import { addDays } from './time.js';

export const DEFAULT_CONTENT_TYPES: { key: string; name: string; hours: number }[] = [
  { key: 'static_post', name: 'Static post', hours: 2 },
  { key: 'carousel', name: 'Carousel', hours: 3 },
  { key: 'reel', name: 'Reel', hours: 4 },
  { key: 'story', name: 'Story', hours: 1 },
  { key: 'poll', name: 'Poll', hours: 0.5 },
  { key: 'promo_ad', name: 'Promotional advertisement', hours: 3 },
  { key: 'educational', name: 'Educational content', hours: 2 },
  { key: 'product_ad', name: 'Product advertisement', hours: 3 },
  { key: 'event', name: 'Event content', hours: 2 },
  { key: 'presenter_video', name: 'Human-presenter video', hours: 6 },
  { key: 'ai_video', name: 'AI-generated video', hours: 3 },
  { key: 'real_image_ad', name: 'Real-image advertisement', hours: 2 },
  { key: 'monthly_report', name: 'Monthly performance report', hours: 3 },
];

export const PLATFORMS = ['facebook', 'instagram', 'linkedin', 'tiktok', 'youtube', 'x', 'other'] as const;
/** Platforms with an official publishing API integration in this release. */
export const API_PUBLISH_PLATFORMS = new Set(['facebook', 'instagram']);

export interface DeliverableQty { contentTypeKey: string; name: string; quantity: number }
export interface SuggestedItem { title: string; contentTypeKey: string; suggestedDate: string; sequence: number }

/**
 * Spreads planned deliverables evenly across the plan period, e.g. 12 posts in a
 * 28-day cycle → one every ~2.3 days. Quantities are fully configurable.
 */
export function suggestContentItems(deliverables: DeliverableQty[], periodStart: string, periodDays: number, clientName: string): SuggestedItem[] {
  const out: SuggestedItem[] = [];
  for (const d of deliverables) {
    if (!Number.isInteger(d.quantity) || d.quantity < 0 || d.quantity > 500) throw new Error(`Invalid quantity for ${d.name}`);
    for (let i = 0; i < d.quantity; i++) {
      const offset = d.contentTypeKey === 'monthly_report' ? periodDays - 1 : Math.floor(((i + 0.5) * periodDays) / d.quantity);
      out.push({ title: `${clientName} — ${d.name} ${d.quantity > 1 ? `#${i + 1}` : ''}`.trim(), contentTypeKey: d.contentTypeKey, suggestedDate: addDays(periodStart, offset), sequence: i + 1 });
    }
  }
  return out.sort((a, b) => (a.suggestedDate < b.suggestedDate ? -1 : a.suggestedDate > b.suggestedDate ? 1 : 0));
}

export interface MetricRow { spend: Minor; reach?: number | null; impressions?: number | null; engagement?: number | null; clicks?: number | null; leads?: number | null; whatsapp?: number | null; conversions?: number | null; revenue?: Minor | null; source: 'MANUAL' | 'API' | 'ESTIMATED' }
export interface KpiResult {
  spend: Minor; reach: number; impressions: number; engagement: number; clicks: number; leads: number; whatsapp: number; conversions: number;
  ctr: number | null; cpc: Minor | null; cpm: Minor | null; costPerLead: Minor | null; roas: number | null;
  sources: Record<'MANUAL' | 'API' | 'ESTIMATED', number>;
}

/** Aggregates metrics; ratios are null when the denominator is zero/unknown (never invented). */
export function aggregateKpis(rows: MetricRow[]): KpiResult {
  const t = (k: keyof MetricRow) => rows.reduce((a, r) => a + (Number(r[k] ?? 0) || 0), 0);
  const spend = t('spend');
  const impressions = t('impressions');
  const clicks = t('clicks');
  const leads = t('leads') + t('whatsapp');
  const revenueRows = rows.filter((r) => r.revenue != null);
  const revenue = revenueRows.reduce((a, r) => a + (r.revenue ?? 0), 0);
  const sources = { MANUAL: 0, API: 0, ESTIMATED: 0 };
  for (const r of rows) sources[r.source]++;
  return {
    spend, reach: t('reach'), impressions, engagement: t('engagement'), clicks, leads: t('leads'), whatsapp: t('whatsapp'), conversions: t('conversions'),
    ctr: impressions ? Math.round((clicks / impressions) * 10000) / 100 : null,
    cpc: clicks ? Math.round(spend / clicks) : null,
    cpm: impressions ? Math.round((spend * 1000) / impressions) : null,
    costPerLead: leads ? Math.round(spend / leads) : null,
    // ROAS only when verified revenue exists for every row with spend.
    roas: spend && revenueRows.length && revenueRows.length === rows.filter((r) => r.spend > 0).length ? Math.round((revenue / spend) * 100) / 100 : null,
    sources,
  };
}

export interface BudgetLine { allocated: Minor; spent: Minor; fundingSource: 'client' | 'company' }
export function budgetStatus(b: BudgetLine): { remaining: Minor; usedPct: number | null; warning: 'none' | 'near' | 'over' } {
  const remaining = b.allocated - b.spent;
  const usedPct = b.allocated ? Math.round((b.spent / b.allocated) * 1000) / 10 : null;
  return { remaining, usedPct, warning: remaining < 0 ? 'over' : usedPct !== null && usedPct >= 85 ? 'near' : 'none' };
}

/** A publish job may run only for an item whose current approval hash still matches. */
export function canPublish(item: { statusKey: string; approvalHash: string | null; currentHash: string }, job: { approvalHash: string; status: string }): string | null {
  if (!['scheduled', 'ready_to_schedule'].includes(item.statusKey)) return 'Content is not in a schedulable state.';
  if (!item.approvalHash) return 'Content has no recorded approval.';
  if (item.approvalHash !== item.currentHash) return 'Content changed after approval; a new approval is required.';
  if (job.approvalHash !== item.approvalHash) return 'This publish job was queued for a different approved version.';
  if (!['QUEUED', 'FAILED'].includes(job.status)) return `Job is ${job.status.toLowerCase()}.`;
  return null;
}

/** Exponential back-off for failed publishing / jobs, capped at 6 hours. */
export function retryDelayMs(attempt: number): number {
  return Math.min(6 * 3600_000, 60_000 * 2 ** Math.max(0, attempt - 1));
}
