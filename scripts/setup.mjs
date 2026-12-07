#!/usr/bin/env node
/**
 * One-command setup (Windows, macOS, Linux):
 *   1. checks Node.js, 2. creates backend/.env with fresh secrets if missing,
 *   3. generates the Prisma client, 4. applies migrations, 5. seeds reference data.
 * It never drops data and never touches the legacy database.
 */
import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, cwd = root) => { console.log(`\n> ${cmd}`); execSync(cmd, { cwd, stdio: 'inherit', shell: true }); };
const [major] = process.versions.node.split('.').map(Number);
if (major < 20) { console.error(`Node.js 20 or newer is required (found ${process.versions.node}).`); process.exit(1); }

const envFile = path.join(root, 'backend', '.env');
if (!existsSync(envFile)) {
  copyFileSync(path.join(root, 'backend', '.env.example'), envFile);
  let s = readFileSync(envFile, 'utf8');
  s = s.replace(/^JWT_ACCESS_SECRET=.*$/m, `JWT_ACCESS_SECRET=${randomBytes(48).toString('base64url')}`)
       .replace(/^DATA_ENCRYPTION_KEY=.*$/m, `DATA_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`);
  writeFileSync(envFile, s);
  console.log('Created backend/.env with new secrets. Edit DATABASE_URL and SEED_ADMIN_EMAIL, then run `npm run setup` again.');
  process.exit(0);
}
const env = readFileSync(envFile, 'utf8');
if (/DATABASE_URL=mysql:\/\/dulan:change-me@/.test(env)) console.warn('Warning: DATABASE_URL still uses the example password.');
run('npm run prisma:generate -w @dulan/backend');
run('npm run db:migrate -w @dulan/backend');
const dump = process.env.LEGACY_DUMP;
if (dump) {
  console.log('\nLEGACY_DUMP is set: rehearsing the legacy migration in SQLite first…');
  run(`npm run rehearse -w @dulan/legacy-migration -- --dump "${dump}"`);
  run(`npm run migrate -w @dulan/legacy-migration -- --dump "${dump}" --target mysql --apply --report DATABASE_VALIDATION_REPORT.production.md`);
}
run('npm run db:seed -w @dulan/backend');
console.log('\nSetup complete. Start with `npm run dev` (API http://localhost:4000, app http://localhost:5173).');
