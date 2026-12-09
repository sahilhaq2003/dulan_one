/**
 * Sales training academy. Trainees work through a programme day by day
 * (Day N opens on the Nth day after they start, once earlier lessons are
 * complete), pass each quiz, submit the practical task and get signed off by
 * a manager. Quiz answers are scored on the server; correct answers are only
 * revealed after an attempt.
 */
import { Router } from 'express';
import { z } from 'zod';
import { modulesForTrack, moduleStates, parseQuiz, scoreQuiz, progressPct, trainingDueDate, dayOpensOn, TRAINING_TRACKS } from '@dulan/domain';
import { prisma, route, intParam, notFound, badRequest, forbidden, unprocessable, conflict, dateOnly, ymd } from '../../lib/core.js';
import { audit, notify } from '../../lib/services.js';
import { currentUser, can, assertCan, staffOnly, AuthUser } from '../../middleware/auth.js';
import { todayLocal } from '../campaigns/service.js';

export const trainingRouter = Router();
trainingRouter.use('/training', staffOnly);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

type FullEnrollment = NonNullable<Awaited<ReturnType<typeof loadEnrollment>>>;
async function loadEnrollment(id: number) {
  return prisma.trainingEnrollment.findUnique({ where: { id }, include: { program: { include: { modules: true } }, progress: true, user: { select: { id: true, name: true, email: true } } } });
}
function canSee(u: AuthUser, e: { userId: number }) {
  return e.userId === u.id || can(u, 'training.manage');
}

/** Lessons with their lock state; quiz answers are hidden until the trainee has attempted the quiz. */
function present(e: FullEnrollment, viewer: AuthUser) {
  const ordered = modulesForTrack(e.program.modules, e.track);
  const done = new Set(e.progress.filter((p) => p.completedAt).map((p) => p.moduleId));
  const states = moduleStates(ordered, done, ymd(e.startDate)!, todayLocal());
  const reviewer = viewer.id !== e.userId && can(viewer, 'training.manage');
  const modules = ordered.map((m) => {
    const p = e.progress.find((x) => x.moduleId === m.id);
    const quiz = parseQuiz(m.quiz);
    const reveal = reviewer || !!p?.attempts;
    return {
      id: m.id, day: m.day, position: m.position, title: m.title, track: m.track, minutes: m.minutes, state: states.get(m.id), opensOn: dayOpensOn(ymd(e.startDate)!, m.day),
      content: states.get(m.id) === 'locked_date' || states.get(m.id) === 'locked_order' ? null : m.content, script: states.get(m.id)?.startsWith('locked') ? null : m.script, videoUrl: m.videoUrl,
      practical: m.practical, quiz: states.get(m.id)?.startsWith('locked') ? [] : quiz.map((q) => ({ q: q.q, choices: q.choices, ...(reveal ? { correct: q.correct, explain: q.explain } : {}) })),
      progress: p ? { attempts: p.attempts, quizScore: p.quizScore, answers: p.answers, practicalResponse: p.practicalResponse, completedAt: p.completedAt } : null,
    };
  });
  const days = [...new Set(ordered.map((m) => m.day))].map((d) => ({ day: d, opensOn: dayOpensOn(ymd(e.startDate)!, d), total: modules.filter((m) => m.day === d).length, done: modules.filter((m) => m.day === d && m.state === 'done').length }));
  return {
    id: e.id, status: e.status, track: e.track, startDate: ymd(e.startDate), dueDate: ymd(e.dueDate), score: e.score, submittedAt: e.submittedAt, completedAt: e.completedAt, reviewNotes: e.reviewNotes, reviewedAt: e.reviewedAt,
    user: e.user, program: { id: e.program.id, title: e.program.title, description: e.program.description, durationDays: e.program.durationDays, passMark: e.program.passMark },
    progressPct: progressPct(modules.length, done.size), modules, days, canReview: reviewer && e.status === 'Awaiting review',
    canUnassign: can(viewer, 'training.manage') && (e.status !== 'Completed' || can(viewer, 'admin.delete')),
    overdue: !e.completedAt && ymd(e.dueDate)! < todayLocal(),
  };
}

trainingRouter.get('/training/my', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'training.view');
  const rows = await prisma.trainingEnrollment.findMany({ where: { userId: u.id }, include: { program: { include: { modules: true } }, progress: true, user: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: 'desc' } });
  res.json({ data: rows.map((e) => { const p = present(e, u); return { ...p, modules: undefined, nextLesson: p.modules.find((m) => m.state === 'open') ?? null }; }) });
}));

