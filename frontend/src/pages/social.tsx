import { useMemo, useState, useRef, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DndContext, DragEndEvent, useDraggable, useDroppable, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { toast } from 'sonner';
import {
  ChevronLeft, ChevronRight, Upload, Download, BellRing, AlertTriangle, ArrowRight, CalendarCheck, CalendarDays, CalendarRange, CheckCircle2, ClipboardCheck,
  Layers, Lightbulb, LineChart, Palette, Plus, Rocket, Search as SearchIcon, Send, ThumbsUp, Users2, Wallet, XCircle, type LucideIcon,
} from 'lucide-react';
import { RESOURCE_MAP } from '@dulan/domain';
import { api, get, post, patch, download } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Kpi, Modal, PageHeader, Select, Skeleton, TabsBar, TabPanel, Textarea, statusTone } from '@/components/ui';
import { ResourceForm, RefSelect } from '@/modules/resources/ResourceForm';
import { ResourceListPage, RecordDeleteButtons } from '@/modules/resources/ResourcePages';
import { AuthedMedia } from '@/modules/shared/FilesPanel';
import { addDays, fmtDate, fmtDateTime, money, num, today, titleCase, toLocalInput, fromLocalInput, TZ } from '@/lib/utils';

// ------------------------------------------------------------------ marketing overview

