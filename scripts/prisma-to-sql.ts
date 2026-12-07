/**
 * Generates database DDL from backend/prisma/schema.prisma.
 *
 *   tsx scripts/prisma-to-sql.ts mysql  > database/schema.sql
 *   tsx scripts/prisma-to-sql.ts sqlite > /tmp/schema.sqlite.sql   (tests only)
 *
 * It also validates the schema the way `prisma validate` would for the subset
 * of features this project uses (every relation has a matching back-relation,
 * referenced fields exist, names are unique). It is dependency-free so it runs
 * in restricted environments. Once Prisma is installed, the authoritative check
 * is `npx prisma validate` and `npx prisma migrate diff`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export type Dialect = 'mysql' | 'sqlite';

interface Field {
  name: string;
  type: string;
  optional: boolean;
  list: boolean;
  attrs: string;
}
interface Model {
  name: string;
  table: string;
  fields: Field[];
  block: string[];
}
export interface ParsedSchema {
  models: Map<string, Model>;
  enums: Map<string, string[]>;
}

const SCALARS = new Set(['String', 'Int', 'BigInt', 'Boolean', 'DateTime', 'Decimal', 'Json', 'Float', 'Bytes']);

export function parseSchema(src: string): ParsedSchema {
  const models = new Map<string, Model>();
  const enums = new Map<string, string[]>();
  const lines = src.split(/\r?\n/).map((l) => l.replace(/\/\/.*$/, '').trimEnd());
  for (let i = 0; i < lines.length; i++) {
    const m = /^(model|enum)\s+(\w+)\s*\{/.exec(lines[i].trim());
    if (!m) continue;
    const body: string[] = [];
    i++;
    while (i < lines.length && lines[i].trim() !== '}') {
      if (lines[i].trim()) body.push(lines[i].trim());
      i++;
    }
    if (m[1] === 'enum') {
      enums.set(m[2], body.filter((b) => !b.startsWith('@@')).map((b) => b.split(/\s+/)[0]));
      continue;
    }
    const fields: Field[] = [];
    const block: string[] = [];
    let table = m[2];
    for (const b of body) {
      if (b.startsWith('@@')) {
        const mm = /^@@map\("([^"]+)"\)/.exec(b);
        if (mm) table = mm[1];
        else block.push(b);
        continue;
      }
      const fm = /^(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/.exec(b);
      if (!fm) throw new Error(`Cannot parse field line in ${m[2]}: ${b}`);
      fields.push({ name: fm[1], type: fm[2], list: !!fm[3], optional: !!fm[4], attrs: fm[5] ?? '' });
    }
    if (models.has(m[2])) throw new Error(`Duplicate model ${m[2]}`);
    models.set(m[2], { name: m[2], table, fields, block });
  }
  return { models, enums };
}

function listArg(s: string, key: string): string[] | null {
  const m = new RegExp(`${key}\\s*:\\s*\\[([^\\]]*)\\]`).exec(s);
  return m ? m[1].split(',').map((x) => x.trim()).filter(Boolean) : null;
}
function relationName(attrs: string): string | null {
  const m = /@relation\(\s*(?:name:\s*)?"([^"]+)"/.exec(attrs);
  return m ? m[1] : null;
}

/** Throws with a list of problems if the schema is inconsistent. */
export function validate(schema: ParsedSchema): void {
  const errors: string[] = [];
  const { models, enums } = schema;
  const tables = new Set<string>();
  for (const model of models.values()) {
    if (tables.has(model.table)) errors.push(`Table name ${model.table} used twice`);
    tables.add(model.table);
    const names = new Set<string>();
    let hasId = model.block.some((b) => b.startsWith('@@id('));
    for (const f of model.fields) {
      if (names.has(f.name)) errors.push(`${model.name}.${f.name} duplicated`);
      names.add(f.name);
      if (f.attrs.includes('@id')) hasId = true;
      const isScalar = SCALARS.has(f.type) || enums.has(f.type);
      if (!isScalar && !models.has(f.type)) errors.push(`${model.name}.${f.name}: unknown type ${f.type}`);
      if (!isScalar) {
        // relation field: find the opposite side
        const target = models.get(f.type)!;
        const rn = relationName(f.attrs);
        const candidates = target.fields.filter(
          (o) => o.type === model.name && relationName(o.attrs) === rn && !(target === model && o.name === f.name),
        );
        if (candidates.length !== 1)
          errors.push(`${model.name}.${f.name} -> ${f.type}: expected 1 back-relation${rn ? ` named "${rn}"` : ''}, found ${candidates.length}`);
        const fk = listArg(f.attrs, 'fields');
        const refs = listArg(f.attrs, 'references');
        if (fk) {
          for (const k of fk) if (!model.fields.find((x) => x.name === k)) errors.push(`${model.name}.${f.name}: fk field ${k} missing`);
          for (const r of refs ?? []) if (!target.fields.find((x) => x.name === r)) errors.push(`${model.name}.${f.name}: reference ${r} missing on ${target.name}`);
          const opp = candidates[0];
          if (opp && listArg(opp.attrs, 'fields')) errors.push(`${model.name}.${f.name}: both sides declare fields`);
          // 1:1 requires unique FK
          if (opp && !opp.list) {
            const fkField = model.fields.find((x) => x.name === fk[0]);
            const unique = fkField?.attrs.includes('@unique') || fkField?.attrs.includes('@id') ||
              model.block.some((b) => b.startsWith('@@unique') && listArg(b.replace(/^@@unique\(/, 'fields: '), 'fields')?.join() === fk.join());
            if (!unique) errors.push(`${model.name}.${f.name}: one-to-one relation requires @unique on ${fk.join(',')}`);
          }
        } else if (!f.list && candidates[0] && !listArg(candidates[0].attrs, 'fields')) {
          errors.push(`${model.name}.${f.name}: neither side declares fields`);
        }
      }
    }
    if (!hasId) errors.push(`${model.name} has no @id`);
    for (const b of model.block) {
      const cols = /\(\[([^\]]+)\]/.exec(b)?.[1].split(',').map((s) => s.trim()) ?? [];
      for (const c of cols) if (!model.fields.find((x) => x.name === c)) errors.push(`${model.name} ${b}: unknown column ${c}`);
    }
  }
  if (errors.length) throw new Error('Schema validation failed:\n  ' + errors.join('\n  '));
}

function colType(f: Field, d: Dialect, enums: Map<string, string[]>): string {
  const db = /@db\.(\w+)(?:\(([^)]*)\))?/.exec(f.attrs);
  if (d === 'sqlite') {
    if (['Int', 'BigInt', 'Boolean'].includes(f.type)) return 'INTEGER';
    if (f.type === 'Float') return 'REAL';
    if (f.type === 'Decimal') return 'NUMERIC';
    return 'TEXT';
  }
  if (enums.has(f.type)) return `ENUM(${enums.get(f.type)!.map((v) => `'${v}'`).join(', ')})`;
  if (db) {
    const [, t, a] = db;
    const map: Record<string, string> = {
      VarChar: `VARCHAR(${a})`, Char: `CHAR(${a})`, Text: 'TEXT', MediumText: 'MEDIUMTEXT', LongText: 'LONGTEXT',
      Decimal: `DECIMAL(${a})`, Date: 'DATE', TinyInt: 'TINYINT', SmallInt: 'SMALLINT',
    };
    if (!map[t]) throw new Error(`Unsupported @db.${t}`);
    return map[t];
  }
  switch (f.type) {
    case 'String': return 'VARCHAR(191)';
    case 'Int': return 'INTEGER';
    case 'BigInt': return 'BIGINT';
    case 'Boolean': return 'BOOLEAN';
    case 'DateTime': return 'DATETIME(3)';
    case 'Decimal': return 'DECIMAL(65, 30)';
    case 'Json': return 'JSON';
    case 'Float': return 'DOUBLE';
    default: throw new Error(`No SQL type for ${f.type}`);
  }
}

