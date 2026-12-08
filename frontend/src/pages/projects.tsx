import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DndContext, DragEndEvent, useDraggable, useDroppable, PointerSensor, KeyboardSensor, useSensor, useSensors } from '@dnd-kit/core';
import { toast } from 'sonner';
import { Plus, Play } from 'lucide-react';
import { RESOURCE_MAP } from '@dulan/domain';
import { get, post, put, Paged } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Kpi, Modal, PageHeader, Select, Sheet, Skeleton, TabsBar, TabPanel, Textarea, statusTone } from '@/components/ui';
import { ResourceForm, RefSelect } from '@/modules/resources/ResourceForm';
import { ResourceListPage, RecordDeleteButtons } from '@/modules/resources/ResourcePages';
import { FilesPanel } from '@/modules/shared/FilesPanel';
import { money, fmtDate, fmtDateTime, hours, today, titleCase } from '@/lib/utils';

const STATUSES = ['To do', 'In progress', 'In review', 'Blocked', 'Done'];

export function ProjectsPage() {
  const { can } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [view, setView] = useState<'table' | 'portfolio'>('table');
  const [creating, setCreating] = useState(sp.get('new') === '1');
  const all = useQuery({ queryKey: ['projects-portfolio'], queryFn: () => get<Paged<any>>('/r/projects', { pageSize: 200 }), enabled: view === 'portfolio' });
  return (
    <div>
      <PageHeader title="Projects" actions={<><Select value={view} onChange={(e) => setView(e.target.value as 'table')} className="w-auto" aria-label="View"><option value="table">Table</option><option value="portfolio">Portfolio</option></Select>{can('projects.create') && <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" />New project</Button>}</>} />
      {view === 'table' ? <ResourceListPage resourceKey="projects" embedded /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{all.data?.data.map((p) => (
          <button key={p.id} onClick={() => nav(`/projects/${p.id}`)} className="rounded-lg border border-border bg-surface p-4 text-left hover:border-primary/50">
            <div className="flex justify-between"><span className="text-xs text-subtle">{p.referenceNo}</span><Badge tone={statusTone(p.status)}>{p.status}</Badge></div>
            <p className="mt-1 font-medium">{p.name}</p>
            <div className="mt-3 h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${Number(p.progress)}%` }} /></div>
            <p className="mt-1 flex justify-between text-xs text-subtle"><span>{Number(p.progress)}%</span><span>Due {fmtDate(p.dueDate)}</span></p>
          </button>
        ))}</div>
      )}
      <NewProjectDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}

function NewProjectDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const nav = useNavigate();
  const { can } = useAuth();
  const templates = useQuery({ queryKey: ['templates'], queryFn: () => get<Paged<any>>('/r/project-templates'), enabled: open });
  const [f, setF] = useState({ name: '', projectType: 'website', clientId: null as number | null, managerId: null as number | null, templateId: null as number | null, startDate: today(), contractValue: '', description: '' });
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="New project" wide footer={<Button loading={busy} onClick={async () => {
      setBusy(true);
      try { const r = await post<{ data: { id: number } }>('/projects', { ...f, contractValue: f.contractValue || undefined, budget: f.contractValue || undefined }); nav(`/projects/${r.data.id}`); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
    }}>Create project</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Project name" required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field></div>
        <Field label="Type"><Select value={f.projectType} onChange={(e) => setF({ ...f, projectType: e.target.value })}>{['website', 'software', 'business_system', 'social_media', 'digital_marketing', 'automation', 'internal', 'custom'].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</Select></Field>
        <Field label="Template" help="Creates dated tasks and milestones."><Select value={f.templateId ?? ''} onChange={(e) => setF({ ...f, templateId: e.target.value ? Number(e.target.value) : null })}><option value="">No template</option>{templates.data?.data.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <Field label="Client"><RefSelect resource="clients" value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} /></Field>
        <Field label="Project manager"><RefSelect resource="users" value={f.managerId} onChange={(v) => setF({ ...f, managerId: v })} /></Field>
        <Field label="Start date"><Input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field>
        {can('projects.finance.view') && <Field label="Contract value (LKR)"><Input inputMode="decimal" value={f.contractValue} onChange={(e) => setF({ ...f, contractValue: e.target.value })} /></Field>}
        <div className="sm:col-span-2"><Field label="Description"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>
      </div>
    </Modal>
  );
}

function TaskCard({ t, onOpen }: { t: any; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: t.id });
  const overdue = t.dueDate && t.status !== 'Done' && t.dueDate.slice(0, 10) < today();
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined} className={`rounded-md border border-border bg-surface p-2.5 text-sm shadow-sm ${isDragging ? 'z-10 opacity-80 ring-2 ring-primary' : ''}`}>
      <button className="text-left font-medium hover:underline" onPointerDown={(e) => e.stopPropagation()} onClick={onOpen}>{t.title}</button>
      <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-subtle">
        {t.priority !== 'NORMAL' && <Badge tone={statusTone(t.priority === 'URGENT' || t.priority === 'HIGH' ? 'overdue' : 'new')}>{titleCase(t.priority)}</Badge>}
        {t.dueDate && <span className={overdue ? 'text-danger' : ''}>{fmtDate(t.dueDate)}</span>}
        <span className="ml-auto">{t.assignees?.filter((a: any) => a.role === 'assignee').map((a: any) => a.user.name.split(' ')[0]).join(', ')}</span>
      </div>
    </div>
  );
}
function Column({ id, title, items, onOpen }: { id: string; title: string; items: any[]; onOpen: (t: any) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`flex w-72 shrink-0 flex-col rounded-lg bg-muted/60 p-2 ${isOver ? 'ring-2 ring-primary' : ''}`} aria-label={`${title} column`}>
      <p className="mb-2 flex justify-between px-1 text-xs font-semibold text-subtle"><span>{title}</span><span>{items.length}</span></p>
      <div className="space-y-2">{items.map((t) => <TaskCard key={t.id} t={t} onOpen={() => onOpen(t)} />)}</div>
    </div>
  );
}

