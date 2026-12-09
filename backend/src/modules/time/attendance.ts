import { localDate } from '@dulan/domain';
import { audit, notify, usersWithPermission } from '../../lib/services.js';
import { prisma } from '../../lib/core.js';

export const ATTENDANCE_IDLE_MINUTES = 20;
const IDLE_MS = ATTENDANCE_IDLE_MINUTES * 60_000;
const TZ = 'Asia/Colombo';

/**
 * Close attendance records whose users have not interacted with DP ONE.
 * A running break pauses the idle timer; ending the break resets lastActivityAt.
 */
export async function attendanceIdleSweep(now = new Date()): Promise<number> {
  const staleBefore = new Date(now.getTime() - IDLE_MS);
  const candidates = await prisma.attendanceRecord.findMany({
    where: {
      clockOutAt: null,
      breaks: { none: { endedAt: null } },
      OR: [
        { lastActivityAt: { lte: staleBefore } },
        { lastActivityAt: null, clockInAt: { lte: staleBefore } },
      ],
    },
    include: { user: { select: { id: true, name: true } } },
  });
  if (!candidates.length) return 0;

  const adminIds = await usersWithPermission('admin.users');
  let closed = 0;
  for (const candidate of candidates) {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM attendance_records WHERE id = ${candidate.id} FOR UPDATE`;
      const row = await tx.attendanceRecord.findUnique({ where: { id: candidate.id }, include: { breaks: true } });
      if (!row || row.clockOutAt) return null;
      const lastActivity = row.lastActivityAt ?? row.clockInAt;
      if (lastActivity.getTime() > staleBefore.getTime()) return null;
      if (row.breaks.some((b) => !b.endedAt)) return null;
      const clockOutAt = new Date(Math.min(now.getTime(), lastActivity.getTime() + IDLE_MS));
      const breakMinutes = Math.round(row.breaks.reduce((total, b) => total + Math.max(0, (b.endedAt ?? clockOutAt).getTime() - b.startedAt.getTime()), 0) / 60_000);
      await tx.attendanceRecord.update({
        where: { id: row.id },
        data: { clockOutAt, breakMinutes, autoClockedOut: true, note: `Automatically clocked out after ${ATTENDANCE_IDLE_MINUTES} minutes without activity.` },
      });
      await audit(tx, row.userId, 'attendance.auto_clock_out', 'attendance', row.id, { lastActivityAt: lastActivity, clockOutAt, idleMinutes: ATTENDANCE_IDLE_MINUTES }, undefined);
      return { id: row.id, userId: row.userId, lastActivity, clockOutAt };
    });
    if (!result) continue;
    closed++;
    const time = result.clockOutAt.toLocaleString('en-LK', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' });
    await notify({
      userIds: [result.userId], type: 'attendance.auto_clock_out', title: 'You were automatically clocked out',
      body: `DP ONE detected no activity for ${ATTENDANCE_IDLE_MINUTES} minutes and clocked you out at ${time}. Clock in again when you resume work.`,
      entityType: 'attendance', entityId: result.id, link: '/time/attendance', dedupeKey: `attendance-idle-user-${result.id}`,
    });
    await notify({
      userIds: adminIds.filter((id) => id !== result.userId), type: 'attendance.auto_clock_out', title: `${candidate.user.name} was automatically clocked out`,
      body: `No DP ONE activity was detected for ${ATTENDANCE_IDLE_MINUTES} minutes. Automatic clock-out: ${time}.`,
      entityType: 'attendance', entityId: result.id, link: '/time/attendance', dedupeKey: `attendance-idle-admin-${result.id}`,
    });
  }
  return closed;
}

export function attendanceWorkDate(at: Date): string {
  return localDate(at, TZ);
}
