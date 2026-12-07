#!/usr/bin/env node
/**
 * Consistent MySQL backup of the Dulan One 2.0 database (requires mysqldump on PATH).
 *   npm run db:backup                 → ./backups/dulan_one_<timestamp>.sql.gz
 * Restore (see docs/deployment/DEPLOYMENT_GUIDE.md):
 *   gunzip -c backups/<file>.sql.gz | mysql -u <user> -p <database>
 */
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { createGzip } from 'node:zlib';
import path from 'node:path';

const envPath = path.resolve('backend/.env');
const url = process.env.DATABASE_URL ?? (existsSync(envPath) ? /^DATABASE_URL=(.*)$/m.exec(readFileSync(envPath, 'utf8'))?.[1] : undefined);
if (!url) { console.error('DATABASE_URL not found.'); process.exit(1); }
const u = new URL(url.replace(/^"|"$/g, ''));
mkdirSync('backups', { recursive: true });
const file = path.join('backups', `${u.pathname.slice(1)}_${new Date().toISOString().replace(/[:.]/g, '-')}.sql.gz`);
const dump = spawn('mysqldump', ['--single-transaction', '--routines', '--triggers', '--set-gtid-purged=OFF', '-h', u.hostname, '-P', u.port || '3306', '-u', decodeURIComponent(u.username), u.pathname.slice(1)], { env: { ...process.env, MYSQL_PWD: decodeURIComponent(u.password) } });
dump.stdout.pipe(createGzip()).pipe(createWriteStream(file));
dump.stderr.pipe(process.stderr);
dump.on('exit', (code) => { if (code) { console.error(`mysqldump failed (${code}).`); process.exit(code); } console.log(`Backup written to ${file}`); });
