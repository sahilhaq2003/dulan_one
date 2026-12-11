/**
 * Campaign extras: package proposals (Packages & scripts tab) and the super
 * admin's campaign lock / per-user access dialog.
 */
import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileText, Lock, LockOpen, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { api, get, post, put, del, download } from '@/lib/api';
import { Badge, Button, Card, Confirm, EmptyState, Field, Input, Modal, Skeleton, Textarea } from '@/components/ui';
import { RefSelect } from '@/modules/resources/ResourceForm';
import { DocumentTile, fileSize } from '@/modules/shared/DocumentTile';
import { FilePreview, PreviewTarget } from '@/modules/shared/FilePreview';
import { FilesPanel } from '@/modules/shared/FilesPanel';
import { cn, fmtDate } from '@/lib/utils';

/* ------------------------------------------------------------------ package proposals */

interface ProposalFile { id: number; filename: string; mime: string; sizeBytes: number }
interface Proposal { id: number; title: string; description: string | null; packageId: number | null; position: number; createdAt: string; createdBy: string | null; package: { id: number; name: string; code: string | null } | null; files: ProposalFile[] }

export function PackageProposals({ campaignId }: { campaignId: number }) {
  const qc = useQueryClient();
  const key = ['campaign', campaignId, 'proposals'];
  const q = useQuery({ queryKey: key, queryFn: () => get<{ data: Proposal[]; canManage: boolean }>(`/campaigns/${campaignId}/proposals`) });
  const [editing, setEditing] = useState<Proposal | 'new' | null>(null);
  const [removing, setRemoving] = useState<Proposal | null>(null);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const d = q.data;
  if (q.isLoading) return <Skeleton className="h-32" />;
  if (!d || (!d.data.length && !d.canManage)) return null;
  const fail = (e: unknown) => toast.error((e as Error).message);
  return (
    <Card title={<span className="inline-flex items-center gap-2"><FileText className="h-4 w-4 text-primary" />Package proposals</span>}
      description="Approved package proposals (PDF or HTML) to preview, download and send to clients."
      actions={d.canManage ? <Button size="sm" onClick={() => setEditing('new')}><Plus className="h-4 w-4" />Add proposal</Button> : undefined}>
      <FilePreview target={preview} onClose={() => setPreview(null)} />
      {!d.data.length ? (
        <EmptyState icon={<FileText className="h-7 w-7" />} title="No package proposals yet" body="Use “Add proposal” to upload a PDF or HTML proposal for this campaign." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">{d.data.map((p) => (
          <div key={p.id} className="flex flex-col rounded-lg border border-border p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{p.title}{p.package && <Badge tone="neutral">{p.package.name}</Badge>}</p>
                <p className="text-[11px] text-subtle">{[p.createdBy, fmtDate(p.createdAt)].filter(Boolean).join(' · ')}</p>
              </div>
              {d.canManage && (
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="ghost" aria-label={`Edit ${p.title}`} onClick={() => setEditing(p)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="sm" variant="ghost" aria-label={`Delete ${p.title}`} onClick={() => setRemoving(p)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              )}
            </div>
            {p.description && <p className="mt-1.5 whitespace-pre-wrap text-xs text-subtle">{p.description}</p>}
            <div className="mt-2 space-y-1.5">
              {p.files.length ? p.files.map((f) => (
                <DocumentTile key={f.id} compact name={f.filename} filename={f.filename} mime={f.mime} meta={fileSize(f.sizeBytes)}
                  onPreview={() => setPreview({ title: f.filename, path: `/files/${f.id}/download`, query: { inline: 1 }, mime: f.mime })}
                  onDownload={() => download(`/files/${f.id}/download`).catch(fail)} />
              )) : <p className="text-xs text-subtle">No files attached.</p>}
            </div>
          </div>
        ))}</div>
      )}
      {editing && <ProposalModal campaignId={campaignId} proposal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
      <Confirm open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title="Delete package proposal?" body={`“${removing?.title}” and its files will be removed from this campaign.`} confirmLabel="Delete" danger
        onConfirm={async () => { try { await del(`/campaign-proposals/${removing!.id}`); toast.success('Proposal deleted'); refresh(); } catch (e) { fail(e); } setRemoving(null); }} />
    </Card>
  );
}

