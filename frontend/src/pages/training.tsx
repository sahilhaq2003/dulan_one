/**
 * Sales training academy: trainees complete their programme day by day
 * (lessons, approved sales scripts, quizzes and a practical task); managers
 * assign programmes, follow progress and sign trainees off.
 */
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCopy, GraduationCap, Lock, PlayCircle, Plus, Trash2, Trophy, Users2, X, XCircle } from 'lucide-react';
import { del, get, post } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Badge, Button, Card, Confirm, EmptyState, ErrorState, Field, Input, Kpi, Modal, PageHeader, Select, Skeleton, TabsBar, TabPanel, Textarea, statusTone } from '@/components/ui';
import { RefSelect } from '@/modules/resources/ResourceForm';
import { cn, fmtDate, fmtDateTime, today } from '@/lib/utils';
import { copyText } from './campaigns';

const errMsg = (e: unknown) => (e as Error).message;

function ProgressBar({ pct, className }: { pct: number; className?: string }) {
  return <div className={cn('h-2 w-full rounded-full bg-muted', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className={cn('h-2 rounded-full transition-all', pct >= 100 ? 'bg-success' : 'bg-primary')} style={{ width: `${pct}%` }} /></div>;
}

/* ------------------------------------------------------------------ home */

export function TrainingHome() {
  const { can } = useAuth();
  const [sp, setSp] = useSearchParams();
  const manager = can('training.manage');
  const tab = sp.get('tab') ?? (manager && !can('training.view') ? 'team' : 'mine');
  return (
    <div>
      <PageHeader title="Sales training" description="Self-paced onboarding for inbound and outbound sales representatives — our services, the 14-day trial, packages, approved scripts and the rules we never break."
        actions={manager ? <><Link to="/r/training-programs"><Button variant="outline" size="sm">Programmes</Button></Link><Link to="/r/training-modules"><Button variant="outline" size="sm">Edit lessons & scripts</Button></Link></> : undefined} />
      {manager ? (
        <TabsBar tabs={[{ value: 'mine', label: 'My training' }, { value: 'team', label: 'Team progress' }]} value={tab} onChange={(v) => setSp({ tab: v }, { replace: true })}>
          <TabPanel value="mine"><MyTraining /></TabPanel>
          <TabPanel value="team"><TeamTraining /></TabPanel>
        </TabsBar>
      ) : <MyTraining />}
    </div>
  );
}

function MyTraining() {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['training', 'my'], queryFn: () => get<{ data: any[] }>('/training/my') });
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (!q.data?.data.length) return <EmptyState icon={<GraduationCap className="h-8 w-8" />} title="No training assigned yet" body="Your manager assigns training when you join the sales team. You will get a notification when it starts." />;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {q.data.data.map((e) => (
        <Card key={e.id} className={cn(e.overdue && 'border-danger/40')}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><p className="text-xs uppercase tracking-wide text-subtle">{e.track} track · {e.program.durationDays} days</p><h2 className="font-semibold">{e.program.title}</h2></div>
            <Badge tone={e.overdue ? 'danger' : statusTone(e.status)}>{e.overdue ? 'Overdue' : e.status}</Badge>
          </div>
          <div className="mt-3 flex items-center gap-3"><ProgressBar pct={e.progressPct} /><span className="w-10 shrink-0 text-right text-sm tabular">{e.progressPct}%</span></div>
          <div className="mt-3 flex flex-wrap gap-1.5">{e.days.map((d: any) => (
            <span key={d.day} className={cn('rounded-md px-2 py-1 text-xs', d.done === d.total ? 'bg-success/10 text-success' : d.opensOn <= today() ? 'bg-primary/10 text-primary' : 'bg-muted text-subtle')}>Day {d.day} {d.done === d.total ? '✓' : d.opensOn > today() ? `· ${fmtDate(d.opensOn)}` : `${d.done}/${d.total}`}</span>
          ))}</div>
          <p className="mt-2 text-xs text-subtle">Started {fmtDate(e.startDate)} · finish by {fmtDate(e.dueDate)}{e.score != null ? ` · average quiz score ${e.score}%` : ''}</p>
          {e.reviewNotes && <p className="mt-2 rounded-md bg-muted/60 px-2 py-1.5 text-xs"><b>Manager:</b> {e.reviewNotes}</p>}
          <Button className="mt-3 w-full sm:w-auto" onClick={() => nav(`/training/${e.id}`)}>
            {e.status === 'Completed' ? <><Trophy className="h-4 w-4" />Review</> : e.nextLesson ? <><PlayCircle className="h-4 w-4" />Continue: {e.nextLesson.title}</> : <><BookOpen className="h-4 w-4" />Open</>}
          </Button>
        </Card>
      ))}
    </div>
  );
}

