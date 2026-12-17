#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

version=24.24.0
archive="node-v${version}-linux-x64.tar.xz"
mkdir -p .tools/downloads .tools/node
if [[ ! -x .tools/node/bin/node ]] || [[ $(.tools/node/bin/node --version) != "v${version}" ]]; then
  curl -fsS "https://nodejs.org/dist/v${version}/SHASUMS256.txt" -o .tools/downloads/SHASUMS256.txt
  curl -fL "https://nodejs.org/dist/v${version}/${archive}" -o ".tools/downloads/${archive}"
  (cd .tools/downloads && grep "${archive}$" SHASUMS256.txt | sha256sum -c -)
  rm -rf .tools/node
  mkdir -p .tools/node
  tar -xJf ".tools/downloads/${archive}" --strip-components=1 -C .tools/node
fi

export PATH="$PWD/.tools/node/bin:$PATH"
npm ci
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/ms-playwright"
npx playwright install chromium
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
echo "Vi Studio development tools are installed locally."
