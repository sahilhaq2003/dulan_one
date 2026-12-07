#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Build and deploy Dulan One 2.0 on the HostArmada (cPanel / CloudLinux) server.
# Runs ON the server, from the git checkout. GitHub Actions triggers it over SSH
# with a deploy-only key; it can also be run by hand:
#
#   bash ~/repositories/dulan_one/scripts/deploy-hostarmada.sh
#
# It touches only:
#   $REPO      the git checkout (reset to origin/main)
#   $RUNTIME   ~/dulan-one-v2, which holds the two cPanel Node.js apps:
#                api/  -> dp1-api.dulanprogiciel.studio (backend, app.cjs)
#                web/  -> dp1.dulanprogiciel.studio     (web app, app.cjs + public/)
#              .env and storage/ are read, never overwritten.
# and the Dulan One 2.0 database (schema migrations + idempotent reference seed).
# -----------------------------------------------------------------------------
set -euo pipefail

# Everything lives in main() so bash parses the whole script before the
# `git reset` below can change this file on disk.
main() {
  local REPO="${DULAN_REPO:-$HOME/repositories/dulan_one}"
  local RUNTIME="${DULAN_RUNTIME:-$HOME/dulan-one-v2}"
  local BASE_PATH="${DULAN_BASE:-/}"
  local API_ORIGIN="${DULAN_API_ORIGIN:-https://dp1-api.dulanprogiciel.studio}"
  local WEB_ORIGIN="${DULAN_WEB_ORIGIN:-https://dp1.dulanprogiciel.studio}"
  local BRANCH="${DULAN_BRANCH:-main}"
  local LOCK="$RUNTIME/deploy.lock"

  log() { printf '\n[%s] %s\n' "$(date '+%H:%M:%S')" "$*"; }

  [ -f "$RUNTIME/.env" ] || { echo "Missing $RUNTIME/.env — server is not provisioned." >&2; exit 2; }
  exec 9>"$LOCK"
  flock -n 9 || { echo "Another deploy is running." >&2; exit 3; }

  log "Updating checkout ($BRANCH)"
  cd "$REPO"
  git fetch --quiet origin "$BRANCH"
  git reset --quiet --hard "origin/$BRANCH"
  git log --oneline -1

  log "Installing dependencies"
  npm ci --no-audit --no-fund --loglevel=error

  export DOTENV_CONFIG_PATH="$RUNTIME/.env"
  DATABASE_URL="$(grep -E '^DATABASE_URL=' "$RUNTIME/.env" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
  export DATABASE_URL

  log "Database: generate client + apply migrations"
  (cd backend && npx prisma generate >/dev/null && npx prisma migrate deploy)

  log "Building API"
  npm run build:fast -w @dulan/backend --silent

  log "Seeding reference data (idempotent: adds only what is missing)"
  (cd backend && node dist/seed/seed.js)

  log "Building web app (base $BASE_PATH, API $API_ORIGIN)"
  (cd frontend && VITE_BASE="$BASE_PATH" VITE_API_ORIGIN="$API_ORIGIN" npx vite build --logLevel warn)

  log "Publishing web app to $RUNTIME/web/public"
  mkdir -p "$RUNTIME/web/public" "$RUNTIME/web/tmp"
  rsync -a --delete frontend/dist/ "$RUNTIME/web/public/"
  cp deploy/hostarmada/web.cjs "$RUNTIME/web/app.cjs"
  touch "$RUNTIME/web/tmp/restart.txt"

  log "Restarting API"
  mkdir -p "$RUNTIME/api/tmp"
  cp deploy/hostarmada/app.cjs "$RUNTIME/api/app.cjs"
  touch "$RUNTIME/api/tmp/restart.txt"

  log "Health check"
  local ok=""
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if curl -fsS --max-time 20 "$API_ORIGIN/api/health/ready" >/dev/null 2>&1; then ok=1; break; fi
    sleep 3
  done
  [ -n "$ok" ] || { echo "API health check FAILED — check $RUNTIME/api/stderr.log and the Node.js app in cPanel." >&2; exit 4; }
  curl -fsS --max-time 20 "$WEB_ORIGIN$BASE_PATH" | grep -q '<div id="root"' \
    || { echo "Web app check FAILED — check the dp1.dulanprogiciel.studio Node.js app in cPanel." >&2; exit 5; }
  log "Deploy complete: API healthy at $API_ORIGIN, web app at $WEB_ORIGIN$BASE_PATH"
}

main "$@"
exit $?
