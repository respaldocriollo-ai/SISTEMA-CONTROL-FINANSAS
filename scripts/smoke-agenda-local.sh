#!/usr/bin/env bash
set -euo pipefail
# Isolate the synthetic ledger from the developer's regular local D1 state.
export FINANSAS_SMOKE_PORT="${FINANSAS_SMOKE_PORT:-18995}"
[[ "$FINANSAS_SMOKE_PORT" =~ ^[0-9]{1,5}$ ]] || exit 2
mkdir -p .wrangler
export FINANSAS_LOCAL_STATE
FINANSAS_LOCAL_STATE="$(mktemp -d "$PWD/.wrangler/agenda.XXXXXX")"
url="http://127.0.0.1:$FINANSAS_SMOKE_PORT/api/v1/health"
if curl --noproxy '*' --silent "$url" >/dev/null; then
  echo "The local test port is in use." >&2
  exit 1
fi
wrangler=./node_modules/.bin/wrangler
npm run predev
"$wrangler" d1 migrations apply DB --local --persist-to "$FINANSAS_LOCAL_STATE" > "$FINANSAS_LOCAL_STATE/db.log"
npm run seed:local
flags=()
if [[ "${FINANSAS_FINANCE_TEST:-}" == 1 ]]; then flags+=(--var FINANCE_EVENTS_ENABLED:true); fi
if [[ "${FINANSAS_PLATFORM_TEST:-}" == 1 ]]; then flags+=(--var PLATFORM_ADMIN_ID:synthetic-owner --var PLATFORM_INVITATION_EPOCH:local-test-only-epoch-001); fi
"$wrangler" dev "${flags[@]}" --ip 127.0.0.1 --port "$FINANSAS_SMOKE_PORT" --persist-to "$FINANSAS_LOCAL_STATE" > "$FINANSAS_LOCAL_STATE/worker.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
for attempt in {1..40}; do
  kill -0 "$pid" || break
  if curl --noproxy '*' --silent --fail "$url" >/dev/null; then
    if [[ "${FINANSAS_OFFLINE_TEST:-}" == 1 ]]; then
      node scripts/check-offline.mjs
      node scripts/check-offline-device.mjs
    elif [[ "${FINANSAS_AUTH_TEST:-}" == 1 ]]; then
      npm run smoke:auth
    elif [[ "${FINANSAS_CURRENCIES:-}" ]]; then
      node scripts/smoke-currencies.mjs
    else
      node scripts/smoke-agenda.mjs
      if [[ "${FINANSAS_CHECK_STANDALONE:-}" == 1 ]]; then node scripts/check-standalone.cjs; fi
    fi
    exit 0
  fi
  sleep 1
done
echo "Local worker failed. Review $FINANSAS_LOCAL_STATE/worker.log" >&2
exit 1
