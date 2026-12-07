/**
 * Passenger startup file for the Dulan One 2.0 API on cPanel / CloudLinux
 * ("Setup Node.js App"). The deploy script copies it into the app root.
 *
 * Secrets and uploads live outside the git checkout:
 *   ~/dulan-one-v2/.env       backend configuration (DATABASE_URL, JWT secret, ...)
 *   ~/dulan-one-v2/storage    private uploaded files (STORAGE_DIR)
 * The built API is loaded from the checkout (backend/dist/server.js).
 */
// CloudLinux counts every thread against the account's NPROC limit; keep libuv's pool small.
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || '2';
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const home = process.env.HOME || require('node:os').homedir();
const repo = process.env.DULAN_REPO || path.join(home, 'repositories', 'dulan_one');
process.env.DOTENV_CONFIG_PATH = process.env.DOTENV_CONFIG_PATH || path.join(home, 'dulan-one-v2', '.env');

import(pathToFileURL(path.join(repo, 'backend', 'dist', 'server.js')).href).catch((err) => {
  console.error('Dulan One API failed to start:', err);
  process.exit(1);
});
