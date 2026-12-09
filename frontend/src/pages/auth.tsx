import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams, useParams, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Eye, EyeOff, ArrowLeft, ArrowRight, Loader2, ShieldCheck, Lock, Mail, AlertCircle, Building2, Briefcase, BarChart3, Shield } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { playSignIn } from '@/lib/authTransition';
import { api, get, post, setToken } from '@/lib/api';
import { Button, Card, Field, Input, PageHeader, Textarea, ErrorState, Spinner } from '@/components/ui';
import { money, fmtDate } from '@/lib/utils';

const authInputClass =
  'auth-input h-11 w-full rounded-lg border border-[#cbd5e1] bg-white pl-10 pr-4 text-[13.5px] font-normal text-[#0f172a] placeholder:text-[#94a3b8] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:border-[#94a3b8] focus:border-[#4355c5] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#4355c5]/15 dark:border-slate-700 dark:bg-[#0b1220] dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-600 dark:focus:border-[#6378e6]';

const authPrimaryBtnClass =
  'group flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#1e3a8a] px-5 text-[13.5px] font-semibold tracking-[0.01em] text-white shadow-[0_1px_2px_rgba(15,23,42,0.12)] transition-all hover:bg-[#1e40af] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#4355c5]/30 active:scale-[0.995] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#4f63dc] dark:hover:bg-[#5c6fe3]';

/**
 * Phones, tablets and reduced-motion users get a static backdrop instead of the animation:
 * the per-frame canvas work starved the main thread on mobile, so taps on the fields and
 * typed characters were lost, and the opening keyboard (a resize) rebuilt the whole scene.
 */
const LITE_BACKDROP_QUERY = '(max-width: 767px), (pointer: coarse), (prefers-reduced-motion: reduce)';
const useLiteBackdrop = () => useState(() => typeof window === 'undefined' || window.matchMedia(LITE_BACKDROP_QUERY).matches)[0];

/** Interactive enterprise network constellation rendered on a plain backdrop (desktop only). */
function LoginNetworkCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;

    type Node = { x: number; y: number; vx: number; vy: number; r: number; cyan: boolean; phase: number };
    const nodes: Node[] = [];
    const pointer = { x: -9999, y: -9999, active: false };

    const initNodes = () => {
      nodes.length = 0;
      const count = Math.min(72, Math.max(36, Math.floor((width * height) / 22000)));
      for (let i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.42,
          vy: (Math.random() - 0.5) * 0.42,
          r: 1.4 + Math.random() * 1.9,
          cyan: i % 4 === 0,
          phase: Math.random() * Math.PI * 2,
        });
      }
    };

    const resize = () => {
      // Height-only changes (browser toolbars, on-screen keyboards) do not need a new scene.
      if (width && window.innerWidth === width) { height = window.innerHeight; canvas.height = Math.floor(height * dpr); canvas.style.height = `${height}px`; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); return; }
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initNodes();
    };

    const onMove = (e: MouseEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const onLeave = () => {
      pointer.active = false;
    };

    resize();
    window.addEventListener('resize', resize);
    // Stop drawing while the tab is hidden; resume when it is visible again.
    const onVisibility = () => {
      cancelAnimationFrame(rafId);
      if (!document.hidden && !reducedMotion) rafId = requestAnimationFrame(draw);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mouseleave', onLeave);

    const linkDist = 155;
    const pointerDist = 210;

    const draw = (time: number) => {
      const dark = true;
      ctx.clearRect(0, 0, width, height);

      // Subtle interactive cursor aura
      if (pointer.active) {
        const aura = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, pointerDist);
        aura.addColorStop(0, dark ? 'rgba(90, 113, 241, 0.14)' : 'rgba(90, 113, 241, 0.10)');
        aura.addColorStop(1, 'rgba(90, 113, 241, 0)');
        ctx.fillStyle = aura;
        ctx.fillRect(pointer.x - pointerDist, pointer.y - pointerDist, pointerDist * 2, pointerDist * 2);
      }

      // Update positions
      if (!reducedMotion) {
        for (const n of nodes) {
          if (pointer.active) {
            const dx = pointer.x - n.x;
            const dy = pointer.y - n.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < pointerDist * pointerDist && d2 > 900) {
              const pull = 0.00018 * (1 - Math.sqrt(d2) / pointerDist);
              n.vx += dx * pull;
              n.vy += dy * pull;
            }
          }
          // Gentle velocity damping so motion stays silky
          n.vx *= 0.992;
          n.vy *= 0.992;
          const speed = Math.hypot(n.vx, n.vy);
          if (speed < 0.14) {
            n.vx += (Math.random() - 0.5) * 0.04;
            n.vy += (Math.random() - 0.5) * 0.04;
          } else if (speed > 0.85) {
            n.vx = (n.vx / speed) * 0.85;
            n.vy = (n.vy / speed) * 0.85;
          }

          n.x += n.vx;
          n.y += n.vy;

          if (n.x < -20) n.x = width + 20;
          if (n.x > width + 20) n.x = -20;
          if (n.y < -20) n.y = height + 20;
          if (n.y > height + 20) n.y = -20;
        }
      }

      // Draw connections between nearby nodes
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < linkDist) {
            const alpha = (1 - dist / linkDist) * (dark ? 0.34 : 0.24);
            ctx.strokeStyle =
              a.cyan || b.cyan
                ? `rgba(56, 189, 248, ${alpha.toFixed(3)})`
                : `rgba(90, 113, 241, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();

            // Traveling data packet on selected active links
            if (!reducedMotion && (i + j) % 9 === 0 && dist > 60) {
              const t = ((time * 0.00045 + (i * 0.17)) % 1);
              const px = a.x + (b.x - a.x) * t;
              const py = a.y + (b.y - a.y) * t;
              ctx.fillStyle = dark ? 'rgba(129, 140, 248, 0.85)' : 'rgba(90, 113, 241, 0.75)';
              ctx.beginPath();
              ctx.arc(px, py, 1.7, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        // Connect pointer to nearby nodes
        if (pointer.active) {
          const pd = Math.hypot(a.x - pointer.x, a.y - pointer.y);
          if (pd < pointerDist) {
            const alpha = (1 - pd / pointerDist) * (dark ? 0.45 : 0.32);
            ctx.strokeStyle = `rgba(90, 113, 241, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }

      // Draw luminous nodes
      for (const n of nodes) {
        const pulse = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(time * 0.002 + n.phase);
        const color = n.cyan
          ? dark
            ? `rgba(56, 189, 248, ${(0.75 * pulse).toFixed(3)})`
            : `rgba(14, 165, 233, ${(0.55 * pulse).toFixed(3)})`
          : dark
            ? `rgba(129, 140, 248, ${(0.82 * pulse).toFixed(3)})`
            : `rgba(90, 113, 241, ${(0.62 * pulse).toFixed(3)})`;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reducedMotion) rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 h-full w-full"
    />
  );
}

