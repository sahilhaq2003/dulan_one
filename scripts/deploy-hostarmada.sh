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
#   $WEBROOT   the /dp1 web folder (replaced by the new build)
#   $RUNTIME   ~/dulan-one-v2 (start file + restart flag; .env/storage are read, never overwritten)
# and the Dulan One 2.0 database (schema migrations + idempotent reference seed).
# -----------------------------------------------------------------------------
set -euo pipefail

# Everything lives in main() so bash parses the whole script before the
# `git reset` below can change this file on disk.
main() {
  local REPO="${DULAN_REPO:-$HOME/repositories/dulan_one}"
  local RUNTIME="${DULAN_RUNTIME:-$HOME/dulan-one-v2}"
  local WEBROOT="${DULAN_WEBROOT:-$HOME/dulanprogiciel.studio/dp1}"
  local BASE_PATH="${DULAN_BASE:-/dp1/}"
  local API_ORIGIN="${DULAN_API_ORIGIN:-https://dp1-api.dulanprogiciel.studio}"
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

  log "Publishing web app to $WEBROOT"
  mkdir -p "$WEBROOT"
  rsync -a --delete --exclude '.well-known' frontend/dist/ "$WEBROOT/"
  cp deploy/hostarmada/dp1.htaccess "$WEBROOT/.htaccess"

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
  if [ -n "$ok" ]; then log "Deploy complete: API healthy, web app at https://dulanprogiciel.studio$BASE_PATH"; else echo "API health check FAILED — check $RUNTIME/api/stderr.log and the Node.js app in cPanel." >&2; exit 4; fi
}

main "$@"
exit $?
