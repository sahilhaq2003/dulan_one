/** HTTP + Socket.IO server entry point. */
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { env, origins } from './config/env.js';
import { createApp } from './app.js';
import { prisma, logger } from './lib/core.js';
import { setRealtimeEmitter } from './lib/services.js';
import { loadPrincipal, AccessClaims } from './middleware/auth.js';
import { startWorker } from './jobs/worker.js';

const app = createApp();
const server = http.createServer(app);

// Real-time: users join a private room "u:<id>" after JWT verification.
// Clients (portal users) receive notifications only; chat events are staff-only by construction.
const io = new Server(server, { path: '/api/realtime', cors: { origin: origins, credentials: true }, serveClient: false });
io.use(async (socket, next) => {
  try {
    const token = String(socket.handshake.auth?.token ?? '');
    const claims = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: 'dulan-one' }) as AccessClaims;
    const user = await loadPrincipal(Number(claims.sub), claims.sv);
    if (!user) return next(new Error('unauthorized'));
    socket.data.userId = user.id;
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});
io.on('connection', (socket) => {
  socket.join(`u:${socket.data.userId}`);
  socket.on('chat:typing', async ({ threadId }: { threadId: number }) => {
    const member = await prisma.chatMember.findUnique({ where: { threadId_userId: { threadId: Number(threadId), userId: socket.data.userId } } }).catch(() => null);
    if (!member) return;
    const members = await prisma.chatMember.findMany({ where: { threadId: Number(threadId) }, select: { userId: true } });
    for (const m of members) if (m.userId !== socket.data.userId) io.to(`u:${m.userId}`).emit('chat:typing', { threadId, userId: socket.data.userId });
  });
});
setRealtimeEmitter((userId, event, payload) => io.to(`u:${userId}`).emit(event, payload));

const stopWorker = env.JOBS_IN_PROCESS ? startWorker() : () => undefined;

server.listen(env.PORT, () => logger.info({ port: env.PORT }, 'Dulan One API listening'));

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down');
  stopWorker();
  io.close();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
