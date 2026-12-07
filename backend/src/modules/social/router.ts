/**
 * Social media management: content production workflow, versions, approvals,
 * scheduling/publishing queue, monthly plans, research, ad budgets & KPIs,
 * monthly client reports and the AI/n8n creative workspace.
 *
 * Safety rules enforced here:
 *  - content reaches "scheduled" only from an approved state, with an approval hash;
 *  - any change to creative or publishing configuration after approval clears the
 *    approval, cancels queued publish jobs and sends the item back to internal review;
 *  - publish jobs carry the approval hash and an idempotency key (no duplicate posts);
 *  - performance metrics are labelled MANUAL / API / ESTIMATED and never invented.
 */
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  assertTransition, nextStates, approvalPayload, suggestContentItems, aggregateKpis, budgetStatus, API_PUBLISH_PLATFORMS, addDays,
} from '@dulan/domain';
import { env } from '../../config/env.js';
import { prisma, Tx, route, intParam, notFound, forbidden, badRequest, conflict, dec, toDec, ymd } from '../../lib/core.js';
import { sha256 } from '../../lib/security.js';
import { audit, activity, notify, enqueueJob } from '../../lib/services.js';
import { AuthUser, currentUser, can, assertCan, staffOnly } from '../../middleware/auth.js';
import { resourceDef, scopeWhere } from '../resources/router.js';
import { saveFile } from '../files/router.js';
import { createApproval, registerApprovalEffects } from '../approvals/service.js';
import { generateContentFromPlan } from '../projects/service.js';
import { getWorkflow } from '../../lib/workflows.js';

export const socialRouter = Router();
socialRouter.use('/social', staffOnly);
const contentDef = resourceDef('content-items');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 10 } });
const APPROVAL_DRIVEN = new Set(['internal_approved', 'client_review', 'client_approved', 'client_revision', 'internal_revision', 'scheduled', 'published']);

async function loadContent(u: AuthUser, id: number, perm = 'social.view') {
  const c = await prisma.contentItem.findFirst({ where: { AND: [{ id }, scopeWhere(contentDef, u, perm)] }, include: { assignees: true, versions: { orderBy: { version: 'desc' }, take: 1 } } });
  if (!c) throw notFound('Content item not found.');
  return c;
}

/** Hash of the current creative + publishing configuration. */
export async function currentContentHash(tx: Tx | typeof prisma, contentItemId: number): Promise<string> {
  const c = await tx.contentItem.findUniqueOrThrow({ where: { id: contentItemId }, include: { versions: { orderBy: { version: 'desc' }, take: 1 } } });
  const v = c.versions[0];
  return sha256(approvalPayload({ headline: c.headline, caption: c.caption, hashtags: c.hashtags, callToAction: c.callToAction, platforms: c.platforms as string[], assetFileIds: (v?.assetFileIds as number[] | null) ?? [] }));
}

/** Clears approval after a material change; cancels queued publishing. */
async function invalidateApproval(tx: Tx, contentId: number, actor: AuthUser, reason: string) {
  const c = await tx.contentItem.findUniqueOrThrow({ where: { id: contentId } });
  if (!c.approvalHash && !['internal_review', 'internal_approved', 'client_review'].includes(c.statusKey)) return;
  const cancelled = await tx.publishJob.updateMany({ where: { contentItemId: contentId, status: { in: ['QUEUED', 'MANUAL_PENDING', 'FAILED'] } }, data: { status: 'CANCELLED', lastError: `Cancelled: ${reason}` } });
  await tx.approvalRequest.updateMany({ where: { entityType: 'content_item', entityId: contentId, status: 'PENDING' }, data: { status: 'CANCELLED' } });
  await tx.contentItem.update({ where: { id: contentId }, data: { approvalHash: null, approvedVersion: null, statusKey: 'internal_revision' } });
  await activity(tx, 'content_item', contentId, actor.id, `Approval cleared: ${reason}${cancelled.count ? ` (${cancelled.count} scheduled post(s) cancelled)` : ''}`, 'approval');
  await audit(tx, actor.id, 'social.approval_invalidated', 'content_item', contentId, { reason, cancelledJobs: cancelled.count });
}

const contentSchema = z.object({
  title: z.string().trim().min(2).max(190), clientId: z.number().int().positive(), campaignId: z.number().int().positive().nullish(), projectId: z.number().int().positive().nullish(), planId: z.number().int().positive().nullish(),
  contentTypeId: z.number().int().positive(), platforms: z.array(z.string().max(30)).min(1).max(8), objective: z.string().max(5000).nullish(), brief: z.string().max(20000).nullish(),
  headline: z.string().max(255).nullish(), caption: z.string().max(5000).nullish(), hashtags: z.string().max(2000).nullish(), callToAction: z.string().max(190).nullish(),
  internalDeadline: z.string().nullish(), clientDeadline: z.string().nullish(), publishAt: z.string().nullish(), timezone: z.string().max(64).nullish().transform((v) => v ?? undefined), priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).nullish().transform((v) => v ?? undefined),
  assignees: z.array(z.object({ userId: z.number().int().positive(), role: z.enum(['researcher', 'copywriter', 'designer', 'video_editor', 'reviewer', 'publisher']) })).max(20).default([]),
});
const toDate = (s: string | null | undefined) => (s ? new Date(s) : s === null ? null : undefined);

