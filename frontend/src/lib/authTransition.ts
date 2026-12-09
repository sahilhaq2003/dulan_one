/**
 * Full-screen sign-in / sign-out transition, shown by <AuthTransition /> above every route.
 * A tiny external store so login and logout handlers can play it without prop drilling.
 */
import { useSyncExternalStore } from 'react';

export type AuthTransitionState = { kind: 'in' | 'out'; phase: 'enter' | 'done' | 'leave' } | null;

let state: AuthTransitionState = null;
const listeners = new Set<() => void>();
const set = (s: AuthTransitionState) => { state = s; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useAuthTransition = () => useSyncExternalStore(subscribe, () => state, () => null);

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, reduced() ? Math.min(ms, 250) : ms));

let playing = false;

/** Welcome animation after a successful sign-in; the app loads underneath while it plays. */
export async function playSignIn() {
  if (playing) return;
  playing = true;
  try {
    set({ kind: 'in', phase: 'enter' });
    await wait(1500);
    set({ kind: 'in', phase: 'leave' });
    await wait(380);
  } finally { set(null); playing = false; }
}

/** Covers the app while the session ends, confirms, then reveals the login page. */
export async function playSignOut(work: () => Promise<unknown>, after: () => void) {
  if (playing) return;
  playing = true;
  try {
    set({ kind: 'out', phase: 'enter' });
    await Promise.all([work().catch(() => undefined), wait(900)]);
    set({ kind: 'out', phase: 'done' });
    await wait(750);
    after();
    set({ kind: 'out', phase: 'leave' });
    await wait(380);
  } finally { set(null); playing = false; }
}
