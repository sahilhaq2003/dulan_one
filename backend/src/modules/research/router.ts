/**
 * Lead research (Lead Research Executive).
 *
 * Draft → Submitted (awaiting approval) → Approved: one CRM lead is created
 * (or an existing lead is linked) atomically → outreach may start.
 * A reviewer (manager/admin) can also request changes or reject. Researchers
 * see only their own research; reviewers see everyone's. Communication
 * history with evidence files is kept on the research record and mirrored to
 * the lead timeline once the lead exists.
 */
import { Router } from 'express';
import { z } from 'zod';
import { REFERENCE_PREFIXES } from '@dulan/domain';
import { prisma, route, intParam, notFound, badRequest, forbidden, unprocessable, dateOnly, ymd, Prisma } from '../../lib/core.js';
import { audit, activity, nextNumber, notify, usersWithPermission } from '../../lib/services.js';
import { currentUser, can, staffOnly, AuthUser } from '../../middleware/auth.js';
import { findDuplicates } from '../campaigns/router.js';
import { todayLocal, userNames } from '../campaigns/service.js';

export const researchRouter = Router();
researchRouter.use('/research', staffOnly);

export const RESEARCH_STATUSES = ['Draft', 'Submitted', 'Changes requested', 'Approved', 'Rejected'] as const;
const SERVICES = ['Social media marketing', 'Website / e-commerce', 'Business software', 'Other / none'] as const;
const TRACKER_STATUSES = ['Researching', 'Awaiting approval', 'Ready for outreach', 'Contacted / awaiting reply', 'Client replied', 'Meeting scheduled', 'Converted', 'Declined / opt-out', 'Closed'] as const;
const OUTCOMES = ['Not specified', 'Awaiting reply', 'Interested', 'Requested information', 'Meeting requested', 'Not interested', 'Opt-out', 'Other'] as const;
const CHANNELS = ['Email', 'LinkedIn', 'WhatsApp', 'Phone', 'Other'] as const;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const txt = (max = 4000) => z.string().max(max).nullish();

const isReviewer = (u: AuthUser) => can(u, 'research.review');
function assertAccess(u: AuthUser) { if (!can(u, 'research.prospects') && !isReviewer(u)) throw forbidden(); }
async function load(u: AuthUser, id: number) {
  assertAccess(u);
  const r = await prisma.prospectResearch.findUnique({ where: { id }, include: { entries: { orderBy: { at: 'asc' } } } });
  if (!r || (r.researcherId !== u.id && !isReviewer(u))) throw notFound('Research not found.');
  return r;
}
export async function canAccessResearchEntry(u: AuthUser, entryId: number, write = false): Promise<boolean> {
  if (u.kind === 'CLIENT') return false;
  const e = await prisma.prospectResearchEntry.findUnique({ where: { id: entryId }, include: { research: { select: { researcherId: true, leadId: true } } } });
  if (!e) return false;
  if (e.research.researcherId === u.id || isReviewer(u)) return true;
  if (write) return false;
  // The lead owner can view the evidence behind their lead.
  return !!e.research.leadId && !!(await prisma.lead.findFirst({ where: { id: e.research.leadId, ownerId: u.id }, select: { id: true } }));
}

/** Contacted / converted / rate, as defined in the research tracker. */
function metrics(rows: { trackerStatus: string; entries: { direction: string }[] }[]) {
  const contacted = rows.filter((r) => r.entries.some((e) => e.direction === 'sent' || e.direction === 'received') || ['Contacted / awaiting reply', 'Client replied', 'Meeting scheduled', 'Converted'].includes(r.trackerStatus));
  const converted = contacted.filter((r) => r.trackerStatus === 'Converted').length;
  return { total: rows.length, contacted: contacted.length, converted, rate: contacted.length ? Math.round((converted / contacted.length) * 1000) / 10 : null };
}