function TeamTraining() {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['training', 'team'], queryFn: () => get<{ data: any[]; programs: any[] }>('/training/team') });
  const [assigning, setAssigning] = useState(false);
  const [removing, setRemoving] = useState<any | null>(null);
  const rows = q.data?.data ?? [];
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="In training" value={rows.filter((r) => ['Assigned', 'In progress', 'Changes requested'].includes(r.status)).length} icon={<Users2 />} />
        <Kpi label="Waiting for sign-off" value={rows.filter((r) => r.status === 'Awaiting review').length} tone={rows.some((r) => r.status === 'Awaiting review') ? 'warning' : undefined} icon={<CheckCircle2 />} />
        <Kpi label="Overdue" value={rows.filter((r) => r.overdue).length} tone={rows.some((r) => r.overdue) ? 'danger' : undefined} icon={<XCircle />} />
        <Kpi label="Completed" value={rows.filter((r) => r.status === 'Completed').length} tone="success" icon={<Trophy />} />
      </div>
      <div className="flex justify-end"><Button onClick={() => setAssigning(true)} disabled={!q.data?.programs.length}><Plus className="h-4 w-4" />Assign training</Button></div>
      {q.isLoading ? <Skeleton className="h-48" /> : !rows.length ? <EmptyState icon={<GraduationCap className="h-8 w-8" />} title="No one is in training" body="Assign the onboarding programme to new inbound and outbound sales reps." /> : (
        <div className="space-y-2">{rows.map((r) => (
          <div key={r.id} className="flex items-stretch gap-1 rounded-lg border border-border bg-surface p-1 hover:border-primary/40">
            <button type="button" onClick={() => nav(`/training/${r.id}`)} className="grid min-w-0 flex-1 gap-2 rounded-md p-2 text-left text-sm sm:grid-cols-12 sm:items-center">
              <div className="sm:col-span-3"><p className="font-medium">{r.user.name}</p><p className="text-xs capitalize text-subtle">{r.track} · {r.program.title}</p></div>
              <div className="flex items-center gap-2 sm:col-span-4"><ProgressBar pct={r.progressPct} /><span className="w-10 text-right text-xs tabular">{r.progressPct}%</span></div>
              <div className="text-xs text-subtle sm:col-span-3">Due {fmtDate(r.dueDate)}{r.score != null ? ` · quiz avg ${r.score}%` : ''}</div>
              <div className="sm:col-span-2 sm:text-right"><Badge tone={r.overdue ? 'danger' : statusTone(r.status)}>{r.overdue && r.status !== 'Completed' ? 'Overdue' : r.status}</Badge></div>
            </button>
            {r.canUnassign && <Button type="button" size="icon" variant="ghost" className="self-center text-danger" aria-label={`Remove training assignment for ${r.user.name}`} onClick={() => setRemoving(r)}><Trash2 className="h-4 w-4" /></Button>}
          </div>
        ))}</div>
      )}
      <AssignModal open={assigning} onOpenChange={setAssigning} programs={q.data?.programs ?? []} onDone={() => { setAssigning(false); q.refetch(); }} />
      <Confirm open={!!removing} onOpenChange={(open) => !open && setRemoving(null)} danger confirmLabel="Remove assignment" title={`Remove ${removing?.user.name ?? ''} from training?`}
        body="This removes the training assignment and any lesson progress recorded for it. You can assign the programme again later."
        onConfirm={async () => { try { await del(`/training/enrollments/${removing!.id}`); toast.success('Training assignment removed'); setRemoving(null); await q.refetch(); } catch (e) { toast.error(errMsg(e)); } }} />
    </div>
  );
}