/** Kanban grouped by status, or by the project's board lists (legacy team boards). */
export function TaskBoard({ projectId, mine, lists }: { projectId?: number; mine?: boolean; lists?: string[] | null }) {
  const qc = useQueryClient();
  const [groupBy, setGroupBy] = useState<'status' | 'column'>(lists?.length ? 'column' : 'status');
  const [open, setOpen] = useState<number | null>(null);
  const key = ['board', projectId ?? 'all', mine];
  const q = useQuery({ queryKey: key, queryFn: () => get<{ data: any[] }>('/tasks/board', { projectId, assignee: mine ? 'me' : undefined }) });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const columns = groupBy === 'status' ? STATUSES : [...(lists ?? []), ...new Set((q.data?.data ?? []).map((t) => t.boardColumn ?? 'Unsorted'))].filter((v, i, a) => a.indexOf(v) === i);
  async function onDragEnd(e: DragEndEvent) {
    if (!e.over) return;
    const col = String(e.over.id);
    const t = q.data?.data.find((x) => x.id === e.active.id);
    if (!t) return;
    const body = groupBy === 'status' ? { status: col } : { boardColumn: col };
    if ((groupBy === 'status' ? t.status : t.boardColumn) === col) return;
    qc.setQueryData(key, (old: any) => ({ data: old.data.map((x: any) => (x.id === t.id ? { ...x, ...body } : x)) }));
    try { await post(`/tasks/${t.id}/move`, body); } catch (err) { toast.error((err as Error).message); }
    qc.invalidateQueries({ queryKey: key });
  }
  if (q.isLoading) return <Skeleton className="h-80" />;
  return (
    <div>
      {!!lists?.length && <Select value={groupBy} onChange={(e) => setGroupBy(e.target.value as 'status')} className="mb-3 w-auto" aria-label="Group by"><option value="column">Board lists</option><option value="status">Status</option></Select>}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="flex gap-3 overflow-x-auto pb-2">{columns.map((c) => <Column key={c} id={c} title={c} items={(q.data?.data ?? []).filter((t) => (groupBy === 'status' ? t.status : t.boardColumn ?? 'Unsorted') === c)} onOpen={(t) => setOpen(t.id)} />)}</div>
      </DndContext>
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)} title="Task" width="max-w-2xl">{open && <TaskPanel id={open} onChanged={() => qc.invalidateQueries({ queryKey: key })} />}</Sheet>
    </div>
  );
}

