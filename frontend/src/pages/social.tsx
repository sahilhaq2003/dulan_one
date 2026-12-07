import { useMemo, useState, useRef } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DndContext, DragEndEvent, useDraggable, useDroppable, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Upload, Download, BellRing } from 'lucide-react';
import { RESOURCE_MAP } from '@dulan/domain';
import { api, get, post, patch, download } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Kpi, Modal, PageHeader, Select, Skeleton, TabsBar, TabPanel, Textarea, statusTone } from '@/components/ui';
import { ResourceForm, RefSelect } from '@/modules/resources/ResourceForm';
import { ResourceListPage } from '@/modules/resources/ResourcePages';
import { AuthedMedia } from '@/modules/shared/FilesPanel';
import { addDays, fmtDate, fmtDateTime, money, num, today, titleCase, toLocalInput, fromLocalInput } from '@/lib/utils';

export function SocialOverview() {
  const nav = useNavigate();
  const d = useQuery({ queryKey: ['dashboard', 'social'], queryFn: () => get<{ data: any }>('/dashboard/company') });
  const queue = useQuery({ queryKey: ['publish-queue', 'FAILED'], queryFn: () => get<{ data: any[] }>('/social/publish-queue', { status: 'MANUAL_PENDING' }) });
  const s = d.data?.data.social;
  return (
    <div className="space-y-4">
      <PageHeader title="Marketing overview" actions={<Link to="/social/calendar?new=1"><Button>New content</Button></Link>} />
      {s ? <div className="grid gap-3 sm:grid-cols-4"><Kpi label="Active campaigns" value={s.activeCampaigns} onClick={() => nav('/r/campaigns')} /><Kpi label="Scheduled" value={s.scheduledContent} onClick={() => nav('/social/calendar')} /><Kpi label="Awaiting approval" value={s.awaitingApproval} tone={s.awaitingApproval ? 'warning' : undefined} onClick={() => nav('/approvals?type=social_post')} /><Kpi label="Failed publishing" value={s.failedPublishing} tone={s.failedPublishing ? 'danger' : undefined} onClick={() => nav('/social/publishing')} /></div> : <Skeleton className="h-24" />}
      <Card title="Upcoming posting reminders">{!queue.data?.data.length ? <EmptyState title="No posting reminders due" /> : <ul className="text-sm">{queue.data.data.slice(0, 10).map((j) => <li key={j.id} className="flex justify-between border-b border-border py-1.5 last:border-0"><Link to={`/social/content/${j.contentItemId}`} className="hover:underline">{j.contentItem.title} · {j.contentItem.client.name}</Link><span className="text-subtle">{j.platform} · {fmtDateTime(j.scheduledAt)}</span></li>)}</ul>}</Card>
      <div className="grid gap-3 sm:grid-cols-3">
        {[['Client accounts', '/r/social-profiles'], ['Monthly plans', '/r/marketing-plans'], ['Research', '/r/research'], ['Campaigns', '/r/campaigns'], ['Advertising budgets', '/social/ads'], ['Monthly reports', '/social/reports']].map(([l, to]) => <Link key={to} to={to} className="rounded-lg border border-border bg-surface p-4 text-sm font-medium hover:border-primary/50">{l} →</Link>)}
      </div>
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
      <PageHeader title={c.title} description={<>{c.client.name} · {c.contentType.name} · {(c.platforms as string[]).join(', ')} · <Badge tone={statusTone(c.statusKey)}>{titleCase(c.statusKey)}</Badge> {c.approvalValid ? <Badge tone="success">Approved v{c.approvedVersion}</Badge> : <Badge tone="warning">Not approved</Badge>}</>} breadcrumbs={<Link to="/social/calendar" className="text-xs text-subtle hover:underline">Content calendar</Link>} />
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
