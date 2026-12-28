#!/usr/bin/env bash
# Puts the code in this folder live on this machine.
#
# It builds and tests the new version, runs it on a spare port, checks a real page, and only then restarts the
# live site. If any step fails it stops there, says which step, and exits with an error. The live site is not
# restarted unless every check before that passed.
#
# Settings come from the environment, or from a .env file in this folder. See .env.example.
set -Eeuo pipefail

# There were 203 tests when this was set. Far fewer means test files are missing, and "0 failed" would prove nothing.
# Raise it as tests are added.
MIN_TESTS=180

cd "$(dirname "${BASH_SOURCE[0]}")/.."

step="start"
trial_pid=""
work="$(mktemp -d)"
finished=no
on_exit() {
  code=$?
  if [ -n "$trial_pid" ]; then kill "$trial_pid" 2>/dev/null || true; wait "$trial_pid" 2>/dev/null || true; fi
  if [ "$finished" != yes ]; then
    if [ -s "$work/server.log" ]; then echo "--- last lines from the new version" >&2; tail -20 "$work/server.log" >&2; fi
    echo >&2
    echo "DEPLOY FAILED at step: $step" >&2
    [ "$code" -ne 0 ] || code=1
  fi
  rm -rf "$work"
  exit "$code"
}
trap on_exit EXIT
begin() { step="$1"; echo; echo "== $step"; }
fail() { echo "$1" >&2; exit 1; }

# Waits for /healthz to say the server and its database are fine.
wait_until_healthy() {
  local url="$1" i
  for i in $(seq 1 "${HEALTH_WAIT_SECONDS:-60}"); do
    if [ "$(curl -fsS --max-time 5 "$url/healthz" 2>/dev/null)" = '{"ok":true}' ]; then return 0; fi
    if [ -n "$trial_pid" ] && ! kill -0 "$trial_pid" 2>/dev/null; then fail "The new version stopped by itself."; fi
    sleep 1
  done
  fail "$url/healthz did not answer {\"ok\":true} within ${HEALTH_WAIT_SECONDS:-60} seconds."
}