researchRouter.get('/research', route(async (req, res) => {
  const u = currentUser(req);
  assertAccess(u);
  const q = z.object({ scope: z.enum(['mine', 'all']).default('mine'), status: z.string().max(30).optional(), researcher: z.coerce.number().int().optional(), q: z.string().max(80).optional() }).parse(req.query);
  const all = q.scope === 'all' && isReviewer(u);
  const where: Prisma.ProspectResearchWhereInput[] = [all ? (q.researcher ? { researcherId: q.researcher } : {}) : { researcherId: u.id }];
  if (q.status) where.push({ status: q.status });
  if (q.q) where.push({ OR: [{ name: { contains: q.q } }, { industry: { contains: q.q } }, { location: { contains: q.q } }, { referenceNo: { contains: q.q } }] });
  const rows = await prisma.prospectResearch.findMany({ where: { AND: where }, include: { entries: { select: { direction: true } } }, orderBy: { updatedAt: 'desc' }, take: 500 });
  const names = await userNames(rows.map((r) => r.researcherId));
  const leads = await prisma.lead.findMany({ where: { id: { in: rows.map((r) => r.leadId).filter((x): x is number => !!x) } }, select: { id: true, referenceNo: true } });
  res.json({
    data: rows.map((r) => ({ id: r.id, referenceNo: r.referenceNo, name: r.name, industry: r.industry, location: r.location, status: r.status, trackerStatus: r.trackerStatus, priority: r.priority, services: r.services, followUpDate: ymd(r.followUpDate), updatedAt: r.updatedAt, submittedAt: r.submittedAt, researcher: names[r.researcherId] ?? null, lead: leads.find((l) => l.id === r.leadId) ?? null, sent: r.entries.filter((e) => e.direction === 'sent').length, replies: r.entries.filter((e) => e.direction === 'received').length })),
    metrics: metrics(rows), reviewer: isReviewer(u), pendingApproval: all || isReviewer(u) ? await prisma.prospectResearch.count({ where: { status: 'Submitted' } }) : undefined,
  });
}));

researchRouter.post('/research', route(async (req, res) => {
  const u = currentUser(req);
  if (!can(u, 'research.prospects') && !isReviewer(u)) throw forbidden();
  const b = z.object({ name: z.string().trim().max(190).optional() }).parse(req.body);
  const r = await prisma.$transaction(async (tx) => {
    const row = await tx.prospectResearch.create({ data: { referenceNo: await nextNumber(tx, 'research', 'DP-RS'), researcherId: u.id, name: b.name || 'Untitled research' } });
    await audit(tx, u.id, 'research.created', 'research', row.id, { name: row.name }, req.ip);
    return row;
  });
  res.status(201).json({ data: r });
}));

researchRouter.get('/research/:id', route(async (req, res) => {
  const u = currentUser(req);
  const r = await load(u, intParam(req.params.id));
  const files = await prisma.fileObject.findMany({ where: { entityType: 'research_entry', entityId: { in: r.entries.map((e) => e.id) }, deletedAt: null }, select: { id: true, entityId: true, filename: true, mime: true, sizeBytes: true } });
  const names = await userNames([r.researcherId, r.handoverUserId, ...r.entries.map((e) => e.userId)]);
  const lead = r.leadId ? await prisma.lead.findUnique({ where: { id: r.leadId }, select: { id: true, referenceNo: true, campaignId: true, ownerId: true, campaignStatus: true } }) : null;
  const campaigns = await prisma.salesCampaign.findMany({ where: { status: 'Active' }, select: { id: true, name: true, kind: true }, orderBy: { name: 'asc' } });
  const own = r.researcherId === u.id;
  res.json({
    data: {
      ...r, followUpDate: ymd(r.followUpDate), entries: r.entries.map((e) => ({ ...e, followUp: ymd(e.followUp), user: e.userId ? names[e.userId] : null, files: files.filter((f) => f.entityId === e.id) })),
      researcherName: names[r.researcherId], handoverUserName: r.handoverUserId ? names[r.handoverUserId] : null, lead, campaigns,
      can: {
        edit: (own && ['Draft', 'Changes requested'].includes(r.status)) || (isReviewer(u) && r.status !== 'Rejected'),
        submit: own && ['Draft', 'Changes requested'].includes(r.status),
        review: isReviewer(u) && r.status === 'Submitted',
        log: own || isReviewer(u),
        outreach: r.status === 'Approved',
        remove: own && r.status === 'Draft',
      },
      options: { services: SERVICES, trackerStatuses: TRACKER_STATUSES, outcomes: OUTCOMES, channels: CHANNELS },
    },
  });
}));