socialRouter.post('/social/content', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.content.create');
  const b = contentSchema.parse(req.body);
  const c = await prisma.$transaction(async (tx) => {
    const c = await tx.contentItem.create({
      data: {
        title: b.title, clientId: b.clientId, campaignId: b.campaignId ?? null, projectId: b.projectId ?? null, planId: b.planId ?? null, contentTypeId: b.contentTypeId, platforms: b.platforms,
        objective: b.objective, brief: b.brief, headline: b.headline, caption: b.caption, hashtags: b.hashtags, callToAction: b.callToAction, internalDeadline: toDate(b.internalDeadline), clientDeadline: toDate(b.clientDeadline),
        publishAt: toDate(b.publishAt), timezone: b.timezone ?? 'Asia/Colombo', priority: b.priority ?? 'NORMAL', statusKey: 'requested', createdById: u.id,
      },
    });
    for (const a of b.assignees) await tx.contentAssignee.create({ data: { contentItemId: c.id, userId: a.userId, role: a.role } });
    await tx.contentVersion.create({ data: { contentItemId: c.id, version: 1, headline: c.headline, caption: c.caption, hashtags: c.hashtags, assetFileIds: [], note: 'Created', createdById: u.id } });
    await notify({ userIds: b.assignees.map((a) => a.userId), type: 'task.assigned', title: `Content assigned: ${c.title}`, body: `Your role: ${b.assignees.filter((a) => a.userId).map((a) => a.role).join(', ')}`, entityType: 'content_item', entityId: c.id, link: `/social/content/${c.id}` }, tx);
    await audit(tx, u.id, 'social.content_created', 'content_item', c.id, b, req.ip);
    return c;
  });
  res.status(201).json({ data: c });
}));

socialRouter.get('/social/content/:id', route(async (req, res) => {
  const u = currentUser(req);
  const c = await loadContent(u, intParam(req.params.id));
  const [full, comments, approvals, jobs, ai, files, activityRows] = await Promise.all([
    prisma.contentItem.findUnique({ where: { id: c.id }, include: { client: { select: { id: true, name: true } }, campaign: { select: { id: true, name: true } }, contentType: true, assignees: { include: { user: { select: { id: true, name: true } } } }, versions: { orderBy: { version: 'desc' } }, research: { include: { research: { select: { id: true, title: true, status: true, validUntil: true } } } } } }),
    prisma.comment.findMany({ where: { entityType: 'content_item', entityId: c.id, deletedAt: null, ...(u.kind === 'CLIENT' ? { isInternal: false } : {}) }, include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' } }),
    prisma.approvalRequest.findMany({ where: { entityType: 'content_item', entityId: c.id }, include: { steps: { include: { assignee: { select: { name: true } } } } }, orderBy: { createdAt: 'desc' } }),
    prisma.publishJob.findMany({ where: { contentItemId: c.id }, orderBy: { createdAt: 'desc' } }),
    u.kind === 'CLIENT' ? [] : prisma.aiGeneration.findMany({ where: { contentItemId: c.id }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, purpose: true, provider: true, status: true, output: true, outputFileIds: true, error: true, costUsd: true, createdAt: true } }),
    prisma.fileObject.findMany({ where: { entityType: 'content_item', entityId: c.id, deletedAt: null }, select: { id: true, filename: true, mime: true, sizeBytes: true, createdAt: true } }),
    prisma.activity.findMany({ where: { entityType: 'content_item', entityId: c.id }, orderBy: { createdAt: 'desc' }, take: 100 }),
  ]);
  const hash = await currentContentHash(prisma, c.id);
  res.json({
    data: {
      ...full, comments, approvals, publishJobs: jobs, aiGenerations: ai, files, activity: activityRows,
      approvalValid: !!c.approvalHash && c.approvalHash === hash,
      allowedTransitions: nextStates(await getWorkflow('social_content'), c.statusKey, (p) => can(u, p)).filter((s) => !APPROVAL_DRIVEN.has(s.key) || (s.key === 'client_review' && c.statusKey === 'internal_approved')),
    },
  });
}));

/** Edits; changes to approval-sensitive fields clear any approval. */
socialRouter.patch('/social/content/:id', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.content.edit');
  const c = await loadContent(u, intParam(req.params.id), 'social.content.edit');
  const b = contentSchema.partial().omit({ assignees: true, clientId: true }).parse(req.body);
  const updated = await prisma.$transaction(async (tx) => {
    const before = await currentContentHash(tx, c.id);
    const r = await tx.contentItem.update({
      where: { id: c.id },
      data: { ...b, internalDeadline: toDate(b.internalDeadline), clientDeadline: toDate(b.clientDeadline), publishAt: toDate(b.publishAt), platforms: b.platforms },
    });
    const after = await currentContentHash(tx, c.id);
    if (before !== after) {
      const v = (c.versions[0]?.version ?? 0) + 1;
      await tx.contentVersion.create({ data: { contentItemId: c.id, version: v, headline: r.headline, caption: r.caption, hashtags: r.hashtags, assetFileIds: (c.versions[0]?.assetFileIds as number[]) ?? [], note: 'Copy edited', createdById: u.id } });
      await tx.contentItem.update({ where: { id: c.id }, data: { version: v } });
      await invalidateApproval(tx, c.id, u, 'caption, copy or platforms changed during or after review');
    }
    if (b.publishAt !== undefined && c.publishAt?.toISOString() !== r.publishAt?.toISOString()) {
      // Rescheduling an approved item keeps approval but moves queued jobs and is audited.
      await tx.publishJob.updateMany({ where: { contentItemId: c.id, status: { in: ['QUEUED', 'MANUAL_PENDING'] } }, data: { scheduledAt: r.publishAt ?? new Date() } });
      await audit(tx, u.id, 'social.rescheduled', 'content_item', c.id, { from: c.publishAt, to: r.publishAt }, req.ip);
    }
    await audit(tx, u.id, 'social.content_updated', 'content_item', c.id, b, req.ip);
    return r;
  });
  res.json({ data: updated });
}));

