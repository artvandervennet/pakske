#!/usr/bin/env bash
set -euo pipefail
# what this writes holds everyone's data and the site's secrets
umask 077

ENV_FILE="${ENV_FILE:-$HOME/.config/pakske.env}"
BACKUP_ENV_FILE="${BACKUP_ENV_FILE:-$HOME/.config/pakske-backup.env}"
STATE_DIR="${STATE_DIR:-$HOME/.local/share/pakske}"
KEEP_DAYS=30
# One name for every machine, so a new Pi goes on where the old one's backups stopped.
BACKUP_HOST=pakske

# shellcheck source=deploy/report.sh
. "$(dirname "$0")/report.sh"

say() { echo "$(date '+%F %T') $*"; }
fail() {
  say "BACKUP FAILED: $1"
  report pakske-backup fail "$1"
  exit 1
}
# Exit 2 for wrong settings, which pakske-backup.service does not try again.
unset_up() {
  say "BACKUP FAILED: $1"
  report pakske-backup fail "$1"
  exit 2
}

[ -r "$BACKUP_ENV_FILE" ] || unset_up "no settings at $BACKUP_ENV_FILE; copy deploy/backup-env.example there and fill it in"
# Each line is NAME=value and the value is taken as written: no quotes, and nothing in it is run.
while IFS= read -r line; do
  case "$line" in
    [A-Z]*=*) export "${line%%=*}=${line#*=}" ;;
  esac
done < "$BACKUP_ENV_FILE"
[ -n "${RESTIC_REPOSITORY:-}" ] || unset_up "RESTIC_REPOSITORY is empty in $BACKUP_ENV_FILE"
[ -n "${RESTIC_PASSWORD:-}${RESTIC_PASSWORD_FILE:-}" ] || unset_up "RESTIC_PASSWORD is empty in $BACKUP_ENV_FILE"
case "$RESTIC_REPOSITORY" in
  *'<'*) unset_up "RESTIC_REPOSITORY in $BACKUP_ENV_FILE still has a <placeholder> in it" ;;
  s3:*) [ -n "${AWS_ACCESS_KEY_ID:-}" ] && [ -n "${AWS_SECRET_ACCESS_KEY:-}" ] || unset_up "the bucket's keys are empty in $BACKUP_ENV_FILE" ;;
esac

read -r restic_version restic_sha < "$(dirname "$0")/restic-version"
restic="$STATE_DIR/restic/restic-$restic_version"
if [ ! -x "$restic" ]; then
  say "Installing restic $restic_version"
  file="restic_${restic_version}_linux_arm64.bz2"
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/$file" "https://github.com/restic/restic/releases/download/v$restic_version/$file" || fail "could not download restic $restic_version"
  echo "$restic_sha  $tmp/$file" | sha256sum -c --quiet || fail "restic $restic_version did not match its checksum"
  mkdir -p "$STATE_DIR/restic"
  bunzip2 -c "$tmp/$file" > "$restic.new"
  chmod +x "$restic.new"
  mv "$restic.new" "$restic"
  rm -rf "$tmp"
fi

if [ "${1:-}" = "restic" ]; then
  shift
  exec "$restic" "$@"
fi

mkdir -p "$STATE_DIR"
exec 9>"$STATE_DIR/backup.lock"
flock -n 9 || fail "another backup is still running"
report pakske-backup start

data_dir="$(sed -n 's/^NUXT_DATA_DIR=//p' "$ENV_FILE")"
[ -f "$data_dir/pakske.db" ] || fail "no database at $data_dir/pakske.db (NUXT_DATA_DIR in $ENV_FILE)"

# The copy of the database holds everyone's data, so only this user reads it.
staging="$STATE_DIR/backup"
mkdir -p "$staging"
chmod 700 "$staging"
rm -f "$staging/pakske.db"

# Copying pakske.db itself would miss whatever is still in pakske.db-wal; the Pi has no sqlite3 command.
"$STATE_DIR/node/current/bin/node" --no-warnings - "$data_dir/pakske.db" "$staging/pakske.db" > "$staging/accounts" <<'JS' || fail "could not copy the database"
const { DatabaseSync } = require('node:sqlite')
const [from, to] = process.argv.slice(2)
const live = new DatabaseSync(from)
live.exec('PRAGMA busy_timeout = 5000')
live.exec(`VACUUM INTO '${to.replaceAll("'", "''")}'`)
live.close()
const copy = new DatabaseSync(to, { readOnly: true })
const state = copy.prepare('PRAGMA integrity_check').get().integrity_check
if (state !== 'ok') throw new Error(`the copy is damaged: ${state}`)
console.log(`${copy.prepare('select count(*) as n from users').get().n} accounts`)
JS
mkdir -p "$data_dir/uploads"

status=0
"$restic" cat config > /dev/null 2>"$staging/restic.err" || status=$?
if [ "$status" = 10 ]; then
  say "Making the repository at $RESTIC_REPOSITORY"
  "$restic" init > /dev/null || fail "could not make the repository"
elif [ "$status" = 12 ]; then
  unset_up "RESTIC_PASSWORD in $BACKUP_ENV_FILE is not this repository's password"
elif [ "$status" != 0 ]; then
  fail "could not open the repository: $(tail -n 1 "$staging/restic.err")"
fi

"$restic" backup --quiet --host "$BACKUP_HOST" "$staging/pakske.db" "$ENV_FILE" "$data_dir/uploads" || fail "restic backup stopped with status $?"

# The privacy page promises that deleted data leaves the backups within thirty days.
"$restic" forget --quiet --host "$BACKUP_HOST" --keep-within "${KEEP_DAYS}d" --prune || fail "could not remove old backups"
"$restic" check --quiet || fail "the repository did not pass restic's check"

snapshots="$("$restic" snapshots --host "$BACKUP_HOST" --json | "$STATE_DIR/node/current/bin/node" -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).length')"
done_line="Backed up: $(cat "$staging/accounts"), $(find "$data_dir/uploads" -type f | wc -l | tr -d ' ') pictures. Backups in the repository: $snapshots."
say "$done_line"
report pakske-backup ok "$done_line"
