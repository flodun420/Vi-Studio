#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/ms-playwright"
exec .tools/node/bin/node scripts/dev-browser.mjs