/** The 17 workflow stages grouped into the five phases people talk about. */
const PHASES: { key: string; label: string; hint: string; color: string; icon: LucideIcon; statuses: string[] }[] = [
  { key: 'plan', label: 'Planning & research', hint: 'Requested, researching', color: 'rgb(var(--subtle))', icon: Lightbulb, statuses: ['requested', 'research_pending', 'research_completed'] },
  { key: 'make', label: 'In production', hint: 'Concept, copy, design, revisions', color: 'rgb(var(--primary))', icon: Palette, statuses: ['concept', 'copywriting', 'production', 'internal_revision', 'client_revision'] },
  { key: 'review', label: 'In review', hint: 'Internal and client review', color: 'rgb(var(--warning))', icon: ClipboardCheck, statuses: ['internal_review', 'internal_approved', 'client_review'] },
  { key: 'ready', label: 'Approved & scheduled', hint: 'Ready to go out', color: 'rgb(var(--accent))', icon: CalendarCheck, statuses: ['client_approved', 'ready_to_schedule', 'scheduled'] },
  { key: 'live', label: 'Published', hint: 'Live and monitoring', color: 'rgb(var(--success))', icon: Send, statuses: ['published', 'monitoring', 'completed'] },
];
const PLATFORM_TONE: Record<string, string> = { facebook: 'bg-[#1877f2]/10 text-[#1877f2]', instagram: 'bg-[#e1306c]/10 text-[#e1306c]', linkedin: 'bg-[#0a66c2]/10 text-[#0a66c2]', tiktok: 'bg-fg/10 text-fg', youtube: 'bg-[#ff0000]/10 text-[#ff0000]', x: 'bg-fg/10 text-fg' };
const PlatformTag = ({ p }: { p?: string }) => p ? <span className={`inline-flex rounded px-1.5 py-0.5 text-[11px] font-semibold ${PLATFORM_TONE[p.toLowerCase()] ?? 'bg-muted text-subtle'}`}>{titleCase(p)}</span> : null;
const dayKey = (v: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(v));
const dayLabel = (key: string) => key === today() ? 'Today' : key === addDays(today(), 1) ? 'Tomorrow' : new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${key}T00:00:00Z`));
const timeOf = (v: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(v));
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

function OverviewSection({ title, description, actions, children, className }: { title: string; description?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`flex flex-col rounded-xl border border-border bg-surface ${className ?? ''}`}>
      <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0"><h2 className="text-sm font-semibold">{title}</h2>{description && <p className="mt-0.5 text-xs text-subtle">{description}</p>}</div>
        {actions}
      </header>
      <div className="flex-1 p-4">{children}</div>
    </section>
  );
}
const SeeAll = ({ to, label = 'View all' }: { to: string; label?: string }) => <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline">{label}<ArrowRight className="h-3 w-3" aria-hidden /></Link>;

export function SocialOverview() {
  const nav = useNavigate();
  const { can } = useAuth();
  const month = today().slice(0, 7);
  const d = useQuery({ queryKey: ['role-dashboard', 'marketing'], queryFn: () => get<{ data: any }>('/dashboard/role/marketing') });
  const queue = useQuery({ queryKey: ['publish-queue', 'MANUAL_PENDING'], queryFn: () => get<{ data: any[] }>('/social/publish-queue', { status: 'MANUAL_PENDING' }) });
  const ads = useQuery({ queryKey: ['ads-summary', month], queryFn: () => get<{ data: any[]; totals: any }>('/social/ads/summary', { month }) });

  const header = (
    <PageHeader
      title="Marketing overview"
      description="Everything the social media team is producing, reviewing and publishing, in one place."
      actions={<>
        <Link to="/social/calendar"><Button variant="outline"><CalendarDays className="h-4 w-4" aria-hidden />Content calendar</Button></Link>
        {can('social.content.create') && <Link to="/social/calendar?new=1"><Button><Plus className="h-4 w-4" aria-hidden />New content</Button></Link>}
      </>}
    />
  );
  if (d.isError) return <div>{header}<ErrorState error={d.error} retry={() => d.refetch()} /></div>;
  if (!d.data) return <div className="space-y-4">{header}<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-40" /><div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-72" /><Skeleton className="h-72" /></div></div>;

  const s = d.data.data;
  const counts = new Map<string, number>(s.byStatus.map((x: any) => [x.status, x.count]));
  const phases = PHASES.map((p) => ({ ...p, count: p.statuses.reduce((a, st) => a + (counts.get(st) ?? 0), 0) }));
  const totalContent = phases.reduce((a, p) => a + p.count, 0);
  const inFlight = totalContent - phases[4]!.count;
  const reminders = queue.data?.data ?? [];
  const dueReminders = reminders.filter((j) => j.scheduledAt && new Date(j.scheduledAt) <= new Date()).length;
  const byDay = new Map<string, any[]>();
  for (const c of s.scheduled) { const k = dayKey(c.publishAt); byDay.set(k, [...(byDay.get(k) ?? []), c]); }
  const t = ads.data?.totals;
  const adUsed = t && Number(t.allocated) > 0 ? Math.round((Number(t.spent) / Number(t.allocated)) * 100) : null;

  const alerts: { text: string; to: string; tone: 'danger' | 'warning' }[] = [];
  if (s.failedPublishing) alerts.push({ text: `${plural(s.failedPublishing, 'post')} failed to publish`, to: '/social/publishing', tone: 'danger' });
  if (s.overdueCount) alerts.push({ text: `${plural(s.overdueCount, 'item')} past internal deadline`, to: '/r/content-items', tone: 'danger' });
  if (dueReminders) alerts.push({ text: `${plural(dueReminders, 'manual post')} due now`, to: '/social/publishing', tone: 'warning' });
  if (s.awaitingReview) alerts.push({ text: `${plural(s.awaitingReview, 'item')} waiting for review`, to: '/approvals?type=social_post', tone: 'warning' });

  const shortcuts: { label: string; desc: string; to: string; icon: LucideIcon; perm?: string }[] = [
    { label: 'Client accounts', desc: 'Brand voice, platforms, audience', to: '/r/social-profiles', icon: Users2 },
    { label: 'Monthly plans', desc: 'Deliverables for each client', to: '/r/marketing-plans', icon: CalendarRange },
    { label: 'Creative studio', desc: 'Every content item', to: '/r/content-items', icon: Palette },
    { label: 'Research', desc: 'Audience and competitor findings', to: '/r/research', icon: SearchIcon },
    { label: 'Campaigns', desc: 'Group and track content', to: '/r/campaigns', icon: Rocket },
    { label: 'Content approvals', desc: 'Review and approve drafts', to: '/approvals?type=social_post', icon: ThumbsUp, perm: 'social.content.approve' },
    { label: 'Advertising budgets', desc: 'Spend and results', to: '/social/ads', icon: Wallet },
    { label: 'Client reports', desc: 'Monthly performance reports', to: '/social/reports', icon: LineChart, perm: 'social.reports.manage' },
  ];

  return (
    <div className="space-y-5">
      {header}

      {/* Attention bar */}
      {alerts.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-warning/30 bg-warning/[0.06] px-3 py-2.5">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-warning"><AlertTriangle className="h-4 w-4" aria-hidden />Needs attention</span>
          {alerts.map((a) => <Link key={a.text} to={a.to} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${a.tone === 'danger' ? 'bg-danger/10 text-danger hover:bg-danger/15' : 'bg-warning/10 text-warning hover:bg-warning/15'}`}>{a.text}<ArrowRight className="h-3 w-3" aria-hidden /></Link>)}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-success/30 bg-success/[0.06] px-3 py-2.5 text-sm text-success"><CheckCircle2 className="h-4 w-4" aria-hidden />All on track: nothing overdue, failed or waiting.</div>
      )}

      {/* Headline figures */}
      <div className="stagger-children grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi icon={<Layers />} label="Content in progress" value={inFlight} hint={`${s.dueThisWeek} due in the next 7 days`} onClick={() => nav('/r/content-items')} />
        <Kpi icon={<ClipboardCheck />} label="Awaiting review" value={s.awaitingReview} tone={s.awaitingReview ? 'warning' : undefined} hint="Internal or client" onClick={() => nav('/approvals?type=social_post')} />
        <Kpi icon={<CalendarCheck />} label="Scheduled this week" value={s.scheduled.length} hint="Publishing in the next 7 days" onClick={() => nav('/social/calendar')} />
        <Kpi icon={<Send />} label="Published this month" value={s.publishedThisMonth} tone={s.publishedThisMonth ? 'success' : undefined} hint={plural(s.activeCampaigns, 'active campaign')} onClick={() => nav('/r/campaigns')} />
        <Kpi icon={<XCircle />} label="Failed publishing" value={s.failedPublishing} tone={s.failedPublishing ? 'danger' : 'success'} hint={s.failedPublishing ? 'Retry from the queue' : 'No failures'} onClick={() => nav('/social/publishing')} />
      </div>

      {/* Production pipeline */}
      <OverviewSection title="Production pipeline" description={totalContent ? `${plural(totalContent, 'content item')} across the five phases of the workflow` : 'Where content sits in the workflow'} actions={<SeeAll to="/r/content-items" label="Creative studio" />}>
        {!totalContent ? <EmptyState title="No content yet" body="Create a monthly plan for a client and generate its content items, or add content from the calendar." /> : (<>
          <div className="mb-4 flex h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={phases.map((p) => `${p.label}: ${p.count}`).join(', ')}>
            {phases.filter((p) => p.count).map((p) => <div key={p.key} style={{ width: `${(p.count / totalContent) * 100}%`, background: p.color }} className="h-full transition-[width] duration-700" title={`${p.label}: ${p.count}`} />)}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {phases.map((p, i) => (
              <Link key={p.key} to="/r/content-items" className="group relative rounded-lg border border-border p-3 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
                <div className="flex items-center justify-between">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: `color-mix(in srgb, ${p.color} 14%, transparent)`, color: p.color }}><p.icon className="h-4 w-4" aria-hidden /></span>
                  <span className="text-[11px] font-medium text-subtle">Step {i + 1}</span>
                </div>
                <p className="mt-3 text-2xl font-semibold tabular">{p.count}</p>
                <p className="text-sm font-medium">{p.label}</p>
                <p className="text-xs text-subtle">{p.hint}</p>
                {i < phases.length - 1 && <ChevronRight className="absolute -right-2.5 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-subtle/50 lg:block" aria-hidden />}
              </Link>
            ))}
          </div>
        </>)}
      </OverviewSection>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Publishing timeline */}
        <OverviewSection className="lg:col-span-3" title="Publishing in the next 7 days" description="Scheduled posts, grouped by day" actions={<SeeAll to="/social/calendar" label="Calendar" />}>
          {!s.scheduled.length ? <EmptyState icon={<CalendarDays className="h-8 w-8" />} title="Nothing scheduled this week" body="Client-approved content appears here once it is scheduled." /> : (
            <ol className="space-y-4">
              {[...byDay.entries()].map(([k, items]) => (
                <li key={k}>
                  <p className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-subtle"><span className={`h-1.5 w-1.5 rounded-full ${k === today() ? 'bg-primary' : 'bg-border'}`} />{dayLabel(k)}<span className="font-normal normal-case tracking-normal">· {plural(items.length, 'post')}</span></p>
                  <ul className="space-y-1.5 border-l border-border pl-3.5">
                    {items.map((c) => (
                      <li key={c.id}><Link to={`/social/content/${c.id}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted/60">
                        <span className="w-12 shrink-0 text-xs font-semibold tabular text-primary">{timeOf(c.publishAt)}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.title}</span><span className="block truncate text-xs text-subtle">{c.client?.name}</span></span>
                        {c.priority && c.priority !== 'Normal' && <Badge tone={/high|urgent/i.test(c.priority) ? 'danger' : 'neutral'}>{c.priority}</Badge>}
                      </Link></li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </OverviewSection>

        {/* Manual posting reminders */}
        <OverviewSection className="lg:col-span-2" title="Posting reminders" description="Platforms without auto-publishing: post, then confirm the link" actions={<SeeAll to="/social/publishing" label="Queue" />}>
          {queue.isLoading ? <Skeleton className="h-40" /> : !reminders.length ? <EmptyState icon={<BellRing className="h-8 w-8" />} title="No manual posts waiting" /> : (
            <ul className="divide-y divide-border">
              {reminders.slice(0, 7).map((j) => { const due = j.scheduledAt && new Date(j.scheduledAt) <= new Date(); return (
                <li key={j.id}><Link to={`/social/content/${j.contentItemId}`} className="flex items-center gap-3 py-2 text-sm hover:text-primary">
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{j.contentItem?.title}</span><span className="flex items-center gap-1.5 text-xs text-subtle"><PlatformTag p={j.platform} />{j.contentItem?.client?.name}</span></span>
                  <span className={`shrink-0 text-xs ${due ? 'font-semibold text-danger' : 'text-subtle'}`}>{due ? 'Due now' : fmtDateTime(j.scheduledAt)}</span>
                </Link></li>
              ); })}
            </ul>
          )}
        </OverviewSection>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Behind schedule */}
        <OverviewSection title="Behind schedule" description="Past their internal deadline, oldest first" actions={<SeeAll to="/r/content-items" />} className={s.overdue.length ? 'border-danger/30' : ''}>
          {!s.overdue.length ? <EmptyState icon={<CheckCircle2 className="h-8 w-8 text-success" />} title="Nothing is late" body="Every item is within its internal deadline." /> : (
            <ul className="divide-y divide-border">
              {s.overdue.map((c: any) => (
                <li key={c.id}><Link to={`/social/content/${c.id}`} className="flex items-center gap-3 py-2 text-sm hover:text-primary">
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.title}</span><span className="block truncate text-xs text-subtle">{c.client?.name} · {titleCase(String(c.statusKey).replace(/_/g, ' '))}</span></span>
                  <Badge tone="danger">Due {fmtDate(c.internalDeadline)}</Badge>
                </Link></li>
              ))}
            </ul>
          )}
        </OverviewSection>

        {/* Advertising this month */}
        <OverviewSection title="Advertising this month" description={new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date())} actions={<SeeAll to="/social/ads" label="Budgets" />}>
          {ads.isLoading ? <Skeleton className="h-40" /> : !ads.data?.data.length ? <EmptyState icon={<Wallet className="h-8 w-8" />} title="No ad campaigns this month" body="Record campaign budgets and results under Advertising budgets." /> : (<>
            <div className="grid grid-cols-3 gap-3 text-center">
              {[['Budget', t.allocated], ['Spent', t.spent], ['Remaining', t.remaining]].map(([l, v]) => <div key={l} className="rounded-lg bg-muted/50 px-2 py-2.5"><p className="text-[11px] font-medium uppercase tracking-wide text-subtle">{l}</p><p className="mt-0.5 text-sm font-semibold tabular">{money(v)}</p></div>)}
            </div>
            {adUsed !== null && <div className="mt-3"><div className="mb-1 flex justify-between text-xs"><span className="text-subtle">Budget used</span><span className={`font-semibold tabular ${adUsed > 100 ? 'text-danger' : adUsed > 85 ? 'text-warning' : ''}`}>{adUsed}%</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${adUsed > 100 ? 'bg-danger' : adUsed > 85 ? 'bg-warning' : 'bg-primary'}`} style={{ width: `${Math.min(adUsed, 100)}%` }} /></div></div>}
            <ul className="mt-3 divide-y divide-border">
              {ads.data.data.slice(0, 4).map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="flex items-center gap-1.5 text-xs text-subtle"><PlatformTag p={c.platform} />{c.client}</span></span>
                  <span className="w-24 shrink-0"><span className="mb-0.5 block text-right text-xs tabular text-subtle">{c.usedPct ?? 0}%</span><span className="block h-1.5 overflow-hidden rounded-full bg-muted"><span className={`block h-full rounded-full ${c.warning ? 'bg-warning' : 'bg-primary'}`} style={{ width: `${Math.min(c.usedPct ?? 0, 100)}%` }} /></span></span>
                </li>
              ))}
            </ul>
          </>)}
        </OverviewSection>
      </div>

      {/* Workspace shortcuts */}
      <section>
        <h2 className="mb-2 text-sm font-semibold">Workspace</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {shortcuts.filter((x) => !x.perm || can(x.perm)).map((x) => (
            <Link key={x.to} to={x.to} className="group flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-white"><x.icon className="h-4 w-4" aria-hidden /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{x.label}</span><span className="block truncate text-xs text-subtle">{x.desc}</span></span>
              <ArrowRight className="h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ calendar
type View = 'month' | 'week' | 'day' | 'list' | 'kanban';
function Chip({ item }: { item: any }) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({ id: item.id });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)`, zIndex: 20 } : undefined} className="truncate rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] shadow-sm">
      <Link to={`/social/content/${item.id}`} onPointerDown={(e) => e.stopPropagation()} className="hover:underline"><span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${item.approvalHash ? 'bg-success' : 'bg-warning'}`} aria-hidden />{item.title}</Link>
    </div>
  );
}
function DayCell({ date, items, muted }: { date: string; items: any[]; muted?: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `day-${date}` });
  return (
    <div ref={setNodeRef} className={`min-h-[96px] border-b border-r border-border p-1 ${muted ? 'bg-muted/30' : ''} ${isOver ? 'bg-primary/10' : ''} ${date === today() ? 'ring-1 ring-inset ring-primary' : ''}`}>
      <p className="mb-1 text-right text-[11px] text-subtle">{Number(date.slice(8))}</p>
      <div className="space-y-1">{items.map((i) => <Chip key={i.id} item={i} />)}</div>
    </div>
  );
}
function StatusCol({ state, items }: { state: any; items: any[] }) {
  const { setNodeRef } = useDroppable({ id: `state-${state.key}` });
  return <div ref={setNodeRef} className="w-56 shrink-0 rounded-lg bg-muted/60 p-2"><p className="mb-2 flex justify-between text-xs font-semibold text-subtle"><span>{state.label}</span><span>{items.length}</span></p><div className="space-y-1.5">{items.map((i) => <Chip key={i.id} item={i} />)}</div></div>;
}

export function ContentCalendar() {
  const qc = useQueryClient();
  const [sp] = useSearchParams();
  const [view, setView] = useState<View>('month');
  const [anchor, setAnchor] = useState(today());
  const [clientId, setClientId] = useState<number | null>(null);
  const [creating, setCreating] = useState(sp.get('new') === '1');
  const range = useMemo(() => {
    if (view === 'day') return { from: anchor, to: addDays(anchor, 1) };
    if (view === 'week') { const wd = (new Date(`${anchor}T00:00:00Z`).getUTCDay() + 6) % 7; const s = addDays(anchor, -wd); return { from: s, to: addDays(s, 7) }; }
    const first = `${anchor.slice(0, 7)}-01`;
    const wd = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
    const start = addDays(first, -wd);
    return { from: start, to: addDays(start, 42) };
  }, [view, anchor]);
  const key = ['calendar', range, clientId];
  const q = useQuery({ queryKey: key, queryFn: () => get<{ data: any[]; states: any[] }>('/social/calendar', { from: `${range.from}T00:00:00+05:30`, to: `${range.to}T00:00:00+05:30`, clientId: clientId ?? undefined }) });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const localDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date(iso));
  const byDay = (d: string) => (q.data?.data ?? []).filter((i) => localDay(i.publishAt ?? i.internalDeadline) === d);
  async function onDragEnd(e: DragEndEvent) {
    if (!e.over) return;
    const item = q.data?.data.find((i) => i.id === e.active.id);
    if (!item) return;
    const target = String(e.over.id);
    try {
      if (target.startsWith('day-')) {
        const day = target.slice(4);
        const time = item.publishAt ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(item.publishAt)) : '10:00';
        if (localDay(item.publishAt ?? item.internalDeadline) === day) return;
        await patch(`/social/content/${item.id}`, { publishAt: new Date(`${day}T${time}:00+05:30`).toISOString() });
        toast.success(`Rescheduled to ${fmtDate(day)}`);
      } else if (target.startsWith('state-')) {
        await post(`/social/content/${item.id}/transition`, { to: target.slice(6) });
      }
    } catch (err) { toast.error((err as Error).message); }
    qc.invalidateQueries({ queryKey: ['calendar'] });
  }
  const step = (n: number) => setAnchor(view === 'month' ? addDays(`${anchor.slice(0, 7)}-15`, n * 30) : addDays(anchor, n * (view === 'week' ? 7 : 1)));
  const days = Array.from({ length: Math.round((+new Date(range.to) - +new Date(range.from)) / 86400_000) }, (_, i) => addDays(range.from, i));
  return (
    <div className="space-y-3">
      <PageHeader title="Content calendar" description="Drag to reschedule (approval is kept; rescheduling is audited). Drag between columns in Kanban to move through production." actions={<Button onClick={() => setCreating(true)}>New content</Button>} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => setAnchor(today())}>Today</Button>
        <Button variant="outline" size="icon" aria-label="Next" onClick={() => step(1)}><ChevronRight className="h-4 w-4" /></Button>
        <span className="font-medium">{new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(`${anchor}T00:00:00Z`))}</span>
        <div className="ml-auto flex gap-2"><div className="w-56"><RefSelect resource="clients" value={clientId} onChange={setClientId} placeholder="All clients (agency view)" /></div>
          <Select value={view} onChange={(e) => setView(e.target.value as View)} className="w-auto" aria-label="Calendar view">{['month', 'week', 'day', 'list', 'kanban'].map((v) => <option key={v} value={v}>{titleCase(v)}</option>)}</Select></div>
      </div>
      {q.isError ? <ErrorState error={q.error} /> : q.isLoading ? <Skeleton className="h-[520px]" /> : (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          {view === 'list' ? (
            <DataTable rows={q.data!.data} columns={[{ key: 'publishAt', header: 'Publish', cell: (i) => fmtDateTime(i.publishAt) }, { key: 'title', header: 'Content', cell: (i) => <Link to={`/social/content/${i.id}`} className="hover:underline">{i.title}</Link> }, { key: 'client', header: 'Client', cell: (i) => i.client.name }, { key: 'type', header: 'Type', cell: (i) => i.contentType.name }, { key: 'platforms', header: 'Platforms', cell: (i) => (i.platforms as string[]).join(', ') }, { key: 'statusKey', header: 'Status', cell: (i) => <Badge tone={statusTone(i.statusKey)}>{titleCase(i.statusKey)}</Badge> }]} />
          ) : view === 'kanban' ? (
            <div className="flex gap-3 overflow-x-auto pb-2">{q.data!.states.map((s) => <StatusCol key={s.key} state={s} items={q.data!.data.filter((i) => i.statusKey === s.key)} />)}</div>
          ) : (
            <div className="overflow-hidden rounded-lg border-l border-t border-border bg-surface">
              <div className={`grid ${view === 'day' ? 'grid-cols-1' : 'grid-cols-7'}`}>
                {view !== 'day' && ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="border-b border-r border-border bg-muted/50 px-2 py-1 text-xs font-medium text-subtle">{d}</div>)}
                {days.map((d) => <DayCell key={d} date={d} items={byDay(d)} muted={view === 'month' && d.slice(0, 7) !== anchor.slice(0, 7)} />)}
              </div>
            </div>
          )}
        </DndContext>
      )}
      <Modal open={creating} onOpenChange={setCreating} title="New content item" wide><ResourceForm def={RESOURCE_MAP['content-items']} presets={{ clientId, platforms: ['facebook', 'instagram'] }} onCancel={() => setCreating(false)} onSaved={() => { setCreating(false); qc.invalidateQueries({ queryKey: ['calendar'] }); }} /></Modal>
    </div>
  );
}

