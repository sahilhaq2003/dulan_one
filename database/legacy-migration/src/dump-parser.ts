/**
 * Streaming-free, dependency-free parser for phpMyAdmin / mysqldump output.
 * Reads CREATE TABLE column lists and INSERT ... VALUES tuples into memory.
 * It never executes SQL: the legacy dump is treated as data only.
 */
export type LegacyValue = string | number | null;
export type LegacyRow = Record<string, LegacyValue>;
export interface LegacyDump {
  tables: Map<string, { columns: string[]; rows: LegacyRow[] }>;
  meta: { generatedAt?: string; serverVersion?: string; database?: string };
}

const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', '0': '\0', "'": "'", '"': '"', '\\': '\\', Z: '\x1a', b: '\b' };

export function parseDump(src: string): LegacyDump {
  const tables = new Map<string, { columns: string[]; rows: LegacyRow[] }>();
  const meta: LegacyDump['meta'] = {
    generatedAt: /Generation Time:\s*(.+)/.exec(src)?.[1]?.trim(),
    serverVersion: /Server version:\s*(.+)/.exec(src)?.[1]?.trim(),
    database: /Database:\s*`([^`]+)`/.exec(src)?.[1],
  };
  const createRe = /CREATE TABLE (?:IF NOT EXISTS )?`(\w+)` \(([\s\S]*?)\n\)[^;]*;/g;
  for (let m; (m = createRe.exec(src)); ) {
    const columns = m[2].split('\n').map((l) => l.trim()).filter((l) => l.startsWith('`')).map((l) => /^`(\w+)`/.exec(l)![1]);
    tables.set(m[1], { columns, rows: [] });
  }
  const insertRe = /INSERT INTO `(\w+)` \(([^)]*)\) VALUES\s*/g;
  for (let m; (m = insertRe.exec(src)); ) {
    const table = m[1];
    const cols = m[2].split(',').map((c) => c.trim().replace(/`/g, ''));
    const t = tables.get(table) ?? { columns: cols, rows: [] };
    tables.set(table, t);
    let i = insertRe.lastIndex;
    let row: LegacyValue[] = [];
    let inTuple = false;
    while (i < src.length) {
      const ch = src[i];
      if (!inTuple) {
        if (ch === '(') { inTuple = true; row = []; i++; continue; }
        if (ch === ';') break;
        i++;
        continue;
      }
      if (ch === ')') {
        if (row.length !== cols.length) throw new Error(`${table}: tuple has ${row.length} values, expected ${cols.length}`);
        t.rows.push(Object.fromEntries(cols.map((c, k) => [c, row[k]])));
        inTuple = false;
        i++;
        continue;
      }
      if (ch === ',' || ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t') { i++; continue; }
      if (ch === "'") {
        let j = i + 1;
        let out = '';
        for (;;) {
          const c = src[j];
          if (c === undefined) throw new Error(`${table}: unterminated string`);
          if (c === '\\') { out += ESCAPES[src[j + 1]] ?? src[j + 1]; j += 2; continue; }
          if (c === "'") {
            if (src[j + 1] === "'") { out += "'"; j += 2; continue; }
            break;
          }
          out += c;
          j++;
        }
        row.push(out);
        i = j + 1;
        continue;
      }
      const lit = /^(NULL|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(src.slice(i, i + 40));
      if (!lit) throw new Error(`${table}: unexpected token near "${src.slice(i, i + 30)}"`);
      const tok = lit[1];
      row.push(tok === 'NULL' ? null : /^-?\d+$/.test(tok) && Math.abs(Number(tok)) <= Number.MAX_SAFE_INTEGER ? Number(tok) : tok);
      i += tok.length;
    }
    insertRe.lastIndex = i;
  }
  return { tables, meta };
}

export function rowsOf(d: LegacyDump, table: string): LegacyRow[] {
  return d.tables.get(table)?.rows ?? [];
}
