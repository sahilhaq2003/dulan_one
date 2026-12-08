/**
 * Lead research workspace (Lead Research Executive) — the in-system version
 * of the "Lead research & communication tracker". Researchers see only their
 * own research. Submit → manager/admin approval → the lead is created
 * automatically and handed over; communication history and evidence stay
 * with the research and are mirrored to the lead timeline.
 */
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, Download, FileSearch, Paperclip, Pencil, Plus, Printer, Search, Send, ShieldCheck, Target, Trash2, TrendingUp, Upload, XCircle } from 'lucide-react';
import { api, get, post, put, del, download, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Badge, Button, EmptyState, ErrorState, Field, Input, Kpi, Modal, PageHeader, Select, Skeleton, Textarea, statusTone } from '@/components/ui';
import { RefSelect } from '@/modules/resources/ResourceForm';
import { cn, fmtDate, fmtDateTime, toLocalInput, fromLocalInput } from '@/lib/utils';

const errMsg = (e: unknown) => (e instanceof ApiError && (e.details as { missing?: string[] })?.missing ? `Complete before submitting: ${(e.details as { missing: string[] }).missing.join(' · ')}` : (e as Error).message);
const STATUS_HELP: Record<string, string> = {
  Draft: 'Complete the research and submit it for approval.',
  Submitted: 'Waiting for a manager or administrator to approve. The lead is created automatically on approval.',
  'Changes requested': 'Your manager asked for changes — update the research and submit again.',
  Approved: 'Approved — the lead is in DP ONE. Log every message and reply below.',
  Rejected: 'Rejected — no outreach for this business.',
};

/* ------------------------------------------------------------------ dashboard */

