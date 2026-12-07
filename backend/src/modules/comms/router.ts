/** Notifications (in-app + preferences) and internal chat (REST + Socket.IO push). */
import { Router } from 'express';
import { z } from 'zod';
import { prisma, route, intParam, notFound, forbidden, badRequest } from '../../lib/core.js';
import { emitToUser, notify } from '../../lib/services.js';
import { requestKey as newKey } from '../../lib/security.js';
import { currentUser, can, staffOnly } from '../../middleware/auth.js';

export const commsRouter = Router();

// ------------------------------------------------------------------ notifications
commsRouter.get('/notifications', route(async (req, res) => {
  const u = currentUser(req);
  const unreadOnly = req.query.unread === 'true';
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: u.id, ...(unreadOnly ? { readAt: null } : {}) }, orderBy: { createdAt: 'desc' }, take: Math.min(200, Number(req.query.limit ?? 50)) }),
    prisma.notification.count({ where: { userId: u.id, readAt: null } }),
  ]);
  res.json({ data: rows, unread });
}));
commsRouter.post('/notifications/read', route(async (req, res) => {
  const u = currentUser(req);
  const { ids, all } = z.object({ ids: z.array(z.number().int()).max(500).optional(), all: z.boolean().optional() }).parse(req.body);
  await prisma.notification.updateMany({ where: { userId: u.id, readAt: null, ...(all ? {} : { id: { in: ids ?? [] } }) }, data: { readAt: new Date() } });
  res.json({ ok: true });
}));
const NOTIFICATION_TYPES = ['task.assigned', 'task.review', 'task.comment', 'mention', 'deadline.upcoming', 'task.overdue', 'approval.pending', 'approval.decided', 'client.feedback', 'project.delay', 'budget.warning', 'publish.failed', 'publish.succeeded', 'invoice.due', 'invoice.created', 'payment.outstanding', 'meeting.upcoming', 'service.renewal', 'timesheet.unsubmitted', 'payroll.posted', 'sales.won'];
commsRouter.get('/notifications/preferences', route(async (req, res) => {
  const u = currentUser(req);
  const prefs = await prisma.notificationPreference.findMany({ where: { userId: u.id } });
  res.json({ data: NOTIFICATION_TYPES.map((type) => prefs.find((p) => p.type === type) ?? { type, inApp: true, email: false }) });
}));
commsRouter.put('/notifications/preferences', route(async (req, res) => {
  const u = currentUser(req);
  const items = z.array(z.object({ type: z.enum(NOTIFICATION_TYPES as [string, ...string[]]), inApp: z.boolean(), email: z.boolean() })).max(50).parse(req.body.preferences);
  await prisma.$transaction(items.map((p) => prisma.notificationPreference.upsert({ where: { userId_type: { userId: u.id, type: p.type } }, create: { userId: u.id, ...p }, update: p })));
  res.json({ ok: true });
}));

// ------------------------------------------------------------------ chat (staff only; clients can never reach internal conversations)
const chat = Router();
chat.use(staffOnly, (req, _res, next) => (can(req.user!, 'chat.use') ? next() : next(forbidden())));
commsRouter.use('/chat', chat);

async function membership(threadId: number, userId: number) {
  const m = await prisma.chatMember.findUnique({ where: { threadId_userId: { threadId, userId } } });
  if (!m) throw forbidden('You are not a member of this conversation.');
  return m;
}
async function broadcast(threadId: number, event: string, payload: unknown) {
  const members = await prisma.chatMember.findMany({ where: { threadId }, select: { userId: true } });
  for (const m of members) emitToUser(m.userId, event, payload);
}

