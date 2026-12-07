#!/usr/bin/env node
/** Runs the API and the web app together (no extra dependencies; works on Windows). */
import { spawn } from 'node:child_process';
const procs = [
  spawn('npm', ['run', 'dev', '-w', '@dulan/backend'], { stdio: 'inherit', shell: true }),
  spawn('npm', ['run', 'dev', '-w', '@dulan/frontend'], { stdio: 'inherit', shell: true }),
];
const stop = () => { for (const p of procs) p.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => { if (code) { console.error(`A process exited with code ${code}; stopping.`); stop(); } });
