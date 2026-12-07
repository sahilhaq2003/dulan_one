/**
 * The only code path that writes journals. Every financial workflow (invoices,
 * receipts, expenses, payroll, team payments, cheques, manual journals) posts
 * through `postJournal`, which validates double entry, the closed period and
 * the idempotency key inside the caller's transaction.
 */
import { validateJournal, PostingLine, AccountRef, AccountType, reversalLines, AccountMap, DEFAULT_ACCOUNTS } from '@dulan/domain';
import { Tx, conflict, toDec, dateOnly, ymd, dec } from '../../lib/core.js';
import { audit, nextNumber, getSetting } from '../../lib/services.js';
import { requestKey as newKey } from '../../lib/security.js';

export interface PostInput {
  date: string;
  description: string;
  reference?: string;
  kind: string;
  lines: PostingLine[];
  userId: number;
  requestKey?: string;
  clientId?: number | null;
  employeeId?: number | null;
  supplierId?: number | null;
  sourceType?: string;
  sourceId?: number;
  currency?: string;
  originalAmount?: number; // minor
  fxRate?: string;
  reversalOfId?: number;
}

/** Serialises financial postings (equivalent of the legacy financeLock()). */
export async function financeLock(tx: Tx): Promise<string | null> {
  await tx.$executeRaw`INSERT IGNORE INTO settings (\`key\`, value, isSecret, updatedAt) VALUES ('finance.closedThrough', '', false, NOW(3))`;
  const rows = await tx.$queryRaw<{ value: string }[]>`SELECT value FROM settings WHERE \`key\` = 'finance.closedThrough' FOR UPDATE`;
  return rows[0]?.value || null;
}

export async function accountMap(tx: Tx): Promise<{ refs: Map<string, AccountRef>; ids: Map<string, number> }> {
  const rows = await tx.account.findMany();
  return {
    refs: new Map(rows.map((a) => [a.code, { code: a.code, type: a.type as AccountType, isBank: a.isBank, active: a.active }])),
    ids: new Map(rows.map((a) => [a.code, a.id])),
  };
}

/** Configured account codes (Administration → System settings → finance.accounts.*). */
export async function configuredAccounts(): Promise<AccountMap> {
  const out = { ...DEFAULT_ACCOUNTS } as AccountMap;
  for (const k of Object.keys(out) as (keyof AccountMap)[]) out[k] = await getSetting(`finance.accounts.${k}`, out[k]);
  return out;
}

export async function postJournal(tx: Tx, p: PostInput) {
  const closedThrough = await financeLock(tx);
  const key = p.requestKey ?? newKey();
  if (!/^[a-zA-Z0-9-]{16,64}$/.test(key)) throw conflict('Invalid transaction token.');
  if (await tx.journal.findUnique({ where: { requestKey: key } })) throw conflict('This transaction was already submitted. Refresh to see it.');
  const { refs, ids } = await accountMap(tx);
  const { total } = validateJournal(p.lines, refs, { entryDate: p.date, closedThrough, description: p.description });
  const number = await nextNumber(tx, 'journal', 'DP-JV', Number(p.date.slice(0, 4)));
  const j = await tx.journal.create({
    data: {
      number, entryDate: dateOnly(p.date), description: p.description, reference: (p.reference ?? '').slice(0, 190), kind: p.kind, clientId: p.clientId ?? null, employeeId: p.employeeId ?? null,
      supplierId: p.supplierId ?? null, sourceType: p.sourceType, sourceId: p.sourceId, currency: p.currency ?? 'LKR', originalAmount: toDec(p.originalAmount ?? total), fxRate: p.fxRate ?? '1',
      createdById: p.userId, reversalOfId: p.reversalOfId ?? null, requestKey: key,
      lines: { create: p.lines.map((l) => ({ accountId: ids.get(l.account)!, debit: toDec(l.debit), credit: toDec(l.credit), projectId: l.projectId ?? null, clientId: l.clientId ?? null, memo: l.memo })) },
    },
  });
  await audit(tx, p.userId, 'journal.posted', 'journal', j.id, { number, date: p.date, kind: p.kind, amount: toDec(total) });
  return j;
}

/** Reversal journal dated `date` (default: original date if open, otherwise today). */
export async function reverseJournal(tx: Tx, journalId: number, userId: number, reason: string, date?: string) {
  const j = await tx.journal.findUniqueOrThrow({ where: { id: journalId }, include: { lines: { include: { account: true } }, reversedBy: true } });
  if (j.reversedBy) throw conflict('This transaction has already been reversed.');
  if (j.reversalOfId) throw conflict('A reversal cannot itself be reversed; post a new transaction instead.');
  const closed = await financeLock(tx);
  const original = ymd(j.entryDate)!;
  const when = date ?? (closed && original <= closed ? new Date().toISOString().slice(0, 10) : original);
  const lines = reversalLines(j.lines.map((l) => ({ account: l.account.code, debit: dec(l.debit), credit: dec(l.credit), projectId: l.projectId, clientId: l.clientId })));
  return postJournal(tx, { date: when, description: `Reversal of ${j.number ?? j.id}: ${reason}`, reference: j.reference, kind: 'reversal', lines, userId, clientId: j.clientId, employeeId: j.employeeId, supplierId: j.supplierId, reversalOfId: j.id, sourceType: j.sourceType ?? undefined, sourceId: j.sourceId ?? undefined });
}