chat.get('/threads', route(async (req, res) => {
  const u = currentUser(req);
  const threads = await prisma.chatThread.findMany({
    where: { members: { some: { userId: u.id } } },
    include: { members: { include: { user: { select: { id: true, name: true } } } }, messages: { orderBy: { id: 'desc' }, take: 1, select: { id: true, body: true, createdAt: true, userId: true, deletedAt: true } }, project: { select: { name: true } }, department: { select: { name: true } }, client: { select: { name: true } } },
    orderBy: { updatedAt: 'desc' },
  });
  const out = await Promise.all(threads.map(async (t) => {
    const me = t.members.find((m) => m.userId === u.id)!;
    const unread = await prisma.chatMessage.count({ where: { threadId: t.id, id: { gt: me.lastReadId }, userId: { not: u.id }, deletedAt: null } });
    const title = t.kind === 'direct' ? t.members.find((m) => m.userId !== u.id)?.user.name ?? 'Direct message' : t.title || t.project?.name || t.department?.name || t.client?.name || 'Conversation';
    return { id: t.id, kind: t.kind, title, members: t.members.map((m) => m.user), last: t.messages[0] ?? null, unread };
  }));
  res.json({ data: out });
}));

chat.post('/threads', route(async (req, res) => {
  const u = currentUser(req);
  const b = z.object({ kind: z.enum(['direct', 'group', 'department', 'project', 'client']), title: z.string().max(160).default(''), memberIds: z.array(z.number().int().positive()).max(200).default([]), departmentId: z.number().int().positive().optional(), projectId: z.number().int().positive().optional(), clientId: z.number().int().positive().optional() }).parse(req.body);
  let memberIds = [...new Set([u.id, ...b.memberIds])];
  if (b.kind === 'direct') {
    if (memberIds.length !== 2) throw badRequest('A direct message has exactly two people.');
    const key = [...memberIds].sort((a, x) => a - x).join(':');
    const existing = await prisma.chatThread.findUnique({ where: { directKey: key } });
    if (existing) return res.json({ data: existing });
    const t = await prisma.chatThread.create({ data: { kind: 'direct', title: '', directKey: key, createdById: u.id, members: { create: memberIds.map((userId) => ({ userId })) } } });
    return res.status(201).json({ data: t });
  }
  if (b.kind === 'department' && b.departmentId) memberIds = [...new Set([...memberIds, ...(await prisma.employee.findMany({ where: { departmentId: b.departmentId, userId: { not: null } }, select: { userId: true } })).map((e) => e.userId!)])];
  if (b.kind === 'project' && b.projectId) memberIds = [...new Set([...memberIds, ...(await prisma.projectMember.findMany({ where: { projectId: b.projectId } })).map((m) => m.userId)])];
  // Client channels are internal discussions about a client: staff only.
  const staff = await prisma.user.findMany({ where: { id: { in: memberIds }, kind: { not: 'CLIENT' }, active: true }, select: { id: true } });
  const t = await prisma.chatThread.create({ data: { kind: b.kind, title: b.title, departmentId: b.departmentId, projectId: b.projectId, clientId: b.clientId, createdById: u.id, members: { create: staff.map((s) => ({ userId: s.id, role: s.id === u.id ? 'owner' : 'member' })) } } });
  res.status(201).json({ data: t });
}));

chat.get('/threads/:id/messages', route(async (req, res) => {
  const u = currentUser(req);
  const threadId = intParam(req.params.id);
  await membership(threadId, u.id);
  const before = req.query.before ? intParam(req.query.before, 'before') : undefined;
  const rows = await prisma.chatMessage.findMany({ where: { threadId, id: before ? { lt: before } : undefined }, include: { user: { select: { id: true, name: true } }, reactions: true }, orderBy: { id: 'desc' }, take: 50 });
  res.json({ data: rows.reverse().map((m) => (m.deletedAt ? { ...m, body: '' } : m)) });
}));

