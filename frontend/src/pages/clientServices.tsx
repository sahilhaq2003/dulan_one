/**
 * Client profile → Services: assign a package or create a custom service for an
 * existing client, renew it as a new cycle (previous cycles stay as history),
 * agreements, billing schedule, agreement/payment gates for the cycle's project,
 * and the client's ad budget ledger.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, FileSignature, History, Plus, RefreshCw, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { CYCLE_TASK_KINDS, cycleWeeks } from '@dulan/domain';
import { get, post, put, patch, del } from '@/lib/api';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Kpi, Modal, Select, Skeleton, Textarea, statusTone } from '@/components/ui';
import { RefSelect } from '@/modules/resources/ResourceForm';
import { FilesPanel } from '@/modules/shared/FilesPanel';
import { money, fmtDate, today, titleCase } from '@/lib/utils';

const CYCLES = ['one-time', 'weekly', 'monthly', 'quarterly', 'yearly'];
const PROJECT_TYPES = ['social_media', 'digital_marketing', 'website', 'software', 'business_system', 'automation', 'custom'];
const CURRENT = ['Active', 'Paused'];
const amountOk = (v: string) => /^\d+(\.\d{1,2})?$/.test(v.trim());
const errMsg = (e: unknown) => (e as Error).message;

type Data = {
  subscriptions: any[];
  unassignedPackages: any[];
  adBudget: { entries: any[]; totals: { funded: string; spent: string; charged: string; balance: string } };
  permissions: { manage: boolean; payment: boolean; ads: boolean; finance: boolean };
};

type DialogState =
  | { kind: 'assign'; packageId?: number | null }
  | { kind: 'custom' }
  | { kind: 'renew'; sub: any }
  | { kind: 'billing'; sub: any }
  | { kind: 'agreements'; sub: any }
  | { kind: 'edit'; sub: any }
  | null;

export function ClientServicesPanel({ clientId }: { clientId: number }) {
  const qc = useQueryClient();
  const key = ['client-services', String(clientId)];
  const q = useQuery({ queryKey: key, queryFn: () => get<{ data: Data }>(`/clients/${clientId}/services`) });
  const [dialog, setDialog] = useState<DialogState>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['client-ws', String(clientId)] }); };
  if (q.isError) return <ErrorState error={q.error} />;
  if (!q.data) return <Skeleton className="h-64" />;
  const d = q.data.data;
  const current = d.subscriptions.filter((s) => CURRENT.includes(s.status));
  const previous = d.subscriptions.filter((s) => !CURRENT.includes(s.status));
  const close = () => setDialog(null);

  async function setCondition(sub: any, body: { agreementAccepted?: boolean; paymentConfirmed?: boolean }) {
    try {
      const r = await post<{ data: { projectsStarted: number } }>(`/client-services/${sub.id}/conditions`, body);
      toast.success(r.data.projectsStarted ? 'Conditions met — project started' : 'Saved');
      refresh();
    } catch (e) { toast.error(errMsg(e)); }
  }

  return (
    <div className="space-y-4">
      {d.permissions.manage && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setDialog({ kind: 'assign' })}><Plus className="h-4 w-4" aria-hidden />Assign service package</Button>
          <Button variant="outline" onClick={() => setDialog({ kind: 'custom' })}><Plus className="h-4 w-4" aria-hidden />Create custom service</Button>
        </div>
      )}

      {d.unassignedPackages.length > 0 && (
        <Card title="Custom packages made for this client" description="These packages are linked to the client but not assigned yet. Assign one to start its service cycle.">
          <ul className="divide-y divide-border text-sm">
            {d.unassignedPackages.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-medium">{p.name}</span> <span className="text-subtle">· {p.code ?? '—'} · {p.billingCycle} · {money(p.netPrice)}</span></span>
                {d.permissions.manage && <Button size="sm" onClick={() => setDialog({ kind: 'assign', packageId: p.id })}>Assign</Button>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {!current.length ? (
        <Card><EmptyState title="No active services" body={d.permissions.manage ? 'Assign a package or create a custom service for this client — no new lead or client is needed.' : undefined} /></Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {current.map((s) => <ServiceCard key={s.id} sub={s} perms={d.permissions} onAction={(kind) => setDialog({ kind, sub: s } as DialogState)} onCondition={(b) => setCondition(s, b)} />)}
        </div>
      )}

      <Card title={<span className="inline-flex items-center gap-1.5"><History className="h-4 w-4" aria-hidden />Previous service cycles</span>}>
        {!previous.length ? <EmptyState title="No previous cycles yet" body="When a service is renewed, the earlier cycle is kept here with its project and billing." /> : (
          <DataTable rows={previous} columns={[
            { key: 'cycleNo', header: 'Cycle', cell: (r: any) => `#${r.cycleNo}` },
            { key: 'package', header: 'Package', cell: (r: any) => r.package.name },
            { key: 'period', header: 'Period', cell: (r: any) => `${fmtDate(r.startDate)} – ${fmtDate(r.endDate ?? r.renewalDate)}` },
            { key: 'billingCycle', header: 'Billing' },
            { key: 'price', header: 'Price', align: 'right', cell: (r: any) => money(r.price) },
            { key: 'status', header: 'Status', cell: (r: any) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
            { key: 'project', header: 'Project', cell: (r: any) => r.projects.map((p: any) => <Link key={p.id} to={`/projects/${p.id}`} className="mr-2 text-primary hover:underline">{p.referenceNo}</Link>) },
            { key: 'files', header: '', cell: (r: any) => <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'agreements', sub: r })}>Agreements ({r.agreements.length})</Button> },
          ]} />
        )}
      </Card>

      <AdBudgetCard clientId={clientId} data={d} onChanged={refresh} />

      {dialog && (dialog.kind === 'assign' || dialog.kind === 'custom' || dialog.kind === 'renew') && (
        <CycleDialog clientId={clientId} mode={dialog.kind} sub={dialog.kind === 'renew' ? dialog.sub : undefined} presetPackageId={dialog.kind === 'assign' ? dialog.packageId : undefined} onClose={close} onDone={() => { close(); refresh(); }} />
      )}
      {dialog?.kind === 'billing' && <BillingDialog sub={dialog.sub} onClose={close} onDone={() => { close(); refresh(); }} />}
      {dialog?.kind === 'agreements' && <AgreementsDialog sub={dialog.sub} canManage={d.permissions.manage} onClose={() => { close(); refresh(); }} onAccept={async () => { await setCondition(dialog.sub, { agreementAccepted: true }); close(); }} />}
      {dialog?.kind === 'edit' && <EditDialog sub={dialog.sub} onClose={close} onDone={() => { close(); refresh(); }} />}
    </div>
  );
}

function Condition({ label, done, at, pendingText, action }: { label: string; done: boolean; at?: string | null; pendingText: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
      <span className="inline-flex items-center gap-1.5">
        {done ? <CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> : <Clock className="h-4 w-4 text-warning" aria-hidden />}
        <span className="font-medium">{label}</span>
        <span className="text-subtle">{done ? (at ? fmtDate(at) : 'Done') : pendingText}</span>
      </span>
      {action}
    </div>
  );
}

function ServiceCard({ sub, perms, onAction, onCondition }: { sub: any; perms: Data['permissions']; onAction: (k: 'renew' | 'billing' | 'agreements' | 'edit') => void; onCondition: (b: { agreementAccepted?: boolean; paymentConfirmed?: boolean }) => void }) {
  const schedule = sub.billingSchedules[0];
  return (
    <Card
      title={<span className="flex flex-wrap items-center gap-2">{sub.package.name}<Badge tone="primary">Cycle {sub.cycleNo}</Badge><Badge tone={statusTone(sub.status)}>{sub.status}</Badge>{!sub.ready && <Badge tone="warning">Waiting to start</Badge>}</span>}
      actions={perms.manage ? <div className="flex gap-1"><Button size="sm" onClick={() => onAction('renew')}><RefreshCw className="h-3.5 w-3.5" aria-hidden />Renew</Button><Button size="sm" variant="outline" onClick={() => onAction('edit')}>Edit</Button></div> : null}
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-subtle">Billing</dt><dd>{titleCase(sub.billingCycle)}</dd></div>
        <div><dt className="text-xs text-subtle">Price</dt><dd className="font-medium">{money(sub.price)}</dd></div>
        <div><dt className="text-xs text-subtle">Ad budget</dt><dd>{sub.adBudget ? money(sub.adBudget) : '—'}</dd></div>
        <div><dt className="text-xs text-subtle">Started</dt><dd>{fmtDate(sub.startDate)}</dd></div>
        <div><dt className="text-xs text-subtle">Renewal</dt><dd>{fmtDate(sub.renewalDate)}{sub.autoRenew ? ' · reminder on' : ''}</dd></div>
        <div><dt className="text-xs text-subtle">Code</dt><dd>{sub.package.code ?? '—'}</dd></div>
      </dl>
      {sub.notes && <p className="mt-2 whitespace-pre-line text-xs text-subtle">{sub.notes}</p>}

      <div className="mt-3 space-y-2">
        {sub.requiresAgreement && (
          <Condition label="Agreement" done={!!sub.agreementAcceptedAt} at={sub.agreementAcceptedAt} pendingText={`not accepted · ${sub.agreements.length} file(s)`}
            action={!sub.agreementAcceptedAt ? <Button size="sm" variant="outline" onClick={() => onAction('agreements')}><FileSignature className="h-3.5 w-3.5" aria-hidden />Upload / accept</Button> : perms.manage ? <Button size="sm" variant="ghost" onClick={() => onCondition({ agreementAccepted: false })}>Undo</Button> : null} />
        )}
        {sub.requiresPayment && (
          <Condition label="Payment" done={!!sub.paymentConfirmedAt} at={sub.paymentConfirmedAt} pendingText="not confirmed (a receipt on its invoice confirms it)"
            action={perms.payment ? (!sub.paymentConfirmedAt ? <Button size="sm" variant="outline" onClick={() => onCondition({ paymentConfirmed: true })}>Confirm payment</Button> : <Button size="sm" variant="ghost" onClick={() => onCondition({ paymentConfirmed: false })}>Undo</Button>) : null} />
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {sub.projects.map((p: any) => (
          <Link key={p.id} to={`/projects/${p.id}`} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 hover:bg-muted">
            <span className="font-medium">{p.referenceNo}</span><Badge tone={statusTone(p.status)}>{p.status}</Badge><span className="text-xs text-subtle">{p._count.tasks} tasks · {Number(p.progress)}%</span>
          </Link>
        ))}
        {!sub.projects.length && <span className="text-xs text-subtle">No project for this cycle.</span>}
      </div>

      <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
        <Button size="sm" variant="ghost" onClick={() => onAction('billing')}>Billing schedule{schedule ? ` (${schedule.items.length})` : ''}</Button>
        <Button size="sm" variant="ghost" onClick={() => onAction('agreements')}>Agreements ({sub.agreements.length})</Button>
      </div>
      {schedule?.items.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs">
          {schedule.items.map((i: any) => (
            <li key={i.id} className="flex justify-between gap-2"><span>{i.label} · {fmtDate(i.dueDate)}</span><span>{money(i.amount)} {i.invoice ? <Badge tone={statusTone(i.invoice.status)}>{i.invoice.number}</Badge> : <span className="text-subtle">not invoiced</span>}</span></li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ assign / custom / renew */