export function TaskPanel({ id, onChanged }: { id: number; onChanged?: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['task', id], queryFn: () => get<{ data: any }>(`/tasks/${id}/detail`) });
  const [comment, setComment] = useState('');
  const [statusComment, setStatusComment] = useState('');
  if (q.isLoading) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState error={q.error} />;
  const t = q.data!.data;
  const refresh = () => { qc.invalidateQueries({ queryKey: ['task', id] }); onChanged?.(); };
  return (
    <div className="space-y-5">
      <div><p className="text-xs text-subtle">{t.referenceNo} · {t.project ? <Link className="hover:underline" to={`/projects/${t.project.id}`}>{t.project.name}</Link> : 'No project'}{t.milestone ? ` · ${t.milestone.name}` : ''}</p><h3 className="text-lg font-semibold">{t.title}</h3></div>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={t.status} onChange={async (e) => { try { await post(`/tasks/${id}/move`, { status: e.target.value, comment: statusComment || undefined }); refresh(); } catch (err) { toast.error((err as Error).message); } }} className="w-auto" aria-label="Status">{STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>
        <Input placeholder="Status note (optional)" value={statusComment} onChange={(e) => setStatusComment(e.target.value)} className="max-w-xs" />
        <Button variant="outline" onClick={async () => { try { await post('/time/timer/start', { taskId: id }); toast.success('Timer started'); qc.invalidateQueries({ queryKey: ['timer'] }); } catch (e) { toast.error((e as Error).message); } }}><Play className="h-4 w-4" />Start timer</Button>
        <span className="text-sm text-subtle">Tracked {hours(t.trackedMinutes)} of {Number(t.estimatedHours)}h estimated</span>
      </div>
      <Card title="Assignees"><AssigneeEditor task={t} onSaved={refresh} /></Card>
      {t.dependencies.length > 0 && <Card title="Depends on"><ul className="text-sm">{t.dependencies.map((d: any) => <li key={d.dependsOnId}>{d.dependsOn.title} <Badge tone={statusTone(d.dependsOn.status)}>{d.dependsOn.status}</Badge></li>)}</ul></Card>}
      {t.subtasks.length > 0 && <Card title="Subtasks"><ul className="text-sm">{t.subtasks.map((s: any) => <li key={s.id}><button className="hover:underline" onClick={() => nav(`/tasks/${s.id}`)}>{s.title}</button> <Badge tone={statusTone(s.status)}>{s.status}</Badge></li>)}</ul></Card>}
      <Card title="Details"><ResourceForm def={RESOURCE_MAP.tasks} record={t} onSaved={refresh} /></Card>
      <Card title="Comments">
        <ul className="mb-3 space-y-2">{t.comments.map((c: any) => <li key={c.id} className="text-sm"><span className="font-medium">{c.user.name}</span> <span className="text-xs text-subtle">{fmtDateTime(c.createdAt)}</span><p className="whitespace-pre-line">{c.body}</p></li>)}</ul>
        <div className="flex gap-2"><Textarea value={comment} onChange={(e) => setComment(e.target.value)} className="min-h-[40px]" placeholder="Write a comment" /><Button disabled={!comment.trim()} onClick={async () => { await post(`/tasks/${id}/comments`, { body: comment }); setComment(''); refresh(); }}>Post</Button></div>
      </Card>
      <Card title="Attachments"><FilesPanel entityType="task" entityId={id} /></Card>
      <Card title="Activity"><ul className="space-y-1 text-xs text-subtle">{t.activity.map((a: any) => <li key={a.id}>{fmtDateTime(a.createdAt)} — {a.body}</li>)}</ul></Card>
    </div>
  );
}

function AssigneeEditor({ task, onSaved }: { task: any; onSaved: () => void }) {
  const [assignees, setAssignees] = useState<number[]>(task.assignees.filter((a: any) => a.role === 'assignee').map((a: any) => a.userId));
  const [reviewers, setReviewers] = useState<number[]>(task.assignees.filter((a: any) => a.role === 'reviewer').map((a: any) => a.userId));
  const [pick, setPick] = useState<number | null>(null);
  const names = Object.fromEntries(task.assignees.map((a: any) => [a.userId, a.user.name]));
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap gap-1">{assignees.map((u) => <Badge key={u} tone="primary">{names[u] ?? `User ${u}`} <button className="ml-1" aria-label="Remove" onClick={() => setAssignees(assignees.filter((x) => x !== u))}>×</button></Badge>)}{reviewers.map((u) => <Badge key={`r${u}`} tone="accent">Reviewer: {names[u] ?? `User ${u}`} <button className="ml-1" aria-label="Remove" onClick={() => setReviewers(reviewers.filter((x) => x !== u))}>×</button></Badge>)}</div>
      <div className="flex flex-wrap gap-2"><div className="min-w-[240px] flex-1"><RefSelect resource="users" value={pick} onChange={setPick} /></div><Button variant="outline" size="sm" disabled={!pick} onClick={() => { if (pick && !assignees.includes(pick)) setAssignees([...assignees, pick]); }}>Add assignee</Button><Button variant="outline" size="sm" disabled={!pick} onClick={() => { if (pick && !reviewers.includes(pick)) setReviewers([...reviewers, pick]); }}>Add reviewer</Button><Button size="sm" onClick={async () => { await put(`/tasks/${task.id}/assignees`, { assigneeIds: assignees, reviewerIds: reviewers }); toast.success('Saved'); onSaved(); }}>Save</Button></div>
    </div>
  );
}

