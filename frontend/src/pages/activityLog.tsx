/**
 * Administration → Activity Log and Recycle Bin.
 *
 * Activity Log: every action recorded in the audit trail, in plain language,
 * filterable by person, module, kind of action and date, with a before/after view.
 * Recycle Bin: records moved to the bin from any module — restore them or delete
 * them forever; permanently deleted records keep a read-only copy in the log.
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RotateCcw, Trash2, Eye } from 'lucide-react';
import { RESOURCE_MAP } from '@dulan/domain';
import { get, post, del, Paged } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Badge, Button, Card, Confirm, DataTable, EmptyState, ErrorState, Input, Modal, PageHeader, Pagination, Select, Skeleton, TabsBar, TabPanel } from '@/components/ui';
import { fmtDateTime, titleCase } from '@/lib/utils';

type LogRow = { id: number; userId: number | null; action: string; entityType: string; entityId: string | null; details: any; ip: string | null; createdAt: string; user: { name: string } | null };

const VERBS: Record<string, { text: string; tone: 'success' | 'primary' | 'warning' | 'danger' | 'neutral' }> = {
  created: { text: 'created', tone: 'success' }, updated: { text: 'updated', tone: 'primary' }, archived: { text: 'moved to the recycle bin', tone: 'warning' },
  deleted: { text: 'permanently deleted', tone: 'danger' }, restored: { text: 'restored from the recycle bin', tone: 'success' },
};
const KINDS = [['', 'All actions'], ['created', 'Created'], ['updated', 'Updated'], ['archived', 'Moved to recycle bin'], ['restored', 'Restored'], ['deleted', 'Permanently deleted']] as const;

/** Readable name of a module / entity type ("content-items" → "Content item"). */
const moduleName = (t: string) => RESOURCE_MAP[t]?.label ?? titleCase(t.replace(/[-_]/g, ' '));
/** Best human label for the record an entry is about. */
const recordName = (r: LogRow) => {
  const d = r.details ?? {};
  const src = d.snapshot ?? d;
  const pick = (v: unknown) => (v && typeof v === 'object' && 'to' in (v as object) ? (v as { to: unknown }).to : v); // diffs store { from, to }
  const name = ['name', 'title', 'companyName', 'subject', 'number', 'referenceNo', 'email'].map((k) => pick(src?.[k])).find((v) => typeof v === 'string' && v);
  return name ? String(name) : r.entityId ? `#${r.entityId}` : '';
};
export function describe(r: LogRow) {
  const parts = r.action.split('.');
  const verb = parts[parts.length - 1];
  const known = VERBS[verb];
  const what = moduleName(r.entityType).toLowerCase();
  const rec = recordName(r);
  if (known) return { text: `${known.text[0].toUpperCase()}${known.text.slice(1)} ${what}${rec ? ` “${rec}”` : ''}`, tone: known.tone };
  return { text: `${titleCase(parts.slice(1).join(' ').replace(/_/g, ' ') || r.action)} — ${what}${rec ? ` “${rec}”` : ''}`, tone: 'neutral' as const };
}

const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/** Before/after table when the entry is a diff, a field list for snapshots, raw JSON otherwise. */
function Details({ row }: { row: LogRow }) {
  const d = row.details;
  if (!d || (typeof d === 'object' && !Object.keys(d).length)) return <p className="text-sm text-subtle">No further details were recorded for this action.</p>;
  const isDiff = typeof d === 'object' && !Array.isArray(d) && Object.values(d).every((v) => v && typeof v === 'object' && 'from' in (v as object) && 'to' in (v as object));
  if (isDiff) {
    return (
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-subtle"><th className="py-1 pr-3">Field</th><th className="py-1 pr-3">Before</th><th className="py-1">After</th></tr></thead>
        <tbody>{Object.entries(d as Record<string, { from: unknown; to: unknown }>).map(([k, v]) => (
          <tr key={k} className="border-t border-border align-top"><td className="py-1.5 pr-3 font-medium">{titleCase(k)}</td><td className="break-all py-1.5 pr-3 text-danger">{show(v.from)}</td><td className="break-all py-1.5 text-success">{show(v.to)}</td></tr>
        ))}</tbody>
      </table>
    );
  }
  if (d.snapshot && typeof d.snapshot === 'object') {
    return (
      <div className="space-y-2">
        <p className="text-xs text-subtle">{row.action.endsWith('.deleted') ? 'Copy of the record as it was when it was deleted:' : 'Record at the time of this action:'}</p>
        <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">{Object.entries(d.snapshot as Record<string, unknown>).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-subtle">{titleCase(k)}</dt><dd className="break-all">{show(v)}</dd></div>)}</dl>
      </div>
    );
  }
  return <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(d, null, 2)}</pre>;
}

