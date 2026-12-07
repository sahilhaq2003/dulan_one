/**
 * Migration validation: reconciles the target database against the legacy
 * dump using figures derived independently from the legacy rows (not from the
 * transform output), so a transform bug cannot validate itself.
 * The report contains counts and totals only — no personal data.
 */
import { toMinor } from '@dulan/domain';
import type { ForeignKey } from '../../../scripts/prisma-to-sql.js';
import { LegacyDump, rowsOf } from './dump-parser.js';
import type { Writer } from './writers.js';

export interface Check { name: string; expected: string | number; actual: string | number; ok: boolean; note?: string }
export interface ValidationReport { checks: Check[]; ok: boolean; failed: number }

const n = (v: unknown) => Number(v ?? 0);
const dec = (v: unknown) => toMinor(String(v ?? '0'), { allowNegative: true });

export async function validateMigration(dump: LegacyDump, w: Writer, fks: ForeignKey[]): Promise<ValidationReport> {
  const checks: Check[] = [];
  const add = (name: string, expected: string | number, actual: string | number, note?: string) => checks.push({ name, expected, actual, ok: String(expected) === String(actual), note });
  const q = (t: string) => (w.dialect === 'mysql' ? `\`${t}\`` : `"${t}"`);
  const count = async (table: string, where = '1=1') => n((await w.query<{ c: unknown }>(`SELECT COUNT(*) AS c FROM ${q(table)} WHERE ${where}`))[0].c);
  const records = rowsOf(dump, 'records');
  const typeCount = (t: string) => records.filter((r) => r.type === t).length;
  const users = new Set(rowsOf(dump, 'users').map((u) => n(u.id)));

  // ------------------------------------------------ record counts
  const pairs: [string, number, string, string?][] = [
    ['users', rowsOf(dump, 'users').length, 'users'],
    ['clients', typeCount('clients'), 'clients'],
    ['leads', typeCount('leads'), 'leads'],
    ['proposals', typeCount('proposals'), 'proposals'],
    ['projects (+ team boards)', typeCount('projects') + typeCount('board175'), 'projects'],
    ['tasks (+ board cards)', typeCount('tasks') + typeCount('card175'), 'tasks'],
    ['employees', typeCount('employees'), 'employees'],
    ['industries', typeCount('industries'), 'industries'],
    ['service packages', typeCount('packages'), 'service_packages'],
    ['services / add-ons', typeCount('features'), 'services'],
    ['suppliers', typeCount('suppliers'), 'suppliers'],
    ['departments', rowsOf(dump, 'company_entities170').filter((e) => e.kind === 'department').length, 'departments'],
    ['accounts', rowsOf(dump, 'accounts').length, 'accounts'],
    ['journals', rowsOf(dump, 'journals').length, 'journals'],
    ['journal lines', rowsOf(dump, 'journal_lines').length, 'journal_lines'],
    ['invoices', rowsOf(dump, 'invoices').length, 'invoices'],
    ['receipts', rowsOf(dump, 'receipts').length, 'receipts'],
    ['payroll', rowsOf(dump, 'payroll').length, 'payslips'],
    ['cheques', rowsOf(dump, 'cheques').length, 'cheques'],
    ['team fees', rowsOf(dump, 'team_awards').length, 'team_fees'],
    ['payment advices', rowsOf(dump, 'team_payments').length, 'team_payments'],
    ['audit history', rowsOf(dump, 'audit').length, 'audit_logs'],
    ['notifications', rowsOf(dump, 'notifications').filter((x) => users.has(n(x.user_id))).length, 'notifications'],
    ['record activities', rowsOf(dump, 'activities').length, 'activities', "kind <> 'migration'"],
    ['social plans', rowsOf(dump, 'social_plans').length, 'marketing_plans'],
    ['chat messages', rowsOf(dump, 'chat_messages165').length, 'chat_messages'],
    ['sales shifts → attendance', rowsOf(dump, 'sales_shifts166').filter((s) => !n(s.deleted)).length, 'attendance_records'],
    ['documents → files', rowsOf(dump, 'documents').length, 'files', "storageKey LIKE 'legacy/documents/%'"],
  ];
  for (const [name, expected, table, where] of pairs) add(`count: ${name}`, expected, await count(table, where));

  // ------------------------------------------------ double-entry reconciliation
  const legacyDebit = rowsOf(dump, 'journal_lines').reduce((a, l) => a + n(l.debit), 0);
  const legacyCredit = rowsOf(dump, 'journal_lines').reduce((a, l) => a + n(l.credit), 0);
  const lines = await w.query<{ journalId: unknown; code: unknown; debit: unknown; credit: unknown }>(`SELECT l.${q('journalId')} AS journalId, a.${q('code')} AS code, l.${q('debit')} AS debit, l.${q('credit')} AS credit FROM ${q('journal_lines')} l JOIN ${q('accounts')} a ON a.${q('id')} = l.${q('accountId')}`);
  const tDebit = lines.reduce((a, l) => a + dec(l.debit), 0);
  const tCredit = lines.reduce((a, l) => a + dec(l.credit), 0);
  add('finance: total debits (minor units)', legacyDebit, tDebit);
  add('finance: total credits (minor units)', legacyCredit, tCredit);
  add('finance: debits equal credits', 'true', String(tDebit === tCredit));
  const perJournal = new Map<string, number>();
  for (const l of lines) perJournal.set(String(l.journalId), (perJournal.get(String(l.journalId)) ?? 0) + dec(l.debit) - dec(l.credit));
  add('finance: unbalanced journals', 0, [...perJournal.values()].filter((v) => v !== 0).length);
  // trial balance per account
  const legacyTb = new Map<string, number>();
  for (const l of rowsOf(dump, 'journal_lines')) legacyTb.set(String(l.account_code), (legacyTb.get(String(l.account_code)) ?? 0) + n(l.debit) - n(l.credit));
  const newTb = new Map<string, number>();
  for (const l of lines) newTb.set(String(l.code), (newTb.get(String(l.code)) ?? 0) + dec(l.debit) - dec(l.credit));
  const tbDiff = [...new Set([...legacyTb.keys(), ...newTb.keys()])].filter((k) => (legacyTb.get(k) ?? 0) !== (newTb.get(k) ?? 0));
  add('finance: accounts whose trial balance differs', 0, tbDiff.length, tbDiff.length ? `Accounts: ${tbDiff.join(', ')}` : `${legacyTb.size} accounts reconciled`);

  const legacyInvTotal = rowsOf(dump, 'invoices').reduce((a, i) => a + n(i.total_minor), 0);
  const inv = await w.query<{ id: unknown; total: unknown; status: unknown }>(`SELECT ${q('id')} AS id, ${q('total')} AS total, ${q('status')} AS status FROM ${q('invoices')}`);
  add('finance: invoice totals (minor units)', legacyInvTotal, inv.reduce((a, i) => a + dec(i.total), 0));
  const legacyRcpt = rowsOf(dump, 'receipts').filter((r) => !r.voided_by).reduce((a, r) => a + n(r.amount_minor), 0);
  const rc = await w.query<{ invoiceId: unknown; amount: unknown }>(`SELECT ${q('invoiceId')} AS invoiceId, ${q('amount')} AS amount FROM ${q('receipts')} WHERE ${q('voidJournalId')} IS NULL`);
  add('finance: receipts received (minor units)', legacyRcpt, rc.reduce((a, r) => a + dec(r.amount), 0));
  let outstandingDiffs = 0;
  for (const i of rowsOf(dump, 'invoices')) {
    const legacyOut = n(i.total_minor) - rowsOf(dump, 'receipts').filter((r) => n(r.invoice_id) === n(i.id) && !r.voided_by).reduce((a, r) => a + n(r.amount_minor), 0);
    const t = inv.find((x) => n(x.id) === n(i.id));
    const newOut = t ? dec(t.total) - rc.filter((r) => n(r.invoiceId) === n(i.id)).reduce((a, r) => a + dec(r.amount), 0) : NaN;
    if (legacyOut !== newOut) outstandingDiffs++;
  }
  add('finance: invoices with different outstanding balance', 0, outstandingDiffs);
  const legacyOutstanding = rowsOf(dump, 'invoices').filter((i) => !i.voided_by).reduce((a, i) => a + n(i.total_minor), 0) - legacyRcpt;
  add('finance: total outstanding receivable (minor units)', legacyOutstanding, inv.filter((i) => i.status !== 'VOID').reduce((a, i) => a + dec(i.total), 0) - rc.reduce((a, r) => a + dec(r.amount), 0));
  const ar = newTb.get('1100') ?? 0;
  add('finance: receivable ledger (1100) equals open invoices', legacyOutstanding, ar, 'Holds only if every receivable posting came through invoices/receipts.');
  const teamTotal = rowsOf(dump, 'team_payments').reduce((a, p) => a + n(p.amount_minor), 0);
  const tp = await w.query<{ amount: unknown }>(`SELECT ${q('amount')} AS amount FROM ${q('team_payments')}`);
  add('finance: payment advice totals (minor units)', teamTotal, tp.reduce((a, p) => a + dec(p.amount), 0));

  // ------------------------------------------------ identifiers, passwords, timestamps
  const legacyRefs = [
    ...rowsOf(dump, 'invoices').map((i) => String(i.number)),
    ...rowsOf(dump, 'team_payments').map((p) => String(p.number)),
    ...rowsOf(dump, 'record_numbers').map((r) => String(r.number)),
    ...rowsOf(dump, 'document_numbers').map((r) => String(r.number)),
  ];
  const targetRefs = new Set<string>();
  for (const [t, c] of [['invoices', 'number'], ['team_payments', 'number'], ['journals', 'number'], ['clients', 'referenceNo'], ['leads', 'referenceNo'], ['projects', 'referenceNo'], ['proposals', 'referenceNo'], ['tasks', 'referenceNo']] as const)
    for (const r of await w.query<{ v: unknown }>(`SELECT ${q(c)} AS v FROM ${q(t)}`)) targetRefs.add(String(r.v));
  add('ids: legacy reference numbers preserved', legacyRefs.length, legacyRefs.filter((r) => targetRefs.has(r)).length);

  const pw = await w.query<{ id: unknown; h: unknown }>(`SELECT ${q('id')} AS id, ${q('passwordHash')} AS h FROM ${q('users')}`);
  const legacyPw = new Map(rowsOf(dump, 'users').map((u) => [n(u.id), String(u.password)]));
  add('security: password hashes preserved (not reset to defaults)', legacyPw.size, pw.filter((u) => legacyPw.get(n(u.id)) === String(u.h)).length);

  const stamp = async (table: string, legacy: { id: unknown; created_at: unknown }[]) => {
    const rows = await w.query<{ id: unknown; c: unknown }>(`SELECT ${q('id')} AS id, ${q('createdAt')} AS c FROM ${q(table)}`);
    const m = new Map(rows.map((r) => [n(r.id), String(r.c)]));
    return legacy.filter((l) => {
      const want = new Date(String(l.created_at)).getTime();
      const got = m.get(n(l.id));
      if (!got) return false;
      const parsed = new Date(got.includes('T') ? got : got.replace(' ', 'T') + 'Z').getTime();
      return parsed === want;
    }).length;
  };
  add('timestamps: users.createdAt preserved', rowsOf(dump, 'users').length, await stamp('users', rowsOf(dump, 'users')));
  add('timestamps: journals.createdAt preserved', rowsOf(dump, 'journals').length, await stamp('journals', rowsOf(dump, 'journals')));
  add('timestamps: audit_logs.createdAt preserved', rowsOf(dump, 'audit').length, await stamp('audit_logs', rowsOf(dump, 'audit')));

  // ------------------------------------------------ referential integrity
  let orphans = 0;
  const details: string[] = [];
  for (const fk of fks) {
    const where = fk.columns.map((c) => `c.${q(c)} IS NOT NULL`).join(' AND ');
    const join = fk.columns.map((c, i) => `p.${q(fk.refColumns[i])} = c.${q(c)}`).join(' AND ');
    const r = await w.query<{ c: unknown }>(`SELECT COUNT(*) AS c FROM ${q(fk.table)} c WHERE ${where} AND NOT EXISTS (SELECT 1 FROM ${q(fk.refTable)} p WHERE ${join})`);
    if (n(r[0].c)) { orphans += n(r[0].c); details.push(`${fk.table}.${fk.columns.join(',')}→${fk.refTable}: ${n(r[0].c)}`); }
  }
  add(`integrity: orphaned foreign keys across ${fks.length} relationships`, 0, orphans, details.join('; ') || undefined);

  const failed = checks.filter((c) => !c.ok).length;
  return { checks, ok: failed === 0, failed };
}