trainingRouter.get('/training/team', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'training.manage');
  const rows = await prisma.trainingEnrollment.findMany({ include: { program: { include: { modules: true } }, progress: true, user: { select: { id: true, name: true, email: true } } }, orderBy: [{ status: 'asc' }, { dueDate: 'asc' }] });
  const programs = await prisma.trainingProgram.findMany({ where: { status: { not: 'Retired' } }, select: { id: true, title: true, durationDays: true, passMark: true, audience: true, status: true, _count: { select: { modules: true } } }, orderBy: { id: 'asc' } });
  res.json({ data: rows.map((e) => ({ ...present(e, u), modules: undefined })), programs });
}));

trainingRouter.get('/training/enrollments/:id', route(async (req, res) => {
  const u = currentUser(req);
  const e = await loadEnrollment(intParam(req.params.id));
  if (!e || !canSee(u, e)) throw notFound();
  res.json({ data: present(e, u) });
}));

trainingRouter.post('/training/enrollments', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'training.manage');
  const b = z.object({ programId: z.number().int().positive(), userIds: z.array(z.number().int().positive()).min(1).max(50), track: z.enum(['inbound', 'outbound']), startDate: isoDate }).parse(req.body);
  const program = await prisma.trainingProgram.findUnique({ where: { id: b.programId } });
  if (!program || program.status !== 'Active') throw badRequest('Choose an active programme.');
  if (b.startDate < todayLocal()) throw badRequest('The start date cannot be in the past.');
  const users = await prisma.user.findMany({ where: { id: { in: b.userIds }, active: true, kind: 'STAFF' }, select: { id: true, name: true } });
  if (users.length !== new Set(b.userIds).size) throw badRequest('Choose active staff members.');
  const due = trainingDueDate(b.startDate, program.durationDays);
  const created: number[] = [];
  const skipped: string[] = [];
  for (const user of users) {
    const existing = await prisma.trainingEnrollment.findUnique({ where: { programId_userId: { programId: program.id, userId: user.id } } });
    if (existing) { skipped.push(user.name); continue; }
    const e = await prisma.trainingEnrollment.create({ data: { programId: program.id, userId: user.id, track: b.track, startDate: dateOnly(b.startDate), dueDate: dateOnly(due), assignedById: u.id } });
    created.push(e.id);
    await audit(prisma, u.id, 'training.assigned', 'training', e.id, { userId: user.id, programId: program.id, track: b.track, startDate: b.startDate }, req.ip);
    await notify({ userIds: [user.id], type: 'training.assigned', title: `Training assigned: ${program.title}`, body: `${program.durationDays} days, ${b.track} track. Day 1 opens ${b.startDate}; finish by ${due}.`, entityType: 'training', entityId: e.id, link: `/training/${e.id}` });
  }
  res.status(201).json({ data: { created: created.length, skipped } });
}));

trainingRouter.post('/training/enrollments/:id/modules/:moduleId', route(async (req, res) => {
  const u = currentUser(req);
  const e = await loadEnrollment(intParam(req.params.id));
  if (!e) throw notFound();
  if (e.userId !== u.id) throw forbidden('Only the trainee can complete their lessons.');
  if (e.status === 'Completed') throw conflict('This training is already completed.');
  const ordered = modulesForTrack(e.program.modules, e.track);
  const m = ordered.find((x) => x.id === intParam(req.params.moduleId, 'moduleId'));
  if (!m) throw notFound('Lesson not found.');
  const done = new Set(e.progress.filter((p) => p.completedAt).map((p) => p.moduleId));
  const state = moduleStates(ordered, done, ymd(e.startDate)!, todayLocal()).get(m.id);
  if (state === 'locked_date') throw unprocessable(`Day ${m.day} opens on ${dayOpensOn(ymd(e.startDate)!, m.day)}.`);
  if (state === 'locked_order') throw unprocessable('Finish the earlier lessons first.');
  const b = z.object({ answers: z.array(z.number().int().min(0).max(20).nullable()).max(50).optional(), practicalResponse: z.string().max(8000).optional(), acknowledged: z.boolean().optional() }).parse(req.body);
  const quiz = parseQuiz(m.quiz);
  const existing = e.progress.find((p) => p.moduleId === m.id);
  if (existing?.completedAt && !(m.practical && e.status === 'Changes requested')) throw conflict('This lesson is already complete.');
  let score: number | null = null;
  if (quiz.length) {
    if (!b.answers || b.answers.length !== quiz.length || b.answers.some((a) => a == null)) throw badRequest('Answer every question.');
    score = scoreQuiz(quiz, b.answers);
  } else if (!m.practical && !b.acknowledged) throw badRequest('Confirm you have read the lesson.');
  if (m.practical && (b.practicalResponse ?? '').trim().length < 30) throw badRequest('Write your practical task answer (at least a few sentences).');
  const passed = score === null || score >= e.program.passMark;
  const completedAt = passed ? new Date() : null;
  await prisma.trainingProgress.upsert({
    where: { enrollmentId_moduleId: { enrollmentId: e.id, moduleId: m.id } },
    create: { enrollmentId: e.id, moduleId: m.id, attempts: 1, quizScore: score, answers: b.answers ?? undefined, practicalResponse: b.practicalResponse, completedAt },
    update: { attempts: { increment: 1 }, quizScore: score, answers: b.answers ?? undefined, practicalResponse: b.practicalResponse ?? undefined, completedAt },
  });
  // Recompute enrolment status and average quiz score.
  const progress = await prisma.trainingProgress.findMany({ where: { enrollmentId: e.id } });
  const allDone = ordered.every((x) => progress.some((p) => p.moduleId === x.id && p.completedAt));
  const scores = progress.filter((p) => p.quizScore != null && p.completedAt).map((p) => p.quizScore!);
  const avg = scores.length ? Math.round(scores.reduce((a, s) => a + s, 0) / scores.length) : null;
  const needsReview = ordered.some((x) => x.practical);
  const status = allDone ? (needsReview ? 'Awaiting review' : 'Completed') : 'In progress';
  await prisma.trainingEnrollment.update({ where: { id: e.id }, data: { status, score: avg, submittedAt: allDone ? new Date() : null, completedAt: status === 'Completed' ? new Date() : null } });
  if (status === 'Awaiting review' && e.status !== 'Awaiting review') {
    const reviewers = e.assignedById ? [e.assignedById] : (await prisma.user.findMany({ where: { active: true, role: { permissions: { some: { permission: { in: ['training.manage', '*'] } } } } }, select: { id: true } })).map((x) => x.id);
    await notify({ userIds: reviewers, type: 'training.review', title: `Training ready for sign-off: ${e.user.name}`, body: `${e.program.title} — average quiz score ${avg ?? '—'}%.`, entityType: 'training', entityId: e.id, link: `/training/${e.id}` });
  }
  res.json({ data: { passed, score, passMark: e.program.passMark, correct: quiz.map((q) => q.correct), explain: quiz.map((q) => q.explain ?? null), status } });
}));

