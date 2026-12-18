#!/usr/bin/env bash
# Puts one FestiPlus (Access-Control) build live on this server:
# verify, install, back up the DB (production), migrate, switch, health-check the API and the site.
# A failed check puts the previous release back, so a bad build never stays live.
#
#   activate.sh <app-root> <app-root>/incoming/access-control-<id>.tgz [--backup-db]
#
# Layout: <app-root>/releases/<id>/{backend,frontend/dist,deploy}, <app-root>/current -> the live one,
# <app-root>/shared/{.env,logs} linked into every release's backend/.
# nginx serves <app-root>/current/frontend/dist and proxies /api to the backend; the site checked is the one
# whose nginx root that is, so no address is written here. The last line printed is "site: https://<host>".
# Jenkins pipes this over ssh; each release also carries a copy in deploy/.
set -euo pipefail

APP_ROOT=${1:?usage: activate.sh <app-root> <tarball> [--backup-db]}
TARBALL=${2:?usage: activate.sh <app-root> <tarball> [--backup-db]}
BACKUP_DB=false
[[ ${3:-} == --backup-db ]] && BACKUP_DB=true
BACKUP_ROOT=${BACKUP_ROOT:-$APP_ROOT/backups/db}
KEEP_RELEASES=${KEEP_RELEASES:-5}
KEEP_BACKUPS=${KEEP_BACKUPS:-10}
HEALTH_TIMEOUT=${HEALTH_TIMEOUT:-60}
PM2_NAME=access-control-backend
export NPM_CONFIG_UPDATE_NOTIFIER=false

