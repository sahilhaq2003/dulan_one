#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Deploy Dulan One 2.0 on the HostArmada (cPanel / CloudLinux) server.
# GitHub Actions builds the artifact (scripts/build-hostarmada-artifact.sh,
# including node_modules) and sends it over SSH; the server never runs npm. It only
# extracts, migrates, seeds, publishes and restarts. It can also
# be run ON the server from the git checkout after an artifact has been uploaded.
# GitHub Actions triggers it over SSH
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

receive_artifact() {
  local runtime="${DULAN_RUNTIME:-$HOME/dulan-one-v2}"
  local incoming="$runtime/incoming"
  local artifact="$incoming/deploy-artifact.tgz"
  local temporary="$artifact.$$"
  local entry

  mkdir -p "$incoming"
  umask 077
  trap 'rm -f "$temporary"' EXIT
  cat > "$temporary"
  [ -s "$temporary" ] || { echo "Empty deploy artifact." >&2; exit 6; }
  tar -tzf "$temporary" >/dev/null
  while IFS= read -r entry; do
    case "$entry" in
      REVISION|backend/dist|backend/dist/*|backend/node_modules|backend/node_modules/*|frontend/dist|frontend/dist/*) ;;
      *) echo "Unexpected path in deploy artifact: $entry" >&2; exit 6 ;;
    esac
  done < <(tar -tzf "$temporary")
  mv -f "$temporary" "$artifact"
  trap - EXIT
  echo "Deploy artifact received."
}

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
  local ARTIFACT="$RUNTIME/incoming/deploy-artifact.tgz"

  log() { printf '\n[%s] %s\n' "$(date '+%H:%M:%S')" "$*"; }

  [ -f "$RUNTIME/.env" ] || { echo "Missing $RUNTIME/.env — server is not provisioned." >&2; exit 2; }
  exec 9>"$LOCK"
  flock -n 9 || { echo "Another deploy is running." >&2; exit 3; }

  log "Updating checkout ($BRANCH)"
  cd "$REPO"
  git fetch --quiet origin "$BRANCH"
  git reset --quiet --hard "origin/$BRANCH"
  git log --oneline -1

  [ -s "$ARTIFACT" ] || { echo "Missing deploy artifact: $ARTIFACT" >&2; exit 6; }
  local artifact_revision
  artifact_revision="$(tar -xOzf "$ARTIFACT" REVISION | tr -d '\r\n')"
  [ "$artifact_revision" = "$(git rev-parse HEAD)" ] \
    || { echo "Deploy artifact revision does not match the checkout." >&2; exit 6; }

  # No npm on the server: the account runs under CloudLinux LVE limits
  # (NPROC, PMEM, IO; https://docs.cloudlinux.com/cloudlinuxos/limits/) and
  # `npm ci` goes over them and is killed. CI ships a ready backend/node_modules
  # with production dependencies, the Prisma CLI and the RHEL engines.
  log "Extracting prebuilt API, dependencies and web app"
  rm -rf backend/dist backend/node_modules frontend/dist
  tar -xzf "$ARTIFACT" --no-same-owner --no-same-permissions -C "$REPO"
  # Keep Node and the Prisma engines to a few threads so they stay under NPROC.
  export UV_THREADPOOL_SIZE=2 NODE_OPTIONS="--v8-pool-size=2"
  export PRISMA_HIDE_UPDATE_MESSAGE=1 CHECKPOINT_DISABLE=1

  export DOTENV_CONFIG_PATH="$RUNTIME/.env"
  DATABASE_URL="$(grep -E '^DATABASE_URL=' "$RUNTIME/.env" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
  export DATABASE_URL

  log "Database: apply migrations"
  (cd backend && node node_modules/prisma/build/index.js migrate deploy)

  log "Seeding reference data (idempotent: adds only what is missing)"
  (cd backend && node dist/seed/seed.js)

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

case "${SSH_ORIGINAL_COMMAND:-}" in
  upload) receive_artifact; exit 0 ;;
  deploy) ;;
  *)
    case "${1:-deploy}" in
      upload) receive_artifact; exit 0 ;;
      deploy) ;;
      *) echo "Usage: $0 [upload|deploy]" >&2; exit 64 ;;
    esac
    ;;
esac

main
exit $?
