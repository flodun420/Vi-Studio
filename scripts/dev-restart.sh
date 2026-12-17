#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .dev-run .dev-data/manual
chmod 700 .dev-run .dev-data .dev-data/manual
unit=vi-studio-dev-8778.service
systemctl --user stop "$unit" >/dev/null 2>&1 || true
systemctl --user reset-failed "$unit" >/dev/null 2>&1 || true
rm -f .dev-run/backend.pid
: > .dev-run/backend.log
chmod 600 .dev-run/backend.log
systemd-run --user --unit="$unit" --collect --no-block \
  --property="WorkingDirectory=$PWD" \
  --property="StandardOutput=append:$PWD/.dev-run/backend.log" \
  --property="StandardError=append:$PWD/.dev-run/backend.log" \
  --setenv="VI_STUDIO_DATA_DIR=$PWD/.dev-data/manual" \
  --setenv=VI_STUDIO_PORT=8778 \
  python3 backend/app.py
for _ in {1..50}; do
  if curl --silent --fail http://127.0.0.1:8778/ >/dev/null; then
    echo "Isolated Vi Studio development server ready at http://127.0.0.1:8778"
    exit 0
  fi
  if ! systemctl --user is-active --quiet "$unit"; then break; fi
  sleep 0.2
done
echo "Vi Studio did not become ready; inspect .dev-run/backend.log or the user service status." >&2
exit 1