const fieldsSchema = z.object({
  campaignId: z.number().int().positive().nullish(), name: z.string().trim().min(1).max(190).optional(), industry: txt(120), location: txt(190), phone: txt(60), email: txt(190), decisionMaker: txt(190),
  website: txt(), maps: txt(), social: txt(), linkedin: txt(), chosen: txt(), gap: txt(), solution: txt(), whyWorks: txt(),
  priority: z.enum(['Not assessed', 'High', 'Medium', 'Low']).optional(), priorityReason: txt(), conversionEstimate: z.number().int().min(0).max(100).nullish(), conversionBasis: txt(),
  services: z.array(z.enum(SERVICES)).max(4).optional(), outboundChannel: z.enum(['Not decided', 'Email', 'LinkedIn', 'WhatsApp', 'Phone', 'Other']).optional(), outboundTarget: txt(), outboundApproach: txt(), openingMessage: txt(), keyPoints: txt(),
  handoverTo: z.enum(['manager', 'researcher', 'user']).optional(), handoverUserId: z.number().int().positive().nullish(), approvalRef: txt(120), trackerStatus: z.enum(TRACKER_STATUSES).optional(),
  followUpDate: isoDate.nullish(), nextAction: txt(), sources: txt(),
}).strict();

researchRouter.put('/research/:id', route(async (req, res) => {
  const u = currentUser(req);
  const r = await load(u, intParam(req.params.id));
  const own = r.researcherId === u.id;
  const b = fieldsSchema.parse(req.body);
  const editable = (own && ['Draft', 'Changes requested'].includes(r.status)) || (isReviewer(u) && r.status !== 'Rejected');
  // After approval the researcher can still keep the outreach status / next action / follow-up current.
  const trackingOnly = Object.keys(b).every((k) => ['trackerStatus', 'followUpDate', 'nextAction'].includes(k));
  if (!editable && !(own && r.status === 'Approved' && trackingOnly)) throw unprocessable(r.status === 'Submitted' ? 'This research is waiting for approval and cannot be changed now.' : `This research is ${r.status.toLowerCase()} and cannot be changed.`);
  if (b.email && !z.string().email().safeParse(b.email).success) throw badRequest('Enter a valid email address.');
  const data: Prisma.ProspectResearchUpdateInput = { ...b, followUpDate: b.followUpDate === undefined ? undefined : b.followUpDate ? dateOnly(b.followUpDate) : null, services: b.services as Prisma.InputJsonValue | undefined };
  const updated = await prisma.prospectResearch.update({ where: { id: r.id }, data });
  res.json({ data: updated });
}));

researchRouter.delete('/research/:id', route(async (req, res) => {
  const u = currentUser(req);
  const r = await load(u, intParam(req.params.id));
  if (r.researcherId !== u.id || r.status !== 'Draft') throw unprocessable('Only your own drafts can be deleted.');
  await prisma.prospectResearch.delete({ where: { id: r.id } });
  await audit(prisma, u.id, 'research.deleted', 'research', r.id, { name: r.name }, req.ip);
  res.status(204).end();
}));