function CycleDialog({ clientId, mode, sub, presetPackageId, onClose, onDone }: { clientId: number; mode: 'assign' | 'custom' | 'renew'; sub?: any; presetPackageId?: number | null; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    packageId: (sub?.packageId ?? presetPackageId ?? null) as number | null,
    price: sub ? String(Number(sub.price)) : '',
    billingCycle: sub?.billingCycle ?? 'monthly',
    startDate: sub?.renewalDate ? String(sub.renewalDate).slice(0, 10) : today(),
    autoRenew: sub?.autoRenew ?? true,
    adBudget: sub?.adBudget ? String(Number(sub.adBudget)) : '',
    notes: '',
    requiresAgreement: true,
    requiresPayment: true,
  });
  const [custom, setCustom] = useState({ name: '', serviceCategory: '', deliverables: '', features: '' });
  const [gen, setGen] = useState({ project: true, projectType: 'social_media', managerId: null as number | null, weeks: '', kinds: CYCLE_TASK_KINDS.map((k) => k.key as string), assignees: {} as Record<string, number | null> });
  const [plan, setPlan] = useState(false);
  const [rows, setRows] = useState([{ label: 'Advance', dueDate: f.startDate, percent: 50 }, { label: 'Balance', dueDate: f.startDate, percent: 50 }]);
  const [busy, setBusy] = useState(false);

  async function pickPackage(id: number | null) {
    setF((x) => ({ ...x, packageId: id }));
    if (!id) return;
    try {
      const p = (await get<{ data: any }>(`/r/packages/${id}`)).data;
      setF((x) => ({ ...x, price: String(Math.max(0, Number(p.price ?? 0) - Number(p.discount ?? 0))), billingCycle: CYCLES.includes(p.billingCycle) ? p.billingCycle : x.billingCycle }));
    } catch { /* keep what was typed */ }
  }
  // Prefill when opened from "Assign" on a client's custom package.
  useEffect(() => { if (presetPackageId && mode === 'assign') void pickPackage(presetPackageId); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const weeksDefault = cycleWeeks(f.startDate || today(), f.billingCycle);
  const pct = rows.reduce((a, r) => a + Number(r.percent || 0), 0);
  const title = mode === 'renew' ? `Renew ${sub.package.name}` : mode === 'custom' ? 'Create custom service' : 'Assign service package';

  async function submit() {
    if (mode === 'assign' && !f.packageId) return toast.error('Choose a package.');
    if (mode === 'custom' && custom.name.trim().length < 3) return toast.error('Name the custom service.');
    if (!amountOk(f.price)) return toast.error('Enter the agreed price.');
    if (f.adBudget && !amountOk(f.adBudget)) return toast.error('Ad budget must be an amount.');
    if (plan && Math.abs(pct - 100) > 0.001) return toast.error('Instalments must add up to 100%.');
    setBusy(true);
    try {
      const body = {
        price: f.price.trim(), billingCycle: f.billingCycle, startDate: f.startDate, autoRenew: f.autoRenew, adBudget: f.adBudget.trim() || null, notes: f.notes.trim() || null,
        requiresAgreement: f.requiresAgreement, requiresPayment: f.requiresPayment, instalments: plan ? rows.map((r) => ({ ...r, percent: Number(r.percent) })) : [],
        generate: { project: gen.project, projectType: gen.projectType, managerId: gen.managerId, kinds: gen.kinds, weeks: gen.weeks ? Number(gen.weeks) : undefined, assignees: gen.assignees },
        ...(mode === 'custom' ? { custom: { name: custom.name.trim(), serviceCategory: custom.serviceCategory.trim() || null, features: custom.features.trim() || null, deliverables: custom.deliverables.split('\n').map((x) => x.trim()).filter(Boolean) } } : { packageId: f.packageId }),
      };
      const r = await post<{ data: { projectId: number | null; generatedTasks: number; ready: boolean } }>(mode === 'renew' ? `/client-services/${sub.id}/renew` : `/clients/${clientId}/services`, body);
      toast.success(r.data.projectId ? `Saved — project created with ${r.data.generatedTasks} tasks${r.data.ready ? '' : ' (pending agreement/payment)'}` : 'Saved');
      onDone();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} wide title={title} description={mode === 'renew' ? 'Starts a new cycle. The current cycle is kept under Previous service cycles.' : 'No new lead or client is needed — the service is added to this client.'} footer={<Button loading={busy} onClick={submit}>{mode === 'renew' ? 'Renew service' : 'Save service'}</Button>}>
      <div className="space-y-5">
        <section className="grid gap-3 sm:grid-cols-2">
          {mode === 'custom' ? (
            <>
              <Field label="Service name" required><Input value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} placeholder="e.g. Social media management — custom" /></Field>
              <Field label="Service category"><Input value={custom.serviceCategory} onChange={(e) => setCustom({ ...custom, serviceCategory: e.target.value })} placeholder="Social media" /></Field>
              <Field label="Deliverables (one per line)"><Textarea value={custom.deliverables} onChange={(e) => setCustom({ ...custom, deliverables: e.target.value })} placeholder={'12 static posts\n4 reels\nMonthly report'} /></Field>
              <Field label="Scope / features"><Textarea value={custom.features} onChange={(e) => setCustom({ ...custom, features: e.target.value })} /></Field>
            </>
          ) : (
            <Field label={mode === 'renew' ? 'Package (change to upgrade)' : 'Service package'} required><RefSelect resource="packages" value={f.packageId} onChange={pickPackage} /></Field>
          )}
          <Field label="Agreed price (LKR)" required><Input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
          <Field label="Billing cycle"><Select value={f.billingCycle} onChange={(e) => setF({ ...f, billingCycle: e.target.value })}>{CYCLES.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</Select></Field>
          <Field label="Cycle start date"><Input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field>
          <Field label="Ad budget for this cycle (LKR)"><Input inputMode="decimal" value={f.adBudget} onChange={(e) => setF({ ...f, adBudget: e.target.value })} placeholder="Optional" /></Field>
          <Field label="Notes"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Before work starts</h3>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.requiresAgreement} onChange={(e) => setF({ ...f, requiresAgreement: e.target.checked })} />Agreement must be accepted</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.requiresPayment} onChange={(e) => setF({ ...f, requiresPayment: e.target.checked })} />Payment must be confirmed</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.autoRenew} onChange={(e) => setF({ ...f, autoRenew: e.target.checked })} />Send renewal reminders</label>
          {(f.requiresAgreement || f.requiresPayment) && <p className="text-xs text-subtle">The project stays <strong>Pending</strong> until these are done, then starts automatically.</p>}
        </section>

        <section className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={gen.project} onChange={(e) => setGen({ ...gen, project: e.target.checked })} />Create a project for this service cycle</label>
          {gen.project && (
            <div className="space-y-3 rounded-md border border-border p-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Project type"><Select value={gen.projectType} onChange={(e) => setGen({ ...gen, projectType: e.target.value })}>{PROJECT_TYPES.map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}</Select></Field>
                <Field label="Project manager"><RefSelect resource="users" value={gen.managerId} onChange={(v) => setGen({ ...gen, managerId: v })} placeholder="Account manager" /></Field>
                <Field label="Weeks to plan" help={`Default ${weeksDefault} for a ${f.billingCycle} cycle (max 26)`}><Input type="number" min={1} max={26} value={gen.weeks} placeholder={String(weeksDefault)} onChange={(e) => setGen({ ...gen, weeks: e.target.value })} /></Field>
              </div>
              <p className="text-xs text-subtle">Generate automatically (every task and assignment can be edited afterwards):</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {CYCLE_TASK_KINDS.map((k) => {
                  const on = gen.kinds.includes(k.key);
                  return (
                    <div key={k.key} className="flex items-center gap-2 text-sm">
                      <label className="flex min-w-0 flex-1 items-center gap-2"><input type="checkbox" checked={on} onChange={(e) => setGen({ ...gen, kinds: e.target.checked ? [...gen.kinds, k.key] : gen.kinds.filter((x) => x !== k.key) })} /><span className="truncate">{k.label}</span></label>
                      {on && k.key !== 'weekly' && <div className="w-44 shrink-0"><RefSelect resource="users" value={gen.assignees[k.key] ?? null} onChange={(v) => setGen({ ...gen, assignees: { ...gen.assignees, [k.key]: v } })} placeholder="Assign to…" /></div>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={plan} onChange={(e) => setPlan(e.target.checked)} />Create a billing schedule</label>
          {plan && (
            <div className="space-y-2">
              {rows.map((r, i) => (
                <div key={i} className="grid grid-cols-12 gap-2">
                  <Input className="col-span-5" aria-label="Label" value={r.label} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} />
                  <Input className="col-span-4" type="date" aria-label="Due date" value={r.dueDate} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, dueDate: e.target.value } : x)))} />
                  <Input className="col-span-2" type="number" aria-label="Percent" value={r.percent} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, percent: Number(e.target.value) } : x)))} />
                  <Button className="col-span-1" size="icon" variant="ghost" aria-label="Remove" onClick={() => setRows(rows.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" aria-hidden /></Button>
                </div>
              ))}
              <div className="flex items-center justify-between"><Button size="sm" variant="outline" onClick={() => setRows([...rows, { label: `Instalment ${rows.length + 1}`, dueDate: f.startDate, percent: 0 }])}><Plus className="h-3.5 w-3.5" aria-hidden />Add instalment</Button><span className={pct === 100 ? 'text-xs text-subtle' : 'text-xs text-danger'}>Total {pct}% (must be 100%)</span></div>
              {gen.project && gen.kinds.includes('payment') && <p className="text-xs text-subtle">A payment reminder task is created 3 days before each instalment.</p>}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ billing schedule */

