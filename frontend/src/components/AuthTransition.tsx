import { useEffect, useRef } from 'react';
import { useAuth } from '@/lib/auth';
import { useAuthTransition } from '@/lib/authTransition';
import { cn } from '@/lib/utils';

const R = 46;
const CIRC = 2 * Math.PI * R;

/** Branded full-screen overlay played on sign-in and sign-out (see lib/authTransition). */
export function AuthTransition() {
  const t = useAuthTransition();
  const { me } = useAuth();
  // Keep the name for the whole animation even after sign-out clears `me`.
  const name = useRef('');
  if (me?.name) name.current = me.name.trim().split(/\s+/)[0] ?? '';
  useEffect(() => { if (!t) name.current = me?.name?.trim().split(/\s+/)[0] ?? ''; }, [t, me]);
  if (!t) return null;

  const signingIn = t.kind === 'in';
  const done = signingIn || t.phase !== 'enter';
  const title = signingIn
    ? `Welcome back${name.current ? `, ${name.current}` : ''}`
    : t.phase === 'enter' ? 'Signing you out…' : 'You’re signed out safely';
  const subtitle = signingIn ? 'Preparing your workspace' : t.phase === 'enter' ? 'Ending your session securely' : 'See you next time';

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#0b1b3a] via-[#11295a] to-[#0b1b3a] text-white',
        t.phase === 'leave' ? 'animate-auth-overlay-out' : 'animate-auth-overlay-in',
      )}
    >
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-sky-400/20 blur-3xl animate-auth-orb" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-indigo-400/20 blur-3xl animate-auth-orb-delayed" />

      <div className="relative flex flex-col items-center px-6 text-center">
        <div className="relative h-32 w-32">
          <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
            <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="3" />
            {done ? (
              <circle key="draw" cx="50" cy="50" r={R} fill="none" stroke="url(#auth-ring)" strokeWidth="3" strokeLinecap="round" strokeDasharray={CIRC} className="animate-auth-ring" style={{ ['--auth-circ' as string]: CIRC }} />
            ) : (
              <circle key="spin" cx="50" cy="50" r={R} fill="none" stroke="url(#auth-ring)" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${CIRC * 0.28} ${CIRC}`} className="origin-center animate-spin [animation-duration:900ms]" />
            )}
            <defs><linearGradient id="auth-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#7dd3fc" /><stop offset="100%" stopColor="#a5b4fc" /></linearGradient></defs>
          </svg>
          <div className="absolute inset-3 flex items-center justify-center rounded-full bg-white/10 shadow-[0_0_40px_rgba(125,211,252,0.25)] ring-1 ring-white/15 backdrop-blur animate-auth-logo-pop">
            <img src={`${import.meta.env.BASE_URL}logo-mark.png`} alt="" className="h-14 w-14 rounded-lg" />
          </div>
          {done && (
            <span className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 shadow-lg ring-4 ring-[#11295a] animate-auth-badge-pop">
              <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="24" className="animate-auth-check" /></svg>
            </span>
          )}
        </div>

        <h1 key={title} className="mt-8 text-2xl font-semibold tracking-tight sm:text-3xl animate-auth-rise">{title}</h1>
        <p key={subtitle} className="mt-2 text-sm text-white/70 animate-auth-rise [animation-delay:90ms]">{subtitle}</p>

        <div className="mt-8 h-1 w-56 overflow-hidden rounded-full bg-white/10">
          {signingIn
            ? <div className="h-full rounded-full bg-gradient-to-r from-sky-300 to-indigo-300 animate-auth-progress" />
            : <div className={cn('h-full rounded-full bg-gradient-to-r from-sky-300 to-indigo-300', t.phase === 'enter' ? 'w-1/3 animate-auth-indeterminate' : 'w-full transition-all duration-300')} />}
        </div>
        <p className="mt-6 text-[11px] font-medium uppercase tracking-[0.25em] text-white/40">DP ONE</p>
      </div>
    </div>
  );
}
