import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { Download, X, FileText, ExternalLink, Loader2 } from 'lucide-react';
import { api, download } from '@/lib/api';
import { Button } from '@/components/ui';

const EXT_MIME: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', html: 'text/html', htm: 'text/html', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg',
};
const isGeneric = (m?: string) => !m || m === 'application/octet-stream' || m === 'binary/octet-stream';
function sniffMime(blobType: string, known?: string, name?: string): string {
  if (!isGeneric(blobType)) return blobType;
  if (!isGeneric(known)) return known!;
  const ext = (name?.split('.').pop() ?? '').toLowerCase();
  return EXT_MIME[ext] ?? blobType ?? '';
}

export interface PreviewTarget { title: string; path: string; query?: Record<string, unknown>; mime?: string }

/**
 * In-app preview for authenticated files: PDFs and images render inside DP ONE,
 * other types offer a download. Fetched as a blob so the auth header is sent.
 */
export function FilePreview({ target, onClose }: { target: PreviewTarget | null; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [mime, setMime] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!target) return;
    let revoked = false, made: string | null = null;
    setUrl(null); setError(''); setMime(target.mime ?? '');
    (async () => {
      try {
        const res = await api<Response>(target.path, { query: target.query, raw: true });
        const raw = await res.blob();
        if (revoked) return;
        // Servers sometimes send a generic type (application/octet-stream); fall back to
        // the known mime or the file extension so PDFs and images still render inline.
        const type = sniffMime(raw.type, target.mime, target.title);
        const blob = type && type !== raw.type ? new Blob([raw], { type }) : raw;
        made = URL.createObjectURL(blob);
        setMime(type);
        setUrl(made);
      } catch (e) { if (!revoked) setError((e as Error).message); }
    })();
    return () => { revoked = true; if (made) URL.revokeObjectURL(made); };
  }, [target]);

  const isPdf = mime.includes('pdf');
  const isImage = mime.startsWith('image/');
  const isVideo = mime.startsWith('video/');
  // HTML proposals render in a sandbox with no scripts, forms or same-origin access.
  const isHtml = mime.startsWith('text/html');
  const isAudio = mime.startsWith('audio/');
  const save = () => { if (target) download(target.path, target.query).catch((e) => toast.error((e as Error).message)); };

  return (
    <Dialog.Root open={!!target} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade-in fixed inset-0 z-50 bg-navy/60 backdrop-blur-sm" />
        <Dialog.Content className="animate-modal-in fixed left-1/2 top-1/2 z-50 flex h-[92dvh] w-[96vw] max-w-5xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-2xl focus:outline-none">
          <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
            <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            <Dialog.Title className="min-w-0 flex-1 truncate text-sm font-semibold">{target?.title}</Dialog.Title>
            <Dialog.Description className="sr-only">Document preview</Dialog.Description>
            {url && !isHtml && <Button variant="ghost" size="sm" onClick={() => window.open(url, '_blank', 'noopener')}><ExternalLink className="h-4 w-4" />Open in new tab</Button>}
            <Button size="sm" onClick={save}><Download className="h-4 w-4" />Download</Button>
            <Dialog.Close className="rounded-md p-1.5 text-subtle hover:bg-muted" aria-label="Close preview"><X className="h-4 w-4" /></Dialog.Close>
          </div>
          <div className="relative flex-1 bg-muted/40">
            {error ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-subtle"><p>The preview could not be loaded.</p><p className="text-xs">{error}</p></div>
            ) : !url ? (
              <div className="flex h-full items-center justify-center text-subtle"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading preview" /></div>
            ) : isPdf ? (
              <iframe src={url} title={target?.title ?? 'Preview'} className="h-full w-full border-0 bg-white" />
            ) : isHtml ? (
              <iframe src={url} sandbox="" referrerPolicy="no-referrer" title={target?.title ?? 'Preview'} className="h-full w-full border-0 bg-white" />
            ) : isAudio ? (
              <div className="flex h-full items-center justify-center p-6"><audio src={url} controls className="w-full max-w-xl" /></div>
            ) : isImage ? (
              <div className="flex h-full items-center justify-center overflow-auto p-4"><img src={url} alt={target?.title ?? ''} className="max-h-full max-w-full rounded-md object-contain shadow" /></div>
            ) : isVideo ? (
              <div className="flex h-full items-center justify-center p-4"><video src={url} controls className="max-h-full max-w-full rounded-md" /></div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <FileText className="h-10 w-10 text-subtle" aria-hidden />
                <p className="text-sm text-subtle">This file type can’t be previewed in the browser.</p>
                <Button onClick={save}><Download className="h-4 w-4" />Download file</Button>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