chat.post('/threads/:id/messages', route(async (req, res) => {
  const u = currentUser(req);
  const threadId = intParam(req.params.id);
  await membership(threadId, u.id);
  const b = z.object({ body: z.string().trim().min(1).max(8000), replyToId: z.number().int().positive().optional(), taskId: z.number().int().positive().optional(), mentions: z.array(z.number().int().positive()).max(20).default([]), fileIds: z.array(z.number().int().positive()).max(10).default([]), requestKey: z.string().regex(/^[a-zA-Z0-9-]{16,64}$/).default(() => newKey()) }).parse(req.body);
  const existing = await prisma.chatMessage.findUnique({ where: { requestKey: b.requestKey } });
  if (existing) return res.json({ data: existing });
  const m = await prisma.chatMessage.create({ data: { threadId, userId: u.id, body: b.body, replyToId: b.replyToId, taskId: b.taskId, mentions: b.mentions, fileIds: b.fileIds, requestKey: b.requestKey }, include: { user: { select: { id: true, name: true } }, reactions: true } });
  await prisma.chatThread.update({ where: { id: threadId }, data: { updatedAt: new Date() } });
  await prisma.chatMember.update({ where: { threadId_userId: { threadId, userId: u.id } }, data: { lastReadId: m.id } });
  await broadcast(threadId, 'chat:message', m);
  if (b.mentions.length) await notify({ userIds: b.mentions.filter((x) => x !== u.id), type: 'mention', title: `${u.name} mentioned you`, body: b.body.slice(0, 200), entityType: 'chat_thread', entityId: threadId, link: `/chat/${threadId}` });
  res.status(201).json({ data: m });
}));

chat.patch('/messages/:id', route(async (req, res) => {
  const u = currentUser(req);
  const m = await prisma.chatMessage.findUnique({ where: { id: intParam(req.params.id) } });
  if (!m || m.userId !== u.id || m.deletedAt) throw notFound();
  const { body, delete: del } = z.object({ body: z.string().trim().min(1).max(8000).optional(), delete: z.boolean().optional() }).parse(req.body);
  const updated = await prisma.chatMessage.update({ where: { id: m.id }, data: del ? { deletedAt: new Date(), body: '' } : { body, editedAt: new Date() } });
  await broadcast(m.threadId, 'chat:update', updated);
  res.json({ data: updated });
}));

chat.post('/messages/:id/reactions', route(async (req, res) => {
  const u = currentUser(req);
  const { emoji } = z.object({ emoji: z.string().min(1).max(20) }).parse(req.body);
  const m = await prisma.chatMessage.findUnique({ where: { id: intParam(req.params.id) } });
  if (!m) throw notFound();
  await membership(m.threadId, u.id);
  const key = { messageId_userId_emoji: { messageId: m.id, userId: u.id, emoji } };
  const had = await prisma.chatReaction.findUnique({ where: key });
  if (had) await prisma.chatReaction.delete({ where: key }); else await prisma.chatReaction.create({ data: { messageId: m.id, userId: u.id, emoji } });
  await broadcast(m.threadId, 'chat:reaction', { messageId: m.id, userId: u.id, emoji, on: !had });
  res.json({ ok: true });
}));

chat.post('/threads/:id/read', route(async (req, res) => {
  const u = currentUser(req);
  const threadId = intParam(req.params.id);
  await membership(threadId, u.id);
  const last = await prisma.chatMessage.findFirst({ where: { threadId }, orderBy: { id: 'desc' }, select: { id: true } });
  await prisma.chatMember.update({ where: { threadId_userId: { threadId, userId: u.id } }, data: { lastReadId: last?.id ?? 0 } });
  res.json({ ok: true });
}));

chat.get('/search', route(async (req, res) => {
  const u = currentUser(req);
  const q = z.string().trim().min(2).max(80).parse(req.query.q);
  const rows = await prisma.chatMessage.findMany({ where: { deletedAt: null, body: { contains: q }, thread: { members: { some: { userId: u.id } } } }, include: { user: { select: { name: true } } }, orderBy: { id: 'desc' }, take: 50 });
  res.json({ data: rows });
}));
