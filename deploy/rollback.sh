#!/usr/bin/env bash
# Points FestiPlus back at an earlier release: the frontend at once (nginx follows the symlink), the API by a
# pm2 reload. Migrations are not undone; they are additive, so an older release runs on the newer schema.
#
#   rollback.sh <app-root>              # the release before the live one
#   rollback.sh <app-root> <release-id> # a specific one, from `ls <app-root>/releases`
set -euo pipefail

APP_ROOT=${1:?usage: rollback.sh <app-root> [release-id]}
PM2_NAME=access-control-backend
HEALTH_TIMEOUT=${HEALTH_TIMEOUT:-60}

log() { printf '[rollback %s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

exec 9>"$APP_ROOT/.deploy.lock"
flock -n 9 || die "another deploy or rollback is running"

RELEASES=$(readlink -f "$APP_ROOT/releases")
LIVE=$(readlink -f "$APP_ROOT/current")
mapfile -t ALL < <(find "$RELEASES" -mindepth 1 -maxdepth 1 -type d | sort)

if [[ -n ${2:-} ]]; then
  [[ $2 =~ ^[0-9]{14}-b[0-9]+-[0-9a-f]{7,40}$ ]] || die "'$2' is not a release id"
  TARGET=$RELEASES/$2
  [[ -d $TARGET ]] || die "no release '$2'; have: $(printf '%s ' "${ALL[@]##*/}")"
else
  TARGET=
  for i in "${!ALL[@]}"; do
    if [[ ${ALL[$i]} == "$LIVE" ]] && ((i > 0)); then TARGET=${ALL[$((i - 1))]}; fi
  done
  [[ -n $TARGET ]] || die "no release older than the live one ($(basename "$LIVE"))"
fi
[[ $TARGET == "$LIVE" ]] && die "$(basename "$TARGET") is already live"
[[ -f $TARGET/frontend/dist/index.html && -d $TARGET/backend/node_modules ]] || die "$(basename "$TARGET") is incomplete"

PORT=$(cd "$TARGET/backend" && node -e "require('dotenv').config({ path: '.env', quiet: true }); process.stdout.write(process.env.APP_PORT || '')")
[[ $PORT =~ ^[0-9]+$ ]] || die "APP_PORT is not set in $APP_ROOT/shared/.env"

ln -sfn "$TARGET" "$APP_ROOT/current.tmp"
mv -Tf "$APP_ROOT/current.tmp" "$APP_ROOT/current"
pm2 startOrReload "$APP_ROOT/current/deploy/ecosystem.config.cjs" --update-env >/dev/null

deadline=$((SECONDS + HEALTH_TIMEOUT))
while ((SECONDS < deadline)); do
  pid=$(pm2 pid "$PM2_NAME" 2>/dev/null | tail -1 || true)
  if [[ -n $pid && $pid != 0 && $(readlink -f "/proc/$pid/cwd" 2>/dev/null) == "$TARGET/backend" ]] &&
    curl -sf --max-time 5 "http://127.0.0.1:$PORT/api/health" | grep -q '"status":"ok"'; then
    pm2 save --force >/dev/null
    log "live: $(basename "$TARGET") (was $(basename "$LIVE"))"
    exit 0
  fi
  sleep 2
done
die "$(basename "$TARGET") is switched in but its API is not healthy after ${HEALTH_TIMEOUT}s; check pm2 logs $PM2_NAME"
