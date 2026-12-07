/** Client portal: a restricted view for external clients. */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { get, post, download } from '@/lib/api';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, PageHeader, Skeleton, Textarea, statusTone } from '@/components/ui';
import { AuthedMedia } from '@/modules/shared/FilesPanel';
import { fmtDate, fmtDateTime, money, titleCase } from '@/lib/utils';

export function PortalOverview() {
  const q = useQuery({ queryKey: ['portal'], queryFn: () => get<{ data: any }>('/portal/overview') });
  if (q.isError) return <ErrorState error={q.error} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const d = q.data.data;
  return (
    <div className="space-y-4">
      <PageHeader title={`Welcome, ${d.client.name}`} description="Review content, approve deliverables, follow project progress and view invoices." />
      <Card title="Waiting for your review">{!d.contentForReview.length && !d.approvals.length ? <EmptyState title="Nothing needs your attention right now" /> : (
        <ul className="divide-y divide-border text-sm">
          {d.contentForReview.map((c: any) => <li key={`c${c.id}`} className="flex justify-between py-2"><Link to={`/portal/content/${c.id}`} className="font-medium hover:underline">{c.title}</Link><span className="text-subtle">{(c.platforms as string[]).join(', ')} · planned {fmtDateTime(c.publishAt)}</span></li>)}
          {d.approvals.filter((a: any) => a.entityType !== 'content_item').map((a: any) => <li key={`a${a.id}`} className="flex justify-between py-2"><Link to={`/approvals/${a.id}`} className="font-medium hover:underline">{a.title}</Link><span className="text-subtle">{fmtDate(a.createdAt)}</span></li>)}
        </ul>
      )}</Card>
      <Card title="Projects">{!d.projects.length ? <EmptyState title="No active projects" /> : <div className="space-y-4">{d.projects.map((p: any) => (
        <div key={p.id}>
          <div className="flex justify-between text-sm"><span className="font-medium">{p.name}</span><Badge tone={statusTone(p.status)}>{p.status}</Badge></div>
          <div className="mt-1 h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${Number(p.progress)}%` }} /></div>
          <p className="mt-1 text-xs text-subtle">{Number(p.progress)}% · due {fmtDate(p.dueDate)}</p>
          {p.milestones.length > 0 && <ul className="mt-1 flex flex-wrap gap-1">{p.milestones.map((m: any) => <li key={m.id}><Badge tone={statusTone(m.status)}>{m.name}</Badge></li>)}</ul>}
        </div>
      ))}</div>}</Card>
      <Card title="Invoices"><DataTable rows={d.invoices} columns={[{ key: 'number', header: 'Invoice' }, { key: 'issueDate', header: 'Issued', cell: (i) => fmtDate(i.issueDate) }, { key: 'dueDate', header: 'Due', cell: (i) => fmtDate(i.dueDate) }, { key: 'total', header: 'Total', align: 'right', cell: (i) => money(i.total) }, { key: 'balance', header: 'Balance', align: 'right', cell: (i) => money(i.balance) }, { key: 'status', header: 'Status', cell: (i) => <Badge tone={statusTone(i.status)}>{titleCase(i.status)}</Badge> }, { key: 'pdf', header: '', cell: (i) => <Button size="sm" variant="outline" onClick={() => download(`/portal/invoices/${i.id}/pdf`, undefined, true)}>PDF</Button> }]} empty={<EmptyState title="No invoices" />} /></Card>
    </div>
  );
}

export function PortalContent() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['portal-content', id], queryFn: () => get<{ data: any }>(`/portal/content/${id}`) });
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState('');
  if (q.isError) return <ErrorState error={q.error} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const c = q.data.data;
  async function decide(decision: string) {
    setBusy(decision);
    try { await post(`/approvals/${c.approvalId}/decision`, { decision, comment: comment || undefined }); toast.success(decision === 'APPROVED' ? 'Approved — thank you!' : 'Feedback sent to the team'); q.refetch(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(''); }
  }
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title={c.title} description={`${(c.platforms as string[]).join(', ')} · planned ${fmtDateTime(c.publishAt)} · version ${c.version}`} breadcrumbs={<Link to="/portal" className="text-xs text-subtle hover:underline">Portal</Link>} />
      <Card>
        {c.files.length ? <div className="grid gap-3 sm:grid-cols-2">{c.files.map((f: any) => <AuthedMedia key={f.id} fileId={f.id} mime={f.mime} className="w-full rounded border border-border" />)}</div> : <EmptyState title="Design preview not attached yet" />}
        <div className="mt-4 text-sm"><p className="font-medium">{c.headline}</p><p className="whitespace-pre-line">{c.caption}</p><p className="mt-1 text-primary">{c.hashtags}</p>{c.callToAction && <p className="font-medium">{c.callToAction}</p>}</div>
      </Card>
      {c.approvalId ? (
        <Card title="Your decision">
          <Field label="Feedback (required when requesting changes)"><Textarea value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
          <div className="mt-3 flex gap-2"><Button loading={busy === 'APPROVED'} onClick={() => decide('APPROVED')}>Approve</Button><Button variant="outline" loading={busy === 'CHANGES_REQUESTED'} onClick={() => decide('CHANGES_REQUESTED')}>Request changes</Button></div>
        </Card>
      ) : <Card><p className="text-sm">Status: {titleCase(c.statusKey)}</p></Card>}
      <Card title="Comments">
        <ul className="mb-3 space-y-2">{c.comments.map((m: any) => <li key={m.id} className="text-sm"><span className="font-medium">{m.user.name}</span> <span className="text-xs text-subtle">{fmtDateTime(m.createdAt)}</span><p className="whitespace-pre-line">{m.body}</p></li>)}</ul>
        <div className="flex gap-2"><Textarea value={comment} onChange={(e) => setComment(e.target.value)} className="min-h-[40px]" placeholder="Ask a question or leave feedback" /><Button disabled={!comment.trim()} onClick={async () => { await post(`/portal/content/${id}/comments`, { body: comment }); setComment(''); q.refetch(); }}>Send</Button></div>
      </Card>
    </div>
  );
}
