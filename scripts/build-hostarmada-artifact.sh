#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Build the HostArmada deploy artifact (runs in GitHub Actions, not on the server).
#
# The HostArmada account runs under CloudLinux LVE limits (process count,
# memory, IO). `npm ci` of the whole monorepo on the server goes over those
# limits and gets killed. So everything that needs npm happens here, and the
# artifact carries a ready-to-run backend/node_modules with production
# dependencies only, the Prisma CLI for `migrate deploy`, and the Prisma query
# and schema engines for the CloudLinux (RHEL) targets. The server only
# extracts it.
#
# Expects `npm ci`, `prisma generate`, the backend build and the Vite build
# to have run already. Writes deploy-artifact.tgz in the repo root.
# -----------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STAGE="${RUNNER_TEMP:-/tmp}/dulan-artifact"
TARGETS="rhel-openssl-1.0.x,rhel-openssl-1.1.x,rhel-openssl-3.0.x"

rm -rf "$STAGE"
mkdir -p "$STAGE/backend" "$STAGE/frontend"
cp -R "$ROOT/backend/dist" "$ROOT/backend/prisma" "$STAGE/backend/"
cp -R "$ROOT/frontend/dist" "$STAGE/frontend/"
printf '%s\n' "${GITHUB_SHA:-$(git -C "$ROOT" rev-parse HEAD)}" > "$STAGE/REVISION"

# Runtime package.json: the backend's dependencies (minus the workspace
# package, which esbuild already bundled) plus the Prisma CLI.
node - "$ROOT/backend/package.json" "$STAGE/backend/package.json" <<'NODE'
const fs = require('node:fs');
const [src, out] = process.argv.slice(2);
const pkg = JSON.parse(fs.readFileSync(src, 'utf8'));
const dependencies = { ...pkg.dependencies, prisma: pkg.devDependencies.prisma };
delete dependencies['@dulan/domain'];
fs.writeFileSync(out, JSON.stringify({ name: 'dulan-backend-runtime', private: true, type: pkg.type, dependencies }, null, 2));
NODE

cd "$STAGE/backend"
# PRISMA_CLI_BINARY_TARGETS makes @prisma/engines download the schema engine
# for the server too, so `prisma migrate deploy` never downloads anything there.
PRISMA_CLI_BINARY_TARGETS="$TARGETS" \
  npm install --omit=dev --omit=optional --no-package-lock --no-audit --no-fund --loglevel=error
node node_modules/prisma/build/index.js generate --schema prisma/schema.prisma >/dev/null

# Trim: the runtime only loads the query engine from .prisma/client, and
# `migrate deploy` only needs the schema engine. Drop duplicate query engines,
# engines for the CI machine's own platform, and leftover download temp files.
rm -f node_modules/@prisma/engines/libquery_engine-* node_modules/@prisma/engines/query_engine-* \
      node_modules/prisma/libquery_engine-* node_modules/prisma/query_engine-* \
      node_modules/@prisma/engines/*.tmp* node_modules/.prisma/client/*.tmp*
find node_modules/@prisma/engines node_modules/.prisma/client -maxdepth 1 -type f \
  \( -name 'schema-engine-*' -o -name 'libquery_engine-*' -o -name 'query_engine-*' \) \
  ! -name '*rhel-openssl-*' -delete
# Prisma's engine download cache (a second copy of every engine).
find node_modules -type d -name .cache -prune -exec rm -rf {} +

ls node_modules/@prisma/engines | grep -q 'schema-engine-rhel-openssl' \
  || { echo "Schema engine for the server was not downloaded." >&2; exit 1; }
ls node_modules/.prisma/client | grep -q 'libquery_engine-rhel-openssl' \
  || { echo "Query engine for the server was not generated." >&2; exit 1; }

tar -czf "$ROOT/deploy-artifact.tgz" -C "$STAGE" REVISION backend/dist backend/node_modules frontend/dist
echo "Built $ROOT/deploy-artifact.tgz ($(du -h "$ROOT/deploy-artifact.tgz" | cut -f1))"
