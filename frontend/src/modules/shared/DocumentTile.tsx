import { ReactNode, useState } from 'react';
import { Download, Eye, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/** File-type badge colours and labels, from a mime type or filename. */
function fileKind(name: string, mime?: string): { label: string; className: string } {
  const ext = (name.split('.').pop() ?? '').toLowerCase();
  const m = mime ?? '';
  if (m.includes('pdf') || ext === 'pdf') return { label: 'PDF', className: 'bg-red-500/10 text-red-600 ring-red-500/20 dark:text-red-400' };
  if (m.includes('word') || ['doc', 'docx'].includes(ext)) return { label: 'DOC', className: 'bg-blue-500/10 text-blue-600 ring-blue-500/20 dark:text-blue-400' };
  if (m.includes('sheet') || m.includes('excel') || ['xls', 'xlsx', 'csv'].includes(ext)) return { label: ext === 'csv' ? 'CSV' : 'XLS', className: 'bg-emerald-500/10 text-emerald-600 ring-emerald-500/20 dark:text-emerald-400' };
  if (m.includes('presentation') || ['ppt', 'pptx'].includes(ext)) return { label: 'PPT', className: 'bg-orange-500/10 text-orange-600 ring-orange-500/20 dark:text-orange-400' };
  if (m.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return { label: 'IMG', className: 'bg-violet-500/10 text-violet-600 ring-violet-500/20 dark:text-violet-400' };
  if (m.startsWith('video/') || ['mp4', 'webm', 'mov'].includes(ext)) return { label: 'VID', className: 'bg-pink-500/10 text-pink-600 ring-pink-500/20 dark:text-pink-400' };
  return { label: (ext || 'FILE').slice(0, 4).toUpperCase(), className: 'bg-slate-500/10 text-slate-600 ring-slate-500/20 dark:text-slate-300' };
}

export const fileSize = (bytes?: number) => (bytes == null ? '' : bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * A downloadable document: type badge, name and details, with Preview and Download actions.
 * `featured` gives the generated package brochure a highlighted look.
 */
export function DocumentTile({ name, filename, mime, meta, onPreview, onDownload, featured, extra, compact }: {
  name: string; filename?: string; mime?: string; meta?: ReactNode; onPreview?: () => void; onDownload: () => Promise<unknown> | void; featured?: boolean; extra?: ReactNode; compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const kind = fileKind(filename ?? name, mime);
  const run = async () => { setBusy(true); try { await onDownload(); } finally { setBusy(false); } };
  return (
    <div className={cn(
      'group flex items-center gap-3 rounded-lg border bg-surface transition-all duration-150 hover:shadow-sm',
      compact ? 'px-2.5 py-2' : 'px-3 py-2.5',
      featured ? 'border-primary/30 bg-gradient-to-r from-primary/[0.06] to-transparent hover:border-primary/50' : 'border-border hover:border-primary/30',
    )}>
      <span className={cn('flex shrink-0 items-center justify-center rounded-md text-[10px] font-bold tracking-wide ring-1 ring-inset', compact ? 'h-8 w-8' : 'h-10 w-10', kind.className)} aria-hidden>{kind.label}</span>
      <button type="button" onClick={onPreview ?? run} className="min-w-0 flex-1 text-left" title={onPreview ? `Preview ${name}` : `Download ${name}`}>
        <span className={cn('block truncate font-medium text-fg group-hover:text-primary', compact ? 'text-xs' : 'text-sm')}>{name}</span>
        {meta && <span className="block truncate text-[11px] text-subtle">{meta}</span>}
      </button>
      <span className="flex shrink-0 items-center gap-1">
        {extra}
        {onPreview && (
          <button type="button" onClick={onPreview} aria-label={`Preview ${name}`} title="Preview"
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-subtle transition-colors hover:bg-muted hover:text-fg">
            <Eye className="h-4 w-4" aria-hidden /><span className={cn(compact ? 'sr-only' : 'hidden sm:inline')}>Preview</span>
          </button>
        )}
        <button type="button" onClick={run} disabled={busy} aria-label={`Download ${name}`} title="Download"
          className={cn('inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-all disabled:opacity-60',
            featured ? 'bg-primary text-primary-fg shadow-sm hover:opacity-90' : 'border border-border bg-surface text-fg hover:border-primary/40 hover:bg-primary/5 hover:text-primary')}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}<span className={cn(compact ? 'sr-only' : 'hidden sm:inline')}>Download</span>
        </button>
      </span>
    </div>
  );
}