socialRouter.put('/social/content/:id/assignees', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.content.edit');
  const c = await loadContent(u, intParam(req.params.id), 'social.content.edit');
  const { assignees } = contentSchema.pick({ assignees: true }).parse(req.body);
  await prisma.$transaction(async (tx) => {
    await tx.contentAssignee.deleteMany({ where: { contentItemId: c.id } });
    for (const a of assignees) await tx.contentAssignee.create({ data: { contentItemId: c.id, userId: a.userId, role: a.role } });
    await notify({ userIds: assignees.map((a) => a.userId).filter((id) => !c.assignees.some((x) => x.userId === id)), type: 'task.assigned', title: `Content assigned: ${c.title}`, body: 'You were added to this content item.', entityType: 'content_item', entityId: c.id, link: `/social/content/${c.id}` }, tx);
  });
  res.json({ ok: true });
}));

socialRouter.post('/social/content/:id/comments', route(async (req, res) => {
  const u = currentUser(req);
  const c = await loadContent(u, intParam(req.params.id));
  const b = z.object({ body: z.string().trim().min(1).max(5000), internal: z.boolean().default(true), mentions: z.array(z.number().int().positive()).max(20).default([]) }).parse(req.body);
  const comment = await prisma.$transaction(async (tx) => {
    const row = await tx.comment.create({ data: { entityType: 'content_item', entityId: c.id, userId: u.id, body: b.body, isInternal: b.internal, mentions: b.mentions } });
    await notify({ userIds: [...c.assignees.map((a) => a.userId), ...b.mentions].filter((x) => x !== u.id), type: b.mentions.length ? 'mention' : 'task.comment', title: `${u.name} commented on ${c.title}`, body: b.body.slice(0, 300), entityType: 'content_item', entityId: c.id, link: `/social/content/${c.id}` }, tx);
    return row;
  });
  res.status(201).json({ data: comment });
}));

/** Upload a new design/video version (assets + optional caption snapshot). */
socialRouter.post('/social/content/:id/versions', upload.array('files', 10), route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.content.edit');
  const c = await loadContent(u, intParam(req.params.id), 'social.content.edit');
  const note = z.string().max(2000).optional().parse(req.body.note);
  const keep = z.string().optional().parse(req.body.keepFileIds);
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const saved: Awaited<ReturnType<typeof saveFile>>[] = [];
  for (const f of files) saved.push(await saveFile(u, f, 'content_item', c.id, { visibility: 'shared' }));
  const prevIds = keep ? keep.split(',').map(Number).filter((n) => n > 0) : [];
  const v = await prisma.$transaction(async (tx) => {
    const version = (c.versions[0]?.version ?? 0) + 1;
    const row = await tx.contentVersion.create({ data: { contentItemId: c.id, version, headline: c.headline, caption: c.caption, hashtags: c.hashtags, assetFileIds: [...prevIds, ...saved.map((s) => s.id)], note, source: 'upload', createdById: u.id } });
    await tx.contentItem.update({ where: { id: c.id }, data: { version } });
    await invalidateApproval(tx, c.id, u, 'new design version uploaded during or after review');
    await activity(tx, 'content_item', c.id, u.id, `Version ${version} uploaded (${saved.length} file(s))`, 'version');
    return row;
  });
  res.status(201).json({ data: v });
}));

socialRouter.post('/social/content/:id/transition', route(async (req, res) => {
  const u = currentUser(req);
  const body = z.object({ to: z.string(), comment: z.string().max(5000).optional() }).parse(req.body);
  const c = await loadContent(u, intParam(req.params.id));
  if (APPROVAL_DRIVEN.has(body.to) && !(body.to === 'client_review' && c.statusKey === 'internal_approved'))
    throw badRequest('This step is recorded through the approval workflow (Approval Centre or client decision), not set directly.');
  const latest = c.versions[0];
  assertTransition(await getWorkflow('social_content'), c.statusKey, body.to, {
    can: (p) => can(u, p), comment: body.comment,
    guards: {
      internal_review: () => (!c.caption && !((latest?.assetFileIds as number[] | null)?.length) ? 'Add a caption or upload a design before review.' : null),
    },
  });
  const updated = await prisma.$transaction(async (tx) => {
    const r = await tx.contentItem.update({ where: { id: c.id }, data: { statusKey: body.to } });
    await activity(tx, 'content_item', c.id, u.id, `${c.statusKey} → ${body.to}${body.comment ? `: ${body.comment}` : ''}`, 'status');
    if (body.to === 'internal_review') {
      const client = await tx.client.findUniqueOrThrow({ where: { id: c.clientId }, include: { portalUsers: { where: { active: true }, select: { id: true } } } });
      await createApproval(tx, {
        type: 'social_post', entityType: 'content_item', entityId: c.id, title: `${client.name}: ${c.title}`, summary: c.caption?.slice(0, 500), requestedById: u.id,
        clientUserIds: client.portalUsers.map((p) => p.id), payloadHash: await currentContentHash(tx, c.id),
      });
    }
    if (body.to === 'client_review') {
      // Offline client review (no portal user) — notify account manager to record the decision.
      const client = await tx.client.findUniqueOrThrow({ where: { id: c.clientId } });
      await notify({ userIds: [client.accountManagerId], type: 'approval.pending', title: `Record client decision: ${c.title}`, body: 'Share the preview with the client and record their approval or revision request.', entityType: 'content_item', entityId: c.id, link: `/social/content/${c.id}` }, tx);
    }
    await audit(tx, u.id, 'social.transition', 'content_item', c.id, { from: c.statusKey, to: body.to, comment: body.comment }, req.ip);
    return r;
  });
  res.json({ data: updated });
}));