function LogTable({ fixed }: { fixed?: Record<string, string> }) {
  const [page, setPage] = useState(1);
  const [f, setF] = useState({ q: '', userId: '', entityType: '', kind: '', from: '', to: '' });
  const [detail, setDetail] = useState<LogRow | null>(null);
  useEffect(() => setPage(1), [f]);
  const facets = useQuery({ queryKey: ['audit-facets'], staleTime: 60_000, queryFn: () => get<{ data: { entityTypes: { value: string; count: number }[]; users: { id: number; name: string }[] } }>('/admin/audit/facets') });
  const params = { page, pageSize: 50, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), ...fixed };
  const q = useQuery({ queryKey: ['audit', params], queryFn: () => get<Paged<LogRow>>('/admin/audit', params) });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input placeholder="Search person, action or record…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} className="max-w-xs" aria-label="Search" />
        <Select value={f.userId} onChange={(e) => setF({ ...f, userId: e.target.value })} className="w-auto" aria-label="Person">
          <option value="">Everyone</option>
          {facets.data?.data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </Select>
        <Select value={f.entityType} onChange={(e) => setF({ ...f, entityType: e.target.value })} className="w-auto" aria-label="Module">
          <option value="">All modules</option>
          {facets.data?.data.entityTypes.map((t) => <option key={t.value} value={t.value}>{moduleName(t.value)} ({t.count})</option>)}
        </Select>
        {!fixed?.kind && <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className="w-auto" aria-label="Action">
          {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>}
        <Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className="w-auto" aria-label="From" />
        <Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className="w-auto" aria-label="To" />
      </div>
      <p className="text-xs text-subtle">{q.data?.total ?? '…'} entr{q.data?.total === 1 ? 'y' : 'ies'}</p>
      {q.isError ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (
        <DataTable loading={q.isLoading} rows={q.data?.data ?? []} onRowClick={setDetail} empty={<EmptyState title="No activity matches these filters" />} columns={[
          { key: 'createdAt', header: 'When', cell: (r) => <span className="whitespace-nowrap">{fmtDateTime(r.createdAt)}</span> },
          { key: 'user', header: 'Who', cell: (r) => r.user?.name ?? 'System' },
          { key: 'action', header: 'What happened', cell: (r) => { const d = describe(r); return <span className="flex items-center gap-2"><Badge tone={d.tone}>{moduleName(r.entityType)}</Badge><span>{d.text}</span></span>; } },
          { key: 'ip', header: 'IP', cell: (r) => <span className="text-xs text-subtle">{r.ip ?? ''}</span> },
        ]} />
      )}
      <div className="flex justify-end"><Pagination page={page} pages={q.data?.pages ?? 1} onPage={setPage} /></div>
      <Modal wide open={!!detail} onOpenChange={(o) => !o && setDetail(null)} title={detail ? describe(detail).text : ''}>
        {detail && <div className="space-y-4">
          <p className="text-xs text-subtle">{detail.user?.name ?? 'System'} · {fmtDateTime(detail.createdAt)}{detail.ip ? ` · ${detail.ip}` : ''} · <code>{detail.action}</code></p>
          <Details row={detail} />
        </div>}
      </Modal>
    </div>
  );
}

export function ActivityLogPage() {
  return (
    <div className="space-y-4">
      <PageHeader title="Activity log" description="Every change made in the system — who did what, and when. Click an entry to see exactly what changed." />
      <LogTable />
    </div>
  );
}

/* ───────────────────────── Recycle bin ───────────────────────── */

type BinSummary = { data: { key: string; label: string; plural: string; count: number }[]; total: number };
type BinRow = { id: number; label: string; deletedAt: string | null; deletedBy: string | null };