function defaultClause(f: Field, d: Dialect): { sql: string; auto: boolean } {
  const m = /@default\(((?:[^()]|\([^)]*\))*)\)/.exec(f.attrs);
  const updatedAt = f.attrs.includes('@updatedAt');
  if (!m) return { sql: '', auto: false };
  const v = m[1].trim();
  if (v === 'autoincrement()') return { sql: d === 'mysql' ? ' AUTO_INCREMENT' : '', auto: true };
  if (v === 'now()') return { sql: d === 'mysql' ? ' DEFAULT CURRENT_TIMESTAMP(3)' : " DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))", auto: false };
  if (updatedAt) return { sql: '', auto: false };
  if (v === 'true' || v === 'false') return { sql: ` DEFAULT ${v === 'true' ? (d === 'mysql' ? 'true' : '1') : d === 'mysql' ? 'false' : '0'}`, auto: false };
  if (/^-?\d+(\.\d+)?$/.test(v)) return { sql: ` DEFAULT ${v}`, auto: false };
  if (/^"/.test(v)) return { sql: ` DEFAULT '${v.slice(1, -1).replace(/'/g, "''")}'`, auto: false };
  // enum literal
  return { sql: ` DEFAULT '${v}'`, auto: false };
}

const q = (d: Dialect, n: string) => (d === 'mysql' ? `\`${n}\`` : `"${n}"`);