trainingRouter.post('/training/enrollments/:id/review', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'training.manage');
  const e = await loadEnrollment(intParam(req.params.id));
  if (!e) throw notFound();
  if (e.userId === u.id) throw forbidden('You cannot sign off your own training.');
  if (e.status !== 'Awaiting review') throw unprocessable('This training is not waiting for sign-off.');
  const b = z.object({ decision: z.enum(['approve', 'changes']), notes: z.string().max(4000).optional() }).parse(req.body);
  if (b.decision === 'changes' && (b.notes ?? '').trim().length < 3) throw badRequest('Tell the trainee what to improve.');
  await prisma.$transaction(async (tx) => {
    if (b.decision === 'changes') {
      const practicalIds = e.program.modules.filter((m) => m.practical).map((m) => m.id);
      await tx.trainingProgress.updateMany({ where: { enrollmentId: e.id, moduleId: { in: practicalIds } }, data: { completedAt: null } });
    }
    await tx.trainingEnrollment.update({ where: { id: e.id }, data: { status: b.decision === 'approve' ? 'Completed' : 'Changes requested', completedAt: b.decision === 'approve' ? new Date() : null, reviewedById: u.id, reviewedAt: new Date(), reviewNotes: b.notes ?? null } });
    await audit(tx, u.id, `training.review_${b.decision}`, 'training', e.id, { notes: b.notes }, req.ip);
  });
  await notify({ userIds: [e.userId], type: 'training.review', title: b.decision === 'approve' ? `Training completed: ${e.program.title}` : `Training: changes requested`, body: b.notes ?? 'Signed off by your manager.', entityType: 'training', entityId: e.id, link: `/training/${e.id}` });
  res.json({ ok: true });
}));

trainingRouter.delete('/training/enrollments/:id', route(async (req, res) => {
  const u = currentUser(req);
  assertCan(u, 'training.manage');
  const e = await prisma.trainingEnrollment.findUnique({ where: { id: intParam(req.params.id) } });
  if (!e) throw notFound();
  if (e.status === 'Completed' && !can(u, 'admin.delete')) throw unprocessable('Completed training is kept as a record (an administrator can delete it).');
  await prisma.$transaction(async (tx) => {
    // Progress is cascade-deleted with the enrolment. Remove its notifications
    // too, so the trainee is not left with a link to a deleted assignment.
    await tx.notification.deleteMany({ where: { entityType: 'training', entityId: e.id } });
    await tx.trainingEnrollment.delete({ where: { id: e.id } });
    await audit(tx, u.id, 'training.unassigned', 'training', e.id, { userId: e.userId, programId: e.programId }, req.ip);
  });
  res.status(204).end();
}));

export const TRACKS = TRAINING_TRACKS;
