#!/usr/bin/env bash
# Saves the database and every media file into one new folder.
#   DATABASE_URL=... MEDIA_DIR=... scripts/backup.sh [folder to put backups in, default ./backups]
# Safe to run while the site is up. Needs pg_dump, the same version as the database or newer.
set -Eeuo pipefail
step="starting"
finished=no
work=""
trap 'code=$?; [ "$finished" = yes ] || { rm -rf ${work:+"$work"}; echo "BACKUP FAILED while $step. No backup was saved." >&2; exit $((code ? code : 1)); }' EXIT

step="reading settings"
: "${DATABASE_URL:?is not set}"
: "${MEDIA_DIR:?is not set}"
[ -d "$MEDIA_DIR" ] || { echo "MEDIA_DIR ($MEDIA_DIR) is not a folder." >&2; exit 1; }

into="${1:-backups}"
name="blazetv-$(date -u +%Y%m%dT%H%M%SZ)"
umask 077   # the database holds email addresses
mkdir -p "$into"
mkdir "$into/$name.unfinished"
work="$into/$name.unfinished"

# The database goes first: every file it mentions is already on the disk when the files are copied.
step="copying the database"
pg_dump --format=custom --no-owner --no-privileges --file="$work/database.dump" "$DATABASE_URL"

step="copying the media files"
# tar's exit code 1 only means a file changed while it was read, such as an upload still arriving.
code=0
tar -C "$MEDIA_DIR" -cf "$work/media.tar" . || code=$?
[ "$code" -le 1 ]

step="writing the checksums"
(cd "$work" && sha256sum database.dump media.tar > SHA256SUMS)

step="reading the backup back"
pg_restore --list "$work/database.dump" > /dev/null
tar -tf "$work/media.tar" > /dev/null

step="finishing"
mv "$work" "$into/$name"
finished=yes
echo "Backup saved in $into/$name ($(du -sh "$into/$name" | cut -f1))"
echo "Copy that folder to another machine: a backup on the same disk is lost with the disk."