/** Staff record a client decision received outside the portal (email/WhatsApp), with evidence. */
socialRouter.post('/social/content/:id/client-decision', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.content.approve');
  const body = z.object({ decision: z.enum(['APPROVED', 'CHANGES_REQUESTED']), comment: z.string().trim().min(3).max(5000), contactName: z.string().trim().min(2).max(160) }).parse(req.body);
  const c = await loadContent(u, intParam(req.params.id), 'social.content.approve');
  if (c.statusKey !== 'client_review') throw badRequest('The item is not awaiting client review.');
  await prisma.$transaction(async (tx) => {
    if (body.decision === 'APPROVED') {
      await tx.contentItem.update({ where: { id: c.id }, data: { statusKey: 'client_approved', approvalHash: await currentContentHash(tx, c.id), approvedVersion: c.version } });
    } else {
      await tx.contentItem.update({ where: { id: c.id }, data: { statusKey: 'client_revision' } });
    }
    await tx.comment.create({ data: { entityType: 'content_item', entityId: c.id, userId: u.id, body: `Client decision recorded (${body.decision.replace('_', ' ').toLowerCase()}) from ${body.contactName}: ${body.comment}`, isInternal: false } });
    await activity(tx, 'content_item', c.id, u.id, `Client ${body.decision === 'APPROVED' ? 'approved' : 'requested changes'} (recorded by ${u.name}, contact ${body.contactName})`, 'approval', { at: new Date().toISOString() });
    await audit(tx, u.id, 'social.client_decision_recorded', 'content_item', c.id, body, req.ip);
  });
  res.json({ ok: true });
}));

registerApprovalEffects('social_post', {
  onStageApproved: async (tx, r) => { await tx.contentItem.update({ where: { id: r.entityId }, data: { statusKey: 'client_review' } }); },
  onApproved: async (tx, r, actor) => {
    const hash = await currentContentHash(tx, r.entityId);
    // If the content changed while the request was pending, the approval does not apply.
    if (r.payloadHash && r.payloadHash !== hash) throw conflict('The content changed after it was submitted for approval. Resubmit it for review.');
    const c = await tx.contentItem.findUniqueOrThrow({ where: { id: r.entityId } });
    const stages = await tx.approvalStep.findMany({ where: { requestId: r.id }, select: { isClient: true } });
    const hadClient = stages.some((s) => s.isClient);
    await tx.contentItem.update({ where: { id: r.entityId }, data: hadClient ? { statusKey: 'client_approved', approvalHash: hash, approvedVersion: c.version } : { statusKey: 'internal_approved' } });
    await activity(tx, 'content_item', r.entityId, actor.id, hadClient ? 'Client approved' : 'Internally approved', 'approval');
  },
  onRejected: async (tx, r, actor, _d, comment) => {
    const step = await tx.approvalStep.findFirst({ where: { requestId: r.id, decidedById: actor.id }, orderBy: { decidedAt: 'desc' } });
    await tx.contentItem.update({ where: { id: r.entityId }, data: { statusKey: step?.isClient ? 'client_revision' : 'internal_revision' } });
    const c = await tx.contentItem.findUniqueOrThrow({ where: { id: r.entityId }, include: { assignees: true } });
    await notify({ userIds: c.assignees.map((a) => a.userId), type: 'client.feedback', title: `Revision requested: ${c.title}`, body: comment, entityType: 'content_item', entityId: c.id, link: `/social/content/${c.id}` }, tx);
  },
});