export function reportMarkdown(r: ValidationReport, meta: Record<string, string | number>, stats: Record<string, number>, warnings: string[], skipped: { table: string; rows: number; reason: string }[]): string {
  const lines = [
    '# Legacy data migration — validation report', '',
    ...Object.entries(meta).map(([k, v]) => `- **${k}:** ${v}`), '',
    `**Result:** ${r.ok ? 'PASSED' : `FAILED (${r.failed} check(s))`} — ${r.checks.length} checks executed.`, '',
    '## Reconciliation checks', '', '| Check | Expected | Actual | Result | Note |', '|---|---:|---:|:-:|---|',
    ...r.checks.map((c) => `| ${c.name} | ${c.expected} | ${c.actual} | ${c.ok ? '✅' : '❌'} | ${c.note ?? ''} |`), '',
    '## Rows written per target table', '', '| Table | Rows |', '|---|---:|',
    ...Object.entries(stats).sort().map(([t, c]) => `| ${t} | ${c} |`), '',
    '## Legacy tables intentionally not copied', '', '| Legacy table | Rows | Reason |', '|---|---:|---|',
    ...skipped.map((s) => `| ${s.table} | ${s.rows} | ${s.reason} |`), '',
    `## Warnings (${warnings.length})`, '', ...(warnings.length ? warnings.map((w) => `- ${w}`) : ['None.']), '',
  ];
  return lines.join('\n');
}