export function generate(schema: ParsedSchema, d: Dialect): string {
  const { models, enums } = schema;
  const out: string[] = [];
  const fks: string[] = [];
  out.push('-- Dulan One 2.0 — GENERATED from backend/prisma/schema.prisma. Do not edit by hand.');
  out.push(`-- Dialect: ${d}`);
  if (d === 'mysql') out.push('SET NAMES utf8mb4;', 'SET FOREIGN_KEY_CHECKS = 0;', '');
  else out.push('PRAGMA foreign_keys = ON;', '');

  for (const model of models.values()) {
    const cols: string[] = [];
    const scalar = model.fields.filter((f) => SCALARS.has(f.type) || enums.has(f.type));
    const pk = model.fields.filter((f) => f.attrs.includes('@id')).map((f) => f.name);
    const compositePk = model.block.find((b) => b.startsWith('@@id('));
    const pkCols = compositePk ? /\[([^\]]+)\]/.exec(compositePk)![1].split(',').map((s) => s.trim()) : pk;
    for (const f of scalar) {
      const def = defaultClause(f, d);
      let line = `  ${q(d, f.name)} ${colType(f, d, enums)}`;
      if (d === 'sqlite' && def.auto && pkCols.length === 1 && pkCols[0] === f.name) {
        cols.push(`  ${q(d, f.name)} INTEGER PRIMARY KEY AUTOINCREMENT`);
        continue;
      }
      line += f.optional ? ' NULL' : ' NOT NULL';
      line += def.sql;
      cols.push(line);
    }
    const sqlitePkInline = d === 'sqlite' && cols.some((c) => c.includes('PRIMARY KEY AUTOINCREMENT'));
    if (!sqlitePkInline) cols.push(`  PRIMARY KEY (${pkCols.map((c) => q(d, c)).join(', ')})`);
    const idx: string[] = [];
    const uniqueSingles = scalar.filter((f) => f.attrs.includes('@unique'));
    for (const f of uniqueSingles) {
      const name = `${model.table}_${f.name}_key`;
      if (d === 'mysql') cols.push(`  UNIQUE INDEX ${q(d, name)}(${q(d, f.name)})`);
      else idx.push(`CREATE UNIQUE INDEX ${q(d, name)} ON ${q(d, model.table)}(${q(d, f.name)});`);
    }
    for (const b of model.block) {
      const kind = /^@@(\w+)/.exec(b)![1];
      if (kind === 'id') continue;
      const c = /\[([^\]]+)\]/.exec(b)![1].split(',').map((s) => s.trim());
      const name = `${model.table}_${c.join('_')}_${kind === 'unique' ? 'key' : 'idx'}`;
      const colList = c.map((x) => q(d, x)).join(', ');
      if (d === 'mysql') cols.push(`  ${kind === 'unique' ? 'UNIQUE ' : ''}INDEX ${q(d, name)}(${colList})`);
      else idx.push(`CREATE ${kind === 'unique' ? 'UNIQUE ' : ''}INDEX ${q(d, name)} ON ${q(d, model.table)}(${colList});`);
    }
    // foreign keys
    for (const f of model.fields) {
      const fk = listArg(f.attrs, 'fields');
      if (!fk || !models.has(f.type)) continue;
      const refs = listArg(f.attrs, 'references')!;
      const target = models.get(f.type)!;
      const optional = fk.some((k) => model.fields.find((x) => x.name === k)!.optional);
      const od = /onDelete:\s*(\w+)/.exec(f.attrs)?.[1] ?? (optional ? 'SetNull' : 'Restrict');
      const action = ({ Cascade: 'CASCADE', SetNull: 'SET NULL', Restrict: 'RESTRICT', NoAction: 'NO ACTION' } as Record<string, string>)[od];
      const name = `${model.table}_${fk.join('_')}_fkey`;
      const clause = `CONSTRAINT ${q(d, name)} FOREIGN KEY (${fk.map((k) => q(d, k)).join(', ')}) REFERENCES ${q(d, target.table)}(${refs.map((r) => q(d, r)).join(', ')}) ON DELETE ${action} ON UPDATE CASCADE`;
      if (d === 'mysql') fks.push(`ALTER TABLE ${q(d, model.table)} ADD ${clause};`);
      else cols.push(`  ${clause}`);
    }
    out.push(`CREATE TABLE ${q(d, model.table)} (`);
    out.push(cols.join(',\n'));
    out.push(d === 'mysql' ? ') DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;' : ');');
    out.push(...idx, '');
  }
  if (d === 'mysql') {
    out.push('-- Foreign keys', ...fks, '', '-- Full-text search for chat (Prisma does not manage this index)',
      'CREATE FULLTEXT INDEX `chat_messages_body_ft` ON `chat_messages`(`body`);', '', 'SET FOREIGN_KEY_CHECKS = 1;');
  }
  return out.join('\n') + '\n';
}