/** Everything the reviewer needs before outreach is allowed. */
function submitProblems(r: Awaited<ReturnType<typeof load>>): string[] {
  const p: string[] = [];
  if (!r.name || r.name === 'Untitled research') p.push('Business name');
  if (!r.industry?.trim()) p.push('Industry / category');
  if (!r.location?.trim()) p.push('Location / town');
  if (!r.phone?.trim() && !r.email?.trim()) p.push('A public phone or email');
  if ((r.chosen ?? '').trim().length < 20) p.push('Why you chose this business (a few sentences)');
  if ((r.gap ?? '').trim().length < 20) p.push('The problem / observed gap and evidence');
  if ((r.solution ?? '').trim().length < 10) p.push('Recommended solution');
  if (!Array.isArray(r.services) || !(r.services as unknown[]).length) p.push('At least one recommended service');
  if (r.priority === 'Not assessed') p.push('Lead priority');
  if ((r.outboundApproach ?? '').trim().length < 10) p.push('How the outbound executive should approach the lead');
  if ((r.sources ?? '').trim().length < 5) p.push('Key source links / verification notes');
  if (r.handoverTo === 'user' && !r.handoverUserId) p.push('Who the lead is handed over to');
  return p;
}

researchRouter.post('/research/:id/submit', route(async (req, res) => {
  const u = currentUser(req);
  const r = await load(u, intParam(req.params.id));
  if (r.researcherId !== u.id) throw forbidden('Only the researcher can submit this research.');
  if (!['Draft', 'Changes requested'].includes(r.status)) throw unprocessable(`This research is already ${r.status.toLowerCase()}.`);
  const missing = submitProblems(r);
  if (missing.length) throw unprocessable(`Complete these before submitting: ${missing.join('; ')}.`, { missing });
  await prisma.$transaction(async (tx) => {
    await tx.prospectResearch.update({ where: { id: r.id }, data: { status: 'Submitted', submittedAt: new Date(), trackerStatus: 'Awaiting approval' } });
    await tx.prospectResearchEntry.create({ data: { researchId: r.id, direction: 'note', channel: 'Other', at: new Date(), message: 'Research submitted for approval.', userId: u.id } });
    await audit(tx, u.id, 'research.submitted', 'research', r.id, { name: r.name }, req.ip);
  });
  await notify({ userIds: await usersWithPermission('research.review'), type: 'research.submitted', title: `Research to approve: ${r.name}`, body: `${r.referenceNo} by ${u.name} — ${r.priority} priority. Approve to create the lead.`, entityType: 'research', entityId: r.id, link: `/research/${r.id}` });
  res.json({ ok: true });
}));

