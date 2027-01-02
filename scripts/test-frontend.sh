#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/.tools/node/bin:$PATH"
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/ms-playwright"
# Without it each test would fail on its own, one after the other. A new worktree has neither folder.
if [ ! -x node_modules/.bin/playwright ] || ! ls -d "$PLAYWRIGHT_BROWSERS_PATH"/chromium* >/dev/null 2>&1; then
  echo "Playwright or its Chromium is missing in $PWD: run bash scripts/setup-dev.sh first." >&2
  exit 2
fi
exec node_modules/.bin/playwright test "$@"
