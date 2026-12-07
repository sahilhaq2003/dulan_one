/**
 * Legacy migration command line.
 *
 *   # Safe rehearsal into a throw-away SQLite file (default, no MySQL needed):
 *   npm run migrate:legacy -- --dump ./private/dulanpro_dp1.sql
 *
 *   # Load into the NEW Dulan One 2.0 MySQL database (never the legacy one):
 *   DATABASE_URL=mysql://user:pass@host:3306/dulan_one_v2 \
 *   npm run migrate:legacy -- --dump ./private/dulanpro_dp1.sql --target mysql --apply
 *
 * Options
 *   --dump <file>        phpMyAdmin/mysqldump export of the legacy database (required)
 *   --target sqlite|mysql  default sqlite (rehearsal)
 *   --sqlite-file <file> default ./migration-rehearsal.sqlite
 *   --apply              required to write to MySQL; without it MySQL runs are refused
 *   --report <file>      markdown report path (default ./DATABASE_VALIDATION_REPORT.generated.md)
 *   --twice              run the load twice and verify nothing is duplicated
 */
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDump } from './dump-parser.js';
import { transform, TransformResult } from './transform.js';
import { createSqliteWriter, createMysqlWriter, Writer } from './writers.js';
import { validateMigration, reportMarkdown } from './validate.js';
import { loadSchema, generate, foreignKeys, columns } from '../../../scripts/prisma-to-sql.js';

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

async function load(w: Writer, t: TransformResult): Promise<number> {
  await w.begin();
  try {
    let total = 0;
    for (const table of t.tables.values()) total += await w.upsert(table.table, table.conflict, table.rows);
    await w.commit();
    return total;
  } catch (e) {
    await w.rollback();
    throw e;
  }
}

async function tableCounts(w: Writer, tables: string[]): Promise<Record<string, number>> {
  const q = (s: string) => (w.dialect === 'mysql' ? `\`${s}\`` : `"${s}"`);
  const out: Record<string, number> = {};
  for (const t of tables) out[t] = Number((await w.query<{ c: unknown }>(`SELECT COUNT(*) AS c FROM ${q(t)}`))[0].c);
  return out;
}

export async function main(): Promise<number> {
  const dumpFile = arg('dump');
  if (!dumpFile || !existsSync(dumpFile)) {
    console.error('Provide --dump <path to legacy .sql export>.');
    return 2;
  }
  const target = arg('target', 'sqlite');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const schema = loadSchema(path.join(here, '../../../backend/prisma/schema.prisma'));
  const cols = columns(schema);
  const dump = parseDump(readFileSync(dumpFile, 'utf8'));
  const result = transform(dump);
  console.log(`Parsed ${dump.tables.size} legacy tables (${[...dump.tables.values()].reduce((a, t) => a + t.rows.length, 0)} rows). Transformed into ${result.tables.size} target tables.`);

  let w: Writer;
  if (target === 'mysql') {
    const url = process.env.DATABASE_URL;
    if (!url) { console.error('DATABASE_URL is not set.'); return 2; }
    const dbName = new URL(url).pathname.replace(/^\//, '');
    if (dump.meta.database && dbName === dump.meta.database) {
      console.error(`Refusing to write into "${dbName}": that is the LEGACY database named in the dump. Create a new database for Dulan One 2.0.`);
      return 3;
    }
    if (!flag('apply')) { console.error('MySQL target requires --apply (rehearse with the default SQLite target first).'); return 2; }
    w = await createMysqlWriter(url, cols);
  } else {
    const file = arg('sqlite-file', './migration-rehearsal.sqlite')!;
    if (existsSync(file)) rmSync(file); // rehearsal file only — never a production database
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(file);
    db.exec(generate(schema, 'sqlite'));
    w = createSqliteWriter(db, cols);
  }

  const written = await load(w, result);
  console.log(`Upserted ${written} rows.`);
  let idempotency = 'not run';
  if (flag('twice')) {
    const before = await tableCounts(w, [...result.tables.keys()]);
    await load(w, transform(dump));
    const after = await tableCounts(w, [...result.tables.keys()]);
    const changed = Object.keys(before).filter((k) => before[k] !== after[k]);
    idempotency = changed.length ? `FAILED: ${changed.join(', ')}` : 'passed (second run created no additional rows)';
    console.log(`Idempotency: ${idempotency}`);
  }
  const report = await validateMigration(dump, w, foreignKeys(schema));
  await w.close();
  const md = reportMarkdown(report, {
    'Legacy dump generated': dump.meta.generatedAt ?? 'unknown', 'Legacy server': dump.meta.serverVersion ?? 'unknown', 'Target': target === 'mysql' ? 'MySQL (DATABASE_URL)' : 'SQLite rehearsal',
    'Run at': new Date().toISOString(), 'Repeat-run (idempotency) test': idempotency,
  }, result.stats, result.warnings, result.skipped);
  const out = arg('report', './DATABASE_VALIDATION_REPORT.generated.md')!;
  writeFileSync(out, md);
  for (const c of report.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}: expected ${c.expected}, got ${c.actual}`);
  console.log(`\n${report.ok ? 'Migration validated.' : `${report.failed} check(s) failed.`} Report: ${out}`);
  return report.ok && !idempotency.startsWith('FAILED') ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(1); });
}