researchRouter.post('/research/:id/review', route(async (req, res) => {
  const u = currentUser(req);
  if (!isReviewer(u)) throw forbidden('Only a manager or administrator can approve research.');
  const r = await load(u, intParam(req.params.id));
  const b = z.object({
    decision: z.enum(['approve', 'changes', 'reject']), notes: z.string().max(4000).optional(),
    handoverTo: z.enum(['manager', 'researcher', 'user']).optional(), handoverUserId: z.number().int().positive().nullish(), campaignId: z.number().int().positive().nullish(),
  }).parse(req.body);
  if (r.status !== 'Submitted') throw unprocessable('This research is not waiting for approval.');
  if (r.researcherId === u.id && !u.isAdmin) throw forbidden('You cannot approve your own research.');
  if (b.decision !== 'approve' && (b.notes ?? '').trim().length < 3) throw badRequest(b.decision === 'reject' ? 'Record why the research is rejected.' : 'Tell the researcher what to change.');
  const handoverTo = b.handoverTo ?? r.handoverTo;
  const handoverUserId = b.handoverUserId !== undefined ? b.handoverUserId : r.handoverUserId;
  const campaignId = b.campaignId !== undefined ? b.campaignId : r.campaignId;
  if (b.decision === 'approve' && handoverTo === 'user' && !handoverUserId) throw badRequest('Choose who receives the lead.');
  if (b.decision === 'approve' && handoverUserId && !(await prisma.user.findFirst({ where: { id: handoverUserId, active: true, kind: 'STAFF' }, select: { id: true } }))) throw badRequest('Choose an active staff member.');

  if (b.decision !== 'approve') {
    await prisma.$transaction(async (tx) => {
      await tx.prospectResearch.update({ where: { id: r.id }, data: { status: b.decision === 'reject' ? 'Rejected' : 'Changes requested', trackerStatus: b.decision === 'reject' ? 'Closed' : 'Researching' } });
      await tx.prospectResearchEntry.create({ data: { researchId: r.id, direction: 'note', channel: 'Other', at: new Date(), message: `${b.decision === 'reject' ? 'Rejected' : 'Changes requested'} by ${u.name}: ${b.notes}`, userId: u.id } });
      await audit(tx, u.id, `research.${b.decision === 'reject' ? 'rejected' : 'changes_requested'}`, 'research', r.id, { notes: b.notes }, req.ip);
    });
    await notify({ userIds: [r.researcherId], type: 'research.review', title: b.decision === 'reject' ? `Research rejected: ${r.name}` : `Changes requested: ${r.name}`, body: b.notes!, entityType: 'research', entityId: r.id, link: `/research/${r.id}` });
    res.json({ ok: true });
    return;
  }

  // Approve: link an existing lead or create exactly one new lead.
  const dup = await findDuplicates({ name: r.name, phone: r.phone, email: r.email });
  const existing = dup.leads[0];
  const ownerId = handoverTo === 'researcher' ? r.researcherId : handoverTo === 'user' ? handoverUserId : null;
  const result = await prisma.$transaction(async (tx) => {
    const fresh = await tx.prospectResearch.findUnique({ where: { id: r.id }, select: { status: true, leadId: true } });
    if (fresh?.status !== 'Submitted') throw unprocessable('This research was already reviewed.');
    const summary = [`Research ${r.referenceNo} (${r.priority} priority) by researcher #${r.researcherId}.`, r.chosen && `Why chosen: ${r.chosen}`, r.gap && `Problem / gap: ${r.gap}`, r.whyWorks && `Why it will work: ${r.whyWorks}`].filter(Boolean).join('\n');
    const handoverNotes = [r.outboundTarget && `Contact: ${r.outboundTarget}`, r.outboundApproach && `Approach: ${r.outboundApproach}`, r.openingMessage && `Opening: ${r.openingMessage}`, r.keyPoints && `Key points: ${r.keyPoints}`, r.sources && `Sources: ${r.sources}`].filter(Boolean).join('\n');
    let leadId: number;
    let linked = false;
    if (existing) {
      leadId = existing.id;
      linked = true;
      await activity(tx, 'lead', leadId, u.id, `Approved research ${r.referenceNo} linked to this existing lead (no duplicate created).\n${summary}`, 'research');
    } else {
      const stage = (await tx.pipelineStage.findFirst({ where: { key: 'new' } })) ?? (await tx.pipelineStage.findFirst({ orderBy: { position: 'asc' } }));
      if (!stage) throw badRequest('Set up pipeline stages first.');
      const industry = r.industry ? await tx.industry.findFirst({ where: { name: r.industry } }) : null;
      const lead = await tx.lead.create({
        data: {
          referenceNo: await nextNumber(tx, 'lead', REFERENCE_PREFIXES.lead), name: r.name, contactPerson: r.decisionMaker, phone: r.phone, email: r.email, businessType: r.industry, industryId: industry?.id ?? null,
          source: 'Other', salesTrack: 'outbound', campaignId: campaignId ?? null, campaignStatus: 'New', ownerId, stageId: stage.id, requirements: r.solution, screeningNotes: summary, notes: handoverNotes || null,
          clientId: dup.clients[0]?.id ?? null, nextFollowUpAt: r.followUpDate ?? new Date(),
          intakeData: { researchId: r.id, researchRef: r.referenceNo, location: r.location ?? '', website: r.website ?? '', maps: r.maps ?? '', social: r.social ?? '', linkedin: r.linkedin ?? '', services: ((r.services as string[] | null) ?? []).join(', '), priority: r.priority, firstChannel: r.outboundChannel, conversionEstimate: r.conversionEstimate == null ? '' : `${r.conversionEstimate}%` } as Prisma.InputJsonValue,
        },
      });
      leadId = lead.id;
      await activity(tx, 'lead', leadId, u.id, `Lead created from approved research ${r.referenceNo}.`, 'research');
    }
    const lead = await tx.lead.findUniqueOrThrow({ where: { id: leadId }, select: { id: true, referenceNo: true, ownerId: true } });
    await tx.prospectResearch.update({ where: { id: r.id }, data: { status: 'Approved', leadId, handoverTo, handoverUserId, campaignId, approvalRef: r.approvalRef ?? `Approved by ${u.name} ${todayLocal()}`, trackerStatus: 'Ready for outreach' } });
    await tx.prospectResearchEntry.create({ data: { researchId: r.id, direction: 'note', channel: 'Other', at: new Date(), message: `Approved by ${u.name}${b.notes ? `: ${b.notes}` : ''}. ${linked ? 'Linked to existing' : 'Created'} lead ${lead.referenceNo}.`, userId: u.id } });
    await audit(tx, u.id, 'research.approved', 'research', r.id, { leadId, linked, ownerId: lead.ownerId, campaignId }, req.ip);
    return { lead, linked };
  });
  await notify({ userIds: [r.researcherId], type: 'research.review', title: `Research approved: ${r.name}`, body: `${result.linked ? 'Linked to existing' : 'New'} lead ${result.lead.referenceNo}. Outreach can start.`, entityType: 'research', entityId: r.id, link: `/research/${r.id}` });
  const assignee = result.lead.ownerId;
  if (assignee && assignee !== r.researcherId) await notify({ userIds: [assignee], type: 'lead.assigned', title: `New outbound lead from research: ${r.name}`, body: 'Read the research and approach before the first contact.', entityType: 'lead', entityId: result.lead.id, link: `/sales/leads/${result.lead.id}` });
  if (!assignee) await notify({ userIds: await usersWithPermission('campaigns.manage'), type: 'lead.unassigned', title: `Unassigned lead from research: ${r.name}`, body: `${result.lead.referenceNo} is in the manager queue — assign an outbound representative.`, entityType: 'lead', entityId: result.lead.id, link: `/sales/leads/${result.lead.id}` });
  res.json({ data: result });
}));