function AssignModal({ open, onOpenChange, programs, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; programs: any[]; onDone: () => void }) {
  const [programId, setProgramId] = useState<string>('');
  const [track, setTrack] = useState('inbound');
  const [startDate, setStartDate] = useState(today());
  const [users, setUsers] = useState<{ id: number; label: string }[]>([]);
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (programs.length && !programId) setProgramId(String(programs.find((p) => p.status === 'Active')?.id ?? '')); }, [programs, programId]);
  const program = programs.find((p) => String(p.id) === programId);
  async function addPicked(id: number | null) {
    setPick(null);
    if (!id || users.some((u) => u.id === id)) return;
    const r = await get<{ data: { id: number; label: string }[] }>('/lookup/users', { ids: id });
    if (r.data[0]) setUsers((u) => [...u, r.data[0]!]);
  }
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Assign training" description="Each trainee gets a notification. Day 1 opens on the start date; one day opens per calendar day."
      footer={<><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button loading={busy} disabled={!programId || !users.length} onClick={async () => {
        setBusy(true);
        try { const r = await post<{ data: { created: number; skipped: string[] } }>('/training/enrollments', { programId: Number(programId), userIds: users.map((u) => u.id), track, startDate }); toast.success(`Assigned to ${r.data.created} trainee(s)${r.data.skipped.length ? `; already enrolled: ${r.data.skipped.join(', ')}` : ''}`); setUsers([]); onDone(); }
        catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
      }}>Assign</Button></>}>
      <div className="space-y-3">
        <Field label="Programme"><Select value={programId} onChange={(e) => setProgramId(e.target.value)}>{programs.filter((p) => p.status === 'Active').map((p) => <option key={p.id} value={p.id}>{p.title} ({p.durationDays} days, {p._count.modules} lessons)</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Track" help="Inbound = Meta trial applicants; outbound = researched prospects."><Select value={track} onChange={(e) => setTrack(e.target.value)}><option value="inbound">Inbound</option><option value="outbound">Outbound</option></Select></Field>
          <Field label="Start date" help={program ? `Finish by ${fmtDate(new Date(Date.parse(`${startDate}T00:00:00Z`) + (program.durationDays - 1) * 86400000).toISOString())}` : undefined}><Input type="date" value={startDate} min={today()} onChange={(e) => setStartDate(e.target.value)} /></Field>
        </div>
        <Field label="Trainees"><RefSelect resource="users" value={pick} onChange={addPicked} placeholder="Add a sales representative…" /></Field>
        <div className="flex flex-wrap gap-1.5">{users.map((u) => <span key={u.id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs text-primary">{u.label}<button type="button" aria-label={`Remove ${u.label}`} onClick={() => setUsers((x) => x.filter((y) => y.id !== u.id))}><X className="h-3 w-3" /></button></span>)}</div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ lesson player */

/** Lesson text: "# " headings, "- " bullets, "1. " numbered steps, blank-line paragraphs. */
function LessonText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => { if (list) { const L = list.ordered ? 'ol' : 'ul'; blocks.push(<L key={blocks.length} className={cn('my-2 space-y-1 pl-5 text-sm', list.ordered ? 'list-decimal' : 'list-disc')}>{list.items.map((i, k) => <li key={k}>{i}</li>)}</L>); list = null; } };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    if (line.startsWith('# ')) { flush(); blocks.push(<h3 key={blocks.length} className="mt-4 text-base font-semibold first:mt-0">{line.slice(2)}</h3>); continue; }
    const b = line.match(/^\s*[-•]\s+(.*)$/); const n = line.match(/^\s*\d+\.\s+(.*)$/);
    if (b || n) { const ordered = !!n; if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] }; } list.items.push((b ?? n)![1]!); continue; }
    flush();
    if (line.trim()) blocks.push(<p key={blocks.length} className="my-2 text-sm leading-relaxed">{line}</p>);
  }
  flush();
  return <div>{blocks}</div>;
}

