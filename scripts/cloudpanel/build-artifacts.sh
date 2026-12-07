#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Build the CloudPanel deploy artifacts (runs in GitHub Actions, not on the server).
#
# Produces, in the repo root:
#   api-artifact.tgz  backend/dist + ready-to-run backend/node_modules (production
#                     dependencies, Prisma CLI, Debian/Ubuntu engines) + prisma/
#   web-artifact.tgz  public/ (the Vite build) + web.cjs (static SPA server)
#
# Expects `npm ci`, `prisma generate`, the backend build and the Vite build to
# have run already.
# -----------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
STAGE="${RUNNER_TEMP:-/tmp}/dulan-cloudpanel"
TARGETS="debian-openssl-3.0.x,debian-openssl-1.1.x"
REV="${GITHUB_SHA:-$(git -C "$ROOT" rev-parse HEAD)}"

rm -rf "$STAGE"
mkdir -p "$STAGE/api/backend" "$STAGE/web"

# ---- API ---------------------------------------------------------------------
cp -R "$ROOT/backend/dist" "$ROOT/backend/prisma" "$STAGE/api/backend/"
printf '%s\n' "$REV" > "$STAGE/api/REVISION"

node - "$ROOT/backend/package.json" "$STAGE/api/backend/package.json" <<'NODE'
const fs = require('node:fs');
const [src, out] = process.argv.slice(2);
const pkg = JSON.parse(fs.readFileSync(src, 'utf8'));
const dependencies = { ...pkg.dependencies, prisma: pkg.devDependencies.prisma };
delete dependencies['@dulan/domain']; // bundled by esbuild
fs.writeFileSync(out, JSON.stringify({ name: 'dulan-backend-runtime', private: true, type: pkg.type, dependencies }, null, 2));
NODE

(
  cd "$STAGE/api/backend"
  PRISMA_CLI_BINARY_TARGETS="$TARGETS" \
    npm install --omit=dev --omit=optional --no-package-lock --no-audit --no-fund --loglevel=error
  node node_modules/prisma/build/index.js generate --schema prisma/schema.prisma >/dev/null
  find node_modules -type d -name .cache -prune -exec rm -rf {} +
  ls node_modules/.prisma/client | grep -q 'debian-openssl' \
    || { echo "Query engine for the server was not generated." >&2; exit 1; }
)
tar -czf "$ROOT/api-artifact.tgz" -C "$STAGE/api" REVISION backend

# ---- Web ---------------------------------------------------------------------
cp -R "$ROOT/frontend/dist" "$STAGE/web/public"
cp "$ROOT/deploy/cloudpanel/web.cjs" "$STAGE/web/web.cjs"
printf '%s\n' "$REV" > "$STAGE/web/REVISION"
tar -czf "$ROOT/web-artifact.tgz" -C "$STAGE/web" REVISION public web.cjs

echo "Built api-artifact.tgz ($(du -h "$ROOT/api-artifact.tgz" | cut -f1)) and web-artifact.tgz ($(du -h "$ROOT/web-artifact.tgz" | cut -f1))"
