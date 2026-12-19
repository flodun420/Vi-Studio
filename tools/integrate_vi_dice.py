#!/usr/bin/env python3
"""Adds vi-dice.css and vi-dice.js to Vi Studio: tags in web/index.html and two routes in backend/app.py.

Safe by design: backs up both files first, requires each anchor to match exactly once,
checks that app.py still compiles, and writes nothing if any check fails. Running it twice is harmless.
Usage: python3 tools/integrate_vi_dice.py [project_dir]
"""
import re
import shutil
import sys
import time
from pathlib import Path

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1]
html_path, py_path = root / "web" / "index.html", root / "backend" / "app.py"
CSS_TAG = '<link rel="stylesheet" href="/vi-dice.css">'
JS_TAG = '<script defer src="/vi-dice.js"></script>'


def fail(msg):
    sys.exit(f"Aborted, nothing was modified: {msg}")


for p in (html_path, py_path, root / "web" / "vi-dice.js", root / "web" / "vi-dice.css"):
    if not p.is_file():
        fail(f"missing file {p}")

html, py = html_path.read_text(encoding="utf-8"), py_path.read_text(encoding="utf-8")
new_html, new_py, done = html, py, []

if "vi-dice" in html:
    done.append("index.html: already integrated")
else:
    css_a = re.findall(r'^([ \t]*)<link rel="stylesheet" href="/app\.css">[ \t]*$', html, re.M)
    js_a = re.findall(r'^([ \t]*)<script defer src="/app\.js"></script>[ \t]*$', html, re.M)
    if len(css_a) != 1 or len(js_a) != 1:
        fail("could not find the app.css link and the app.js script exactly once in index.html")
    new_html = re.sub(r'^([ \t]*)(<link rel="stylesheet" href="/app\.css">)[ \t]*$', lambda m: f"{m[1]}{m[2]}\n{m[1]}{CSS_TAG}", new_html, count=1, flags=re.M)
    new_html = re.sub(r'^([ \t]*)(<script defer src="/app\.js"></script>)[ \t]*$', lambda m: f"{m[1]}{JS_TAG}\n{m[1]}{m[2]}", new_html, count=1, flags=re.M)
    done.append("index.html: tags added (vi-dice.js loads before app.js)")

if "/vi-dice.js" in py:
    done.append("app.py: routes already present")
else:
    pat = re.compile(r'^([ \t]*)if self\.path == ["\']/app\.js["\']:\n[ \t]*return self\.static\(["\']app\.js["\'], ["\']text/javascript; charset=utf-8["\']\)\n', re.M)
    found = pat.findall(py)
    if len(found) != 1:
        fail("could not find the /app.js route exactly once in backend/app.py")
    def add(m):
        i = m[1]
        return (m[0] + f'{i}if self.path == "/vi-dice.css":\n{i}    return self.static("vi-dice.css", "text/css; charset=utf-8")\n'
                       f'{i}if self.path == "/vi-dice.js":\n{i}    return self.static("vi-dice.js", "text/javascript; charset=utf-8")\n')
    new_py = pat.sub(add, py, count=1)
    try:
        compile(new_py, str(py_path), "exec")
    except SyntaxError as e:
        fail(f"app.py would not compile after the change ({e})")
    done.append("app.py: routes /vi-dice.css and /vi-dice.js added")

if new_html != html or new_py != py:
    backup = root / "backups" / time.strftime("dice-integration-%Y%m%d-%H%M%S")
    (backup / "web").mkdir(parents=True)
    (backup / "backend").mkdir()
    shutil.copy2(html_path, backup / "web" / "index.html")
    shutil.copy2(py_path, backup / "backend" / "app.py")
    html_path.write_text(new_html, encoding="utf-8")
    py_path.write_text(new_py, encoding="utf-8")
    done.append(f"backup saved in {backup}")
print("\n".join(done))
print("Restart the Vi Studio server, then hard-reload the page (Ctrl+Shift+R).")
