/**
 * Passenger startup file for the Dulan One 2.0 web app on cPanel / CloudLinux
 * ("Setup Node.js App", domain dp1.dulanprogiciel.studio). The deploy script
 * copies it to ~/dulan-one-v2/web/app.cjs and publishes the Vite build to
 * ~/dulan-one-v2/web/public.
 *
 * Zero dependencies: serves the built single-page app, sends every unknown
 * path to index.html, and caches hashed assets for a year.
 */
// CloudLinux counts every thread against the account's NPROC limit; keep libuv's pool small.
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || '2';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = process.env.DULAN_WEB_ROOT || path.join(__dirname, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

function resolveFile(urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath.split('?')[0]); } catch { return null; }
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep) && file !== ROOT) return null; // path traversal
  if (path.basename(file).startsWith('.')) return null; // dotfiles
  try { return fs.statSync(file).isFile() ? file : null; } catch { return null; }
}

http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }

  let file = resolveFile(req.url || '/');
  const isAsset = file && /\.[a-z0-9]+$/i.test(file) && !/(index\.html|theme-init\.js|sw\.js)$/.test(file);
  if (!file) {
    // A missing file with an extension is a real 404; anything else is an app route.
    if (/\.[a-z0-9]+$/i.test((req.url || '').split('?')[0])) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
    file = path.join(ROOT, 'index.html');
  }
  fs.stat(file, (err, st) => {
    if (err) { res.writeHead(503, { 'Content-Type': 'text/plain' }).end('Web app is not published yet.'); return; }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
}).listen(process.env.PORT || 3000);
