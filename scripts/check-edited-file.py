"""Run by Claude Code after each edit (.claude/settings.json): a file that no longer parses is said at once."""
import ast
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
file = Path(json.load(sys.stdin).get("tool_input", {}).get("file_path") or "")
if not file.is_file() or ROOT not in file.resolve().parents:
    sys.exit()

if file.suffix == ".py":
    try:
        ast.parse(file.read_text(encoding="utf-8-sig"), str(file))
    except SyntaxError as error:
        print(f"{file}:{error.lineno}: {error.msg}", file=sys.stderr)
        sys.exit(2)  # 2: Claude reads the message.

eslint = ROOT / "node_modules/.bin/eslint"
if file.suffix in (".js", ".mjs") and eslint.exists():
    path = f"{ROOT / '.tools/node/bin'}{os.pathsep}{os.environ.get('PATH', '')}"
    # Files outside the linted folders are only warned about, which is not a failure.
    result = subprocess.run([eslint, file], cwd=ROOT, env={**os.environ, "PATH": path}, capture_output=True, text=True)
    if result.returncode:
        print(result.stdout or result.stderr, file=sys.stderr)
        sys.exit(2)