// ------------------------------------------------------------------ scheduling & publishing
socialRouter.post('/social/content/:id/schedule', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.publish');
  const body = z.object({ scheduledAt: z.string(), platforms: z.array(z.string()).min(1).optional() }).parse(req.body);
  const c = await loadContent(u, intParam(req.params.id), 'social.publish');
  if (!['client_approved', 'ready_to_schedule'].includes(c.statusKey)) throw badRequest('Only approved content can be scheduled.');
  const when = new Date(body.scheduledAt);
  if (isNaN(when.getTime())) throw badRequest('Invalid schedule time.');
  const jobs = await prisma.$transaction(async (tx) => {
    const hash = await currentContentHash(tx, c.id);
    if (!c.approvalHash || c.approvalHash !== hash) throw conflict('Content changed since it was approved; it needs a new approval.');
    const platforms = body.platforms ?? (c.platforms as string[]);
    const accounts = await tx.socialAccount.findMany({ where: { clientId: c.clientId, status: 'Active', platform: { in: platforms } } });
    const out = [];
    for (const platform of platforms) {
      const account = accounts.find((a) => a.platform === platform);
      const auto = !!account && account.publishMode === 'api' && API_PUBLISH_PLATFORMS.has(platform) && !!env.META_APP_ID;
      const idempotencyKey = sha256(`${c.id}|${platform}|${hash}`);
      const existing = await tx.publishJob.findUnique({ where: { idempotencyKey } });
      if (existing && existing.status !== 'CANCELLED') {
        if (existing.status === 'PUBLISHED') throw conflict(`This approved version is already published to ${platform}.`);
        out.push(await tx.publishJob.update({ where: { id: existing.id }, data: { scheduledAt: when } }));
        continue;
      }
      const job = existing
        ? await tx.publishJob.update({ where: { id: existing.id }, data: { status: auto ? 'QUEUED' : 'MANUAL_PENDING', scheduledAt: when, attempts: 0, lastError: null, socialAccountId: account?.id ?? null } })
        : await tx.publishJob.create({ data: { contentItemId: c.id, platform, socialAccountId: account?.id ?? null, scheduledAt: when, status: auto ? 'QUEUED' : 'MANUAL_PENDING', idempotencyKey, approvalHash: hash } });
      if (auto) await enqueueJob(tx, 'social.publish', { publishJobId: job.id }, { runAt: when, uniqueKey: `publish:${job.id}:${when.getTime()}` });
      else await enqueueJob(tx, 'social.manual_reminder', { publishJobId: job.id }, { runAt: new Date(when.getTime() - 30 * 60_000), uniqueKey: `manual:${job.id}:${when.getTime()}` });
      out.push(job);
    }
    await tx.contentItem.update({ where: { id: c.id }, data: { statusKey: 'scheduled', publishAt: when } });
    await audit(tx, u.id, 'social.scheduled', 'content_item', c.id, { when, platforms }, req.ip);
    return out;
  });
  res.json({ data: jobs });
}));

socialRouter.get('/social/publish-queue', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.view');
  const status = req.query.status ? z.enum(['QUEUED', 'PUBLISHING', 'PUBLISHED', 'FAILED', 'MANUAL_PENDING', 'CANCELLED']).parse(req.query.status) : undefined;
  const rows = await prisma.publishJob.findMany({ where: { status, contentItem: scopeWhere(contentDef, u) }, include: { contentItem: { select: { id: true, title: true, client: { select: { id: true, name: true } } } } }, orderBy: { scheduledAt: 'asc' }, take: 500 });
  res.json({ data: rows });
}));

socialRouter.post('/social/publish-jobs/:id/:action', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.publish');
  const action = z.enum(['confirm', 'retry', 'cancel']).parse(req.params.action);
  const job = await prisma.publishJob.findUnique({ where: { id: intParam(req.params.id) }, include: { contentItem: true } });
  if (!job) throw notFound();
  await loadContent(u, job.contentItemId, 'social.publish');
  const out = await prisma.$transaction(async (tx) => {
    if (action === 'cancel') {
      if (job.status === 'PUBLISHED') throw badRequest('Already published.');
      return tx.publishJob.update({ where: { id: job.id }, data: { status: 'CANCELLED' } });
    }
    const hash = await currentContentHash(tx, job.contentItemId);
    if (hash !== job.approvalHash || job.contentItem.approvalHash !== hash) throw conflict('Content changed after approval; this job can no longer publish.');
    if (action === 'retry') {
      if (job.status !== 'FAILED') throw badRequest('Only failed jobs can be retried.');
      const r = await tx.publishJob.update({ where: { id: job.id }, data: { status: 'QUEUED', lastError: null } });
      await enqueueJob(tx, 'social.publish', { publishJobId: job.id }, { uniqueKey: `publish:${job.id}:retry:${job.attempts}` });
      return r;
    }
    // Manual publishing confirmation with the live post URL.
    const { url } = z.object({ url: z.string().url().max(255) }).parse(req.body);
    if (!['MANUAL_PENDING', 'FAILED', 'QUEUED'].includes(job.status)) throw badRequest(`Job is ${job.status.toLowerCase()}.`);
    const r = await tx.publishJob.update({ where: { id: job.id }, data: { status: 'PUBLISHED', postUrl: url, publishedAt: new Date(), confirmedById: u.id } });
    await markPublishedIfComplete(tx, job.contentItemId, url);
    await audit(tx, u.id, 'social.published_manually', 'content_item', job.contentItemId, { platform: job.platform, url }, req.ip);
    return r;
  });
  res.json({ data: out });
}));

export async function markPublishedIfComplete(tx: Tx, contentItemId: number, url?: string | null) {
  const open = await tx.publishJob.count({ where: { contentItemId, status: { in: ['QUEUED', 'PUBLISHING', 'MANUAL_PENDING', 'FAILED'] } } });
  if (!open) await tx.contentItem.update({ where: { id: contentItemId }, data: { statusKey: 'published', publishedAt: new Date(), publishedUrl: url ?? undefined } });
}

// ------------------------------------------------------------------ calendar
socialRouter.get('/social/calendar', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.view');
  const q = z.object({ from: z.string(), to: z.string(), clientId: z.coerce.number().int().optional(), campaignId: z.coerce.number().int().optional(), status: z.string().optional() }).parse(req.query);
  const rows = await prisma.contentItem.findMany({
    where: { AND: [scopeWhere(contentDef, u), { archived: false, clientId: q.clientId, campaignId: q.campaignId, statusKey: q.status, OR: [{ publishAt: { gte: new Date(q.from), lt: new Date(q.to) } }, { publishAt: null, internalDeadline: { gte: new Date(q.from), lt: new Date(q.to) } }] }] },
    select: { id: true, title: true, statusKey: true, publishAt: true, internalDeadline: true, priority: true, platforms: true, approvalHash: true, client: { select: { id: true, name: true } }, contentType: { select: { key: true, name: true } }, assignees: { select: { userId: true, role: true } } },
    orderBy: { publishAt: 'asc' }, take: 2000,
  });
  res.json({ data: rows, states: (await getWorkflow('social_content')).states });
}));

