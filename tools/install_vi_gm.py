#!/usr/bin/env python3
"""Installs the Game Master section into Vi Studio by appending it to web/app.js and web/app.css.

Safe by design: backs up both files first, replaces its own previous block if you run it again,
checks the JavaScript syntax when Node.js is available, and writes nothing if a check fails.
Usage: python3 tools/install_vi_gm.py [project_dir]
"""
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
pay = root / "tools" / "gm-payload"
app_js, app_css = root / "web" / "app.js", root / "web" / "app.css"
BEGIN, END = "/* >>> vi-gm */", "/* <<< vi-gm */"
BLOCK = re.compile(r"\n?" + re.escape(BEGIN) + r".*?" + re.escape(END) + r"\n?", re.S)


def fail(msg):
    sys.exit(f"Aborted, nothing was modified: {msg}")


for p in [app_js, app_css] + [pay / n for n in ("vi-dice.js", "vi-gm.js", "vi-dice.css", "vi-gm.css")]:
    if not p.is_file():
        fail(f"missing file {p}")

old_js, old_css = app_js.read_text(encoding="utf-8"), app_css.read_text(encoding="utf-8")
base_js, base_css = BLOCK.sub("\n", old_js).rstrip("\n") + "\n", BLOCK.sub("\n", old_css).rstrip("\n") + "\n"
js = "\n".join((pay / n).read_text(encoding="utf-8") for n in ("vi-dice.js", "vi-gm.js"))
css = "\n".join((pay / n).read_text(encoding="utf-8") for n in ("vi-dice.css", "vi-gm.css"))
new_js = f"{base_js}\n{BEGIN}\n;{js}\n{END}\n"
new_css = f"{base_css}\n{BEGIN}\n{css}\n{END}\n"

node = shutil.which("node")
if node:
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as t:
        t.write(new_js)
    r = subprocess.run([node, "--check", t.name], capture_output=True, text=True)
    Path(t.name).unlink()
    if r.returncode:
        fail("the JavaScript would not pass the syntax check:\n" + r.stderr[:600])
    check = "JavaScript syntax checked"
else:
    check = "Node.js not found: syntax check skipped"

stamp, n = time.strftime("vi-gm-%Y%m%d-%H%M%S"), 0
while (root / "backups" / (stamp + (f"-{n}" if n else ""))).exists():
    n += 1
backup = root / "backups" / (stamp + (f"-{n}" if n else "")) / "web"
backup.mkdir(parents=True)
shutil.copy2(app_js, backup / "app.js")
shutil.copy2(app_css, backup / "app.css")
app_js.write_text(new_js, encoding="utf-8")
app_css.write_text(new_css, encoding="utf-8")
print(f"Game Master installed ({check}).")
print(f"Backup of your original files: {backup}")
print("Now hard-reload the page in your browser (Ctrl+Shift+R). No server restart is needed.")
