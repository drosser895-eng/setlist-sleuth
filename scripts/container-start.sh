#!/usr/bin/env bash
# Entry point of the Docker image. Hosts mount disks as root, so make the media disk writable, then stop being root.
set -euo pipefail
: "${MEDIA_DIR:=/media}"
# Render tells the container its own address; use it unless PUBLIC_URL was set by hand.
export MEDIA_DIR PUBLIC_URL="${PUBLIC_URL:-${RENDER_EXTERNAL_URL:-}}"
if [ "$(id -u)" = 0 ]; then
  mkdir -p "$MEDIA_DIR"
  [ "$(stat -c %U "$MEDIA_DIR")" = node ] || chown -R node:node "$MEDIA_DIR"
  export HOME=/home/node
  exec setpriv --reuid=node --regid=node --init-groups --no-new-privs "$@"
fi
exec "$@"