// ------------------------------------------------------------------ monthly plans
socialRouter.post('/social/plans/:id/deliverables', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.plans.manage');
  const id = intParam(req.params.id);
  const items = z.array(z.object({ contentTypeId: z.number().int().positive(), quantity: z.number().int().min(0).max(500) })).max(50).parse(req.body.deliverables);
  await prisma.$transaction(async (tx) => {
    await tx.planDeliverable.deleteMany({ where: { planId: id } });
    for (const it of items.filter((i) => i.quantity > 0)) await tx.planDeliverable.create({ data: { planId: id, ...it } });
    await audit(tx, u.id, 'social.plan_deliverables', 'marketing_plan', id, items, req.ip);
  });
  res.json({ ok: true });
}));

/** Suggested content items from the plan's configurable deliverable quantities. */
socialRouter.post('/social/plans/:id/generate', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.plans.manage');
  const { dryRun } = z.object({ dryRun: z.boolean().default(true) }).parse(req.body ?? {});
  const plan = await prisma.marketingPlan.findUnique({ where: { id: intParam(req.params.id) }, include: { client: true, deliverables: { include: { contentType: true } } } });
  if (!plan) throw notFound();
  if (!plan.deliverables.length) throw badRequest('Set the monthly deliverables first.');
  const start = ymd(plan.cycleStart) ?? `${plan.month}-01`;
  const days = plan.weeks ? plan.weeks * 7 : new Date(Date.UTC(Number(plan.month.slice(0, 4)), Number(plan.month.slice(5, 7)), 0)).getUTCDate();
  const existing = await prisma.contentItem.count({ where: { planId: plan.id } });
  const suggestions = suggestContentItems(plan.deliverables.map((d) => ({ contentTypeKey: d.contentType.key, name: d.contentType.name, quantity: d.quantity })), start, days, plan.client.name);
  if (dryRun) return res.json({ data: { suggestions, alreadyCreated: existing } });
  if (existing) throw conflict(`This plan already has ${existing} content item(s). Remove them or add items individually.`);
  const ids = await prisma.$transaction((tx) => generateContentFromPlan(tx, plan.id, u.id, suggestions), { timeout: 60000 });
  await audit(prisma, u.id, 'social.plan_generated', 'marketing_plan', plan.id, { created: ids.length }, req.ip);
  res.status(201).json({ data: { created: ids.length, ids } });
}));