log() { printf '[activate %s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

[[ -d $APP_ROOT/releases ]] || die "$APP_ROOT/releases does not exist"
[[ -f $APP_ROOT/shared/.env ]] || die "no $APP_ROOT/shared/.env"
[[ -f $TARBALL && -f $TARBALL.sha256 ]] || die "missing $TARBALL or its .sha256"

# one deploy or rollback at a time
exec 9>"$APP_ROOT/.deploy.lock"
flock -n 9 || die "another deploy or rollback is running"

NAME=$(basename "$TARBALL" .tgz)
ID=${NAME#access-control-}
[[ $ID =~ ^[0-9]{14}-b[0-9]+-[0-9a-f]{7,40}$ ]] || die "unexpected release id '$ID'"
REL=$(readlink -f "$APP_ROOT/releases")/$ID
PREV=
[[ -L $APP_ROOT/current ]] && PREV=$(readlink -f "$APP_ROOT/current")

# the https server block whose root is current/frontend/dist (server_name comes before root in it)
HOST=$(awk -v want="$APP_ROOT/current/frontend/dist;" '
  $1 == "server_name" { name = $2; sub(/;$/, "", name) }
  $1 == "root" && $2 == want { print name; exit }' /etc/nginx/sites-enabled/*)
[[ $HOST =~ ^[a-z0-9.-]+$ ]] || die "no nginx site has 'root $APP_ROOT/current/frontend/dist;'"
SITE=https://$HOST

log "verifying $NAME.tgz"
(cd "$(dirname "$TARBALL")" && sha256sum --quiet -c "$NAME.tgz.sha256") || die "checksum mismatch"
[[ $PREV == "$REL" ]] && die "release $ID is already live"

rm -rf "${REL:?}"
mkdir -p "$REL"
tar -xzf "$TARBALL" -C "$REL" --no-same-owner
[[ -f $REL/backend/src/app.js && -f $REL/frontend/dist/index.html ]] || die "the package lacks backend/ or frontend/dist/"
mkdir -p "$APP_ROOT/shared/logs"
ln -sfn "$APP_ROOT/shared/.env" "$REL/backend/.env"
ln -sfn "$APP_ROOT/shared/logs" "$REL/backend/logs"
chmod -R a+rX "$REL/frontend"

# anything that fails before the switch leaves the live release alone; just drop the half-made one
SWITCHED=false
cleanup_unswitched() { local rc=$?; if ((rc != 0)) && ! $SWITCHED; then rm -rf "${REL:?}"; fi; }
trap cleanup_unswitched EXIT

log "installing backend dependencies"
cd "$REL/backend"
npm ci --omit=dev --no-audit --no-fund --loglevel=error

PORT=$(node -e "require('dotenv').config({ path: '.env', quiet: true }); process.stdout.write(process.env.APP_PORT || '')")
[[ $PORT =~ ^[0-9]+$ ]] || die "APP_PORT is not set in $APP_ROOT/shared/.env"

if $BACKUP_DB; then
  log "backing up the database before migrating"
  mkdir -p "$BACKUP_ROOT"
  chmod 700 "$BACKUP_ROOT"
  CNF=$(mktemp)
  chmod 600 "$CNF"
  # credentials go through a 600 file, never the command line, where ps would show them.
  # Values are quoted: in an option file an unquoted # starts a comment (production's password has one).
  DB=$(node -e "
    require('dotenv').config({ path: '.env', quiet: true })
    const e = process.env
    const q = (v) => '\"' + String(v).replace(/\\\\/g, '\\\\\\\\').replace(/\"/g, '\\\\\"') + '\"'
    require('fs').writeFileSync(process.argv[1], '[client]\nuser=' + q(e.DB_USERNAME) + '\npassword=' + q(e.DB_PASSWORD) +
      '\nhost=' + q(e.DB_HOST) + '\nport=' + (e.DB_PORT || 3306) + '\n')
    process.stdout.write(e.DB_DATABASE || '')
  " "$CNF")
  [[ $DB =~ ^[A-Za-z0-9_]+$ ]] || { rm -f "$CNF"; die "DB_DATABASE is not set in $APP_ROOT/shared/.env"; }
  OUT=$BACKUP_ROOT/$(date -u +%Y%m%d%H%M%S)-$ID-$DB.sql.gz
  if ! mysqldump --defaults-extra-file="$CNF" --single-transaction --no-tablespaces --routines --triggers "$DB" | gzip > "$OUT"; then
    rm -f "$CNF" "$OUT"
    die "database backup failed; not migrating"
  fi
  rm -f "$CNF"
  chmod 600 "$OUT"
  log "backup: $OUT ($(du -h "$OUT" | cut -f1))"
  find "$BACKUP_ROOT" -maxdepth 1 -name '*.sql.gz' | sort | head -n -"$KEEP_BACKUPS" | xargs -r rm -f
fi

# migrations land before the switch, so they must suit the release still running too (additive changes)
log "applying migrations"
npm run --silent migrate || die "migrations failed (see above); the live release was not switched"

switch_to() {
  ln -sfn "$1" "$APP_ROOT/current.tmp"
  mv -Tf "$APP_ROOT/current.tmp" "$APP_ROOT/current"
}

reload() {
  pm2 startOrReload "$APP_ROOT/current/deploy/ecosystem.config.cjs" --update-env >/dev/null
}

# the API is up from the release just switched to, and the site serves that release's page, script and API
healthy() {
  local deadline=$((SECONDS + HEALTH_TIMEOUT)) pid
  while ((SECONDS < deadline)); do
    pid=$(pm2 pid "$PM2_NAME" 2>/dev/null | tail -1 || true)
    if [[ -n $pid && $pid != 0 && $(readlink -f "/proc/$pid/cwd" 2>/dev/null) == "$1/backend" ]] &&
      curl -sf --max-time 5 "http://127.0.0.1:$PORT/api/health" | grep -q '"status":"ok"'; then
      site_ok "$1" && return 0
    fi
    sleep 2
  done
  return 1
}

# through this server's own nginx (--resolve), whatever DNS or a CDN in front would answer
site_ok() {
  local body asset
  body=$(curl -sf --max-time 10 --resolve "$HOST:443:127.0.0.1" -H 'Cache-Control: no-cache' "$SITE/") || return 1
  [[ $body == "$(cat "$1/frontend/dist/index.html")" ]] || return 1
  asset=$(grep -oE '/assets/index-[^"]+\.js' "$1/frontend/dist/index.html" | head -1)
  [[ -n $asset ]] && curl -sf --max-time 10 --resolve "$HOST:443:127.0.0.1" -o /dev/null "$SITE$asset" || return 1
  curl -sf --max-time 10 --resolve "$HOST:443:127.0.0.1" "$SITE/api/health" | grep -q '"status":"ok"'
}

log "switching to $ID"
SWITCHED=true
switch_to "$REL"
reload

if ! healthy "$REL"; then
  log "health check failed for $ID; recent logs:"
  pm2 logs "$PM2_NAME" --lines 30 --nostream 2>&1 | tail -30 || true
  if [[ -n $PREV && -d $PREV ]]; then
    log "rolling back to $(basename "$PREV")"
    switch_to "$PREV"
    reload
    if healthy "$PREV"; then log "previous release is healthy again"; else log "previous release is NOT healthy either"; fi
    # a failed release must never be what "roll back to the previous one" lands on
    rm -rf "${REL:?}"
  fi
  die "release $ID did not become healthy within ${HEALTH_TIMEOUT}s"
fi

pm2 save --force >/dev/null
log "live: $ID (API on port $PORT, site $SITE)"

# keep the newest releases plus whatever is live
LIVE=$(readlink -f "$APP_ROOT/current")
find "$(readlink -f "$APP_ROOT/releases")" -mindepth 1 -maxdepth 1 -type d | sort | head -n -"$KEEP_RELEASES" |
  while read -r old; do
    if [[ $old != "$LIVE" ]]; then rm -rf "${old:?}"; fi
  done
rm -f "$TARBALL" "$TARBALL.sha256"
echo "site: $SITE"