export function TrainingEnrollmentPage() {
  const { id } = useParams();
  const { me } = useAuth();
  const q = useQuery({ queryKey: ['training', 'enrollment', id], queryFn: () => get<{ data: any }>(`/training/enrollments/${id}`) });
  const e = q.data?.data;
  const [selected, setSelected] = useState<number | null>(null);
  const modules: any[] = useMemo(() => e?.modules ?? [], [e]);
  const current = useMemo(() => modules.find((m) => m.id === selected) ?? modules.find((m) => m.state === 'open') ?? modules.filter((m) => m.state === 'done').slice(-1)[0] ?? modules[0], [modules, selected]);
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (!e) return <div className="space-y-3"><Skeleton className="h-10 w-80" /><Skeleton className="h-96" /></div>;
  const isTrainee = me?.id === e.user.id;
  const idx = modules.findIndex((m) => m.id === current?.id);
  return (
    <div className="space-y-4">
      <PageHeader breadcrumbs={<Link to="/training" className="text-xs text-subtle hover:text-primary">Sales training</Link>}
        title={e.program.title}
        description={`${isTrainee ? 'Your' : `${e.user.name}’s`} ${e.track} track · ${fmtDate(e.startDate)} → ${fmtDate(e.dueDate)} · pass mark ${e.program.passMark}%`}
        actions={<Badge tone={e.overdue && e.status !== 'Completed' ? 'danger' : statusTone(e.status)}>{e.overdue && e.status !== 'Completed' ? 'Overdue' : e.status}</Badge>} />
      <div className="flex items-center gap-3"><ProgressBar pct={e.progressPct} /><span className="shrink-0 text-sm tabular">{e.progressPct}%{e.score != null ? ` · quiz avg ${e.score}%` : ''}</span></div>
      {e.canReview && <ReviewPanel e={e} refresh={() => q.refetch()} />}
      {e.status === 'Completed' && <div className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/5 p-3 text-sm text-success"><Trophy className="h-5 w-5" />Training completed {e.completedAt ? `on ${fmtDate(e.completedAt)}` : ''}{e.reviewNotes ? ` — ${e.reviewNotes}` : ''}</div>}
      {e.status === 'Changes requested' && <div className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-sm"><b>Changes requested:</b> {e.reviewNotes} — update your practical task below.</div>}
      <div className="grid gap-4 lg:grid-cols-12">
        <nav aria-label="Lessons" className="lg:col-span-4">
          <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:mx-0 lg:block lg:space-y-3 lg:overflow-visible lg:px-0">
            {e.days.map((d: any) => (
              <div key={d.day} className="min-w-[230px] rounded-lg border border-border bg-surface p-2 lg:min-w-0">
                <p className="flex items-center justify-between px-1.5 pb-1 text-xs font-semibold uppercase tracking-wide text-subtle"><span>Day {d.day}</span><span className="font-normal normal-case">{d.opensOn > today() ? `opens ${fmtDate(d.opensOn)}` : `${d.done}/${d.total}`}</span></p>
                {modules.filter((m) => m.day === d.day).map((m) => (
                  <button key={m.id} type="button" onClick={() => setSelected(m.id)} className={cn('flex w-full items-start gap-2 rounded-md px-1.5 py-1.5 text-left text-sm', m.id === current?.id ? 'bg-primary/10 text-primary' : 'hover:bg-muted/60', m.state?.startsWith('locked') && 'text-subtle')}>
                    {m.state === 'done' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : m.state === 'open' ? <PlayCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : <Lock className="mt-0.5 h-4 w-4 shrink-0" />}
                    <span className="min-w-0"><span className="block">{m.title}</span><span className="block text-[11px] text-subtle">{m.minutes} min{m.quiz.length ? ` · quiz ${m.quiz.length}` : ''}{m.practical ? ' · practical' : ''}{m.track !== 'all' ? ` · ${m.track}` : ''}</span></span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </nav>
        <div className="lg:col-span-8">
          {current && <Lesson key={current.id} e={e} m={current} isTrainee={isTrainee} refresh={() => q.refetch()} />}
          <div className="mt-3 flex justify-between">
            <Button variant="outline" size="sm" disabled={idx <= 0} onClick={() => setSelected(modules[idx - 1]?.id ?? null)}><ChevronLeft className="h-4 w-4" />Previous</Button>
            <Button variant="outline" size="sm" disabled={idx < 0 || idx >= modules.length - 1 || modules[idx + 1]?.state?.startsWith('locked')} onClick={() => setSelected(modules[idx + 1]?.id ?? null)}>Next<ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Lesson({ e, m, isTrainee, refresh }: { e: any; m: any; isTrainee: boolean; refresh: () => void }) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => (m.progress?.answers as (number | null)[] | undefined) ?? m.quiz.map(() => null));
  const [practical, setPractical] = useState<string>(m.progress?.practicalResponse ?? '');
  const [result, setResult] = useState<any | null>(null);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = m.state?.startsWith('locked');
  const done = m.state === 'done';
  const canSubmit = isTrainee && !locked && (!done || (m.practical && e.status === 'Changes requested')) && e.status !== 'Completed';
  const revealed = result?.correct ?? (m.quiz[0] && 'correct' in m.quiz[0] ? m.quiz.map((q: any) => q.correct) : null);
  if (locked) return (
    <Card><EmptyState icon={<Lock className="h-8 w-8" />} title={m.title} body={m.state === 'locked_date' ? `Day ${m.day} opens on ${fmtDate(m.opensOn)}. Come back then — one day of training opens each day.` : 'Finish the earlier lessons first.'} /></Card>
  );
  async function submit() {
    setBusy(true);
    try {
      const r = await post<{ data: any }>(`/training/enrollments/${e.id}/modules/${m.id}`, { answers: m.quiz.length ? answers : undefined, practicalResponse: m.practical ? practical : undefined, acknowledged: !m.quiz.length && !m.practical ? ack : undefined });
      setResult(r.data);
      if (r.data.passed) toast.success(r.data.score != null ? `Passed with ${r.data.score}%` : 'Lesson complete'); else toast.error(`${r.data.score}% — you need ${r.data.passMark}%. Review the lesson and try again.`);
      refresh();
    } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      <Card title={<span className="flex items-center gap-2"><BookOpen className="h-4 w-4" />Day {m.day} · {m.title}</span>} description={`${m.minutes} minutes${m.track !== 'all' ? ` · ${m.track} track` : ''}`}>
        {m.content ? <LessonText text={m.content} /> : <p className="text-sm text-subtle">No lesson text.</p>}
        {m.videoUrl && <a href={m.videoUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm text-primary hover:underline"><PlayCircle className="h-4 w-4" />Watch the video</a>}
      </Card>
      {m.script && (
        <Card title="Approved sales script" description="Use it as a guide — speak naturally, replace the [placeholders] and log the outcome in DP ONE." actions={<Button size="sm" variant="outline" onClick={() => copyText(m.script, 'Script copied')}><ClipboardCopy className="h-4 w-4" />Copy</Button>}>
          <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">{m.script}</pre>
        </Card>
      )}
      {m.quiz.length > 0 && (
        <Card title={`Quiz — ${m.quiz.length} questions`} description={`Pass mark ${e.program.passMark}%. ${m.progress?.attempts ? `Attempts: ${m.progress.attempts}${m.progress.quizScore != null ? ` · last score ${m.progress.quizScore}%` : ''}` : 'You can retry.'}`}>
          <ol className="space-y-4">{m.quiz.map((q: any, i: number) => (
            <li key={i}>
              <p className="text-sm font-medium">{i + 1}. {q.q}</p>
              <div className="mt-1.5 space-y-1.5" role="radiogroup">{q.choices.map((c: string, k: number) => {
                const chosen = answers[i] === k;
                const right = revealed && revealed[i] === k;
                const wrong = revealed && chosen && revealed[i] !== k && (result || done);
                return (
                  <label key={k} className={cn('flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm', chosen ? 'border-primary bg-primary/5' : 'border-border', (result || done) && right && 'border-success bg-success/5', wrong && 'border-danger bg-danger/5', !canSubmit && 'cursor-default')}>
                    <input type="radio" name={`q${m.id}-${i}`} className="mt-0.5" checked={chosen} disabled={!canSubmit} onChange={() => setAnswers((a) => a.map((x, j) => (j === i ? k : x)))} />
                    <span>{c}</span>
                  </label>
                );
              })}</div>
              {(result || done) && (result?.explain?.[i] ?? q.explain) && <p className="mt-1 text-xs text-subtle">{result?.explain?.[i] ?? q.explain}</p>}
            </li>
          ))}</ol>
          {result && <p className={cn('mt-3 text-sm font-medium', result.passed ? 'text-success' : 'text-danger')}>{result.passed ? `Passed — ${result.score}%` : `${result.score}% — review and try again (pass mark ${result.passMark}%).`}</p>}
        </Card>
      )}
      {m.practical && (
        <Card title="Practical task" description="Your manager reviews this before signing off your training.">
          <p className="mb-2 text-sm">{m.practical}</p>
          <Textarea value={practical} onChange={(ev) => setPractical(ev.target.value)} disabled={!canSubmit} className="min-h-[160px]" placeholder="Write your answer here (or paste a link to your recording)…" />
        </Card>
      )}
      {canSubmit && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {!m.quiz.length && !m.practical && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ack} onChange={(ev) => setAck(ev.target.checked)} />I have read and understood this lesson</label>}
          <Button className="sm:ml-auto" loading={busy} onClick={submit} disabled={(m.quiz.length > 0 && answers.some((a) => a == null)) || (!!m.practical && practical.trim().length < 30) || (!m.quiz.length && !m.practical && !ack)}>
            {result && !result.passed ? 'Try again' : m.practical ? 'Submit for review' : m.quiz.length ? 'Submit answers' : 'Mark as complete'}
          </Button>
        </div>
      )}
      {done && !canSubmit && <p className="flex items-center gap-1.5 text-sm text-success"><CheckCircle2 className="h-4 w-4" />Completed {m.progress?.completedAt ? fmtDateTime(m.progress.completedAt) : ''}</p>}
    </div>
  );
}

function ReviewPanel({ e, refresh }: { e: any; refresh: () => void }) {
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const practicals = e.modules.filter((m: any) => m.practical);
  async function decide(decision: 'approve' | 'changes') { setBusy(true); try { await post(`/training/enrollments/${e.id}/review`, { decision, notes: notes || undefined }); toast.success(decision === 'approve' ? 'Training signed off' : 'Changes requested'); refresh(); } catch (err) { toast.error(errMsg(err)); } finally { setBusy(false); } }
  return (
    <Card title="Sign-off" description={`All lessons complete · average quiz score ${e.score ?? '—'}%`} className="border-warning/40">
      {practicals.map((m: any) => <div key={m.id} className="mb-3"><p className="text-xs font-medium text-subtle">{m.title}</p><p className="mt-1 whitespace-pre-wrap rounded-md bg-muted/50 p-2 text-sm">{m.progress?.practicalResponse ?? '—'}</p></div>)}
      <Textarea value={notes} onChange={(ev) => setNotes(ev.target.value)} placeholder="Feedback for the trainee (required to request changes)" className="min-h-[60px]" />
      <div className="mt-2 flex flex-wrap gap-2"><Button loading={busy} onClick={() => decide('approve')}><CheckCircle2 className="h-4 w-4" />Sign off</Button><Button variant="outline" loading={busy} onClick={() => decide('changes')}>Request changes</Button></div>
    </Card>
  );
}