// ------------------------------------------------------------------ research
socialRouter.post('/social/research/:id/submit', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.research.edit');
  const r = await prisma.researchItem.findUnique({ where: { id: intParam(req.params.id) } });
  if (!r) throw notFound();
  if (r.authorId !== u.id && !can(u, 'social.research.approve')) throw forbidden();
  await prisma.$transaction(async (tx) => {
    await tx.researchItem.update({ where: { id: r.id }, data: { status: 'Submitted' } });
    await createApproval(tx, { type: 'research', entityType: 'research', entityId: r.id, title: `Research: ${r.title}`, summary: r.summary ?? undefined, requestedById: u.id });
  });
  res.json({ ok: true });
}));
registerApprovalEffects('research', {
  onApproved: async (tx, r, actor) => { await tx.researchItem.update({ where: { id: r.entityId }, data: { status: 'Approved', approvedById: actor.id } }); },
  onRejected: async (tx, r) => { await tx.researchItem.update({ where: { id: r.entityId }, data: { status: 'Rejected' } }); },
});
socialRouter.post('/social/content/:id/research', route(async (req, res) => {
  const u = currentUser(req);
  const c = await loadContent(u, intParam(req.params.id), 'social.content.edit');
  const { researchId } = z.object({ researchId: z.number().int().positive() }).parse(req.body);
  await prisma.contentResearch.upsert({ where: { contentItemId_researchId: { contentItemId: c.id, researchId } }, create: { contentItemId: c.id, researchId }, update: {} });
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ ads & KPIs
socialRouter.get('/social/ads/summary', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.view');
  const q = z.object({ clientId: z.coerce.number().int().optional(), month: z.string().regex(/^\d{4}-\d{2}$/).optional() }).parse(req.query);
  const campaigns = await prisma.adCampaign.findMany({ where: { clientId: q.clientId, month: q.month }, include: { metrics: true, client: { select: { name: true } } } });
  const rows = campaigns.map((c) => {
    const k = aggregateKpis(c.metrics.map((m) => ({ ...m, spend: dec(m.spend), revenue: m.revenue == null ? null : dec(m.revenue) })));
    const b = budgetStatus({ allocated: dec(c.allocated), spent: k.spend, fundingSource: c.fundingSource as 'client' | 'company' });
    return { id: c.id, name: c.name, client: c.client.name, platform: c.platform, fundingSource: c.fundingSource, status: c.status, allocated: String(c.allocated), spent: toDec(k.spend), remaining: toDec(b.remaining), usedPct: b.usedPct, warning: b.warning, kpis: { ...k, spend: toDec(k.spend), cpc: k.cpc == null ? null : toDec(k.cpc), cpm: k.cpm == null ? null : toDec(k.cpm), costPerLead: k.costPerLead == null ? null : toDec(k.costPerLead) } };
  });
  const totalAllocated = campaigns.reduce((a, c) => a + dec(c.allocated), 0);
  const totalSpent = rows.reduce((a, r) => a + dec(r.spent), 0);
  res.json({ data: rows, totals: { allocated: toDec(totalAllocated), spent: toDec(totalSpent), remaining: toDec(totalAllocated - totalSpent), clientFunded: toDec(rows.filter((r) => r.fundingSource === 'client').reduce((a, r) => a + dec(r.spent), 0)), companyFunded: toDec(rows.filter((r) => r.fundingSource === 'company').reduce((a, r) => a + dec(r.spent), 0)) } });
}));

// ------------------------------------------------------------------ monthly client reports
export async function buildClientReport(clientId: number, month: string) {
  const from = new Date(`${month}-01T00:00:00+05:30`);
  const to = new Date(`${addDays(`${month}-01`, 40).slice(0, 7)}-01T00:00:00+05:30`);
  const prevMonth = addDays(`${month}-01`, -1).slice(0, 7);
  const [client, items, plan, campaigns, prevMetrics] = await Promise.all([
    prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { id: true, name: true, referenceNo: true } }),
    prisma.contentItem.findMany({ where: { clientId, archived: false, OR: [{ publishAt: { gte: from, lt: to } }, { publishedAt: { gte: from, lt: to } }] }, include: { contentType: true, metrics: true } }),
    prisma.marketingPlan.findFirst({ where: { clientId, month }, include: { deliverables: { include: { contentType: true } } } }),
    prisma.adCampaign.findMany({ where: { clientId, OR: [{ month }, { startDate: { lt: to }, endDate: { gte: from } }] }, include: { metrics: { where: { date: { gte: from, lt: to } } } } }),
    prisma.adMetric.findMany({ where: { adCampaign: { clientId }, date: { gte: new Date(`${prevMonth}-01T00:00:00+05:30`), lt: from } } }),
  ]);
  const done = items.filter((i) => ['published', 'monitoring', 'completed'].includes(i.statusKey));
  const delivered: Record<string, { planned: number; delivered: number }> = {};
  for (const d of plan?.deliverables ?? []) delivered[d.contentType.name] = { planned: d.quantity, delivered: 0 };
  for (const i of done) (delivered[i.contentType.name] ??= { planned: 0, delivered: 0 }).delivered++;
  const metricRows = campaigns.flatMap((c) => c.metrics);
  const toKpi = (rows: typeof metricRows) => aggregateKpis(rows.map((m) => ({ ...m, spend: dec(m.spend), revenue: m.revenue == null ? null : dec(m.revenue) })));
  const kpis = toKpi(metricRows);
  const prev = toKpi(prevMetrics);
  const best = done.map((i) => ({ id: i.id, title: i.title, url: i.publishedUrl, engagement: i.metrics.reduce((a, m) => a + (m.engagement ?? 0), 0), reach: i.metrics.reduce((a, m) => a + (m.reach ?? 0), 0), sources: [...new Set(i.metrics.map((m) => m.source))] }))
    .filter((x) => x.engagement > 0 || x.reach > 0).sort((a, b) => b.engagement - a.engagement).slice(0, 5);
  return {
    client, month, generatedAt: new Date().toISOString(),
    deliverables: Object.entries(delivered).map(([name, v]) => ({ name, planned: v.planned, delivered: v.delivered, remaining: Math.max(0, v.planned - v.delivered) })),
    published: done.map((i) => ({ id: i.id, title: i.title, type: i.contentType.name, publishedAt: i.publishedAt, url: i.publishedUrl })),
    bestPerforming: best,
    advertising: { spend: toDec(kpis.spend), campaigns: campaigns.map((c) => ({ name: c.name, platform: c.platform, allocated: String(c.allocated), spend: toDec(toKpi(c.metrics).spend) })) },
    kpis: { ...kpis, spend: toDec(kpis.spend), cpc: kpis.cpc == null ? null : toDec(kpis.cpc), cpm: kpis.cpm == null ? null : toDec(kpis.cpm), costPerLead: kpis.costPerLead == null ? null : toDec(kpis.costPerLead) },
    comparison: { previousMonth: prevMonth, spend: toDec(prev.spend), reach: prev.reach, engagement: prev.engagement, clicks: prev.clicks, leads: prev.leads },
    dataNote: `Metric sources — manual: ${kpis.sources.MANUAL}, API: ${kpis.sources.API}, estimated: ${kpis.sources.ESTIMATED}. Ratios are shown only where the underlying data exists.`,
  };
}

socialRouter.post('/social/reports', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.reports.manage');
  const b = z.object({ clientId: z.number().int().positive(), month: z.string().regex(/^\d{4}-\d{2}$/), recommendations: z.string().max(20000).optional(), nextStrategy: z.string().max(20000).optional() }).parse(req.body);
  const snapshot = await buildClientReport(b.clientId, b.month);
  const r = await prisma.clientReport.upsert({
    where: { clientId_month: { clientId: b.clientId, month: b.month } },
    create: { clientId: b.clientId, month: b.month, snapshot: snapshot as never, recommendations: b.recommendations, nextStrategy: b.nextStrategy, createdById: u.id },
    update: { snapshot: snapshot as never, recommendations: b.recommendations, nextStrategy: b.nextStrategy },
  });
  res.status(201).json({ data: r });
}));

// ------------------------------------------------------------------ AI workspace
const AI_PURPOSES = ['research', 'strategy', 'concept', 'caption', 'script', 'design_prompt', 'image'] as const;

