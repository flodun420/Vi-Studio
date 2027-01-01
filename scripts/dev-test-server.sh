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
exec python3 backend/app.py
