#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
port="${VI_TEST_PORT:-8777}"
# Each port owns its database, so separate groups can run at the same time.
data=".dev-data/test"; [ "$port" = 8777 ] || data=".dev-data/test-$port"
mkdir -p "$data" .dev-run
chmod 700 .dev-data "$data" .dev-run
export VI_STUDIO_DATA_DIR="$PWD/$data"
export VI_STUDIO_PORT="$port"
# Open-Meteo counts requests per day: specs answer /api/weather themselves.
export VI_STUDIO_WEATHER=off
# A page that closes while it loads fills the server's messages with "Broken pipe": they go to a file,
# and only the end is shown when the server does not start or stops by itself.
if [ -n "${VI_TEST_LOG:-}" ]; then
  python3 backend/app.py 2>"$VI_TEST_LOG" &
  server=$!
  # A run that is killed, by a time limit for example, tells its servers nothing: they stop when it is gone.
  if [ -n "${VI_TEST_RUN:-}" ]; then
    (while kill -0 "$VI_TEST_RUN" 2>/dev/null; do sleep 2; done; kill "$server" 2>/dev/null) &
  fi
  wait "$server" || { tail -n 20 "$VI_TEST_LOG" >&2; exit 1; }
else
  exec python3 backend/app.py
fi
