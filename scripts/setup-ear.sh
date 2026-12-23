#!/usr/bin/env bash
# Installs Vi Ear (Vosk wake word) into the project. Run once, on the host.
set -euo pipefail
cd "$(dirname "$0")/.."
model=vosk-model-small-en-us-0.15
command -v uv >/dev/null || { echo "uv is required: https://docs.astral.sh/uv/"; exit 1; }
[ -x .venv-ear/bin/python ] || uv venv .venv-ear --python python3
uv pip install --python .venv-ear/bin/python 'vosk==0.3.45'
if [ ! -d ".tools/vosk/$model" ]; then
  mkdir -p .tools/vosk
  curl -fL --proto '=https' -o ".tools/vosk/$model.zip" "https://alphacephei.com/vosk/models/$model.zip"
  python3 -m zipfile -e ".tools/vosk/$model.zip" .tools/vosk
  rm ".tools/vosk/$model.zip"
fi
.venv-ear/bin/python -c 'import vosk; print("Vosk ready")'