const entrySchema = z.object({
  direction: z.enum(['sent', 'received', 'note']), channel: z.enum(CHANNELS), at: z.string().datetime({ offset: true }), contact: txt(190), message: txt(8000),
  outcome: z.enum(OUTCOMES).default('Not specified'), followUp: isoDate.nullish(), nextAction: txt(),
});

/** Keep the tracker status and the lead in step with a new communication. */
async function applyEntryEffects(tx: Prisma.TransactionClient, r: { id: number; leadId: number | null; trackerStatus: string }, e: z.infer<typeof entrySchema>, userId: number, entryId: number) {
  const data: Prisma.ProspectResearchUpdateInput = {};
  if (e.outcome === 'Opt-out' || e.outcome === 'Not interested') { data.trackerStatus = 'Declined / opt-out'; data.followUpDate = null; data.nextAction = 'Stop outreach; respect client decision.'; }
  else {
    if (!['Converted', 'Closed', 'Declined / opt-out'].includes(r.trackerStatus)) data.trackerStatus = e.direction === 'received' ? 'Client replied' : e.direction === 'sent' ? 'Contacted / awaiting reply' : r.trackerStatus;
    if (e.followUp) data.followUpDate = dateOnly(e.followUp);
    if (e.nextAction) data.nextAction = e.nextAction;
  }
  await tx.prospectResearch.update({ where: { id: r.id }, data });
  if (r.leadId) {
    const label = e.direction === 'sent' ? `Sent (${e.channel})` : e.direction === 'received' ? `Client reply (${e.channel})` : 'Research note';
    await activity(tx, 'lead', r.leadId, userId, `${label}${e.contact ? ` — ${e.contact}` : ''}: ${e.message ?? ''}${e.outcome !== 'Not specified' ? ` [${e.outcome}]` : ''}`, e.channel === 'Email' ? 'email' : e.channel === 'Phone' ? 'call' : e.channel === 'WhatsApp' ? 'whatsapp' : 'note', { researchEntryId: entryId });
    if (e.outcome === 'Opt-out' || e.outcome === 'Not interested') await tx.lead.update({ where: { id: r.leadId }, data: { campaignStatus: 'Not interested', statusReason: e.outcome === 'Opt-out' ? 'Opt-out — do not contact' : 'Not interested', nextFollowUpAt: null } });
    else if (e.followUp) await tx.lead.update({ where: { id: r.leadId }, data: { nextFollowUpAt: dateOnly(e.followUp) } });
  }
}

