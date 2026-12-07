/**
 * End-to-end API tests against an ISOLATED MySQL test database.
 *   TEST_DATABASE_URL=mysql://.../dulan_one_v2_test npm test
 * The database is reset at the start. Never point this at a real database.
 * Without TEST_DATABASE_URL the suite is skipped (and reported as skipped).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';

const TEST_DB = process.env.TEST_DATABASE_URL;
const run = TEST_DB && !/dulanpro_dp1|prod/i.test(TEST_DB) ? describe : describe.skip;

run('Dulan One API (integration)', () => {
  let request: typeof import('supertest').default;
  let app: import('express').Express;
  let prisma: typeof import('../../lib/core.js').prisma;
  const tokens: Record<string, string> = {};
  const ids: Record<string, number> = {};
  const key = () => crypto.randomBytes(16).toString('hex');
  const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB;
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET ??= crypto.randomBytes(48).toString('base64url');
    process.env.DATA_ENCRYPTION_KEY ??= crypto.randomBytes(32).toString('base64');
    process.env.STORAGE_DIR = './storage-test';
    process.env.JOBS_IN_PROCESS = 'false';
    execSync('npx prisma migrate reset --force --skip-seed', { env: { ...process.env, DATABASE_URL: TEST_DB }, stdio: 'ignore' });
    request = (await import('supertest')).default;
    ({ prisma } = await import('../../lib/core.js'));
    const { seed } = await import('../../seed/seed.js');
    await seed();
    const { hashPassword } = await import('../../modules/auth/router.js');
    const { roleId } = await import('@dulan/domain');
    const pw = await hashPassword('Test-Password-123');
    const mk = async (name: string, role: string, extra: Record<string, unknown> = {}) => (await prisma.user.create({ data: { name, email: `${name}@test.local`, passwordHash: pw, roleId: roleId(role), ...extra } })).id;
    ids.admin = await mk('admin', 'super_admin');
    ids.mm = await mk('mm', 'marketing_manager');
    ids.sales1 = await mk('sales1', 'sales_executive');
    ids.sales2 = await mk('sales2', 'sales_executive');
    ids.designer = await mk('designer', 'graphic_designer', { managerId: ids.mm });
    ids.finance = await mk('finance', 'finance_officer');
    await prisma.account.createMany({ data: [{ code: '1010', name: 'Bank', type: 'ASSET', isBank: true }, { code: '1100', name: 'Receivable', type: 'ASSET' }, { code: '2000', name: 'Payable', type: 'LIABILITY' }, { code: '2200', name: 'Output VAT', type: 'LIABILITY' }, { code: '4000', name: 'Revenue', type: 'INCOME' }, { code: '5200', name: 'Software', type: 'EXPENSE' }] });
    const client = await prisma.client.create({ data: { referenceNo: 'DP-CL-T-1', name: 'Client One', status: 'Active', accountManagerId: ids.mm } });
    const other = await prisma.client.create({ data: { referenceNo: 'DP-CL-T-2', name: 'Client Two', status: 'Active' } });
    ids.client = client.id; ids.otherClient = other.id;
    ids.portal = await mk('portal', 'client', { kind: 'CLIENT', clientId: client.id });
    app = (await import('../../app.js')).createApp();
    for (const who of ['admin', 'mm', 'sales1', 'sales2', 'designer', 'finance', 'portal']) {
      const r = await request(app).post('/api/auth/login').send({ email: `${who}@test.local`, password: 'Test-Password-123' });
      expect(r.status).toBe(200);
      tokens[who] = r.body.accessToken;
    }
  }, 120_000);

  afterAll(async () => { await prisma?.$disconnect(); });

  it('rejects bad credentials and unauthenticated calls', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: 'admin@test.local', password: 'wrong' })).status).toBe(401);
    expect((await request(app).get('/api/r/clients')).status).toBe(401);
    expect((await request(app).get('/api/r/clients').set('Authorization', 'Bearer forged.token.value')).status).toBe(401);
  });

  it('refresh tokens rotate and reuse revokes the session family', async () => {
    const login = await request(app).post('/api/auth/login').send({ email: 'mm@test.local', password: 'Test-Password-123' });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const first = await request(app).post('/api/auth/refresh').set('Cookie', cookie).set('X-Requested-With', 'dulan-one');
    expect(first.status).toBe(200);
    await new Promise((r) => setTimeout(r, 16_000)); // outside the multi-tab grace window
    const reuse = await request(app).post('/api/auth/refresh').set('Cookie', cookie).set('X-Requested-With', 'dulan-one');
    expect(reuse.status).toBe(401);
    const rotated = first.headers['set-cookie'][0].split(';')[0];
    expect((await request(app).post('/api/auth/refresh').set('Cookie', rotated).set('X-Requested-With', 'dulan-one')).status).toBe(401);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', rotated)).status).toBe(401); // missing CSRF header
  }, 40_000);

  it('enforces permissions on the server, not only in the UI', async () => {
    expect((await request(app).get('/api/finance/reports/trial-balance').set(as('designer'))).status).toBe(403);
    expect((await request(app).post('/api/finance/journals').set(as('sales1')).send({})).status).toBe(403);
    expect((await request(app).get('/api/admin/audit').set(as('mm'))).status).toBe(403);
    expect((await request(app).get('/api/r/employee-private').set(as('sales1'))).status).toBe(403);
  });

  it('applies record-level scope: sales executives see only their own leads', async () => {
    const a = await request(app).post('/api/r/leads').set(as('sales1')).send({ name: 'Lead of sales1', stageId: 1 });
    expect(a.status).toBe(201);
    const b = await request(app).post('/api/r/leads').set(as('sales2')).send({ name: 'Lead of sales2', stageId: 1 });
    const list = await request(app).get('/api/r/leads').set(as('sales1'));
    expect(list.body.data.map((l: { id: number }) => l.id)).toEqual([a.body.data.id]);
    expect((await request(app).get(`/api/r/leads/${b.body.data.id}`).set(as('sales1'))).status).toBe(404);
    expect((await request(app).patch(`/api/r/leads/${b.body.data.id}`).set(as('sales1')).send({ notes: 'x' })).status).toBe(404);
  });

  it('isolates client portal users from other clients and internal data', async () => {
    const mine = await request(app).get('/api/r/clients').set(as('portal'));
    expect(mine.body.data.map((c: { id: number }) => c.id)).toEqual([ids.client]);
    expect((await request(app).get(`/api/r/clients/${ids.otherClient}`).set(as('portal'))).status).toBe(404);
    expect((await request(app).get('/api/chat/threads').set(as('portal'))).status).toBe(403);
    expect((await request(app).get('/api/projects/1/overview').set(as('portal'))).status).toBe(403);
    expect((await request(app).get('/api/portal/overview').set(as('portal'))).status).toBe(200);
    expect((await request(app).get('/api/portal/overview').set(as('mm'))).status).toBe(403);
  });

  it('treats SQL-like input as data', async () => {
    const r = await request(app).get('/api/r/clients').query({ q: "x' OR 1=1; DROP TABLE clients; --" }).set(as('admin'));
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(0);
    expect(await prisma.client.count()).toBeGreaterThan(0);
  });

  it('rejects disguised uploads', async () => {
    const r = await request(app).post('/api/files').set(as('admin')).field('entityType', 'client').field('entityId', String(ids.client)).attach('files', Buffer.from('MZ\x90\x00 executable'), 'invoice.pdf');
    expect(r.status).toBe(400);
  });

  it('invoices balance, receipts cannot overpay or duplicate', async () => {
    const inv = await request(app).post('/api/finance/invoices').set(as('finance')).send({ clientId: ids.client, issueDate: '2026-12-01', dueDate: '2026-12-10', description: 'Cycle 1', items: [{ description: 'Social media', quantity: '1', unitPrice: '50000' }], requestKey: key() });
    expect(inv.status).toBe(201);
    expect(inv.body.data.total).toBe('50000');
    const k = key();
    const r1 = await request(app).post(`/api/finance/invoices/${inv.body.data.id}/receipts`).set(as('finance')).send({ amount: '20000', date: '2026-12-02', bankAccount: '1010', reference: 'TRX-1', requestKey: k });
    expect(r1.status).toBe(201);
    expect((await request(app).post(`/api/finance/invoices/${inv.body.data.id}/receipts`).set(as('finance')).send({ amount: '20000', date: '2026-12-02', bankAccount: '1010', reference: 'TRX-1', requestKey: k })).status).toBe(409);
    expect((await request(app).post(`/api/finance/invoices/${inv.body.data.id}/receipts`).set(as('finance')).send({ amount: '30000.01', date: '2026-12-03', bankAccount: '1010', requestKey: key() })).status).toBe(422);
    const tb = await request(app).get('/api/finance/reports/trial-balance').set(as('finance'));
    expect(tb.body.totals.debit).toBe(tb.body.totals.credit);
    const detail = await request(app).get(`/api/finance/invoices/${inv.body.data.id}`).set(as('finance'));
    expect(detail.body.data.balance).toBe('30000.00');
    expect(detail.body.data.status).toBe('PARTIAL');
  });

  it('timers run on server time, block a second timer and lock submitted time', async () => {
    expect((await request(app).post('/api/time/timer/start').set(as('designer')).send({ description: 'Design' })).status).toBe(201);
    expect((await request(app).post('/api/time/timer/start').set(as('designer')).send({})).status).toBe(409);
    expect((await request(app).post('/api/time/timer/pause').set(as('designer'))).status).toBe(200);
    expect((await request(app).post('/api/time/timer/pause').set(as('designer'))).status).toBe(422);
    await request(app).post('/api/time/timer/stop').set(as('designer'));
    const start = new Date(Date.now() - 3 * 3600_000), end = new Date(Date.now() - 3600_000);
    const m = await request(app).post('/api/time/entries').set(as('designer')).send({ startedAt: start.toISOString(), endedAt: end.toISOString(), description: 'Manual' });
    expect(m.status).toBe(201);
    expect((await request(app).post('/api/time/entries').set(as('designer')).send({ startedAt: new Date(start.getTime() + 600_000).toISOString(), endedAt: end.toISOString() })).status).toBe(409);
    const ts = await request(app).get('/api/time/timesheets/current').set(as('designer'));
    expect((await request(app).post(`/api/time/timesheets/${ts.body.data.id}/submit`).set(as('designer'))).status).toBe(200);
    expect((await request(app).patch(`/api/time/entries/${m.body.data.id}`).set(as('designer')).send({ description: 'edited' })).status).toBe(409);
    const inbox = await request(app).get('/api/approvals').set(as('mm'));
    expect(inbox.body.data.some((r: { type: string }) => r.type === 'timesheet')).toBe(true);
  });

  it('content cannot be scheduled before approval and edits after approval revoke it', async () => {
    const c = await request(app).post('/api/social/content').set(as('mm')).send({ title: 'Post 1', clientId: ids.otherClient, contentTypeId: 1, platforms: ['facebook'], caption: 'Hello', assignees: [{ userId: ids.designer, role: 'designer' }] });
    expect(c.status).toBe(201);
    const id = c.body.data.id;
    expect((await request(app).post(`/api/social/content/${id}/schedule`).set(as('mm')).send({ scheduledAt: new Date(Date.now() + 86400_000).toISOString() })).status).toBe(422);
    for (const to of ['concept', 'copywriting', 'production', 'internal_review']) expect((await request(app).post(`/api/social/content/${id}/transition`).set(as('designer')).send({ to })).status).toBe(200);
    expect((await request(app).post(`/api/social/content/${id}/transition`).set(as('designer')).send({ to: 'client_approved' })).status).toBe(422);
    const appr = (await request(app).get('/api/approvals').set(as('mm'))).body.data.find((r: { entityId: number; type: string }) => r.type === 'social_post' && r.entityId === id);
    expect((await request(app).post(`/api/approvals/${appr.id}/decision`).set(as('mm')).send({ decision: 'APPROVED' })).status).toBe(200);
    // Client Two has no portal user, so approval is internal; record the client's decision explicitly.
    expect((await request(app).post(`/api/social/content/${id}/transition`).set(as('mm')).send({ to: 'client_review' })).status).toBe(200);
    expect((await request(app).post(`/api/social/content/${id}/client-decision`).set(as('mm')).send({ decision: 'APPROVED', comment: 'Approved by email', contactName: 'Client Two owner' })).status).toBe(200);
    const s = await request(app).post(`/api/social/content/${id}/schedule`).set(as('mm')).send({ scheduledAt: new Date(Date.now() + 86400_000).toISOString() });
    expect(s.status).toBe(200);
    expect(s.body.data[0].status).toBe('MANUAL_PENDING');
    expect((await request(app).patch(`/api/social/content/${id}`).set(as('mm')).send({ caption: 'Changed after approval' })).status).toBe(200);
    const after = await request(app).get(`/api/social/content/${id}`).set(as('mm'));
    expect(after.body.data.approvalValid).toBe(false);
    expect(after.body.data.statusKey).toBe('internal_revision');
    expect(after.body.data.publishJobs[0].status).toBe('CANCELLED');
  });

  it('dashboard figures come from the database', async () => {
    const d = await request(app).get('/api/dashboard/company').query({ from: '2026-12-01', to: '2026-12-31' }).set(as('admin'));
    expect(d.status).toBe(200);
    expect(d.body.data.finance.revenue).toBe('50000.00');
    expect(d.body.data.kpis.activeClients).toBe(2);
    const limited = await request(app).get('/api/dashboard/company').set(as('designer'));
    expect(limited.body.data.finance).toBeNull();
  });
});
