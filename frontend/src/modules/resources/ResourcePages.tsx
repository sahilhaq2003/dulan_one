/** Generic list and detail pages for any resource in the shared registry. */
import { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Download, Archive, Paperclip } from 'lucide-react';
import { RESOURCE_MAP, ResourceDef, FieldDef } from '@dulan/domain';
import { get, del, Paged } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Badge, Button, Card, Confirm, DataTable, EmptyState, ErrorState, Input, Modal, PageHeader, Pagination, Select, Sheet, Skeleton, statusTone, ColumnDef } from '@/components/ui';
import { money, fmtDate, fmtDateTime, titleCase } from '@/lib/utils';
import { ResourceForm } from './ResourceForm';
import { FilesPanel } from '@/modules/shared/FilesPanel';
import { CUSTOM_CREATE } from './customCreate';

/** Custom detail routes for resources that have richer workspaces. */
export const DETAIL_ROUTES: Record<string, (id: number) => string> = {
  clients: (id) => `/clients/${id}`, leads: (id) => `/sales/leads/${id}`, projects: (id) => `/projects/${id}`, tasks: (id) => `/tasks/${id}`,
  'content-items': (id) => `/social/content/${id}`, invoices: (id) => `/finance/invoices/${id}`, journals: (id) => `/finance/journals/${id}`,
};

export function useRefLabels(def: ResourceDef, rows: Record<string, unknown>[]) {
  const refFields = def.fields.filter((f) => f.type === 'ref' && f.list);
  return useQuery({
    queryKey: ['ref-labels', def.key, rows.map((r) => r.id).join(',')],
    enabled: rows.length > 0 && refFields.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const out: Record<string, Record<number, string>> = {};
      for (const f of refFields) {
        const ids = [...new Set(rows.map((r) => r[f.name]).filter(Boolean))] as number[];
        if (!ids.length) continue;
        const r = await get<{ data: { id: number; label: string }[] }>(`/lookup/${f.ref!.resource}`, { ids: ids.join(',') }).catch(() => ({ data: [] }));
        out[f.name] = Object.fromEntries(r.data.map((x) => [x.id, x.label]));
      }
      return out;
    },
  });
}

export function renderValue(f: FieldDef, v: unknown, labels?: Record<number, string>) {
  if (v === null || v === undefined || v === '') return <span className="text-subtle">—</span>;
  switch (f.type) {
    case 'money': return <span className="tabular">{money(v)}</span>;
    case 'date': return fmtDate(v);
    case 'datetime': return fmtDateTime(v);
    case 'boolean': return v ? 'Yes' : 'No';
    case 'percent': return `${Number(v)}%`;
    case 'ref': return labels?.[v as number] ?? `#${v}`;
    case 'tags': return Array.isArray(v) ? <span className="flex flex-wrap gap-1">{(v as string[]).map((t) => <Badge key={String(t)}>{String(t)}</Badge>)}</span> : String(v);
    case 'url': return <a href={String(v)} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline" onClick={(e) => e.stopPropagation()}>{String(v).replace(/^https?:\/\//, '').slice(0, 40)}</a>;
    case 'select': return /status|stage|kind|priority/i.test(f.name) ? <Badge tone={statusTone(String(v))}>{titleCase(String(v))}</Badge> : titleCase(String(v));
    case 'json': return <code className="text-xs">{JSON.stringify(v).slice(0, 60)}</code>;
    default: return String(v).length > 80 ? `${String(v).slice(0, 80)}…` : String(v);
  }
}