// ------------------------------------------------------------------ content detail
export function ContentDetail() {
  const { id } = useParams();
  const cid = Number(id);
  const { can } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['content', cid], queryFn: () => get<{ data: any }>(`/social/content/${cid}`) });
  const [tab, setTab] = useState('preview');
  const [comment, setComment] = useState('');
  const [internalNote, setInternalNote] = useState(true);
  const [trComment, setTrComment] = useState('');
  const [schedule, setSchedule] = useState('');
  const [clientDecision, setClientDecision] = useState<{ decision: string; comment: string; contactName: string } | null>(null);
  const [confirmJob, setConfirmJob] = useState<{ id: number; url: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['content', cid] });
  if (q.isError) return <ErrorState error={q.error} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const c = q.data.data;
  const latest = c.versions[0];
  const assets: number[] = latest?.assetFileIds ?? [];
  const fileById = Object.fromEntries(c.files.map((f: any) => [f.id, f]));
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); refresh(); } catch (e) { toast.error((e as Error).message); } };
  return (
    <div className="space-y-4">
      <PageHeader title={c.title} description={<>{c.client.name} · {c.contentType.name} · {(c.platforms as string[]).join(', ')} · <Badge tone={statusTone(c.statusKey)}>{titleCase(c.statusKey)}</Badge> {c.approvalValid ? <Badge tone="success">Approved v{c.approvedVersion}</Badge> : <Badge tone="warning">Not approved</Badge>}</>} breadcrumbs={<Link to="/social/calendar" className="text-xs text-subtle hover:underline">Content calendar</Link>} actions={<RecordDeleteButtons resource="content-items" record={c} after="/social/calendar" />} />
      <Card title="Workflow">
        <div className="flex flex-wrap items-center gap-2">
          {c.allowedTransitions.map((s: any) => <Button key={s.key} size="sm" variant="outline" onClick={() => run(() => post(`/social/content/${cid}/transition`, { to: s.key, comment: trComment || undefined }), `Moved to ${s.label}`)}>→ {s.label}</Button>)}
          {c.allowedTransitions.length > 0 && <Input placeholder="Comment (required for revisions)" value={trComment} onChange={(e) => setTrComment(e.target.value)} className="max-w-xs" />}
          {c.statusKey === 'client_review' && can('social.content.approve') && <Button size="sm" onClick={() => setClientDecision({ decision: 'APPROVED', comment: '', contactName: '' })}>Record client decision</Button>}
          {['client_approved', 'ready_to_schedule'].includes(c.statusKey) && can('social.publish') && <span className="flex items-center gap-2"><Input type="datetime-local" value={schedule || toLocalInput(c.publishAt)} onChange={(e) => setSchedule(e.target.value)} className="w-auto" aria-label="Reminder date and time" /><Button size="sm" onClick={() => run(() => post(`/social/content/${cid}/schedule`, { scheduledAt: fromLocalInput(schedule || toLocalInput(c.publishAt)) }), 'Reminder scheduled')}><BellRing className="h-4 w-4" />Set reminder</Button></span>}
        </div>
        {c.approvals.find((a: any) => a.status === 'PENDING') && <p className="mt-2 text-sm">Waiting for approval — <Link className="text-primary hover:underline" to={`/approvals/${c.approvals.find((a: any) => a.status === 'PENDING').id}`}>open in Approval Centre</Link></p>}
      </Card>
      <TabsBar value={tab} onChange={setTab} tabs={[{ value: 'preview', label: 'Preview & versions' }, { value: 'brief', label: 'Brief & copy' }, { value: 'publishing', label: 'Reminders & schedule' }, { value: 'discussion', label: 'Comments' }, { value: 'history', label: 'History' }]}>
        <TabPanel value="preview">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2" title={`Version ${latest?.version ?? 1}`} actions={can('social.content.edit') && <><input ref={fileRef} type="file" multiple accept="image/*,video/mp4,video/webm,application/pdf" className="sr-only" onChange={async (e) => { if (!e.target.files?.length) return; const fd = new FormData(); Array.from(e.target.files).forEach((f) => fd.append('files', f)); fd.set('note', 'New design version'); await run(() => api(`/social/content/${cid}/versions`, { method: 'POST', body: fd }), 'Version uploaded'); }} /><Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />Upload new version</Button></>}>
              {!assets.length ? <EmptyState title="No design uploaded yet" /> : <div className="grid gap-3 sm:grid-cols-2">{assets.map((fid) => fileById[fid] && <div key={fid}><AuthedMedia fileId={fid} mime={fileById[fid].mime} className="max-h-[420px] w-full rounded border border-border object-contain" /><button className="mt-1 flex items-center gap-1 text-xs text-primary hover:underline" onClick={() => download(`/files/${fid}/download`)}><Download className="h-3 w-3" />{fileById[fid].filename}</button></div>)}</div>}
              <div className="mt-4 rounded-md bg-muted/50 p-3 text-sm"><p className="font-medium">{c.headline}</p><p className="whitespace-pre-line">{c.caption}</p><p className="mt-1 text-primary">{c.hashtags}</p>{c.callToAction && <p className="mt-1 font-medium">{c.callToAction}</p>}</div>
            </Card>
            <Card title="Version history"><ol className="space-y-2 text-sm">{c.versions.map((v: any) => <li key={v.version} className="border-l-2 border-border pl-2"><span className="font-medium">v{v.version}</span> <span className="text-xs text-subtle">{fmtDateTime(v.createdAt)} · {v.source}</span><p className="text-xs">{v.note}</p>{v.version === c.approvedVersion && c.approvalValid && <Badge tone="success">Approved</Badge>}</li>)}</ol></Card>
          </div>
        </TabPanel>
        <TabPanel value="brief"><Card><ResourceForm def={RESOURCE_MAP['content-items']} record={c} onSaved={refresh} /></Card><p className="mt-2 text-xs text-subtle">Changing the caption, headline, hashtags, call to action, platforms or design clears any approval and cancels scheduled reminders.</p></TabPanel>
        <TabPanel value="publishing">
          <DataTable rows={c.publishJobs} columns={[{ key: 'platform', header: 'Platform' }, { key: 'scheduledAt', header: 'Scheduled', cell: (j) => fmtDateTime(j.scheduledAt) }, { key: 'status', header: 'Status', cell: (j) => <Badge tone={statusTone(j.status)}>{titleCase(j.status)}</Badge> }, { key: 'postUrl', header: 'Post', cell: (j) => j.postUrl ? <a href={j.postUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Open</a> : j.lastError ?? '—' }, { key: 'a', header: '', cell: (j) => can('social.publish') && <span className="flex gap-1">{['MANUAL_PENDING', 'FAILED'].includes(j.status) && <Button size="sm" onClick={() => setConfirmJob({ id: j.id, url: '' })}>Confirm published</Button>}{j.status === 'FAILED' && <Button size="sm" variant="outline" onClick={() => run(() => post(`/social/publish-jobs/${j.id}/retry`), 'Retry queued')}>Retry</Button>}{['QUEUED', 'MANUAL_PENDING', 'FAILED'].includes(j.status) && <Button size="sm" variant="ghost" onClick={() => run(() => post(`/social/publish-jobs/${j.id}/cancel`), 'Cancelled')}>Cancel</Button>}</span> }]} empty={<EmptyState title="Not scheduled yet" />} />
        </TabPanel>
        <TabPanel value="discussion"><Card>
          <ul className="mb-3 space-y-2">{c.comments.map((m: any) => <li key={m.id} className="text-sm"><span className="font-medium">{m.user.name}</span> <span className="text-xs text-subtle">{fmtDateTime(m.createdAt)}{m.isInternal ? ' · internal' : ' · visible to client'}</span><p className="whitespace-pre-line">{m.body}</p></li>)}</ul>
          <div className="flex flex-wrap gap-2"><Textarea value={comment} onChange={(e) => setComment(e.target.value)} className="min-h-[40px] flex-1" /><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={internalNote} onChange={(e) => setInternalNote(e.target.checked)} />Internal only</label><Button disabled={!comment.trim()} onClick={() => run(async () => { await post(`/social/content/${cid}/comments`, { body: comment, internal: internalNote }); setComment(''); }, 'Comment added')}>Post</Button></div>
        </Card></TabPanel>
        <TabPanel value="history"><Card><ol className="space-y-1.5 text-sm">{c.activity.map((a: any) => <li key={a.id}><span className="text-xs text-subtle">{fmtDateTime(a.createdAt)}</span> — {a.body}</li>)}</ol></Card></TabPanel>
      </TabsBar>
      <Modal open={!!clientDecision} onOpenChange={(o) => !o && setClientDecision(null)} title="Record the client's decision" description="Use when the client approved or replied outside the portal (email, WhatsApp, meeting)." footer={<Button onClick={() => run(async () => { await post(`/social/content/${cid}/client-decision`, clientDecision!); setClientDecision(null); }, 'Recorded')}>Save decision</Button>}>
        {clientDecision && <div className="space-y-3"><Field label="Decision"><Select value={clientDecision.decision} onChange={(e) => setClientDecision({ ...clientDecision, decision: e.target.value })}><option value="APPROVED">Approved</option><option value="CHANGES_REQUESTED">Changes requested</option></Select></Field><Field label="Client contact" required><Input value={clientDecision.contactName} onChange={(e) => setClientDecision({ ...clientDecision, contactName: e.target.value })} /></Field><Field label="What they said / evidence" required><Textarea value={clientDecision.comment} onChange={(e) => setClientDecision({ ...clientDecision, comment: e.target.value })} /></Field></div>}
      </Modal>
      <Modal open={!!confirmJob} onOpenChange={(o) => !o && setConfirmJob(null)} title="Confirm manual publishing" footer={<Button disabled={!confirmJob?.url} onClick={() => run(async () => { await post(`/social/publish-jobs/${confirmJob!.id}/confirm`, { url: confirmJob!.url }); setConfirmJob(null); }, 'Marked as published')}>Confirm</Button>}>
        <Field label="Live post URL" required><Input type="url" value={confirmJob?.url ?? ''} onChange={(e) => setConfirmJob({ ...confirmJob!, url: e.target.value })} placeholder="https://…" /></Field>
      </Modal>
    </div>
  );
}

export function PublishingQueue() {
  const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['publish-queue', status], queryFn: () => get<{ data: any[] }>('/social/publish-queue', { status: status || undefined }) });
  return (
    <div>
      <PageHeader title="Posting reminders" description="Scheduled posting reminders and status tracking across client accounts. Mark each item as published once posted." actions={<Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto" aria-label="Status"><option value="">All</option>{['QUEUED', 'MANUAL_PENDING', 'PUBLISHED', 'FAILED', 'CANCELLED'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>} />
      <DataTable loading={q.isLoading} rows={q.data?.data ?? []} columns={[{ key: 'scheduledAt', header: 'Reminder time', cell: (j) => fmtDateTime(j.scheduledAt) }, { key: 'content', header: 'Content', cell: (j) => <Link className="hover:underline" to={`/social/content/${j.contentItemId}`}>{j.contentItem.title}</Link> }, { key: 'client', header: 'Client', cell: (j) => j.contentItem.client.name }, { key: 'platform', header: 'Platform' }, { key: 'status', header: 'Status', cell: (j) => <Badge tone={statusTone(j.status)}>{titleCase(j.status)}</Badge> }, { key: 'err', header: 'Notes', cell: (j) => <span className="text-xs text-danger">{j.lastError ?? ''}</span> }]} empty={<EmptyState title="No posting reminders scheduled" />} />
    </div>
  );
}

export function AdBudgets() {
  const [f, setF] = useState({ clientId: null as number | null, month: today().slice(0, 7) });
  const q = useQuery({ queryKey: ['ads', f], queryFn: () => get<{ data: any[]; totals: any }>('/social/ads/summary', { clientId: f.clientId ?? undefined, month: f.month }) });
  return (
    <div className="space-y-4">
      <PageHeader title="Advertising budgets" actions={<><div className="w-56"><RefSelect resource="clients" value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} placeholder="All clients" /></div><Input type="month" value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} className="w-auto" aria-label="Month" /></>} />
      {q.data && <div className="grid gap-3 sm:grid-cols-5"><Kpi label="Allocated" value={money(q.data.totals.allocated)} /><Kpi label="Spent" value={money(q.data.totals.spent)} /><Kpi label="Remaining" value={money(q.data.totals.remaining)} tone={Number(q.data.totals.remaining) < 0 ? 'danger' : undefined} /><Kpi label="Client-funded" value={money(q.data.totals.clientFunded)} /><Kpi label="Company-funded" value={money(q.data.totals.companyFunded)} /></div>}
      <DataTable loading={q.isLoading} rows={q.data?.data ?? []} columns={[{ key: 'name', header: 'Campaign' }, { key: 'client', header: 'Client' }, { key: 'platform', header: 'Platform' }, { key: 'fundingSource', header: 'Funded by' }, { key: 'allocated', header: 'Budget', align: 'right', cell: (r) => money(r.allocated) }, { key: 'spent', header: 'Spent', align: 'right', cell: (r) => money(r.spent) }, { key: 'usedPct', header: 'Used', align: 'right', cell: (r) => <span className={r.warning === 'over' ? 'text-danger' : r.warning === 'near' ? 'text-warning' : ''}>{r.usedPct === null ? '—' : `${r.usedPct}%`}</span> }, { key: 'reach', header: 'Reach', align: 'right', cell: (r) => num(r.kpis.reach) }, { key: 'ctr', header: 'CTR', align: 'right', cell: (r) => (r.kpis.ctr === null ? '—' : `${r.kpis.ctr}%`) }, { key: 'cpc', header: 'CPC', align: 'right', cell: (r) => (r.kpis.cpc ? money(r.kpis.cpc) : '—') }, { key: 'cpl', header: 'Cost/lead', align: 'right', cell: (r) => (r.kpis.costPerLead ? money(r.kpis.costPerLead) : '—') }, { key: 'roas', header: 'ROAS', align: 'right', cell: (r) => r.kpis.roas ?? '—' }, { key: 'src', header: 'Data', cell: (r) => <span className="text-xs text-subtle">M{r.kpis.sources.MANUAL}/A{r.kpis.sources.API}/E{r.kpis.sources.ESTIMATED}</span> }]} empty={<EmptyState title="No advertising budgets for this filter" />} />
      <p className="text-xs text-subtle">Data: M = manually entered, A = API-synchronised, E = estimated. Ratios appear only where the underlying numbers exist; ROAS needs verified revenue.</p>
      <TabsBar value="budgets" onChange={() => undefined} tabs={[{ value: 'budgets', label: 'Budgets & metrics' }]}><TabPanel value="budgets"><ResourceListPage resourceKey="ad-campaigns" embedded /><div className="mt-6"><ResourceListPage resourceKey="ad-metrics" embedded /></div></TabPanel></TabsBar>
    </div>
  );
}

export function SocialReports() {
  const [f, setF] = useState({ clientId: null as number | null, month: addDays(`${today().slice(0, 7)}-01`, -1).slice(0, 7), recommendations: '', nextStrategy: '' });
  const [report, setReport] = useState<any>(null);
  return (
    <div className="space-y-4">
      <PageHeader title="Monthly client reports" />
      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Client" required><RefSelect resource="clients" value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} /></Field>
          <Field label="Month"><Input type="month" value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} /></Field>
          <Field label="Recommendations"><Textarea value={f.recommendations} onChange={(e) => setF({ ...f, recommendations: e.target.value })} /></Field>
          <Field label="Next month's strategy"><Textarea value={f.nextStrategy} onChange={(e) => setF({ ...f, nextStrategy: e.target.value })} /></Field>
        </div>
        <div className="mt-3 flex gap-2">
          <Button disabled={!f.clientId} onClick={async () => { try { const r = await post<{ data: any }>('/social/reports', f); setReport(r.data.snapshot); toast.success('Report generated'); } catch (e) { toast.error((e as Error).message); } }}>Generate</Button>
          <Button variant="outline" disabled={!f.clientId} onClick={() => download(`/reports/client-monthly/${f.clientId}/${f.month}`, { format: 'pdf' })}>PDF</Button>
          <Button variant="outline" disabled={!f.clientId} onClick={() => download(`/reports/client-monthly/${f.clientId}/${f.month}`, { format: 'xlsx' })}>Excel</Button>
        </div>
      </Card>
      {report && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Deliverables">{report.deliverables.map((d: any) => <p key={d.name} className="text-sm">{d.name}: {d.delivered} of {d.planned} ({d.remaining} remaining)</p>)}</Card>
          <Card title="Performance"><p className="text-sm">Spend {money(report.kpis.spend)} · Reach {num(report.kpis.reach)} · Clicks {num(report.kpis.clicks)} · CTR {report.kpis.ctr ?? '—'}% · Leads {report.kpis.leads}</p><p className="mt-2 text-xs text-subtle">{report.dataNote}</p></Card>
          <Card title="Best performing">{!report.bestPerforming.length ? <EmptyState title="No engagement data recorded" /> : report.bestPerforming.map((b: any) => <p key={b.id} className="text-sm">{b.title} — engagement {b.engagement}</p>)}</Card>
          <Card title="Published content">{report.published.map((p: any) => <p key={p.id} className="text-sm">{fmtDate(p.publishedAt)} · {p.title}</p>)}</Card>
        </div>
      )}
    </div>
  );
}
