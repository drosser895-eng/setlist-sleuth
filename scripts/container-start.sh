#!/usr/bin/env bash
# Entry point of the Docker image. Hosts mount disks as root, so make the media disk writable, then stop being root.
set -euo pipefail
: "${MEDIA_DIR:=/media}"
# Render tells the container its own address; use it unless PUBLIC_URL was set by hand.
export MEDIA_DIR PUBLIC_URL="${PUBLIC_URL:-${RENDER_EXTERNAL_URL:-}}"
# This server only speaks http, so an https address always means a proxy in front.
if [[ "$PUBLIC_URL" == https://* && "${TRUST_PROXY:-0}" == 0 ]]; then
  echo "TRUST_PROXY is 0, but PUBLIC_URL is https, so there is a proxy in front. Set TRUST_PROXY to the number of proxies (1 for a single one). Otherwise all visitors look like one and most views are not counted." >&2
  exit 1
fi
if [ "$(id -u)" = 0 ]; then
  mkdir -p "$MEDIA_DIR"
  [ "$(stat -c %U "$MEDIA_DIR")" = node ] || chown -R node:node "$MEDIA_DIR"
  export HOME=/home/node
  exec setpriv --reuid=node --regid=node --init-groups --no-new-privs "$@"
fi
exec "$@"