# Loads the home page and its script, asks for real answers from the database, then opens the page in a browser.
check_pages() {
  local url="$1" script
  curl -fsS --max-time 15 "$url/" -o "$work/page.html" || fail "The home page did not load."
  grep -q 'id="root"' "$work/page.html" || fail "The home page is not the BlazeTV app."
  script="$(grep -oE 'src="/assets/[^"]+\.js"' "$work/page.html" | head -1 | cut -d'"' -f2 || true)"
  [ -n "$script" ] || fail "The home page has no app script in it."
  grep -qF "$script" "$work/build/index.html" || fail "The home page is from another version."
  curl -fsS --max-time 15 "$url$script" -o "$work/app.js" || fail "The app script $script did not load."
  cmp -s "$work/app.js" "$work/build$script" || fail "The app script $script is not the one that was built."
  curl -fsS --max-time 15 "$url/api/videos" | node -e '
    let s = ""; process.stdin.on("data", (d) => { s += d; }).on("end", () => {
      const b = JSON.parse(s); if (!Array.isArray(b.videos) || !Number.isInteger(b.total)) process.exit(1); });
  ' || fail "The list of videos (/api/videos) did not come back."
  curl -fsS --max-time 15 "$url/api/numbers" | node -e '
    let s = ""; process.stdin.on("data", (d) => { s += d; }).on("end", () => {
      const b = JSON.parse(s); if (!Number.isInteger(b.total?.views)) process.exit(1); });
  ' || fail "The public numbers (/api/numbers) did not come back."
  node scripts/check-page.js "$url/"
}

begin "settings"
if [ -f .env ]; then set -a; . ./.env; set +a; fi
missing=()
for name in DATABASE_URL TEST_DATABASE_URL PUBLIC_URL MEDIA_DIR RESTART_COMMAND; do
  [ -n "${!name:-}" ] || missing+=("$name")
done
[ ${#missing[@]} -eq 0 ] || fail "Missing settings: ${missing[*]}. See .env.example."
[[ "$PUBLIC_URL" == http://* || "$PUBLIC_URL" == https://* ]] || fail "PUBLIC_URL must start with https://"
PUBLIC_URL="${PUBLIC_URL%/}"
[[ "${TRUST_PROXY:=0}" =~ ^[0-9]+$ ]] || fail "TRUST_PROXY must be a whole number, not \"$TRUST_PROXY\"."
proxy_help="Set TRUST_PROXY in .env to the number of proxies in front of BlazeTV (1 for a single nginx or Caddy). With 0, all visitors look like one and most views are not counted."
# The server only speaks http, so an https address always means a proxy in front.
[[ "$PUBLIC_URL" != https://* || "$TRUST_PROXY" -gt 0 ]] || fail "TRUST_PROXY is 0, but PUBLIC_URL is https, so there is a proxy in front. $proxy_help"
[ "$DATABASE_URL" != "$TEST_DATABASE_URL" ] || fail "TEST_DATABASE_URL must not be the live database."
for tool in node npm curl ffmpeg ffprobe; do command -v "$tool" >/dev/null || fail "$tool is not installed."; done
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' || fail "Node 22 or newer is needed; this is $(node -v)."
[ -d "$MEDIA_DIR" ] && [ -w "$MEDIA_DIR" ] || fail "MEDIA_DIR ($MEDIA_DIR) is not a folder this user can write to."
node scripts/check-page.js
export NODE_ENV=production DATABASE_URL PUBLIC_URL MEDIA_DIR TRUST_PROXY

begin "install"
npm ci --include=dev

begin "build"
npx vite build --outDir "$work/build" --emptyOutDir
[ -s "$work/build/index.html" ] || fail "The build made no home page."

begin "tests"
env -u DATABASE_URL -u PUBLIC_URL -u MEDIA_DIR -u BUILD_DIR -u NODE_ENV -u PORT -u SMTP_URL -u MAIL_FROM -u TRUST_PROXY \
  TEST_DATABASE_URL="$TEST_DATABASE_URL" npm test 2>&1 | tee "$work/tests.log"
passed="$(grep -oE '(#|ℹ) pass [0-9]+' "$work/tests.log" | tail -1 | grep -oE '[0-9]+$' || true)"
[ "${passed:-0}" -ge "$MIN_TESTS" ] || fail "Only ${passed:-0} tests ran and passed; at least $MIN_TESTS should. Are test files missing?"

begin "database"
node server/migrate.js

begin "start-up"
trial_port="$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
trial="http://127.0.0.1:$trial_port"
PORT="$trial_port" BUILD_DIR="$work/build" RUN_WORKER=false node server/index.js > "$work/server.log" 2>&1 &
trial_pid=$!
sleep 1
kill -0 "$trial_pid" 2>/dev/null || fail "The new version did not start."

begin "health check"
wait_until_healthy "$trial"

begin "smoke test"
check_pages "$trial"
kill "$trial_pid"; wait "$trial_pid" 2>/dev/null || true
trial_pid=""

begin "restart"
rm -rf build
cp -R "$work/build" build
bash -c "$RESTART_COMMAND"

begin "live check"
sleep 1
wait_until_healthy "$PUBLIC_URL"
# BlazeTV never sends these headers; proxies do.
if [ "$TRUST_PROXY" -eq 0 ] && curl -fsS --max-time 15 -o /dev/null -D - "$PUBLIC_URL/healthz" | grep -iE '^(server|via):' >&2; then
  fail "TRUST_PROXY is 0, but the live site answers through a proxy (see the line above). $proxy_help"
fi
check_pages "$PUBLIC_URL"

finished=yes
echo
echo "DEPLOYED. $PUBLIC_URL is running this version."