const CORPORATE_PILLARS = [
  { icon: Building2, title: 'CRM & Client Operations', desc: 'Leads, pipelines, proposals, and client portals' },
  { icon: Briefcase, title: 'Project & Resource Delivery', desc: 'Tasks, milestones, time tracking, and HR' },
  { icon: BarChart3, title: 'Double-Entry Finance', desc: 'Ledgers, invoicing, receipts, and payroll' },
  { icon: Shield, title: 'Governance & Audit Trail', desc: 'Granular RBAC, approvals, and full logging' },
];

function AuthSplitShell({ children }: { children: React.ReactNode }) {
  const lite = useLiteBackdrop();
  return (
    <div className="relative flex min-h-full w-full items-start justify-center overflow-hidden bg-[#040711] p-4 sm:items-center sm:p-6 lg:p-10">
      {/* Subtle architectural dot-grid on deep obsidian surface */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(129,140,248,0.08)_1px,transparent_1px)] [background-size:28px_28px]"
      />

      {/* Restrained ambient corporate glow */}
      <div
        aria-hidden="true"
        className="animate-auth-orb pointer-events-none absolute hidden md:block -left-24 -top-24 h-[420px] w-[420px] rounded-full bg-[#1e3a8a]/25 blur-[130px]"
      />
      <div
        aria-hidden="true"
        className="animate-auth-orb-delayed pointer-events-none absolute hidden md:block -bottom-28 -right-24 h-[440px] w-[440px] rounded-full bg-[#4355c5]/18 blur-[130px]"
      />

      {/* Interactive live constellation & data-packet network */}
      {!lite && <LoginNetworkCanvas />}

      <div className="relative z-10 w-full max-w-[980px] overflow-hidden rounded-2xl bg-white shadow-[0_32px_90px_-16px_rgba(0,0,0,0.85)] ring-1 ring-white/15 dark:bg-[#0f172a] dark:ring-white/10">
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left Executive Corporate Panel */}
          <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0c162d] via-[#111f3f] to-[#172a57] px-10 py-10 text-white md:col-span-6 md:flex">
            {/* Subtle architectural grid texture */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] [background-size:36px_36px]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#5369dc]/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-px bg-gradient-to-b from-transparent via-white/15 to-transparent"
            />

            {/* Top Corporate Brand Header */}
            <div className="relative z-10 flex items-center gap-3">
              <img
                src={`${import.meta.env.BASE_URL}logo-mark.png`}
                alt="Dulan One"
                className="h-9 w-9 rounded-lg bg-white/10 p-1 object-contain ring-1 ring-white/15"
              />
              <div>
                <div className="text-[16px] font-semibold tracking-tight text-white">Dulan One</div>
                <div className="text-[10.5px] font-medium uppercase tracking-[0.16em] text-slate-400">
                  Dulan Progiciel (Pvt) Ltd
                </div>
              </div>
            </div>

            {/* Executive Value Proposition & System Pillars */}
            <div className="relative z-10 my-9">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8195f5]">
                Enterprise Management System
              </p>
              <h2 className="mt-2.5 text-[26px] font-semibold leading-[1.22] tracking-[-0.02em] text-white lg:text-[28px]">
                Unified operations for modern enterprise teams.
              </h2>
              <p className="mt-3 text-[13px] leading-relaxed text-slate-300/85">
                Centralized workspace for client lifecycle, project delivery, marketing workflows, HR, and audited financials.
              </p>

              <div className="mt-7 space-y-3.5 border-t border-white/10 pt-6">
                {CORPORATE_PILLARS.map((item) => (
                  <div key={item.title} className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/[0.07] text-[#8ea0f8] ring-1 ring-white/10">
                      <item.icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-white/95">{item.title}</div>
                      <div className="text-[11.5px] text-slate-400">{item.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom Corporate Footer */}
            <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-4 text-[11px] text-slate-400">
              <span>© {new Date().getFullYear()} Dulan Progiciel</span>
              <span className="inline-flex items-center gap-1.5 text-slate-300/90">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                System Operational
              </span>
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="flex flex-col justify-center bg-white px-6 py-10 sm:px-10 md:col-span-6 lg:px-12 dark:bg-[#0f172a]">
            <div className="mx-auto w-full max-w-[360px]">
              {/* Mobile-only brand mark */}
              <div className="mb-6 flex items-center gap-2.5 md:hidden">
                <img src={`${import.meta.env.BASE_URL}logo-mark.png`} alt="Dulan One" className="h-8 w-8 rounded-lg object-contain" />
                <div>
                  <div className="text-[16px] font-semibold leading-none text-[#0f172a] dark:text-white">Dulan One</div>
                  <div className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-[#64748b]">
                    Dulan Progiciel
                  </div>
                </div>
              </div>

              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login, me } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [mfa, setMfa] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);

  if (me) return <Navigate to={me.kind === 'CLIENT' ? '/portal' : '/'} replace />;

  return (
    <AuthSplitShell>
      {forgot ? (
        <div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#4355c5] dark:text-[#8195f5]">
              Account Recovery
            </p>
            <h1 className="mt-1.5 text-[23px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
              Reset your password
            </h1>
            <p className="mt-1.5 text-[13px] text-[#64748b] dark:text-slate-400">
              Enter your corporate email and we&apos;ll send a recovery link.
            </p>
          </div>

          <form
            className="mt-7 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await post('/auth/password/forgot', { email });
                toast.success('If the account exists, a reset link has been sent.');
                setForgot(false);
              } catch (err) {
                toast.error((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="fe" className="block text-[12px] font-semibold text-[#334155] dark:text-slate-300">
                Work email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
                <input
                  id="fe"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="name@dulanprogiciel.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={authInputClass}
                />
              </div>
            </div>

            <button type="submit" disabled={busy} className={authPrimaryBtnClass}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>Send reset link</span>
              {!busy && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
            </button>

            <button
              type="button"
              onClick={() => setForgot(false)}
              className="flex w-full items-center justify-center gap-1.5 pt-1 text-xs font-medium text-[#64748b] transition-colors hover:text-[#5A71F1] dark:text-slate-400 dark:hover:text-[#8b9cf8]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to sign in
            </button>
          </form>
        </div>
      ) : (
        <div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#4355c5] dark:text-[#8195f5]">
              Corporate Portal
            </p>
            <h1 className="mt-1.5 text-[24px] font-semibold tracking-[-0.02em] text-[#0f172a] dark:text-white">
              Sign in to your account
            </h1>
            <p className="mt-1 text-[13px] text-[#64748b] dark:text-slate-400">
              Use your Dulan Progiciel credentials to continue.
            </p>
          </div>

          <form
            className="mt-6 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                const r = await login(email, password, mfa ? otp : undefined);
                if (r === 'mfa') setMfa(true);
                else { void playSignIn(); nav('/'); }
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="em" className="block text-[12px] font-semibold text-[#334155] dark:text-slate-300">
                Work email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
                <input
                  id="em"
                  type="email"
                  autoComplete="username"
                  required
                  placeholder="name@dulanprogiciel.com"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); if (error) setError(''); }}
                  className={`${authInputClass} ${error ? 'border-danger/50 focus:border-danger focus:ring-danger/15' : ''}`}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="pw" className="block text-[12px] font-semibold text-[#334155] dark:text-slate-300">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setForgot(true)}
                  className="text-[12px] font-medium text-[#5A71F1] transition-colors hover:text-[#4355d4] hover:underline dark:text-[#8b9cf8]"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
                <input
                  id="pw"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); if (error) setError(''); }}
                  className={`${authInputClass} pr-11 ${error ? 'border-danger/50 focus:border-danger focus:ring-danger/15' : ''}`}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#94a3b8] transition-colors hover:bg-black/[0.04] hover:text-[#475569] dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
                >
                  {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {mfa && (
              <div className="space-y-1.5">
                <label htmlFor="otp" className="flex items-center gap-1.5 text-[12px] font-semibold text-[#334155] dark:text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#5A71F1]" />
                  Authenticator code
                </label>
                <div className="relative">
                  <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
                  <input
                    id="otp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{6}"
                    maxLength={6}
                    autoFocus
                    placeholder="6-digit code"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                    className={`${authInputClass} tracking-[0.25em]`}
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger/[0.07] px-3.5 py-2.5 text-[12.5px] font-medium text-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="pt-1.5">
              <button type="submit" disabled={busy} className={authPrimaryBtnClass}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{busy ? 'Signing in...' : 'Sign in'}</span>
                {!busy && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
              </button>
            </div>
          </form>

          <div className="mt-7 border-t border-[#e2e8f0] pt-5 dark:border-slate-800">
            <div className="flex items-center gap-2 text-[11.5px] text-[#64748b] dark:text-slate-400">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#4355c5] dark:text-[#8195f5]" />
              <span>Authorized personnel only · All sign-ins are audited</span>
            </div>
          </div>
        </div>
      )}
    </AuthSplitShell>
  );
}

export function ResetPasswordPage() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <AuthSplitShell>
      <div className="mt-6">
        <div className="text-center">
          <h1 className="text-[25px] font-bold tracking-[-0.02em] text-[#111827] dark:text-white">
            Set Your Password
          </h1>
          <p className="mt-1.5 text-[13px] text-[#6b7280] dark:text-slate-400">
            At least 12 characters with upper- and lower-case letters and a number.
          </p>
        </div>

        <form
          className="mt-7 space-y-3.5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pw !== pw2) return toast.error('Passwords do not match.');
            setBusy(true);
            try {
              await post('/auth/password/reset', { token: sp.get('token'), password: pw });
              toast.success('Password set. Please sign in.');
              nav('/login');
            } catch (err) {
              toast.error((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="space-y-1.5">
            <label htmlFor="np" className="block text-[12px] font-semibold text-[#334155] dark:text-slate-300">
              New password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
              <input
                id="np"
                type="password"
                autoComplete="new-password"
                required
                placeholder="Enter a strong password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                className={authInputClass}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="np2" className="block text-[12px] font-semibold text-[#334155] dark:text-slate-300">
              Confirm password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
              <input
                id="np2"
                type="password"
                autoComplete="new-password"
                required
                placeholder="Re-enter your password"
                value={pw2}
                onChange={(e) => setPw2(e.target.value)}
                className={authInputClass}
              />
            </div>
          </div>
          <div className="pt-1">
            <button type="submit" disabled={busy} className={authPrimaryBtnClass}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Password
            </button>
          </div>
        </form>
      </div>
    </AuthSplitShell>
  );
}

export function AccountPage() {
  const { me, reload } = useAuth();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [mfa, setMfa] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  return (
    <div className="max-w-2xl space-y-4">
      <PageHeader title="Account & security" description={`${me?.name} · ${me?.email}`} />
      <Card title="Change password">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); try { const r = await post<{ accessToken: string }>('/auth/password/change', { current: cur, next }); setToken(r.accessToken); toast.success('Password changed. Other sessions were signed out.'); setCur(''); setNext(''); } catch (err) { toast.error((err as Error).message); } }}>
          <Field label="Current password"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
          <Field label="New password" help="At least 12 characters, mixed case and a number."><Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
          <Button type="submit">Update password</Button>
        </form>
      </Card>
      <Card title="Two-factor authentication (optional)">
        {mfa ? (
          <div className="space-y-3">
            <p className="text-sm">Add this key to your authenticator app, then enter the 6-digit code.</p>
            <code className="block break-all rounded bg-muted p-2 text-xs">{mfa.secret}</code>
            <Field label="Code"><Input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
            <Button onClick={async () => { try { await post('/auth/mfa/enable', { code }); toast.success('Two-factor authentication enabled'); setMfa(null); reload(); } catch (e) { toast.error((e as Error).message); } }}>Verify & enable</Button>
          </div>
        ) : <Button variant="outline" onClick={async () => setMfa((await post<{ data: { secret: string; otpauthUrl: string } }>('/auth/mfa/setup')).data)}>Set up authenticator app</Button>}
      </Card>
      <Card title="Sessions"><Button variant="outline" onClick={async () => { const r = await post<{ accessToken: string }>('/auth/sessions/revoke-others'); setToken(r.accessToken); toast.success('Signed out of all other devices'); }}>Sign out of other devices</Button></Card>
    </div>
  );
}

/** Public client payment page (no login): view balance and upload proof of payment. */
export function PublicPayPage() {
  const { token } = useParams();
  const inv = useQuery({ queryKey: ['pay', token], queryFn: () => get<{ data: { number: string; client: string; issueDate: string; dueDate: string; description: string; total: string; balance: string; status: string; bank: Record<string, string>; company: string } }>(`/public/invoices/${token}`), retry: false });
  const [f, setF] = useState({ amount: '', paymentDate: new Date().toISOString().slice(0, 10), reference: '', payer: '', email: '', note: '' });
  const [file, setFile] = useState<File | null>(null);
  const [done, setDone] = useState('');
  if (inv.isLoading) return <div className="p-10"><Spinner /></div>;
  if (inv.isError) return <div className="mx-auto max-w-lg p-6"><ErrorState error={inv.error} /></div>;
  const i = inv.data!.data;
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-xl font-semibold">{i.company} — Invoice {i.number}</h1>
      <Card>
        <dl className="grid grid-cols-2 gap-2 text-sm"><dt className="text-subtle">Client</dt><dd>{i.client}</dd><dt className="text-subtle">Issued</dt><dd>{fmtDate(i.issueDate)}</dd><dt className="text-subtle">Due</dt><dd>{fmtDate(i.dueDate)}</dd><dt className="text-subtle">Total</dt><dd>{money(i.total)}</dd><dt className="text-subtle">Balance due</dt><dd className="font-semibold">{money(i.balance)}</dd></dl>
        {i.bank?.account && <p className="mt-3 whitespace-pre-line text-sm">{[i.bank.beneficiary, i.bank.bank, i.bank.branch, `Account ${i.bank.account}`, i.bank.swift && `SWIFT ${i.bank.swift}`].filter(Boolean).join('\n')}</p>}
      </Card>
      {done ? <Card><p className="text-sm">{done}</p></Card> : (
        <Card title="Confirm a payment">
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
            e.preventDefault();
            if (!file) return toast.error('Attach the payment slip.');
            const fd = new FormData();
            Object.entries(f).forEach(([k, v]) => fd.set(k, v));
            fd.set('file', file);
            try { const r = await api<{ message: string }>(`/public/invoices/${token}/proof`, { method: 'POST', body: fd }); setDone(r.message); } catch (err) { toast.error((err as Error).message); }
          }}>
            <Field label="Amount paid (LKR)" required><Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            <Field label="Payment date" required><Input type="date" value={f.paymentDate} onChange={(e) => setF({ ...f, paymentDate: e.target.value })} /></Field>
            <Field label="Bank reference" required><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
            <Field label="Paid by" required><Input value={f.payer} onChange={(e) => setF({ ...f, payer: e.target.value })} /></Field>
            <Field label="Your email" required><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Payment slip (PDF or image)" required><Input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
            <div className="sm:col-span-2"><Field label="Note"><Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field></div>
            <div className="sm:col-span-2"><Button type="submit" className="w-full">Submit payment confirmation</Button></div>
          </form>
        </Card>
      )}
    </div>
  );
}