function ProposalModal({ campaignId, proposal, onClose, onSaved }: { campaignId: number; proposal: Proposal | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ title: proposal?.title ?? '', description: proposal?.description ?? '', packageId: proposal?.packageId ?? (null as number | null), position: proposal?.position ?? 0 });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const body = () => ({ title: f.title.trim(), description: f.description.trim() || null, packageId: f.packageId, position: Number(f.position) || 0 });
  async function save() {
    setBusy(true);
    try {
      if (proposal) {
        await put(`/campaign-proposals/${proposal.id}`, body());
        toast.success('Proposal updated');
      } else {
        const created = await post<{ data: { id: number } }>(`/campaigns/${campaignId}/proposals`, body());
        const fd = new FormData();
        fd.set('entityType', 'campaign_proposal');
        fd.set('entityId', String(created.data.id));
        files.forEach((x) => fd.append('files', x));
        try { await api('/files', { method: 'POST', body: fd }); }
        catch (e) { await del(`/campaign-proposals/${created.data.id}`).catch(() => undefined); throw e; }
        toast.success('Proposal uploaded');
      }
      onSaved();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const valid = f.title.trim().length >= 2 && (!!proposal || files.length > 0);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={proposal ? 'Edit package proposal' : 'Add package proposal'} description="Everyone with access to this campaign can preview and download it." wide
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!valid} onClick={save}>{proposal ? 'Save changes' : 'Upload proposal'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Title" required><Input value={f.title} maxLength={190} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Package A — Starter proposal" /></Field></div>
        <Field label="Package" help="Optional: the package this proposal is for"><RefSelect resource="packages" value={f.packageId} onChange={(v) => setF({ ...f, packageId: v })} placeholder="No specific package" /></Field>
        <Field label="Display order" help="Lower numbers show first"><Input type="number" min={0} value={f.position} onChange={(e) => setF({ ...f, position: Number(e.target.value) })} /></Field>
        <div className="sm:col-span-2"><Field label="Description"><Textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="When to send it, what it covers…" /></Field></div>
        <div className="sm:col-span-2">
          {proposal ? (
            <Field label="Files"><FilesPanel entityType="campaign_proposal" entityId={proposal.id} /></Field>
          ) : (
            <Field label="Files" required help="PDF or HTML proposals, plus Word, PowerPoint or images (up to 10 files)">
              <div>
                <input ref={input} type="file" multiple accept=".pdf,.html,.htm,.doc,.docx,.ppt,.pptx,.xlsx,.png,.jpg,.jpeg,.webp" className="sr-only"
                  onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 10)); if (input.current) input.current.value = ''; }} />
                <Button variant="outline" size="sm" onClick={() => input.current?.click()}><Upload className="h-4 w-4" />Choose files</Button>
                {files.length > 0 && <ul className="mt-2 space-y-1 text-sm">{files.map((x, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1"><span className="truncate">{x.name} <span className="text-xs text-subtle">{fileSize(x.size)}</span></span><button type="button" className="text-subtle hover:text-danger" aria-label={`Remove ${x.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button></li>
                ))}</ul>}
              </div>
            </Field>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ campaign lock & access */

interface AccessUser { id: number; name: string; email: string; role: string | null; hasAccess: boolean }

export function CampaignAccessButton({ campaign }: { campaign: { id: number; name: string; locked?: boolean; ownerId?: number | null } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{campaign.locked ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}{campaign.locked ? 'Locked · access' : 'Lock & access'}</Button>
      {open && <AccessModal campaign={campaign} onClose={() => setOpen(false)} />}
    </>
  );
}

function AccessModal({ campaign, onClose }: { campaign: { id: number; name: string }; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['campaign', campaign.id, 'access'], queryFn: () => get<{ data: { locked: boolean; ownerId: number | null; users: AccessUser[] } }>(`/campaigns/${campaign.id}/access`) });
  const [locked, setLocked] = useState<boolean | null>(null);
  const [sel, setSel] = useState<Set<number> | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const d = q.data?.data;
  const isLocked = locked ?? d?.locked ?? false;
  const chosen = sel ?? new Set(d?.users.filter((u) => u.hasAccess).map((u) => u.id) ?? []);
  const shown = useMemo(() => (d?.users ?? []).filter((u) => !search || `${u.name} ${u.email} ${u.role ?? ''}`.toLowerCase().includes(search.toLowerCase())), [d, search]);
  const toggle = (id: number) => { const n = new Set(chosen); if (n.has(id)) n.delete(id); else n.add(id); setSel(n); };
  const setAll = (on: boolean) => { const n = new Set(chosen); for (const u of shown) { if (on) n.add(u.id); else n.delete(u.id); } setSel(n); };
  async function save() {
    setBusy(true);
    try {
      await put(`/campaigns/${campaign.id}/access`, { locked: isLocked, userIds: [...chosen] });
      toast.success(isLocked ? `Campaign locked · ${chosen.size} user(s) have access` : 'Campaign unlocked');
      qc.invalidateQueries({ queryKey: ['campaign', campaign.id] });
      qc.invalidateQueries({ queryKey: ['campaigns'] });
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Lock & access: ${campaign.name}`} description="A locked campaign is hidden from everyone except super admins, the campaign owner and the users ticked below." wide
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!d} onClick={save}>Save access</Button></>}>
      {!d ? <Skeleton className="h-64" /> : (
        <div className="space-y-3">
          <label className={cn('flex cursor-pointer items-center gap-3 rounded-lg border p-3', isLocked ? 'border-warning/50 bg-warning/5' : 'border-border')}>
            <input type="checkbox" className="h-4 w-4" checked={isLocked} onChange={(e) => setLocked(e.target.checked)} />
            {isLocked ? <Lock className="h-5 w-5 text-warning" /> : <LockOpen className="h-5 w-5 text-subtle" />}
            <span className="text-sm"><b>{isLocked ? 'Locked' : 'Unlocked'}</b><span className="block text-xs text-subtle">{isLocked ? 'Only selected users (plus super admins and the owner) can see and work in this campaign.' : 'Everyone with campaign permissions can see this campaign. Tick to lock it.'}</span></span>
          </label>
          <div className={cn('space-y-2', !isLocked && 'opacity-60')}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-subtle" /><Input className="pl-8" placeholder="Search users…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
              <div className="flex gap-1.5"><Button size="sm" variant="outline" onClick={() => setAll(true)}>Select all</Button><Button size="sm" variant="outline" onClick={() => setAll(false)}>Clear</Button></div>
            </div>
            <p className="text-xs text-subtle">{chosen.size} user(s) selected</p>
            <ul className="max-h-[45dvh] divide-y divide-border overflow-y-auto rounded-lg border border-border">{shown.map((u) => (
              <li key={u.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/40">
                  <input type="checkbox" className="h-4 w-4" checked={chosen.has(u.id) || u.id === d.ownerId} disabled={u.id === d.ownerId} onChange={() => toggle(u.id)} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{u.name}</span><span className="block truncate text-xs text-subtle">{[u.role, u.email].filter(Boolean).join(' · ')}</span></span>
                  {u.id === d.ownerId && <Badge tone="info">Owner · always</Badge>}
                </label>
              </li>
            ))}</ul>
          </div>
        </div>
      )}
    </Modal>
  );
}