function BinSection({ resource, plural }: { resource: string; plural: string }) {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [purge, setPurge] = useState<BinRow | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => setPage(1), [resource]);
  const q = useQuery({ queryKey: ['recycle-bin', resource, page], queryFn: () => get<Paged<BinRow>>(`/recycle-bin/${resource}`, { page, pageSize: 25 }) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['recycle-bin'] }); qc.invalidateQueries({ queryKey: ['r', resource] }); qc.invalidateQueries({ queryKey: ['audit'] }); };
  const restore = async (r: BinRow) => {
    setBusy(r.id);
    try { await post(`/r/${resource}/${r.id}/restore`); toast.success(`“${r.label}” restored`); refresh(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  return (
    <Card title={plural}>
      {q.isError ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (
        <DataTable loading={q.isLoading} rows={q.data?.data ?? []} empty={<EmptyState title="Nothing here" />} columns={[
          { key: 'label', header: 'Record', cell: (r) => <span className="font-medium">{r.label}</span> },
          { key: 'deletedBy', header: 'Deleted by', cell: (r) => r.deletedBy ?? <span className="text-subtle">—</span> },
          { key: 'deletedAt', header: 'When', cell: (r) => (r.deletedAt ? fmtDateTime(r.deletedAt) : <span className="text-subtle">—</span>) },
          { key: 'actions', header: '', align: 'right', cell: (r) => (
            <span className="flex justify-end gap-1.5">
              <Button size="sm" variant="outline" loading={busy === r.id} onClick={() => restore(r)}><RotateCcw className="h-4 w-4" />Restore</Button>
              <Button size="sm" variant="outline" className="text-danger" onClick={() => setPurge(r)}><Trash2 className="h-4 w-4" />Delete forever</Button>
            </span>
          ) },
        ]} />
      )}
      <div className="mt-3 flex justify-end"><Pagination page={page} pages={q.data?.pages ?? 1} onPage={setPage} /></div>
      <Confirm open={!!purge} onOpenChange={(o) => !o && setPurge(null)} danger confirmLabel="Delete forever" title={`Delete “${purge?.label ?? ''}” forever?`}
        body="The record and its attached files are removed permanently. Records that must be kept (such as invoices or ledger entries) block the delete. A read-only copy stays in the Activity Log. This cannot be undone."
        onConfirm={async () => { try { await del(`/r/${resource}/${purge!.id}?permanent=true`); toast.success('Deleted permanently'); refresh(); } catch (e) { toast.error((e as Error).message); throw e; } }} />
    </Card>
  );
}

export function RecycleBinPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('bin');
  const [selected, setSelected] = useState<string>('');
  const summary = useQuery({ queryKey: ['recycle-bin', 'summary'], queryFn: () => get<BinSummary>('/recycle-bin') });
  const sections = summary.data?.data ?? [];
  const active = sections.find((s) => s.key === selected) ?? sections[0];
  return (
    <div className="space-y-4">
      <PageHeader title="Recycle bin" description="Records deleted from any module land here. Restore them, or delete them forever." />
      <TabsBar value={tab} onChange={setTab} tabs={[{ value: 'bin', label: `In the bin (${summary.data?.total ?? '…'})` }, ...(can('admin.audit') ? [{ value: 'gone', label: 'Permanently deleted' }] : [])]}>
        <TabPanel value="bin">
          {summary.isLoading ? <Skeleton className="h-64" /> : summary.isError ? <ErrorState error={summary.error} retry={() => summary.refetch()} /> : !sections.length ? (
            <EmptyState icon={<Trash2 className="h-6 w-6" />} title="The recycle bin is empty" body="When someone deletes a client, lead, user or other record, it appears here so it can be restored." />
          ) : (
            <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
              <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Modules">
                {sections.map((s) => (
                  <button key={s.key} type="button" onClick={() => setSelected(s.key)} className={`flex items-center justify-between gap-2 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm transition-colors ${active?.key === s.key ? 'bg-primary/10 font-medium text-primary' : 'text-subtle hover:bg-muted hover:text-fg'}`}>
                    <span>{s.plural}</span><Badge>{s.count}</Badge>
                  </button>
                ))}
              </nav>
              {active && <BinSection key={active.key} resource={active.key} plural={active.plural} />}
            </div>
          )}
        </TabPanel>
        {can('admin.audit') && <TabPanel value="gone">
          <p className="mb-3 flex items-center gap-1.5 text-sm text-subtle"><Eye className="h-4 w-4" />Read-only copies of records that were deleted forever. Click one to see what it contained.</p>
          <LogTable fixed={{ kind: 'deleted' }} />
        </TabPanel>}
      </TabsBar>
    </div>
  );
}
