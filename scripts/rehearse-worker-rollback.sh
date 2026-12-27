#!/usr/bin/env bash
# Test the previous trusted Worker against the candidate schema, offline and
# without copying credentials, fixture data or the pilot configuration.
set -euo pipefail
umask 077
cd "$(git rev-parse --show-toplevel)"
previous="${1:-}"
[[ "$previous" =~ ^[0-9a-f]{40}$ ]] || { echo 'Expected the full SHA of the previous release.' >&2; exit 2; }
git merge-base --is-ancestor "$previous" HEAD
[[ -x node_modules/.bin/wrangler ]]
[[ -z "$(git status --porcelain -- migrations)" ]] || { echo 'Commit migrations first.' >&2; exit 2; }
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
git archive "$previous" -- package.json package-lock.json tsconfig.json wrangler.jsonc scripts public shared src tests | tar -xf - -C "$root"
git archive HEAD -- migrations | tar -xf - -C "$root"
cmp -s package-lock.json "$root/package-lock.json" || { echo 'Previous release requires separate dependencies.' >&2; exit 2; }
ln -s "$PWD/node_modules" "$root/node_modules"
printf 'Previous Worker %s · schema %s\n' "$previous" "$(git rev-parse HEAD)"
cd "$root"
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL
unset FINANSAS_CURRENCIES FINANSAS_FINANCE_TEST FINANSAS_PLATFORM_TEST FINANSAS_CHECK_STANDALONE
export XDG_CONFIG_HOME="$root/config" WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true
export FINANSAS_SMOKE_PORT="${FINANSAS_SMOKE_PORT:-19386}" FINANSAS_VERIFY_DOWNLOADS=1
bash scripts/smoke-agenda-local.sh
