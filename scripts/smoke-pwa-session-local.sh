#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_SEND_METRICS=false
unset FINANSAS_LOCAL_STATE
port="${FINANSAS_SMOKE_PORT:-19772}"
[[ "$port" =~ ^[1-9][0-9]{3,4}$ ]] && ((port < 65536)) || exit 2
base="http://127.0.0.1:$port"
if curl --noproxy '*' -s "$base" >/dev/null; then echo 'Port occupied' >&2; exit 1; fi
work=$(mktemp -d)
export XDG_CONFIG_HOME="$work/config" HOME="$work" WRANGLER_HIDE_BANNER=true NO_UPDATE_NOTIFIER=1
pid=''
cleanup(){
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || :; wait "$pid" || :; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
cp -R public src shared migrations package.json wrangler.jsonc "$work/"
mkdir "$work/scripts"
cp scripts/{prepare-assets.mjs,seed-local.ts,visit-screen.mjs,check-pwa-session.mjs} "$work/scripts/"
ln -s "$PWD/node_modules" "$work/node_modules"
cd "$work"
node scripts/prepare-assets.mjs
# Only replace the shell in this disposable directory.
mv public/pwa-service-worker.js candidate.js
printf '%s\n' 'self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));' >public/pwa-service-worker.js
cli=node_modules/.bin/wrangler
"$cli" d1 migrations apply DB --local >db.log
node scripts/seed-local.ts >seed.log
"$cli" dev --local --ip 127.0.0.1 --port "$port" >worker.log 2>&1 &
pid=$!
for attempt in {1..40}; do
  kill -0 "$pid" || break
  if curl --noproxy '*' -fs "$base/api/v1/health" >/dev/null; then
    node scripts/check-pwa-session.mjs "$base"
    exit 0
  fi
  sleep 1
done
echo 'Wrangler local unavailable' >&2
exit 1
