#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -m unittest discover -s tests -v
python3 -m py_compile backend/app.py backend/integrations.py tests/test_app.py
