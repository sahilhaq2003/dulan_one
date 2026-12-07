/**
 * Copies files from the legacy PHP storage folder into the new private storage
 * so migrated file records (storage = 'legacy') can be downloaded.
 *   npm run migrate:legacy:files -- --from /path/to/dulan-one/storage/private --to backend/storage
 * Read-only on the source; never deletes anything. Files are matched by their
 * stored name anywhere under --from.
 */
import { readdirSync, statSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const from = arg('from'), to = arg('to') ?? 'backend/storage';
if (!from || !existsSync(from)) { console.error('Usage: --from <legacy storage/private dir> [--to backend/storage]'); process.exit(2); }
const index = new Map<string, string>();
const walk = (d: string) => { for (const n of readdirSync(d)) { const p = path.join(d, n); statSync(p).isDirectory() ? walk(p) : index.set(n, p); } };
walk(from);
const buckets = ['documents', 'company170', 'profiles', 'chat', 'cheques', 'sales'];
let copied = 0;
for (const [name, src] of index) {
  const rel = path.relative(from, src).split(path.sep);
  const bucket = rel.length > 1 && buckets.includes(rel[0]) ? rel[0] : 'documents';
  const dest = path.join(to, 'legacy', bucket, name);
  if (existsSync(dest)) continue;
  mkdirSync(path.dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  copied++;
}
console.log(`Indexed ${index.size} legacy files; copied ${copied} new file(s) into ${path.join(to, 'legacy')}.`);