export interface ForeignKey { table: string; columns: string[]; refTable: string; refColumns: string[]; optional: boolean }
export interface ColumnMeta { name: string; type: string; optional: boolean; updatedAt: boolean; hasDefault: boolean; isEnum: boolean; isDateOnly: boolean }

/** Foreign keys declared in the schema (used by the migration validator). */
export function foreignKeys(schema: ParsedSchema): ForeignKey[] {
  const out: ForeignKey[] = [];
  for (const model of schema.models.values()) {
    for (const f of model.fields) {
      const fk = listArg(f.attrs, 'fields');
      if (!fk || !schema.models.has(f.type)) continue;
      out.push({ table: model.table, columns: fk, refTable: schema.models.get(f.type)!.table, refColumns: listArg(f.attrs, 'references')!, optional: fk.some((k) => model.fields.find((x) => x.name === k)!.optional) });
    }
  }
  return out;
}

/** Scalar columns per table. */
export function columns(schema: ParsedSchema): Map<string, ColumnMeta[]> {
  const out = new Map<string, ColumnMeta[]>();
  for (const model of schema.models.values()) {
    out.set(model.table, model.fields.filter((f) => SCALARS.has(f.type) || schema.enums.has(f.type)).map((f) => ({
      name: f.name, type: f.type, optional: f.optional, updatedAt: f.attrs.includes('@updatedAt'), hasDefault: f.attrs.includes('@default('),
      isEnum: schema.enums.has(f.type), isDateOnly: f.attrs.includes('@db.Date'),
    })));
  }
  return out;
}

export function loadSchema(file?: string): ParsedSchema {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const p = file ?? path.join(here, '..', 'backend', 'prisma', 'schema.prisma');
  const schema = parseSchema(readFileSync(p, 'utf8'));
  validate(schema);
  return schema;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dialect = (process.argv[2] ?? 'mysql') as Dialect;
  if (dialect !== 'mysql' && dialect !== 'sqlite') throw new Error('Usage: prisma-to-sql.ts mysql|sqlite');
  process.stdout.write(generate(loadSchema(process.argv[3]), dialect));
}
