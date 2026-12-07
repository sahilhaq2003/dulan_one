/**
 * Self-contained tests using a small synthetic legacy dump (no real company
 * data). The full rehearsal against the real export is run with
 * `npm run rehearse -- --dump <file>` and documented in DATABASE_VALIDATION_REPORT.md.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { parseDump } from '../src/dump-parser.js';
import { transform } from '../src/transform.js';
import { createSqliteWriter } from '../src/writers.js';
import { validateMigration } from '../src/validate.js';
import { loadSchema, generate, columns, foreignKeys } from '../../../scripts/prisma-to-sql.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const schema = loadSchema(path.join(here, '../../../backend/prisma/schema.prisma'));

const FIXTURE = `
-- Generation Time: Dec 06, 2026 at 10:59 PM
-- Database: \`legacy_fixture\`
CREATE TABLE \`users\` (
  \`id\` bigint NOT NULL,
  \`name\` varchar(160) NOT NULL,
  \`email\` varchar(190) NOT NULL,
  \`password\` varchar(255) NOT NULL,
  \`role\` varchar(80) NOT NULL,
  \`manager_id\` bigint DEFAULT NULL,
  \`active\` int NOT NULL DEFAULT '1',
  \`session_version\` int NOT NULL DEFAULT '1',
  \`created_at\` varchar(30) NOT NULL
) ENGINE=InnoDB;
INSERT INTO \`users\` (\`id\`, \`name\`, \`email\`, \`password\`, \`role\`, \`manager_id\`, \`active\`, \`session_version\`, \`created_at\`) VALUES
(1, 'Admin O\\'Neil', 'ADMIN@example.com', '$2y$10$abcdefghijklmnopqrstuuJ8m6r0wH4mKqgQ8Y3Yx1c3z0x1y2z3', 'Admin', NULL, 1, 1, '2026-11-09T05:55:58+05:30'),
(2, 'Seller; with semicolon', 'sales@example.com', '$2y$10$abcdefghijklmnopqrstuuJ8m6r0wH4mKqgQ8Y3Yx1c3z0x1y2z4', 'Sales', 1, 1, 1, '2026-11-09T06:20:00+05:30');
CREATE TABLE \`records\` (
  \`id\` bigint NOT NULL,
  \`type\` varchar(40) NOT NULL,
  \`owner_id\` bigint NOT NULL,
  \`data\` text NOT NULL,
  \`version\` int NOT NULL DEFAULT '1',
  \`archived\` int NOT NULL DEFAULT '0',
  \`created_at\` varchar(30) NOT NULL,
  \`updated_at\` varchar(30) NOT NULL
) ENGINE=InnoDB;
INSERT INTO \`records\` (\`id\`, \`type\`, \`owner_id\`, \`data\`, \`version\`, \`archived\`, \`created_at\`, \`updated_at\`) VALUES
(10, 'leads', 2, '{"name":"Lead A","stage":"Follow-up 2","budget":"50000","reference_no":"DP-LD-2026-1000","notes":"line1\\\\nline2"}', 1, 0, '2026-11-10T10:00:00+05:30', '2026-11-10T10:00:00+05:30'),
(11, 'clients', 1, '{"name":"Client A","reference_no":"DP-CL-2026-1000","source_lead_id":10,"contact_person":"Ms A"}', 1, 0, '2026-11-11T10:00:00+05:30', '2026-11-11T10:00:00+05:30'),
(12, 'projects', 1, '{"name":"Project A","client_id":"11","assigned_user_ids":[2],"budget":"50000","reference_no":"DP-PRJ-2026-1000"}', 1, 0, '2026-11-11T10:00:00+05:30', '2026-11-11T10:00:00+05:30');
CREATE TABLE \`accounts\` (
  \`code\` varchar(20) NOT NULL,
  \`name\` varchar(160) NOT NULL,
  \`type\` varchar(20) NOT NULL,
  \`bank\` int NOT NULL DEFAULT '0',
  \`active\` int NOT NULL DEFAULT '1',
  \`details\` text NOT NULL
) ENGINE=InnoDB;
INSERT INTO \`accounts\` (\`code\`, \`name\`, \`type\`, \`bank\`, \`active\`, \`details\`) VALUES
('1010', 'Bank', 'asset', 1, 1, ''), ('1100', 'Receivable', 'asset', 0, 1, ''), ('4000', 'Revenue', 'income', 0, 1, '');
CREATE TABLE \`journals\` (
  \`id\` bigint NOT NULL, \`entry_date\` varchar(10) NOT NULL, \`description\` text NOT NULL, \`reference\` varchar(190) NOT NULL, \`kind\` varchar(30) NOT NULL,
  \`record_id\` bigint DEFAULT NULL, \`currency\` varchar(3) NOT NULL, \`original_minor\` bigint NOT NULL, \`fx_rate\` varchar(30) NOT NULL, \`user_id\` bigint NOT NULL,
  \`reversal_of\` bigint DEFAULT NULL, \`request_key\` varchar(64) NOT NULL, \`created_at\` varchar(30) NOT NULL
) ENGINE=InnoDB;
INSERT INTO \`journals\` (\`id\`, \`entry_date\`, \`description\`, \`reference\`, \`kind\`, \`record_id\`, \`currency\`, \`original_minor\`, \`fx_rate\`, \`user_id\`, \`reversal_of\`, \`request_key\`, \`created_at\`) VALUES
(1, '2026-11-12', 'Invoice', 'DP-INV-2026-1000', 'invoice', 11, 'LKR', 5000000, '1', 1, NULL, 'key-000000000000000001', '2026-11-12T10:00:00+05:30'),
(2, '2026-11-13', 'Receipt', '', 'receipt', 11, 'LKR', 2000000, '1', 1, NULL, 'key-000000000000000002', '2026-11-13T10:00:00+05:30');
CREATE TABLE \`journal_lines\` (
  \`id\` bigint NOT NULL, \`journal_id\` bigint NOT NULL, \`account_code\` varchar(20) NOT NULL, \`debit\` bigint NOT NULL DEFAULT '0', \`credit\` bigint NOT NULL DEFAULT '0',
  \`reconciled\` int NOT NULL DEFAULT '0', \`statement_ref\` varchar(190) NOT NULL DEFAULT ''
) ENGINE=InnoDB;
INSERT INTO \`journal_lines\` (\`id\`, \`journal_id\`, \`account_code\`, \`debit\`, \`credit\`, \`reconciled\`, \`statement_ref\`) VALUES
(1, 1, '1100', 5000000, 0, 0, ''), (2, 1, '4000', 0, 5000000, 0, ''), (3, 2, '1010', 2000000, 0, 0, ''), (4, 2, '1100', 0, 2000000, 0, '');
CREATE TABLE \`invoices\` (
  \`id\` bigint NOT NULL, \`client_id\` bigint NOT NULL, \`project_id\` bigint DEFAULT NULL, \`number\` varchar(40) NOT NULL, \`issue_date\` varchar(10) NOT NULL, \`due_date\` varchar(10) NOT NULL,
  \`description\` text NOT NULL, \`currency\` varchar(3) NOT NULL, \`original_minor\` bigint NOT NULL, \`fx_rate\` varchar(30) NOT NULL, \`net_minor\` bigint NOT NULL, \`tax_minor\` bigint NOT NULL,
  \`total_minor\` bigint NOT NULL, \`journal_id\` bigint NOT NULL, \`voided_by\` bigint DEFAULT NULL, \`created_at\` varchar(30) NOT NULL
) ENGINE=InnoDB;
INSERT INTO \`invoices\` (\`id\`, \`client_id\`, \`project_id\`, \`number\`, \`issue_date\`, \`due_date\`, \`description\`, \`currency\`, \`original_minor\`, \`fx_rate\`, \`net_minor\`, \`tax_minor\`, \`total_minor\`, \`journal_id\`, \`voided_by\`, \`created_at\`) VALUES
(4, 11, 12, 'DP-INV-2026-1000', '2026-11-12', '2026-11-20', 'Cycle 1', 'LKR', 5000000, '1', 5000000, 0, 5000000, 1, NULL, '2026-11-12T10:00:00+05:30');
CREATE TABLE \`receipts\` (
  \`id\` bigint NOT NULL, \`invoice_id\` bigint NOT NULL, \`journal_id\` bigint NOT NULL, \`amount_minor\` bigint NOT NULL, \`voided_by\` bigint DEFAULT NULL, \`created_at\` varchar(30) NOT NULL
) ENGINE=InnoDB;
INSERT INTO \`receipts\` (\`id\`, \`invoice_id\`, \`journal_id\`, \`amount_minor\`, \`voided_by\`, \`created_at\`) VALUES
(3, 4, 2, 2000000, NULL, '2026-11-13T10:00:00+05:30');
`;

function rehearse() {
  const dump = parseDump(FIXTURE);
  const db = new DatabaseSync(':memory:');
  db.exec(generate(schema, 'sqlite'));
  const w = createSqliteWriter(db, columns(schema));
  return { dump, db, w };
}

async function load(w: ReturnType<typeof createSqliteWriter>, dump: ReturnType<typeof parseDump>) {
  const t = transform(dump, { runAt: new Date('2026-12-07T00:00:00Z') });
  await w.begin();
  for (const tab of t.tables.values()) await w.upsert(tab.table, tab.conflict, tab.rows);
  await w.commit();
  return t;
}

test('parser handles escapes, semicolons and quotes inside values', () => {
  const d = parseDump(FIXTURE);
  const users = d.tables.get('users')!.rows;
  assert.equal(users[0].name, "Admin O'Neil");
  assert.equal(users[1].name, 'Seller; with semicolon');
  assert.equal(d.meta.database, 'legacy_fixture');
  assert.equal(JSON.parse(String(d.tables.get('records')!.rows[0].data)).notes, 'line1\nline2');
});

test('transform + load passes every reconciliation check and is repeatable', async () => {
  const { dump, db, w } = rehearse();
  const t = await load(w, dump);
  const first = (db.prepare('SELECT COUNT(*) c FROM legacy_id_map').get() as { c: number }).c;
  await load(w, dump);
  const second = (db.prepare('SELECT COUNT(*) c FROM legacy_id_map').get() as { c: number }).c;
  assert.equal(first, second, 'second run must not duplicate rows');
  const report = await validateMigration(dump, w, foreignKeys(schema));
  const failed = report.checks.filter((c) => !c.ok);
  assert.deepEqual(failed, []);
  assert.equal(t.warnings.length, 0);
  // emails are normalised, hashes kept, legacy IDs kept as primary keys
  const u = db.prepare('SELECT email, passwordHash, roleId FROM users WHERE id = 1').get() as Record<string, unknown>;
  assert.equal(u.email, 'admin@example.com');
  assert.match(String(u.passwordHash), /^\$2y\$10\$/);
  const inv = db.prepare('SELECT status, total FROM invoices WHERE id = 4').get() as Record<string, unknown>;
  assert.equal(inv.status, 'PARTIAL');
  const lead = db.prepare("SELECT s.key FROM leads l JOIN pipeline_stages s ON s.id = l.stageId WHERE l.id = 10").get() as Record<string, unknown>;
  assert.equal(lead.key, 'qualification');
});

test('validator detects tampering: lost receipt, unbalanced journal, orphan FK', async () => {
  const { dump, db, w } = rehearse();
  await load(w, dump);
  db.exec("UPDATE journal_lines SET credit = '19999.99' WHERE id = 4");
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('DELETE FROM receipts WHERE id = 3');
  db.exec('UPDATE tasks SET projectId = 999 WHERE 0'); // no-op guard
  db.exec("INSERT INTO project_members (projectId, userId, role, allocationPct) VALUES (12, 777, 'member', 100)");
  const report = await validateMigration(dump, w, foreignKeys(schema));
  const failedNames = report.checks.filter((c) => !c.ok).map((c) => c.name);
  assert.ok(failedNames.includes('count: receipts'));
  assert.ok(failedNames.includes('finance: unbalanced journals'));
  assert.ok(failedNames.some((n) => n.startsWith('integrity: orphaned foreign keys')));
  assert.equal(report.ok, false);
});