/** Only non-sensitive marketing context is ever sent to AI providers (data minimisation). */
async function aiContext(contentItemId: number | null | undefined, clientId: number | null | undefined) {
  const content = contentItemId ? await prisma.contentItem.findUnique({ where: { id: contentItemId }, select: { title: true, objective: true, brief: true, headline: true, caption: true, platforms: true, clientId: true, contentType: { select: { name: true } } } }) : null;
  const cid = content?.clientId ?? clientId;
  const profile = cid ? await prisma.socialClientProfile.findUnique({ where: { clientId: cid }, select: { businessDescription: true, targetAudience: true, targetLocations: true, objectives: true, brandColours: true, typography: true, adLanguage: true, client: { select: { name: true } } } }) : null;
  const research = contentItemId ? await prisma.contentResearch.findMany({ where: { contentItemId, research: { status: 'Approved' } }, select: { research: { select: { title: true, summary: true, angles: true } } } }) : [];
  return { content, client: profile ? { name: profile.client.name, description: profile.businessDescription, audience: profile.targetAudience, locations: profile.targetLocations, objectives: profile.objectives, brandColours: profile.brandColours, typography: profile.typography, language: profile.adLanguage } : null, research: research.map((r) => r.research) };
}

socialRouter.post('/social/ai/generate', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.ai.use');
  const b = z.object({ purpose: z.enum(AI_PURPOSES), contentItemId: z.number().int().positive().nullish(), clientId: z.number().int().positive().nullish(), promptKey: z.string().max(60).optional(), instructions: z.string().max(5000).optional(), variants: z.number().int().min(1).max(4).default(1) }).parse(req.body);
  if (b.contentItemId) await loadContent(u, b.contentItemId);
  const n8n = !!env.N8N_WEBHOOK_URL;
  const claude = !!env.ANTHROPIC_API_KEY;
  if (b.purpose === 'image' && !n8n) throw badRequest('Image generation needs the n8n workflow with an image-generation service configured (Administration → Integrations).');
  if (!n8n && !claude) throw badRequest('No AI provider is configured. Set ANTHROPIC_API_KEY and/or N8N_WEBHOOK_URL.');
  const input = { ...(await aiContext(b.contentItemId, b.clientId)), purpose: b.purpose, instructions: b.instructions, variants: b.variants, promptKey: b.promptKey };
  const gen = await prisma.$transaction(async (tx) => {
    const g = await tx.aiGeneration.create({ data: { contentItemId: b.contentItemId ?? null, purpose: b.purpose, provider: n8n ? 'n8n' : 'anthropic', model: n8n ? null : env.ANTHROPIC_MODEL, promptKey: b.promptKey, input: input as never, status: 'queued', callbackToken: sha256(`${Date.now()}-${Math.random()}-${u.id}`), createdById: u.id } });
    await enqueueJob(tx, n8n ? 'ai.n8n' : 'ai.claude', { generationId: g.id }, { uniqueKey: `ai:${g.id}`, maxAttempts: 3 });
    return g;
  });
  res.status(202).json({ data: { id: gen.id, status: gen.status } });
}));

socialRouter.get('/social/ai/generations', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.ai.use');
  const rows = await prisma.aiGeneration.findMany({ where: { createdById: can(u, 'admin.integrations') ? undefined : u.id }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, purpose: true, provider: true, model: true, status: true, output: true, outputFileIds: true, error: true, attempts: true, inputTokens: true, outputTokens: true, costUsd: true, contentItemId: true, createdAt: true } });
  const cost = await prisma.aiGeneration.aggregate({ _sum: { costUsd: true, inputTokens: true, outputTokens: true }, where: { createdAt: { gte: new Date(Date.now() - 30 * 86400_000) } } });
  res.json({ data: rows, usage30d: cost._sum });
}));

socialRouter.post('/social/ai/generations/:id/retry', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.ai.use');
  const g = await prisma.aiGeneration.findUnique({ where: { id: intParam(req.params.id) } });
  if (!g || (g.createdById !== u.id && !u.isAdmin)) throw notFound();
  if (g.status !== 'failed') throw badRequest('Only failed generations can be retried.');
  await prisma.aiGeneration.update({ where: { id: g.id }, data: { status: 'queued', error: null } });
  await enqueueJob(prisma, g.provider === 'n8n' ? 'ai.n8n' : 'ai.claude', { generationId: g.id }, { uniqueKey: `ai:${g.id}:retry:${g.attempts}` });
  res.json({ ok: true });
}));

/** Apply generated copy to the content item (human-reviewed; never auto-published). */
socialRouter.post('/social/ai/generations/:id/apply', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'social.content.edit');
  const g = await prisma.aiGeneration.findUnique({ where: { id: intParam(req.params.id) } });
  if (!g?.contentItemId || g.status !== 'succeeded') throw badRequest('Nothing to apply.');
  const c = await loadContent(u, g.contentItemId, 'social.content.edit');
  const b = z.object({ field: z.enum(['caption', 'headline', 'hashtags', 'brief']), text: z.string().max(5000) }).parse(req.body);
  await prisma.$transaction(async (tx) => {
    const before = await currentContentHash(tx, c.id);
    await tx.contentItem.update({ where: { id: c.id }, data: { [b.field]: b.text } });
    if (before !== (await currentContentHash(tx, c.id))) await invalidateApproval(tx, c.id, u, 'AI-generated copy applied');
    await activity(tx, 'content_item', c.id, u.id, `Applied AI ${g.purpose} output to ${b.field} (generation #${g.id})`, 'ai');
  });
  res.json({ ok: true });
}));

