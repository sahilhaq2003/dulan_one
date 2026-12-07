/**
 * Target database writers. Both only ever INSERT … ON CONFLICT/DUPLICATE KEY
 * UPDATE (idempotent upserts) — they never DELETE, DROP or TRUNCATE.
 */
import type { ColumnMeta } from '../../../scripts/prisma-to-sql.js';
import type { Row } from './transform.js';

export interface Writer {
  dialect: 'mysql' | 'sqlite';
  begin(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  upsert(table: string, conflict: string[], rows: Row[]): Promise<number>;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
/** MySQL DATETIME(3) literal in UTC. */
const mysqlDateTime = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)}`;

function serialize(v: unknown, col: ColumnMeta | undefined, dialect: 'mysql' | 'sqlite'): unknown {
  if (v === undefined || v === null) return null;
  if (v instanceof Date) return dialect === 'mysql' ? mysqlDateTime(v) : v.toISOString();
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (col?.type === 'Json') return JSON.stringify(v);
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

/** Groups rows by the set of columns they provide, so omitted columns keep their DB defaults. */
function groupBySignature(meta: ColumnMeta[], rows: Row[]): { names: string[]; rows: Row[] }[] {
  const groups = new Map<string, { names: string[]; rows: Row[] }>();
  for (const r of rows) {
    const names = meta.map((c) => c.name).filter((n) => r[n] !== undefined);
    const key = names.join(',');
    const g = groups.get(key) ?? { names, rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  }
  return [...groups.values()];
}

function prepareRows(table: string, rows: Row[], cols: Map<string, ColumnMeta[]>, now: Date): { names: string[]; rows: Row[] } {
  const meta = cols.get(table);
  if (!meta) throw new Error(`Table ${table} is not in the schema.`);
  const known = new Set(meta.map((c) => c.name));
  for (const r of rows) {
    for (const k of Object.keys(r)) if (!known.has(k)) throw new Error(`${table}.${k} is not a column.`);
    for (const c of meta) {
      if (c.updatedAt && r[c.name] == null) r[c.name] = (r.createdAt as Date) ?? now;
      if (!c.optional && !c.hasDefault && !c.updatedAt && r[c.name] == null) throw new Error(`${table}.${c.name} is required (row ${JSON.stringify(r).slice(0, 160)})`);
    }
  }
  return { names: [], rows };
}

export function createSqliteWriter(db: import('node:sqlite').DatabaseSync, cols: Map<string, ColumnMeta[]>): Writer {
  const now = new Date();
  return {
    dialect: 'sqlite',
    async begin() { db.exec('PRAGMA foreign_keys = ON; PRAGMA defer_foreign_keys = ON; BEGIN'); },
    async commit() { db.exec('COMMIT'); },
    async rollback() { try { db.exec('ROLLBACK'); } catch { /* not in tx */ } },
    async upsert(table, conflict, rows) {
      if (!rows.length) return 0;
      prepareRows(table, rows, cols, now);
      const meta = new Map(cols.get(table)!.map((c) => [c.name, c]));
      for (const g of groupBySignature(cols.get(table)!, rows)) {
        const names = g.names;
        const updates = names.filter((n) => !conflict.includes(n)).map((n) => `"${n}" = excluded."${n}"`);
        const sql = `INSERT INTO "${table}" (${names.map((n) => `"${n}"`).join(', ')}) VALUES (${names.map(() => '?').join(', ')}) ON CONFLICT(${conflict.map((c) => `"${c}"`).join(', ')}) DO ${updates.length ? `UPDATE SET ${updates.join(', ')}` : 'NOTHING'}`;
        const stmt = db.prepare(sql);
        for (const r of g.rows) stmt.run(...(names.map((n) => serialize(r[n], meta.get(n), 'sqlite')) as never[]));
      }
      return rows.length;
    },
    async query(sql, params = []) { return db.prepare(sql).all(...(params as never[])) as never; },
    async close() { db.close(); },
  };
}

/** MySQL writer (mysql2/promise). Loaded lazily so dry runs need no driver. */
export async function createMysqlWriter(url: string, cols: Map<string, ColumnMeta[]>): Promise<Writer> {
  const mysql = await import('mysql2/promise');
  const conn = await mysql.createConnection({ uri: url, timezone: 'Z', dateStrings: true, supportBigNumbers: true, bigNumberStrings: true, multipleStatements: false });
  const now = new Date();
  return {
    dialect: 'mysql',
    async begin() { await conn.query('SET SESSION FOREIGN_KEY_CHECKS = 0'); await conn.beginTransaction(); },
    async commit() { await conn.commit(); await conn.query('SET SESSION FOREIGN_KEY_CHECKS = 1'); },
    async rollback() { await conn.rollback(); await conn.query('SET SESSION FOREIGN_KEY_CHECKS = 1'); },
    async upsert(table, conflict, rows) {
      if (!rows.length) return 0;
      prepareRows(table, rows, cols, now);
      const meta = new Map(cols.get(table)!.map((c) => [c.name, c]));
      for (const g of groupBySignature(cols.get(table)!, rows)) {
      const names = g.names;
      const updates = names.filter((n) => !conflict.includes(n)).map((n) => `\`${n}\` = VALUES(\`${n}\`)`);
      const head = `INSERT INTO \`${table}\` (${names.map((n) => `\`${n}\``).join(', ')}) VALUES `;
      const tail = updates.length ? ` ON DUPLICATE KEY UPDATE ${updates.join(', ')}` : ` ON DUPLICATE KEY UPDATE \`${names[0]}\` = \`${names[0]}\``;
      for (let i = 0; i < g.rows.length; i += 200) {
        const chunk = g.rows.slice(i, i + 200);
        const params: unknown[] = [];
        const tuples = chunk.map((r) => { names.forEach((n) => params.push(serialize(r[n], meta.get(n), 'mysql'))); return `(${names.map(() => '?').join(', ')})`; });
        await conn.execute(head + tuples.join(', ') + tail, params as never[]);
      }
      }
      return rows.length;
    },
    async query(sql, params = []) { const [rows] = await conn.query(sql, params); return rows as never; },
    async close() { await conn.end(); },
  };
}