export function TaskDetailPage() {
  const { id } = useParams();
  return <div className="max-w-3xl"><PageHeader title="Task" breadcrumbs={<Link to="/tasks" className="text-xs text-subtle hover:underline">Tasks</Link>} actions={<RecordDeleteButtons resource="tasks" record={{ id: Number(id) }} after="/tasks" />} /><TaskPanel id={Number(id)} /></div>;
}

export function TasksPage() {
  const [sp] = useSearchParams();
  const [view, setView] = useState('mine');
  return (
    <div>
      <PageHeader title="Tasks" actions={<Select value={view} onChange={(e) => setView(e.target.value)} className="w-auto" aria-label="View"><option value="mine">My board</option><option value="board">All tasks board</option><option value="list">List</option></Select>} />
      {view === 'list' ? <ResourceListPage resourceKey="tasks" embedded /> : <TaskBoard mine={view === 'mine'} />}
      {sp.get('new') === '1' && <NewTaskInline />}
    </div>
  );
}
function NewTaskInline() {
  const [open, setOpen] = useState(true);
  const nav = useNavigate();
  return <Modal open={open} onOpenChange={setOpen} title="New task" wide><ResourceForm def={RESOURCE_MAP.tasks} onCancel={() => setOpen(false)} onSaved={(r) => nav(`/tasks/${r.id}`)} /></Modal>;
}