function BillingDialog({ sub, onClose, onDone }: { sub: any; onClose: () => void; onDone: () => void }) {
  const items = sub.billingSchedules[0]?.items ?? [];
  const [rows, setRows] = useState<{ id?: number; label: string; dueDate: string; amount: string; invoiced?: string }[]>(
    items.length ? items.map((i: any) => ({ id: i.id, label: i.label, dueDate: String(i.dueDate).slice(0, 10), amount: String(Number(i.amount)), invoiced: i.invoice?.number })) : [{ label: 'Service fee', dueDate: String(sub.startDate).slice(0, 10), amount: String(Number(sub.price)) }],
  );
  const [busy, setBusy] = useState(false);
  const total = rows.reduce((a, r) => a + (Number(r.amount) || 0), 0);
  const set = (i: number, patchRow: Partial<(typeof rows)[number]>) => setRows(rows.map((x, k) => (k === i ? { ...x, ...patchRow } : x)));
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} wide title={`Billing schedule — ${sub.package.name} (cycle ${sub.cycleNo})`} description="Finance issues invoices from these lines. Invoiced lines keep their amount and date."
      footer={<Button loading={busy} onClick={async () => {
        if (rows.some((r) => !r.label.trim() || !r.dueDate || !amountOk(r.amount))) return toast.error('Every line needs a label, due date and amount.');
        setBusy(true);
        try { await put(`/client-services/${sub.id}/billing-schedule`, { rows: rows.map((r) => ({ id: r.id, label: r.label, dueDate: r.dueDate, amount: r.amount.trim() })) }); toast.success('Billing schedule saved'); onDone(); }
        catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
      }}>Save schedule</Button>}>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={r.id ?? `n${i}`} className="grid grid-cols-12 items-center gap-2">
            <Input className="col-span-5" aria-label="Label" value={r.label} onChange={(e) => set(i, { label: e.target.value })} />
            <Input className="col-span-3" type="date" aria-label="Due date" value={r.dueDate} disabled={!!r.invoiced} onChange={(e) => set(i, { dueDate: e.target.value })} />
            <Input className="col-span-3" inputMode="decimal" aria-label="Amount" value={r.amount} disabled={!!r.invoiced} onChange={(e) => set(i, { amount: e.target.value })} />
            {r.invoiced ? <Badge tone="success" className="col-span-1 justify-center">{r.invoiced}</Badge> : <Button className="col-span-1" size="icon" variant="ghost" aria-label="Remove line" onClick={() => setRows(rows.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" aria-hidden /></Button>}
          </div>
        ))}
        <div className="flex items-center justify-between pt-1">
          <Button size="sm" variant="outline" onClick={() => setRows([...rows, { label: `Instalment ${rows.length + 1}`, dueDate: today(), amount: '' }])}><Plus className="h-3.5 w-3.5" aria-hidden />Add line</Button>
          <span className="text-sm">Total <strong>{money(total)}</strong>{Math.abs(total - Number(sub.price)) > 0.005 && <span className="ml-2 text-xs text-warning">Cycle price is {money(sub.price)}</span>}</span>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ agreements */