export function ResearchHome({ embedded }: { embedded?: boolean }) {
  const { me } = useAuth();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const scope = sp.get('scope') === 'all' ? 'all' : 'mine';
  const [status, setStatus] = useState(sp.get('status') ?? '');
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: ['research', scope, status, q], queryFn: () => get<{ data: any[]; metrics: any; reviewer: boolean; pendingApproval?: number }>('/research', { scope, status, q }) });
  const [busy, setBusy] = useState(false);
  const d = list.data;
  const create = async () => { setBusy(true); try { const r = await post<{ data: { id: number } }>('/research', {}); nav(`/research/${r.data.id}`); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } };
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="space-y-4">
      <PageHeader title={embedded ? `${greeting}, ${me?.name.split(' ')[0] ?? ''}` : 'Lead research'} description={embedded ? 'Your research workspace — find suitable businesses, record evidence, submit for approval and track outreach.' : 'Research businesses, record the evidence, and submit for approval — the lead is created automatically when a manager approves.'}
        actions={<Button loading={busy} onClick={create}><Plus className="h-4 w-4" />New research</Button>} />
      {d?.reviewer && (
        <div className="flex flex-wrap gap-2">
          {[{ v: 'mine', l: 'My research' }, { v: 'all', l: 'All research' }].map((t) => <Button key={t.v} size="sm" variant={scope === t.v && status !== 'Submitted' ? 'primary' : 'outline'} onClick={() => { setStatus(''); setSp({ scope: t.v }, { replace: true }); }}>{t.l}</Button>)}
          <Button size="sm" variant={status === 'Submitted' && scope === 'all' ? 'primary' : 'outline'} onClick={() => { setStatus('Submitted'); setSp({ scope: 'all', status: 'Submitted' }, { replace: true }); }}><ShieldCheck className="h-4 w-4" />Awaiting approval{d.pendingApproval ? <Badge tone="warning" className="ml-1">{d.pendingApproval}</Badge> : null}</Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={scope === 'all' ? 'Research records' : 'My research'} value={d?.metrics.total ?? '—'} icon={<FileSearch />} />
        <Kpi label="Contacted leads" value={d?.metrics.contacted ?? '—'} icon={<Send />} info="Has sent or received communication, or a contacted / replied / meeting / converted status." />
        <Kpi label="Converted leads" value={d?.metrics.converted ?? '—'} tone="success" icon={<Target />} info="Marked Converted only after the paid agreement is confirmed." />
        <Kpi label="Actual conversion rate" value={d?.metrics.rate != null ? `${d.metrics.rate}%` : '—'} icon={<TrendingUp />} info="Converted ÷ contacted × 100. Not a forecast." />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative sm:w-72"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-subtle" /><Input className="pl-8" placeholder="Search business, industry, town…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select className="sm:w-56" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{['Draft', 'Submitted', 'Changes requested', 'Approved', 'Rejected'].map((s) => <option key={s}>{s}</option>)}</Select>
      </div>
      {list.isError ? <ErrorState error={list.error} retry={() => list.refetch()} /> : list.isLoading ? <Skeleton className="h-48" /> : !d?.data.length ? (
        <EmptyState icon={<FileSearch className="h-8 w-8" />} title={status ? 'Nothing here' : 'No research yet'} body={status ? 'Try another filter.' : 'Start with “New research” — one record per business.'} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {d.data.map((r) => (
            <Link key={r.id} to={`/research/${r.id}`} className="group flex flex-col rounded-lg border border-border bg-surface p-3.5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate font-medium group-hover:text-primary">{r.name}</p><p className="truncate text-xs text-subtle">{[r.industry, r.location].filter(Boolean).join(' · ') || 'No details yet'}</p></div>
                <Badge tone={statusTone(r.status === 'Submitted' ? 'pending' : r.status)}>{r.status === 'Submitted' ? 'Awaiting approval' : r.status}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                {r.priority !== 'Not assessed' && <Badge tone={r.priority === 'High' ? 'danger' : r.priority === 'Medium' ? 'warning' : 'neutral'}>{r.priority}</Badge>}
                {r.status === 'Approved' && <Badge tone="primary">{r.trackerStatus}</Badge>}
                {r.lead && <span className="text-subtle">Lead {r.lead.referenceNo}</span>}
              </div>
              <p className="mt-auto pt-2 text-[11px] text-subtle">{r.referenceNo}{scope === 'all' && r.researcher ? ` · ${r.researcher}` : ''} · {r.sent} sent · {r.replies} replies{r.followUpDate ? ` · follow-up ${fmtDate(r.followUpDate)}` : ''}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ form */

type F = Record<string, any>;
const FIELD_KEYS = ['campaignId', 'name', 'industry', 'location', 'phone', 'email', 'decisionMaker', 'website', 'maps', 'social', 'linkedin', 'chosen', 'gap', 'solution', 'whyWorks', 'priority', 'priorityReason', 'conversionEstimate', 'conversionBasis', 'services', 'outboundChannel', 'outboundTarget', 'outboundApproach', 'openingMessage', 'keyPoints', 'handoverTo', 'handoverUserId', 'trackerStatus', 'followUpDate', 'nextAction', 'sources'] as const;
const pick = (r: F): F => Object.fromEntries(FIELD_KEYS.map((k) => [k, r[k] ?? (k === 'services' ? [] : k === 'campaignId' || k === 'handoverUserId' || k === 'conversionEstimate' ? null : '')]));

function Section({ n, title, hint, children }: { n: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-4 print:break-inside-avoid print:border-0 print:p-0">
      <h2 className="text-base font-semibold text-fg"><span className="text-primary">{n} /</span> {title}</h2>
      {hint && <p className="mt-0.5 text-xs text-subtle">{hint}</p>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}
const Wide = ({ children }: { children: ReactNode }) => <div className="sm:col-span-2">{children}</div>;

export function ResearchForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const { me } = useAuth();
  const q = useQuery({ queryKey: ['research', 'detail', id], queryFn: () => get<{ data: any }>(`/research/${id}`) });
  const r = q.data?.data;
  const [f, setF] = useState<F | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  useEffect(() => { if (r && !dirty) setF(pick(r)); }, [r]); // eslint-disable-line react-hooks/exhaustive-deps
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (!r || !f) return <div className="space-y-3"><Skeleton className="h-10 w-80" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div>;
  const ro = !r.can.edit;
  const trackingEditable = r.can.edit || (r.status === 'Approved' && r.researcherId === me?.id);
  const set = (k: string, v: unknown) => { setF((x) => ({ ...x!, [k]: v })); setDirty(true); };
  const T = (k: string, label: string, opts: { area?: boolean; placeholder?: string; required?: boolean; help?: string; type?: string; editable?: boolean } = {}) => (
    <Field label={label} required={opts.required} help={opts.help}>
      {opts.area
        ? <Textarea value={f[k] ?? ''} disabled={opts.editable ? !trackingEditable : ro} placeholder={opts.placeholder} onChange={(e) => set(k, e.target.value)} className="min-h-[72px]" />
        : <Input type={opts.type ?? 'text'} value={f[k] ?? ''} disabled={opts.editable ? !trackingEditable : ro} placeholder={opts.placeholder} onChange={(e) => set(k, e.target.value)} />}
    </Field>
  );
  async function save(quiet = false) {
    const body: F = { ...f };
    if (!r.can.edit) for (const k of Object.keys(body)) if (!['trackerStatus', 'followUpDate', 'nextAction'].includes(k)) delete body[k];
    body.conversionEstimate = body.conversionEstimate === '' || body.conversionEstimate == null ? null : Number(body.conversionEstimate);
    if (body.followUpDate === '') body.followUpDate = null;
    if (body.name !== undefined && !String(body.name).trim()) body.name = 'Untitled research';
    await put(`/research/${r.id}`, body);
    setDirty(false);
    if (!quiet) toast.success('Saved');
    await q.refetch();
  }
  const run = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast.success(ok); setDirty(false); await q.refetch(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); } };
  return (
    <div className="space-y-4 print:space-y-2">
      <PageHeader
        breadcrumbs={<Link to="/research" className="text-xs text-subtle hover:text-primary print:hidden">Lead research</Link>}
        title={<span className="flex flex-wrap items-center gap-2">{r.name}<Badge tone={statusTone(r.status === 'Submitted' ? 'pending' : r.status)}>{r.status === 'Submitted' ? 'Awaiting approval' : r.status}</Badge></span>}
        description={`${r.referenceNo} · researcher ${r.researcherName ?? '—'} · started ${fmtDate(r.createdAt)}${r.submittedAt ? ` · submitted ${fmtDate(r.submittedAt)}` : ''}`}
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" />Print / PDF</Button>
          {r.can.remove && <Button variant="outline" size="sm" onClick={() => run(async () => { await del(`/research/${r.id}`); nav('/research'); }, 'Draft deleted')}><Trash2 className="h-4 w-4" />Delete draft</Button>}
          {(r.can.edit || trackingEditable) && <Button variant="outline" size="sm" loading={busy} disabled={!dirty} onClick={() => run(() => save(true), 'Saved')}>Save</Button>}
          {r.can.submit && <Button size="sm" loading={busy} onClick={() => run(async () => { if (dirty) await save(true); await post(`/research/${r.id}/submit`); }, 'Submitted for approval')}><Send className="h-4 w-4" />Submit for approval</Button>}
          {r.can.review && <Button size="sm" onClick={() => setReviewOpen(true)}><ShieldCheck className="h-4 w-4" />Review</Button>}
        </div>}
      />
      <div className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm print:hidden', r.status === 'Approved' ? 'border-success/40 bg-success/5' : r.status === 'Rejected' ? 'border-danger/40 bg-danger/5' : r.status === 'Changes requested' ? 'border-warning/40 bg-warning/5' : 'border-primary/30 bg-primary/5')}>
        {r.status === 'Approved' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : r.status === 'Rejected' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}
        <span>{STATUS_HELP[r.status]}{r.lead && <> Lead <b>{r.lead.referenceNo}</b>{r.handoverUserName ? ` · handed to ${r.handoverUserName}` : r.handoverTo === 'manager' ? ' · in the manager queue' : ''}.</>}</span>
      </div>
      {dirty && <p className="text-xs text-warning print:hidden">Unsaved changes</p>}

      <Section n="01" title="Business & contact details">
        {T('name', 'Business name', { required: true })}
        {T('industry', 'Industry / category', { required: true, placeholder: 'e.g. Hardware, Tourism, Restaurant' })}
        {T('location', 'Location / town', { required: true })}
        {T('decisionMaker', 'Decision-maker / role')}
        {T('phone', 'Public phone', { placeholder: '07X XXX XXXX', help: 'Phone or email is required.' })}
        {T('email', 'Public email', { type: 'email' })}
      </Section>

      <Section n="02" title="Digital presence">
        {T('website', 'Website URL / key finding', { area: true })}
        {T('maps', 'Google Maps rating / reviews / link', { area: true })}
        {T('social', 'Facebook / Instagram links & activity', { area: true })}
        {T('linkedin', 'LinkedIn / existing system evidence', { area: true })}
      </Section>

      <Section n="03" title="Opportunity & qualification" hint="Separate evidence from assumptions. Estimated conversion likelihood is a researcher judgment, not a measured conversion rate.">
        <Wide>{T('chosen', 'Why did you choose this business?', { area: true, required: true, placeholder: 'Industry fit, business size, growth signals or a specific opportunity.' })}</Wide>
        <Wide>{T('gap', 'What is the problem? / observed gap and evidence', { area: true, required: true, placeholder: 'Describe what was observed, where, and what still needs confirmation.' })}</Wide>
        <Wide>{T('solution', 'Recommended solution / requirement to confirm', { area: true, required: true, placeholder: 'Match the service to the problem, not just a generic package.' })}</Wide>
        <Wide>{T('whyWorks', 'Why do you think our solution and outreach will work?', { area: true, placeholder: 'Expected client benefit, relevant evidence and assumptions to validate.' })}</Wide>
        <Field label="Lead priority" required><Select value={f.priority} disabled={ro} onChange={(e) => set('priority', e.target.value)}>{['Not assessed', 'High', 'Medium', 'Low'].map((s) => <option key={s}>{s}</option>)}</Select></Field>
        {T('priorityReason', 'Reason for priority')}
        <Field label="Estimated chance of conversion (%) — optional" help="Leave blank if insufficient evidence."><Input type="number" min={0} max={100} step={1} value={f.conversionEstimate ?? ''} disabled={ro} onChange={(e) => set('conversionEstimate', e.target.value === '' ? null : Math.max(0, Math.min(100, Math.round(Number(e.target.value)))))} /></Field>
        {T('conversionBasis', 'Basis for estimate / buying signals / unknowns', { area: true, placeholder: 'Need, access to decision-maker, budget and timing; mark unknowns.' })}
        <Wide>
          <fieldset><legend className="mb-1.5 text-xs font-medium text-subtle">Recommended services <span className="text-danger">*</span></legend>
            <div className="flex flex-wrap gap-2">{r.options.services.map((s: string) => {
              const on = (f.services ?? []).includes(s);
              return <label key={s} className={cn('flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors', on ? 'border-primary bg-primary/5 text-primary' : 'border-border', ro && 'cursor-default opacity-70')}><input type="checkbox" checked={on} disabled={ro} onChange={() => set('services', on ? f.services.filter((x: string) => x !== s) : [...(f.services ?? []), s])} />{s}</label>;
            })}</div>
          </fieldset>
        </Wide>
      </Section>

      <Section n="04" title="Outbound strategy & special key points" hint="Give the outbound executive a clear, personalised approach before contacting the business.">
        <Field label="Recommended first-contact channel"><Select value={f.outboundChannel} disabled={ro} onChange={(e) => set('outboundChannel', e.target.value)}>{['Not decided', 'Email', 'LinkedIn', 'WhatsApp', 'Phone', 'Other'].map((s) => <option key={s}>{s}</option>)}</Select></Field>
        {T('outboundTarget', 'Who to contact / role / public contact or profile', { placeholder: 'Name or role, verified business contact details, preferred person.' })}
        <Wide>{T('outboundApproach', 'How should the outbound executive approach this lead?', { area: true, required: true, placeholder: 'First channel, value proposition, discovery question and next step.' })}</Wide>
        <Wide>{T('openingMessage', 'Personalised opening message / call hook', { area: true, placeholder: 'A short business-specific opener; avoid unsupported claims.' })}</Wide>
        <Wide>{T('keyPoints', 'Special key points to remember', { area: true, placeholder: 'Existing vendor, current systems, objections, budget, timing, language, restrictions or promises.' })}</Wide>
      </Section>

      <Section n="05" title="Handover & next action" hint="Record verified findings; mark unknowns as not verified. Outreach starts only after approval; stop on opt-out.">
        <Field label="DP ONE lead ID"><Input value={r.lead?.referenceNo ?? 'Created automatically on approval'} disabled /></Field>
        <Field label="Outreach approval reference"><Input value={r.approvalRef ?? (r.status === 'Submitted' ? 'Awaiting approval' : '—')} disabled /></Field>
        <Field label="Campaign"><Select value={f.campaignId ?? ''} disabled={ro} onChange={(e) => set('campaignId', e.target.value ? Number(e.target.value) : null)}><option value="">No campaign</option>{r.campaigns.filter((c: any) => c.kind === 'industry').map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="After approval, hand the lead to"><Select value={f.handoverTo} disabled={ro} onChange={(e) => set('handoverTo', e.target.value)}><option value="manager">Sales manager queue</option><option value="researcher">Me — I will contact by email / LinkedIn</option><option value="user">A specific outbound representative</option></Select></Field>
        {f.handoverTo === 'user' && <Field label="Outbound representative" required><RefSelect resource="users" value={f.handoverUserId} onChange={(v) => set('handoverUserId', v)} disabled={ro} /></Field>}
        <Field label="Current lead status"><Select value={f.trackerStatus} disabled={!trackingEditable} onChange={(e) => set('trackerStatus', e.target.value)}>{r.options.trackerStatuses.map((s: string) => <option key={s}>{s}</option>)}</Select></Field>
        {T('followUpDate', 'Next follow-up date', { type: 'date', editable: true })}
        <Wide>{T('nextAction', 'Next action / preferred channel', { area: true, editable: true })}</Wide>
        <Wide>{T('sources', 'Key source links / verification notes', { area: true, required: true })}</Wide>
      </Section>

      <Communication r={r} refresh={() => q.refetch()} />
      <ReviewModal open={reviewOpen} onOpenChange={setReviewOpen} r={r} onDone={() => { setReviewOpen(false); q.refetch(); }} />
      <p className="text-center text-[11px] text-subtle">INTERNAL USE / DULAN PROGICIEL (PVT) LTD · Restrict access to authorised staff.</p>
    </div>
  );
}

function ReviewModal({ open, onOpenChange, r, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; r: any; onDone: () => void }) {
  const [notes, setNotes] = useState('');
  const [handoverTo, setHandoverTo] = useState(r.handoverTo);
  const [userId, setUserId] = useState<number | null>(r.handoverUserId);
  const [campaignId, setCampaignId] = useState<number | null>(r.campaignId);
  const [busy, setBusy] = useState(false);
  async function decide(decision: 'approve' | 'changes' | 'reject') {
    setBusy(true);
    try {
      const res = await post<{ data?: { lead: { referenceNo: string }; linked: boolean } }>(`/research/${r.id}/review`, { decision, notes: notes || undefined, handoverTo, handoverUserId: handoverTo === 'user' ? userId : null, campaignId });
      toast.success(decision === 'approve' ? `Approved — ${res.data?.linked ? 'linked to existing' : 'created'} lead ${res.data?.lead.referenceNo}` : decision === 'reject' ? 'Research rejected' : 'Changes requested');
      onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Review research" description="Approving creates the CRM lead (or links an existing one) and allows outreach. Check the evidence and sources first." wide
      footer={<><Button variant="outline" loading={busy} onClick={() => decide('reject')}><XCircle className="h-4 w-4" />Reject</Button><Button variant="outline" loading={busy} onClick={() => decide('changes')}><Pencil className="h-4 w-4" />Request changes</Button><Button loading={busy} onClick={() => decide('approve')}><CheckCircle2 className="h-4 w-4" />Approve & create lead</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Campaign"><Select value={campaignId ?? ''} onChange={(e) => setCampaignId(e.target.value ? Number(e.target.value) : null)}><option value="">No campaign</option>{r.campaigns.filter((c: any) => c.kind === 'industry').map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Hand the lead to"><Select value={handoverTo} onChange={(e) => setHandoverTo(e.target.value)}><option value="manager">Sales manager queue (unassigned)</option><option value="researcher">The researcher ({r.researcherName})</option><option value="user">A specific outbound representative</option></Select></Field>
        {handoverTo === 'user' && <Field label="Outbound representative"><RefSelect resource="users" value={userId} onChange={setUserId} /></Field>}
        <div className="sm:col-span-2"><Field label="Notes" help="Required to reject or request changes."><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ communication history */

const nowLocal = () => toLocalInput(new Date().toISOString());
const EMPTY = () => ({ direction: 'sent', channel: 'Email', at: nowLocal(), contact: '', message: '', outcome: 'Not specified', followUp: '', nextAction: '' });

function Communication({ r, refresh }: { r: any; refresh: () => void }) {
  const [e, setE] = useState(EMPTY);
  const [editId, setEditId] = useState<number | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const entries = useMemo(() => [...r.entries].sort((a: any, b: any) => String(a.at).localeCompare(String(b.at))), [r.entries]);
  const shown = entries.filter((x: any) => filter === 'all' || x.direction === filter);
  const counts = `${entries.filter((x: any) => x.direction === 'sent').length} sent · ${entries.filter((x: any) => x.direction === 'received').length} replies · ${entries.reduce((n: number, x: any) => n + x.files.length, 0)} files`;
  const outreachLocked = !r.can.outreach;
  const reset = () => { setE(EMPTY()); setEditId(null); setFiles([]); if (fileRef.current) fileRef.current.value = ''; };
  useEffect(() => { if (outreachLocked) setE((x) => ({ ...x, direction: 'note', channel: 'Other' })); }, [outreachLocked]);
  async function submit() {
    if (!e.message.trim() && !files.length) { toast.error('Enter a message or attach proof.'); return; }
    if (files.some((x) => x.size > 15 * 1024 * 1024)) { toast.error('A file exceeds the 15 MB limit.'); return; }
    setBusy(true);
    try {
      const body = { ...e, at: fromLocalInput(e.at), followUp: e.followUp || null, contact: e.contact || null, nextAction: e.nextAction || null };
      const saved = editId ? await put<{ data: { id: number } }>(`/research/${r.id}/entries/${editId}`, body) : await post<{ data: { id: number } }>(`/research/${r.id}/entries`, body);
      if (files.length) {
        const fd = new FormData(); fd.set('entityType', 'research_entry'); fd.set('entityId', String(saved.data.id)); files.forEach((x) => fd.append('files', x));
        await api('/files', { method: 'POST', body: fd });
      }
      toast.success(editId ? 'Entry updated' : 'Communication and evidence added');
      reset(); refresh();
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  }
  const edit = (x: any) => { setEditId(x.id); setE({ direction: x.direction, channel: x.channel, at: toLocalInput(x.at), contact: x.contact ?? '', message: x.message ?? '', outcome: x.outcome, followUp: x.followUp ?? '', nextAction: x.nextAction ?? '' }); formRef.current?.scrollIntoView({ behavior: 'smooth' }); };
  return (
    <section className="rounded-lg border border-border bg-surface p-4 print:border-0 print:p-0">
      <h2 className="text-base font-semibold"><span className="text-primary">06 /</span> Communication history & uploaded evidence</h2>
      <p className="mt-0.5 text-xs text-subtle print:hidden">Add a new entry for every outgoing message or incoming reply, including follow-ups. Never overwrite earlier communication. Entries also appear on the lead’s timeline.</p>
      {r.can.log && (
        <div ref={formRef} className="mt-3 rounded-lg border border-border bg-muted/30 p-3 print:hidden">
          <p className="mb-2 text-sm font-medium">{editId ? 'Edit communication' : 'Add communication'}</p>
          {outreachLocked && <p className="mb-2 text-xs text-warning">Outreach messages can be logged after approval. You can add research notes now.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Direction"><Select value={e.direction} onChange={(ev) => setE({ ...e, direction: ev.target.value })}><option value="sent" disabled={outreachLocked}>Sent by our team</option><option value="received" disabled={outreachLocked}>Received from client</option><option value="note">Call / meeting / research note</option></Select></Field>
            <Field label="Channel"><Select value={e.channel} onChange={(ev) => setE({ ...e, channel: ev.target.value })}>{r.options.channels.map((c: string) => <option key={c}>{c}</option>)}</Select></Field>
            <Field label="Date & time"><Input type="datetime-local" value={e.at} onChange={(ev) => setE({ ...e, at: ev.target.value })} /></Field>
            <Field label="Contact / recipient"><Input value={e.contact} placeholder="Email, name or profile" onChange={(ev) => setE({ ...e, contact: ev.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Subject / message / reply"><Textarea value={e.message} placeholder="Paste the actual message or summarise it accurately" onChange={(ev) => setE({ ...e, message: ev.target.value })} /></Field></div>
            <Field label="Response / outcome"><Select value={e.outcome} onChange={(ev) => setE({ ...e, outcome: ev.target.value })}>{r.options.outcomes.map((c: string) => <option key={c}>{c}</option>)}</Select></Field>
            <Field label="Follow-up date"><Input type="date" value={e.followUp} onChange={(ev) => setE({ ...e, followUp: ev.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Next action"><Textarea value={e.nextAction} className="min-h-[56px]" placeholder="What should the next team member do?" onChange={(ev) => setE({ ...e, nextAction: ev.target.value })} /></Field></div>
            <div className="sm:col-span-2">
              <input ref={fileRef} type="file" multiple accept="image/*,.pdf,.eml,.msg,.txt,.doc,.docx" className="sr-only" onChange={(ev) => setFiles(Array.from(ev.target.files ?? []))} />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />Upload screenshots, emails or other proof</Button>
              {files.length > 0 && <p className="mt-1 text-xs text-subtle">{files.map((x) => x.name).join(', ')}</p>}
              <p className="mt-1 text-[11px] text-subtle">Multiple files per entry, max 15 MB each. Attach sent proof to outgoing entries and reply proof to incoming entries.</p>
            </div>
          </div>
          <div className="mt-3 flex gap-2"><Button loading={busy} onClick={submit}>{editId ? 'Save changes' : 'Add to history'}</Button>{editId && <Button variant="outline" onClick={reset}>Cancel edit</Button>}</div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <span className="text-xs font-medium text-subtle">{counts}</span>
        <Select className="w-52" aria-label="Filter communication" value={filter} onChange={(ev) => setFilter(ev.target.value)}><option value="all">All communications</option><option value="sent">Sent only</option><option value="received">Client replies only</option><option value="note">Notes only</option></Select>
      </div>
      <div className="mt-2 space-y-2">
        {!shown.length ? <div className="rounded-lg border border-dashed border-border p-5 text-center text-sm text-subtle">No communication entries yet.</div> : shown.map((x: any) => (
          <article key={x.id} className={cn('rounded-lg border border-border border-l-4 p-3 text-sm print:break-inside-avoid', x.direction === 'received' ? 'border-l-danger/70' : x.direction === 'sent' ? 'border-l-primary' : 'border-l-border')}>
            <div className="flex items-start justify-between gap-2">
              <div><p className="text-xs font-semibold uppercase tracking-wide">{x.direction === 'sent' ? 'Sent by our team' : x.direction === 'received' ? 'Client reply' : 'Note'} · {x.channel}</p><p className="text-xs text-subtle">{fmtDateTime(x.at)}{x.contact ? ` · ${x.contact}` : ''}{x.user ? ` · ${x.user}` : ''}</p></div>
              {r.can.log && <div className="flex shrink-0 gap-1 print:hidden"><Button size="icon" variant="ghost" aria-label="Edit" onClick={() => edit(x)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label="Delete" onClick={async () => { if (!confirm('Delete this communication and its attached evidence?')) return; try { await del(`/research/${r.id}/entries/${x.id}`); refresh(); } catch (err) { toast.error(errMsg(err)); } }}><Trash2 className="h-4 w-4" /></Button></div>}
            </div>
            {x.message && <p className="mt-1.5 whitespace-pre-wrap break-words">{x.message}</p>}
            <p className="mt-1 text-xs text-subtle">Outcome: {x.outcome}{x.followUp ? ` · Follow-up: ${fmtDate(x.followUp)}` : ''}{x.nextAction ? ` · Next: ${x.nextAction}` : ''}</p>
            {x.files.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{x.files.map((fl: any) => (
              <button key={fl.id} type="button" onClick={() => download(`/files/${fl.id}/download`, undefined, true)} className="inline-flex max-w-[220px] items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs hover:bg-muted"><Paperclip className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{fl.filename}</span><Download className="h-3 w-3 shrink-0 text-subtle" /></button>
            ))}</div>}
          </article>
        ))}
      </div>
    </section>
  );
}