/** Gantt-style timeline: bars positioned by start/due dates, milestones as diamonds. */
function Timeline({ projectId }: { projectId: number }) {
  const q = useQuery({ queryKey: ['timeline', projectId], queryFn: () => get<{ data: any }>(`/projects/${projectId}/timeline`) });
  const d = q.data?.data;
  const range = useMemo(() => {
    if (!d) return null;
    const dates = [...d.tasks.flatMap((t: any) => [t.startDate, t.dueDate]), ...d.milestones.map((m: any) => m.dueDate), d.project.startDate, d.project.dueDate].filter(Boolean).map((x: string) => +new Date(x));
    if (!dates.length) return null;
    const min = Math.min(...dates), max = Math.max(...dates) + 86400_000;
    return { min, span: Math.max(max - min, 86400_000) };
  }, [d]);
  if (q.isLoading) return <Skeleton className="h-80" />;
  if (!d || !range) return <EmptyState title="Add start and due dates to tasks to see the timeline" />;
  const pos = (v: string) => ((+new Date(v) - range.min) / range.span) * 100;
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface p-3">
      <div className="min-w-[760px]">
        {d.milestones.filter((m: any) => m.dueDate).map((m: any) => <div key={m.id} className="relative h-6 text-xs"><span className="absolute -translate-x-1/2 text-warning" style={{ left: `calc(30% + ${pos(m.dueDate) * 0.7}%)` }} title={`${m.name} · ${fmtDate(m.dueDate)}`}>◆ {m.name}</span></div>)}
        {d.tasks.map((t: any) => {
          const start = t.startDate ?? t.dueDate, end = t.dueDate ?? t.startDate;
          return (
            <div key={t.id} className="flex items-center border-t border-border py-1 text-xs">
              <span className="w-[30%] truncate pr-2" title={t.title}>{t.parentId ? '↳ ' : ''}{t.title}</span>
              <div className="relative h-5 w-[70%]">
                {start && <div className={`absolute top-0.5 h-4 rounded ${t.status === 'Done' ? 'bg-success/70' : t.status === 'Blocked' ? 'bg-danger/70' : 'bg-primary/70'}`} style={{ left: `${pos(start)}%`, width: `${Math.max(1, pos(end) - pos(start) + (86400_000 / range.span) * 100)}%` }} title={`${fmtDate(start)} → ${fmtDate(end)} · ${t.status}`} />}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ProjectDetail() {
  const { id } = useParams();
  const pid = Number(id);
  const { can } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState('board');
  const q = useQuery({ queryKey: ['project', pid], queryFn: () => get<{ data: any }>(`/projects/${pid}/overview`) });
  const fin = useQuery({ queryKey: ['project-fin', pid], queryFn: () => get<{ data: any }>(`/projects/${pid}/finance`), enabled: tab === 'finance' && can('projects.finance.view') });
  const [closeOpen, setCloseOpen] = useState(false);
  const [review, setReview] = useState('');
  if (q.isError) return <ErrorState error={q.error} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const d = q.data.data;
  const p = d.project;
  const count = (s: string) => d.taskStats.find((x: any) => x.status === s)?._count ?? 0;
  const refresh = () => qc.invalidateQueries({ queryKey: ['project', pid] });
  return (
    <div className="space-y-4">
      <PageHeader title={p.name} description={<>{p.referenceNo} · {d.client ? <Link className="hover:underline" to={`/clients/${d.client.id}`}>{d.client.name}</Link> : 'Internal'} · <Badge tone={statusTone(p.status)}>{p.status}</Badge></>} breadcrumbs={<Link to="/projects" className="text-xs text-subtle hover:underline">Projects</Link>}
        actions={<div className="flex flex-wrap gap-2"><RecordDeleteButtons resource="projects" record={p} after="/projects" />{can('projects.edit') && p.status !== 'Closed' && <Button variant="outline" onClick={() => setCloseOpen(true)}>Close project</Button>}</div>} />
      <div className="grid gap-3 sm:grid-cols-5">
        <Kpi label="Progress" value={`${Number(p.progress)}%`} hint="Weighted by milestones & tasks" />
        <Kpi label="Open tasks" value={count('To do') + count('In progress') + count('In review') + count('Blocked')} />
        <Kpi label="Done" value={count('Done')} tone="success" />
        <Kpi label="Overdue" value={d.overdue} tone={d.overdue ? 'danger' : undefined} />
        <Kpi label="Deadline" value={fmtDate(p.dueDate)} />
      </div>
      <TabsBar value={tab} onChange={setTab} tabs={[{ value: 'board', label: 'Board' }, { value: 'list', label: 'List' }, { value: 'timeline', label: 'Timeline' }, { value: 'milestones', label: 'Milestones' }, ...(can('projects.finance.view') ? [{ value: 'finance', label: 'Finance' }] : []), { value: 'risks', label: 'Risks & issues' }, { value: 'changes', label: 'Change requests' }, { value: 'handover', label: 'Delivery & handover' }, { value: 'team', label: 'Team' }, { value: 'files', label: 'Files' }, { value: 'details', label: 'Details' }]}>
        <TabPanel value="board"><div className="mb-3 flex justify-end"><NewTaskButton projectId={pid} onDone={() => qc.invalidateQueries({ queryKey: ['board'] })} /></div><TaskBoard projectId={pid} lists={p.boardLists} /></TabPanel>
        <TabPanel value="list"><ResourceListPage resourceKey="tasks" embedded presetFilters={{ projectId: pid }} /></TabPanel>
        <TabPanel value="timeline"><Timeline projectId={pid} /></TabPanel>
        <TabPanel value="milestones">
          <DataTable rows={d.milestones} columns={[{ key: 'name', header: 'Milestone' }, { key: 'dueDate', header: 'Due', cell: (m: any) => fmtDate(m.dueDate) }, { key: 'weight', header: 'Weight', align: 'right' }, { key: 'paymentAmount', header: 'Payment', align: 'right', cell: (m: any) => (m.paymentAmount ? money(m.paymentAmount) : '—') }, { key: 'status', header: 'Status', cell: (m: any) => <Badge tone={statusTone(m.status)}>{m.status}</Badge> }, { key: 'a', header: '', cell: (m: any) => !['Completed', 'Awaiting approval'].includes(m.status) && can('projects.edit') ? <Button size="sm" variant="outline" onClick={async () => { const r = await post<{ data: { approval: unknown } }>(`/milestones/${m.id}/complete`); toast.success(r.data.approval ? 'Sent for approval' : 'Milestone completed'); refresh(); }}>{m.requiresApproval ? 'Submit for approval' : 'Mark complete'}</Button> : null }]} />
          <div className="mt-4"><ResourceListPage resourceKey="milestones" embedded presetFilters={{ projectId: pid }} /></div>
        </TabPanel>
        <TabPanel value="finance">{fin.data ? (
          <div className="grid gap-3 sm:grid-cols-4">
            {[['Contract value', 'contractValue'], ['Budget', 'budget'], ['Invoiced', 'invoiced'], ['Received', 'received'], ['Outstanding', 'outstanding'], ['Actual expenses', 'actualExpenses'], ['Contractor costs', 'contractorCosts'], ['Labour (estimate)', 'labourCost'], ['Advertising', 'advertisingSpend'], ['Total cost', 'totalCost'], ['Estimated profit', 'estimatedProfit'], ['Recorded profitability', 'recordedProfit'], ['Budget variance', 'budgetVariance']].map(([l, k]) => <Kpi key={k} label={l} value={money(fin.data!.data[k])} tone={['recordedProfit', 'budgetVariance'].includes(k) && Number(fin.data!.data[k]) < 0 ? 'danger' : undefined} />)}
            <Kpi label="Hours (actual / est.)" value={`${fin.data.data.hours} / ${fin.data.data.estimatedHours}`} hint={fin.data.data.entriesWithoutRate ? `${fin.data.data.entriesWithoutRate} entries without a labour rate` : undefined} />
            <p className="text-xs text-subtle sm:col-span-4">Labour cost is a management estimate from approved time × labour rates and is not posted to the ledger, so payroll is never counted twice. Expenses flagged as labour are excluded.</p>
          </div>
        ) : <Skeleton className="h-40" />}</TabPanel>
        <TabPanel value="risks"><ResourceListPage resourceKey="project-risks" embedded presetFilters={{ projectId: pid }} /></TabPanel>
        <TabPanel value="changes">
          <ResourceListPage resourceKey="change-requests" embedded presetFilters={{ projectId: pid }} />
          <div className="mt-3 space-y-1">{d.changeRequests.filter((c: any) => c.internalStatus === 'PENDING').map((c: any) => <div key={c.id} className="flex items-center justify-between rounded border border-border p-2 text-sm"><span>{c.title}</span><Button size="sm" variant="outline" onClick={async () => { await post(`/change-requests/${c.id}/submit`); toast.success('Submitted for internal and client approval'); }}>Submit for approval</Button></div>)}</div>
        </TabPanel>
        <TabPanel value="handover"><ResourceListPage resourceKey="project-checklist" embedded presetFilters={{ projectId: pid }} /></TabPanel>
        <TabPanel value="team"><Card><ul className="text-sm">{d.members.map((m: any) => <li key={m.userId} className="flex justify-between border-b border-border py-1.5 last:border-0"><span>{m.user.name}</span><span className="text-subtle">{m.role}</span></li>)}</ul></Card></TabPanel>
        <TabPanel value="files"><Card><FilesPanel entityType="project" entityId={pid} /></Card></TabPanel>
        <TabPanel value="details"><Card><ResourceForm def={RESOURCE_MAP.projects} record={p} onSaved={refresh} /></Card></TabPanel>
      </TabsBar>
      <Modal open={closeOpen} onOpenChange={setCloseOpen} title="Close project" footer={<Button onClick={async () => { try { await post(`/projects/${pid}/close`, { review, force: false }); toast.success('Project closed'); setCloseOpen(false); refresh(); } catch (e) { toast.error((e as Error).message); } }}>Close project</Button>}>
        <Field label="Post-project review"><Textarea value={review} onChange={(e) => setReview(e.target.value)} placeholder="What went well, what to improve, client feedback…" /></Field>
        <p className="mt-2 text-xs text-subtle">Open handover checklist items block closure.</p>
      </Modal>
    </div>
  );
}

function NewTaskButton({ projectId, onDone }: { projectId: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  return <><Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Task</Button><Modal open={open} onOpenChange={setOpen} title="New task" wide><ResourceForm def={RESOURCE_MAP.tasks} presets={{ projectId }} onCancel={() => setOpen(false)} onSaved={() => { setOpen(false); onDone(); }} /></Modal></>;
}