researchRouter.post('/research/:id/entries', route(async (req, res) => {
  const u = currentUser(req);
  const r = await load(u, intParam(req.params.id));
  const b = entrySchema.parse(req.body);
  if (b.direction !== 'note' && r.status !== 'Approved') throw unprocessable('Outreach starts only after a manager approves the research. You can add research notes now.');
  if (!b.message?.trim() && b.direction !== 'sent' && b.direction !== 'received') throw badRequest('Write the note.');
  if (new Date(b.at).getTime() > Date.now() + 5 * 60_000) throw badRequest('The date and time cannot be in the future.');
  const entry = await prisma.$transaction(async (tx) => {
    const e = await tx.prospectResearchEntry.create({ data: { researchId: r.id, direction: b.direction, channel: b.channel, at: new Date(b.at), contact: b.contact, message: b.message, outcome: b.outcome, followUp: b.followUp ? dateOnly(b.followUp) : null, nextAction: b.nextAction, userId: u.id } });
    await applyEntryEffects(tx, r, b, u.id, e.id);
    return e;
  });
  res.status(201).json({ data: entry });
}));

researchRouter.put('/research/:id/entries/:entryId', route(async (req, res) => {
  const u = currentUser(req);
  const r = await load(u, intParam(req.params.id));
  const e = r.entries.find((x) => x.id === intParam(req.params.entryId, 'entryId'));
  if (!e) throw notFound();
  if (e.userId !== u.id && !isReviewer(u)) throw forbidden('Only the author can edit this entry.');
  const b = entrySchema.parse(req.body);
  const updated = await prisma.prospectResearchEntry.update({ where: { id: e.id }, data: { direction: b.direction, channel: b.channel, at: new Date(b.at), contact: b.contact, message: b.message, outcome: b.outcome, followUp: b.followUp ? dateOnly(b.followUp) : null, nextAction: b.nextAction } });
  await audit(prisma, u.id, 'research.entry_edited', 'research', r.id, { entryId: e.id }, req.ip);
  res.json({ data: updated });
}));

researchRouter.delete('/research/:id/entries/:entryId', route(async (req, res) => {
  const u = currentUser(req);
  const r = await load(u, intParam(req.params.id));
  const e = r.entries.find((x) => x.id === intParam(req.params.entryId, 'entryId'));
  if (!e) throw notFound();
  if (e.userId !== u.id && !isReviewer(u)) throw forbidden('Only the author can delete this entry.');
  await prisma.$transaction(async (tx) => {
    await tx.fileObject.updateMany({ where: { entityType: 'research_entry', entityId: e.id }, data: { deletedAt: new Date() } });
    await tx.prospectResearchEntry.delete({ where: { id: e.id } });
    await audit(tx, u.id, 'research.entry_deleted', 'research', r.id, { entryId: e.id, message: e.message }, req.ip);
  });
  res.status(204).end();
}));