function AgreementsDialog({ sub, canManage, onClose, onAccept }: { sub: any; canManage: boolean; onClose: () => void; onAccept: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} wide title={`Agreements — ${sub.package.name} (cycle ${sub.cycleNo})`} description="Upload the signed agreement, quotation or any document for this service cycle."
      footer={sub.requiresAgreement && !sub.agreementAcceptedAt && canManage ? <Button loading={busy} onClick={async () => { setBusy(true); try { await onAccept(); } finally { setBusy(false); } }}><CheckCircle2 className="h-4 w-4" aria-hidden />Mark agreement accepted</Button> : undefined}>
      <FilesPanel entityType="subscription" entityId={sub.id} readOnly={!canManage} />
      {sub.agreementAcceptedAt && <p className="mt-3 text-sm text-success">Agreement accepted on {fmtDate(sub.agreementAcceptedAt)}.</p>}
    </Modal>
  );
}

/* ------------------------------------------------------------------ edit cycle */

function EditDialog({ sub, onClose, onDone }: { sub: any; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    price: String(Number(sub.price)), renewalDate: sub.renewalDate ? String(sub.renewalDate).slice(0, 10) : '', autoRenew: !!sub.autoRenew, adBudget: sub.adBudget ? String(Number(sub.adBudget)) : '',
    notes: sub.notes ?? '', status: sub.status, requiresAgreement: !!sub.requiresAgreement, requiresPayment: !!sub.requiresPayment,
  });
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Edit ${sub.package.name} (cycle ${sub.cycleNo})`}
      footer={<Button loading={busy} onClick={async () => {
        if (!amountOk(f.price) || (f.adBudget && !amountOk(f.adBudget))) return toast.error('Check the amounts.');
        setBusy(true);
        try { await patch(`/client-services/${sub.id}`, { ...f, price: f.price.trim(), renewalDate: f.renewalDate || null, adBudget: f.adBudget.trim() || null, notes: f.notes.trim() || null }); toast.success('Saved'); onDone(); }
        catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
      }}>Save</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Price (LKR)"><Input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label="Renewal date"><Input type="date" value={f.renewalDate} onChange={(e) => setF({ ...f, renewalDate: e.target.value })} /></Field>
        <Field label="Ad budget (LKR)"><Input inputMode="decimal" value={f.adBudget} onChange={(e) => setF({ ...f, adBudget: e.target.value })} /></Field>
        <Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{['Active', 'Paused', 'Cancelled', 'Expired'].map((s) => <option key={s}>{s}</option>)}</Select></Field>
        <div className="sm:col-span-2"><Field label="Notes"><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div>
      </div>
      <div className="mt-3 space-y-1.5 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.autoRenew} onChange={(e) => setF({ ...f, autoRenew: e.target.checked })} />Send renewal reminders</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.requiresAgreement} onChange={(e) => setF({ ...f, requiresAgreement: e.target.checked })} />Agreement must be accepted before work starts</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.requiresPayment} onChange={(e) => setF({ ...f, requiresPayment: e.target.checked })} />Payment must be confirmed before work starts</label>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ ad budget ledger */

const AD_KINDS: Record<string, string> = { topup: 'Budget added', spend: 'Ad spend', refund: 'Refunded to client', adjustment: 'Adjustment' };
const PLATFORMS = ['Facebook', 'Instagram', 'TikTok', 'Google', 'YouTube', 'LinkedIn', 'Other'];

function AdBudgetCard({ clientId, data, onChanged }: { clientId: number; data: Data; onChanged: () => void }) {
  const t = data.adBudget.totals;
  const active = data.subscriptions.filter((s) => CURRENT.includes(s.status));
  const blank = { kind: 'spend', amount: '', charged: '', platform: 'Facebook', description: '', date: today(), subscriptionId: (active[0]?.id ?? null) as number | null };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const low = Number(t.balance) < 0;
  return (
    <Card title={<span className="inline-flex items-center gap-1.5"><Wallet className="h-4 w-4" aria-hidden />Ad budget</span>} description="Record each budget the client gives, every amount used on ads, and what was charged.">
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Budget received" value={money(t.funded)} />
        <Kpi label="Used on ads" value={money(t.spent)} />
        <Kpi label="Charged to client" value={money(t.charged)} />
        <Kpi label="Remaining" value={money(t.balance)} tone={low ? 'danger' : Number(t.balance) === 0 && Number(t.funded) > 0 ? 'warning' : 'success'} />
      </div>
      {data.permissions.ads && (
        <form className="mt-4 grid gap-2 sm:grid-cols-12" onSubmit={async (e) => {
          e.preventDefault();
          if (!amountOk(f.amount) || Number(f.amount) <= 0) return toast.error('Enter the amount.');
          if (f.charged && !amountOk(f.charged)) return toast.error('Charged must be an amount.');
          setBusy(true);
          try {
            await post(`/clients/${clientId}/ad-budget`, { ...f, amount: f.amount.trim(), charged: f.kind === 'spend' && f.charged.trim() ? f.charged.trim() : null, platform: f.kind === 'spend' ? f.platform : null, description: f.description.trim() || null });
            toast.success('Ad budget updated'); setF({ ...blank, kind: f.kind, subscriptionId: f.subscriptionId }); onChanged();
          } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
        }}>
          <div className="sm:col-span-2"><Select aria-label="Entry type" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(AD_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
          <Input className="sm:col-span-2" type="date" aria-label="Date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          <Input className="sm:col-span-2" inputMode="decimal" aria-label="Amount" placeholder={f.kind === 'spend' ? 'Amount used' : 'Amount'} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          {f.kind === 'spend' && <Input className="sm:col-span-2" inputMode="decimal" aria-label="Charged to client" placeholder="Charged (optional)" value={f.charged} onChange={(e) => setF({ ...f, charged: e.target.value })} />}
          {f.kind === 'spend' && <div className="sm:col-span-2"><Select aria-label="Platform" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}>{PLATFORMS.map((p) => <option key={p}>{p}</option>)}</Select></div>}
          <Input className={f.kind === 'spend' ? 'sm:col-span-2' : 'sm:col-span-6'} aria-label="Description" placeholder="Campaign / note" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          {active.length > 1 && <div className="sm:col-span-4"><Select aria-label="Service" value={f.subscriptionId ?? ''} onChange={(e) => setF({ ...f, subscriptionId: e.target.value ? Number(e.target.value) : null })}><option value="">Not linked to a service</option>{active.map((s) => <option key={s.id} value={s.id}>{s.package.name} (cycle {s.cycleNo})</option>)}</Select></div>}
          <div className="sm:col-span-12"><Button type="submit" size="sm" loading={busy}>Add entry</Button></div>
        </form>
      )}
      <div className="mt-4">
        {!data.adBudget.entries.length ? <EmptyState title="No ad budget entries yet" /> : (
          <DataTable rows={data.adBudget.entries} columns={[
            { key: 'date', header: 'Date', cell: (r: any) => fmtDate(r.date) },
            { key: 'kind', header: 'Type', cell: (r: any) => <Badge tone={r.kind === 'spend' ? 'warning' : r.kind === 'topup' ? 'success' : 'neutral'}>{AD_KINDS[r.kind] ?? r.kind}</Badge> },
            { key: 'amount', header: 'Amount', align: 'right', cell: (r: any) => (r.kind === 'spend' || r.kind === 'refund' ? `− ${money(r.amount)}` : money(r.amount)) },
            { key: 'charged', header: 'Charged', align: 'right', cell: (r: any) => (r.charged ? money(r.charged) : '—') },
            { key: 'platform', header: 'Platform', cell: (r: any) => r.platform ?? '—' },
            { key: 'description', header: 'Note', cell: (r: any) => r.description ?? '' },
            ...(data.permissions.ads ? [{ key: 'x', header: '', cell: (r: any) => <Button size="icon" variant="ghost" aria-label="Delete entry" onClick={async () => { if (!confirm('Delete this ad budget entry?')) return; try { await del(`/ad-budget/${r.id}`); onChanged(); } catch (e) { toast.error(errMsg(e)); } }}><Trash2 className="h-4 w-4" aria-hidden /></Button> }] : []),
          ]} />
        )}
      </div>
    </Card>
  );
}
