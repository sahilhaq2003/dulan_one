import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planServiceCycle, cycleWeeks, cycleEnd, cycleReady, adBudgetTotals, CYCLE_TASK_KEYS } from '../src/index.js';

test('service cycle: monthly cycle plans five weeks with every kind', () => {
  assert.equal(cycleEnd('2026-12-01', 'monthly'), '2027-01-01');
  assert.equal(cycleWeeks('2026-12-01', 'monthly'), 5);
  assert.equal(cycleWeeks('2026-12-01', 'one-time', 3), 3);
  assert.equal(cycleWeeks('2026-12-01', 'yearly'), 26);
  const plan = planServiceCycle({ start: '2026-12-01', billingCycle: 'monthly', kinds: CYCLE_TASK_KEYS, packageName: 'Growth', instalments: [{ label: 'Advance', dueDate: '2026-12-02' }] });
  assert.equal(plan.filter((p) => p.isMilestone).length, 5);
  assert.equal(plan.filter((p) => p.kind === 'research').length, 5);
  assert.equal(plan.filter((p) => p.kind === 'reporting').length, 2);
  const approval = plan.find((p) => p.kind === 'approval')!;
  assert.equal(approval.requiresApproval, true);
  const pay = plan.find((p) => p.kind === 'payment')!;
  assert.equal(pay.startDate, '2026-12-01');
  const renewal = plan.find((p) => p.kind === 'renewal')!;
  assert.equal(renewal.startDate, '2026-12-25');
  assert.equal(renewal.dueDate, '2026-12-31');
  for (const p of plan) assert.ok(p.dueDate >= p.startDate, p.title);
});

test('service cycle: only chosen kinds; no renewal for one-time', () => {
  const plan = planServiceCycle({ start: '2026-12-07', billingCycle: 'one-time', kinds: ['creation', 'renewal'], weeks: 2 });
  assert.deepEqual(plan.map((p) => p.kind), ['creation', 'creation']);
});

test('service cycle: readiness and ad budget', () => {
  assert.equal(cycleReady({ requiresAgreement: true, agreementAcceptedAt: null, requiresPayment: false, paymentConfirmedAt: null }), false);
  assert.equal(cycleReady({ requiresAgreement: true, agreementAcceptedAt: new Date(), requiresPayment: true, paymentConfirmedAt: new Date() }), true);
  assert.deepEqual(adBudgetTotals([{ kind: 'topup', amount: 50000 }, { kind: 'spend', amount: 12000, charged: 13500 }, { kind: 'refund', amount: 1000 }]), { funded: 49000, spent: 12000, charged: 13500, balance: 37000 });
});