export function ResourceListPage({ resourceKey, embedded, presetFilters, title }: { resourceKey?: string; embedded?: boolean; presetFilters?: Record<string, unknown>; title?: string }) {
  const params = useParams();
  const key = resourceKey ?? params.resource!;
  const def = RESOURCE_MAP[key];
  const { can } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ field: string; dir: 'asc' | 'desc' } | undefined>(def?.defaultSort);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [creating, setCreating] = useState(!embedded && sp.get('new') === '1');
  useEffect(() => { setPage(1); }, [key, q, filters]);
  const query = { page, pageSize: 25, q: q || undefined, sort: sort?.field, dir: sort?.dir, ...presetFilters, ...filters };
  const list = useQuery({ queryKey: ['r', key, query], queryFn: () => get<Paged<Record<string, unknown>>>(`/r/${key}`, query), enabled: !!def, placeholderData: keepPreviousData });
  const labels = useRefLabels(def, list.data?.data ?? []);
  if (!def) return <EmptyState title="Unknown section" />;
  if (!can(def.permissions.view)) return <EmptyState title="No access" body="You do not have permission to view this section." />;

  const listFields = def.fields.filter((f) => f.list && (!f.sensitive || can(f.sensitive)));
  const columns: ColumnDef<Record<string, unknown>>[] = listFields.map((f) => ({ key: f.name, header: f.label, sortable: f.type !== 'ref' && f.type !== 'tags', align: f.type === 'money' ? 'right' : undefined, cell: (r) => renderValue(f, r[f.name], labels.data?.[f.name]) }));
  const Custom = CUSTOM_CREATE[key];
  const canCreate = !!def.permissions.create && can(def.permissions.create) && (!def.readOnly || !!Custom) && (def.key !== 'quotations' || !!Custom);
  const filterFields = def.fields.filter((f) => f.filter && f.type === 'select');
  const open = (r: Record<string, unknown>) => (DETAIL_ROUTES[key] ? nav(DETAIL_ROUTES[key](r.id as number)) : setEditing(r));

  return (
    <div>
      {!embedded && <PageHeader title={title ?? def.plural} description={`${list.data?.total ?? '…'} record(s)`} actions={<>
        {can('reports.export') && <Button variant="outline" size="sm" onClick={() => exportCsv(def, list.data?.data ?? [], labels.data)}><Download className="h-4 w-4" />CSV</Button>}
        {canCreate && <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" />New {def.label.toLowerCase()}</Button>}
      </>} />}
      <div className="mb-3 flex flex-wrap gap-2">
        {def.search.length > 0 && <Input placeholder={`Search ${def.plural.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" aria-label="Search" />}
        {filterFields.map((f) => (
          <Select key={f.name} value={filters[f.name] ?? ''} onChange={(e) => setFilters((x) => ({ ...x, [f.name]: e.target.value }))} className="w-auto" aria-label={f.label}>
            <option value="">All {f.label.toLowerCase()}</option>
            {f.options!.filter(Boolean).map((o) => <option key={o} value={o}>{titleCase(o)}</option>)}
          </Select>
        ))}
        {embedded && canCreate && <Button size="sm" className="ml-auto" onClick={() => setCreating(true)}><Plus className="h-4 w-4" />Add</Button>}
      </div>
      {list.isError ? <ErrorState error={list.error} retry={() => list.refetch()} /> : (
        <DataTable columns={columns} rows={list.data?.data ?? []} loading={list.isLoading} onRowClick={open} sort={sort} onSort={(field) => setSort((s) => ({ field, dir: s?.field === field && s.dir === 'asc' ? 'desc' : 'asc' }))}
          empty={<EmptyState title={`No ${def.plural.toLowerCase()} yet`} action={canCreate ? <Button size="sm" onClick={() => setCreating(true)}>Create the first one</Button> : undefined} />} />
      )}
      <div className="mt-3 flex justify-end"><Pagination page={page} pages={list.data?.pages ?? 1} onPage={setPage} /></div>
      <Modal open={creating} onOpenChange={(o) => { setCreating(o); if (!o && sp.get('new')) { sp.delete('new'); setSp(sp); } }} title={`New ${def.label.toLowerCase()}`} wide>
        {Custom ? <Custom onDone={() => { setCreating(false); qc.invalidateQueries({ queryKey: ['r', key] }); }} /> : <ResourceForm def={def} presets={presetFilters} onCancel={() => setCreating(false)} onSaved={(r) => { setCreating(false); qc.invalidateQueries({ queryKey: ['r', key] }); if (DETAIL_ROUTES[key] && r.id) nav(DETAIL_ROUTES[key](r.id as number)); }} />}
      </Modal>
      <Sheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)} title={editing ? `${def.label} ${editing.referenceNo ?? editing.number ?? `#${editing.id ?? ''}`}` : ''} width="max-w-2xl">
        {editing && <RecordPanel def={def} record={editing} onChanged={() => { qc.invalidateQueries({ queryKey: ['r', key] }); setEditing(null); }} />}
      </Sheet>
    </div>
  );
}

function RecordPanel({ def, record, onChanged }: { def: ResourceDef; record: Record<string, unknown>; onChanged: () => void }) {
  const { can } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const editable = !def.readOnly && def.permissions.edit && can(def.permissions.edit);
  const entityType = { clients: 'client', leads: 'lead', employees: 'employee', research: 'research', suppliers: 'supplier', 'marketing-plans': 'marketing_plan', 'social-profiles': 'social_profile', proposals: 'proposal' }[def.key];
  return (
    <div className="space-y-6">
      {editable ? <ResourceForm def={def} record={record} onSaved={onChanged} /> : (
        <dl className="grid gap-3 sm:grid-cols-2">{def.fields.filter((f) => !f.sensitive || can(f.sensitive)).map((f) => <div key={f.name}><dt className="text-xs text-subtle">{f.label}</dt><dd className="text-sm">{renderValue(f, record[f.name])}</dd></div>)}</dl>
      )}
      {entityType && <Card title={<span className="flex items-center gap-1.5"><Paperclip className="h-4 w-4" />Files</span>}><FilesPanel entityType={entityType} entityId={record.id as number} /></Card>}
      {def.permissions.delete && can(def.permissions.delete) && (
        <div className="border-t border-border pt-4">
          <Button variant="outline" className="text-danger" onClick={() => setConfirm(true)}><Archive className="h-4 w-4" />{def.softDelete ? 'Archive' : 'Delete'}</Button>
          <Confirm open={confirm} onOpenChange={setConfirm} danger title={`${def.softDelete ? 'Archive' : 'Delete'} this ${def.label.toLowerCase()}?`} body={def.softDelete ? 'It will be hidden from lists but kept with its history.' : 'This cannot be undone.'} onConfirm={async () => { await del(`/r/${def.key}/${record.id}`); toast.success('Done'); onChanged(); }} />
        </div>
      )}
    </div>
  );
}

/** Standalone detail page for resources without a custom workspace (/r/:resource/:id). */
export function ResourceDetailPage() {
  const { resource, id } = useParams();
  const def = RESOURCE_MAP[resource!];
  const nav = useNavigate();
  const r = useQuery({ queryKey: ['r', resource, 'one', id], queryFn: () => get<{ data: Record<string, unknown> }>(`/r/${resource}/${id}`), enabled: !!def });
  if (!def) return <EmptyState title="Unknown section" />;
  return (
    <div className="max-w-4xl">
      <PageHeader title={`${def.label} ${(r.data?.data.referenceNo ?? r.data?.data.name ?? r.data?.data.title ?? '') as string}`} breadcrumbs={<Link to={`/r/${resource}`} className="text-xs text-subtle hover:underline">{def.plural}</Link>} />
      {r.isLoading ? <Skeleton className="h-64" /> : r.isError ? <ErrorState error={r.error} /> : <Card><RecordPanel def={def} record={r.data!.data} onChanged={() => nav(`/r/${resource}`)} /></Card>}
    </div>
  );
}

function exportCsv(def: ResourceDef, rows: Record<string, unknown>[], labels?: Record<string, Record<number, string>>) {
  const fields = def.fields.filter((f) => f.list);
  const cell = (v: unknown) => { let s = v == null ? '' : String(v); if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [fields.map((f) => cell(f.label)).join(','), ...rows.map((r) => fields.map((f) => cell(f.type === 'ref' ? labels?.[f.name]?.[r[f.name] as number] ?? r[f.name] : Array.isArray(r[f.name]) ? (r[f.name] as string[]).join('; ') : r[f.name])).join(','))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
  a.download = `${def.key}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}
