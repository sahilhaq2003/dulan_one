import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Fingerprint, LogIn, Info, X } from 'lucide-react';
import { post } from '@/lib/api';
import { Button } from '@/components/ui';
import { TZ, today } from '@/lib/utils';

type Attendance = { id: number; workDate: string; clockOutAt: string | null } | null;

const storageKey = (userId: number) => `dp-clock-prompt:${userId}:${today()}`;

/**
 * Shown to employees the first time they open DP ONE each day (Asia/Colombo)
 * when they have not clocked in yet. Dismissal is remembered for the day.
 */
export function ClockInPrompt({ userId, name, attendance, loaded }: { userId: number; name: string; attendance: Attendance; loaded: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!loaded) return;
    const clockedIn = !!attendance && !attendance.clockOutAt;
    const workedToday = !!attendance && String(attendance.workDate).slice(0, 10) === today();
    if (clockedIn || workedToday) return;
    try { if (localStorage.getItem(storageKey(userId))) return; } catch { /* storage unavailable: still prompt */ }
    setOpen(true);
  }, [loaded, attendance, userId]);

  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, [open]);

  const remember = () => { try { localStorage.setItem(storageKey(userId), '1'); } catch { /* ignore */ } };
  const close = () => { remember(); setOpen(false); };
  const clockIn = async () => {
    setBusy(true);
    try {
      await post('/time/attendance/clock-in');
      remember();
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
        <Dialog.Content className="animate-modal-in fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl focus:outline-none">
          <Dialog.Close className="absolute right-3 top-3 rounded-md p-1.5 text-subtle hover:bg-muted" aria-label="Close"><X className="h-4 w-4" /></Dialog.Close>
          <div className="flex flex-col items-center px-6 pb-6 pt-8 text-center">
            <span className="relative flex h-20 w-20 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-primary/15" />
              <span className="relative flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 text-primary ring-8 ring-primary/5"><Fingerprint className="h-10 w-10" aria-hidden /></span>
            </span>
            <Dialog.Title className="mt-5 text-xl font-semibold">{greeting}, {first}!</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-subtle">You haven't clocked in yet today. Start your attendance to begin your workday.</Dialog.Description>
            <div className="mt-5 w-full rounded-xl border border-border bg-muted/40 px-4 py-3">
              <p className="font-mono text-3xl font-semibold tabular-nums tracking-tight">{clock}</p>
              <p className="mt-0.5 text-xs text-subtle">{date}</p>
            </div>
            <Button className="mt-5 h-12 w-full text-base font-semibold shadow-sm" loading={busy} onClick={clockIn} autoFocus>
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
