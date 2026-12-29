#!/usr/bin/env bash
# Puts a backup made by scripts/backup.sh back. Stop the site first.
#   DATABASE_URL=... MEDIA_DIR=... scripts/restore.sh backups/blazetv-20270101T000000Z [--replace]
# Without --replace it only fills an empty database and an empty media folder.
set -Eeuo pipefail
step="starting"
finished=no
trap 'code=$?; [ "$finished" = yes ] || { echo "RESTORE FAILED while $step." >&2; exit $((code ? code : 1)); }' EXIT
stop() { echo "$1" >&2; exit 1; }

step="reading settings"
: "${DATABASE_URL:?is not set}"
: "${MEDIA_DIR:?is not set}"
from="${1:-}"
replace="${2:-}"
[ -d "$from" ] || stop "Say which backup folder to restore."
[ -z "$replace" ] || [ "$replace" = --replace ] || stop "Don't know the option $replace. The only one is --replace."
from="$(cd "$from" && pwd)"
ask() { psql "$DATABASE_URL" -XAtq -v ON_ERROR_STOP=1 -c "$1"; }

step="checking the backup is complete and unchanged"
(cd "$from" && sha256sum --check --strict --quiet SHA256SUMS)

step="checking the site is stopped"
# Only programs count, not the database's own clean-up. One that has just stopped can take a moment to go.
for try in 1 2 3 4; do
  others="$(ask "select count(*) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid() and backend_type = 'client backend'")"
  [ "$others" = 0 ] && break
  [ "$try" = 4 ] && stop "Something is still using the database. Stop the site, then run this again."
  sleep 1
done

step="checking what is there now"
mkdir -p "$MEDIA_DIR"
if [ "$replace" != --replace ]; then
  tables="$(ask "select count(*) from pg_tables where schemaname = 'public'")"
  [ "$tables" = 0 ] || stop "The database already has data in it. Add --replace to delete it and use the backup."
  [ -z "$(ls -A "$MEDIA_DIR")" ] || stop "$MEDIA_DIR already has files in it. Add --replace to delete them and use the backup."
fi

step="unpacking the media files"
new="$MEDIA_DIR/.restoring"
rm -rf "$new"
mkdir "$new"
tar -C "$new" -xf "$from/media.tar"

step="restoring the database"
# One transaction: if any of it fails, the old database is still there.
{
  echo 'set client_min_messages = warning; drop schema public cascade; create schema public; grant usage on schema public to public;'
  # A newer pg_dump writes a setting that an older database doesn't know. It isn't needed.
  pg_restore --no-owner --no-privileges --file=- "$from/database.dump" | sed '1,40{/^SET transaction_timeout = 0;$/d;}'
} | psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 --single-transaction > /dev/null

step="putting the media files in place"
find "$MEDIA_DIR" -mindepth 1 -maxdepth 1 ! -name .restoring -exec rm -rf {} +
find "$new" -mindepth 1 -maxdepth 1 -exec mv -t "$MEDIA_DIR" {} +
rmdir "$new"

step="counting what came back"
users="$(ask 'select count(*) from users')"
videos="$(ask 'select count(*) from videos')"
finished=yes
echo "Restored $users accounts, $videos videos and $(find "$MEDIA_DIR" -type f | wc -l) media files. You can start the site."
