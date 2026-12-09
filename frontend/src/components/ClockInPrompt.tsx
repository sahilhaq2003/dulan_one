import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Fingerprint, LogIn, Info, X } from 'lucide-react';
import { post } from '@/lib/api';
import { Button } from '@/components/ui';
import { TZ } from '@/lib/utils';
import { JUST_LOGGED_IN_KEY } from '@/lib/auth';
import { useAuthTransition } from '@/lib/authTransition';

type Attendance = { id: number; clockOutAt: string | null } | null;

const justLoggedIn = () => { try { return sessionStorage.getItem(JUST_LOGGED_IN_KEY) === '1'; } catch { return false; } };
const clearLoginFlag = () => { try { sessionStorage.removeItem(JUST_LOGGED_IN_KEY); } catch { /* ignore */ } };

/**
 * Shown to employees after every sign-in when they are not clocked in.
 * The login flow sets a per-tab flag; the prompt consumes it once.
 */
export function ClockInPrompt({ name, attendance, loaded }: { name: string; attendance: Attendance; loaded: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const transition = useAuthTransition();
  useEffect(() => {
    // Wait for the sign-in animation to finish so the popup is seen, not hidden under it.
    if (!loaded || transition || !justLoggedIn()) return;
    clearLoginFlag();
    if (attendance && !attendance.clockOutAt) return; // already clocked in
    setOpen(true);
  }, [loaded, attendance, transition]);

  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, [open]);

  // Clocking in must be a deliberate press. The Enter key or tap that submitted the
  // login form can otherwise land on this button the moment the popup appears.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!open) { setArmed(false); return; }
    const t = window.setTimeout(() => setArmed(true), 1000);
    return () => window.clearTimeout(t);
  }, [open]);

  const close = () => setOpen(false);
  const clockIn = async (e: { isTrusted: boolean }) => {
    if (!armed || busy || !e.isTrusted) return;
    setBusy(true);
    try {
      await post('/time/attendance/clock-in');
      setOpen(false);
      toast.success('Clocked in. Have a productive day!');
      await Promise.all(['attendance-today', 'attendance', 'me-dashboard'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const first = name.trim().split(/\s+/)[0] || 'there';
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: TZ }).format(now));
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: TZ }).format(now);
  const date = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(now);

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-fade-in fixed inset-0 z-50 bg-navy/50 backdrop-blur-sm" />
        <Dialog.Content onOpenAutoFocus={(e) => e.preventDefault()} className="animate-modal-in fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-surface shadow-2xl focus:outline-none">
          <Dialog.Close className="absolute right-3 top-3 rounded-md p-1.5 text-subtle hover:bg-muted" aria-label="Close"><X className="h-4 w-4" /></Dialog.Close>
          <div className="flex flex-col items-center px-6 pb-6 pt-8 text-center">
            <span className="relative flex h-20 w-20 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-primary/15" />
              <span className="relative flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 text-primary ring-8 ring-primary/5"><Fingerprint className="h-10 w-10" aria-hidden /></span>
            </span>
            <Dialog.Title className="mt-5 text-xl font-semibold">{greeting}, {first}!</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-subtle">You're not clocked in right now. Clock in to start recording your attendance.</Dialog.Description>
            <div className="mt-5 w-full rounded-xl border border-border bg-muted/40 px-4 py-3">
              <p className="font-mono text-3xl font-semibold tabular-nums tracking-tight">{clock}</p>
              <p className="mt-0.5 text-xs text-subtle">{date}</p>
            </div>
            <Button className="mt-5 h-12 w-full text-base font-semibold shadow-sm" loading={busy} disabled={!armed} onClick={clockIn}>
              {!busy && <LogIn className="h-5 w-5" aria-hidden />}Clock in now
            </Button>
            <button type="button" className="mt-2 h-10 w-full rounded-md text-sm font-medium text-subtle hover:bg-muted hover:text-fg" onClick={close} disabled={busy}>Not now</button>
          </div>
          <div className="flex items-start gap-2 border-t border-border bg-muted/40 px-5 py-3 text-left text-xs text-subtle">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>You can clock in or out any time from My Workspace. After 20 minutes without activity you are clocked out automatically.</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
