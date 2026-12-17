#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .dev-data/test .dev-run
chmod 700 .dev-data .dev-data/test .dev-run
export VI_STUDIO_DATA_DIR="$PWD/.dev-data/test"
export VI_STUDIO_PORT=8777
exec python3 backend/app.py
