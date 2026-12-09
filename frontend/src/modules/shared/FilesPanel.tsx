import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Upload, Download, Trash2, FileText, Eye } from 'lucide-react';
import { FilePreview, PreviewTarget } from './FilePreview';
import { api, get, del, download } from '@/lib/api';
import { Button, EmptyState, Spinner } from '@/components/ui';
import { fmtDate } from '@/lib/utils';

interface FileRow { id: number; filename: string; mime: string; sizeBytes: number; createdAt: string; uploadedBy?: { name: string } | null }

export function FilesPanel({ entityType, entityId, readOnly }: { entityType: string; entityId: number; readOnly?: boolean }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const key = ['files', entityType, entityId];
  const files = useQuery({ queryKey: key, queryFn: () => get<{ data: FileRow[] }>('/files', { entityType, entityId }) });
  async function upload(list: FileList | null) {
    if (!list?.length) return;
    const fd = new FormData();
    fd.set('entityType', entityType);
    fd.set('entityId', String(entityId));
    Array.from(list).forEach((f) => fd.append('files', f));
    setBusy(true);
    try { await api('/files', { method: 'POST', body: fd }); toast.success('Uploaded'); qc.invalidateQueries({ queryKey: key }); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }
  return (
    <div>
      <FilePreview target={preview} onClose={() => setPreview(null)} />
      {!readOnly && <div className="mb-3"><input ref={input} type="file" multiple className="sr-only" id={`up-${entityType}-${entityId}`} onChange={(e) => upload(e.target.files)} /><Button variant="outline" size="sm" loading={busy} onClick={() => input.current?.click()}><Upload className="h-4 w-4" />Upload files</Button></div>}
      {files.isLoading ? <Spinner /> : !files.data?.data.length ? <EmptyState title="No files" icon={<FileText className="h-6 w-6" />} /> : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {files.data.data.map((f) => (
            <li key={f.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-subtle" aria-hidden />
              <button type="button" className="min-w-0 flex-1 truncate text-left hover:text-primary hover:underline" title={`Preview ${f.filename}`} onClick={() => setPreview({ title: f.filename, path: `/files/${f.id}/download`, query: { inline: 1 }, mime: f.mime })}>{f.filename}</button>
              <span className="hidden text-xs text-subtle sm:inline">{(f.sizeBytes / 1024).toFixed(0)} KB · {fmtDate(f.createdAt)}</span>
              <Button variant="ghost" size="icon" aria-label={`Preview ${f.filename}`} onClick={() => setPreview({ title: f.filename, path: `/files/${f.id}/download`, query: { inline: 1 }, mime: f.mime })}><Eye className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" aria-label={`Download ${f.filename}`} onClick={() => download(`/files/${f.id}/download`)}><Download className="h-4 w-4" /></Button>
              {!readOnly && <Button variant="ghost" size="icon" aria-label={`Delete ${f.filename}`} onClick={async () => { await del(`/files/${f.id}`); qc.invalidateQueries({ queryKey: key }); }}><Trash2 className="h-4 w-4" /></Button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Authenticated image/video preview (blob URL), used in approval and content views. */
export function AuthedMedia({ fileId, mime, className }: { fileId: number; mime: string; className?: string }) {
  const q = useQuery({ queryKey: ['media', fileId], staleTime: 600_000, queryFn: async () => URL.createObjectURL(await (await api<Response>(`/files/${fileId}/download`, { query: { inline: 1 }, raw: true })).blob()) });
  if (!q.data) return <div className={className} aria-busy="true" />;
  return mime.startsWith('video/') ? <video src={q.data} controls className={className} /> : mime.startsWith('image/') ? <img src={q.data} alt="" className={className} /> : <a href={q.data} target="_blank" rel="noopener noreferrer" className="text-primary underline">Open file</a>;
}
