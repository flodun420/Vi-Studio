"""The page scripts and backend modules split out of app.js and app.py."""
import builtins
import dis
import importlib
import re
import subprocess
import sys
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path

from backend import app
from backend.app import Handler, StudioServer, StudioState

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
# File -> top-level names it owns.
SCRIPTS = {
    "dashboard.js": ["const dashboardModules=", "function mountDashboardWidgets(", "function dashboard(",
                     "function bindDashboard(", "function bindWidgetLibrary(", "function showGreeting("],
    "game-master.js": ["window.__viGm=true"],
    "writer.js": ["function imageViewer(", "function writer(", "let noteGuard=", "function setupNotes("],
    "notes-widget.js": ["function mountViPresets(", "function bindNotes("],
    "core.js": ["const state = ", "async function api(", "function toast(", "function iconSvg("],
    "loulou.js": ["function louOpen("],
    "settings-cards.js": ["function greetingsCard(", "function voiceCommandsCard("],
    "settings.js": ["function settingsSearch(", "async function bindSettings("],
    "messages.js": ["function renderMessages(", "function sourceLinks("],
    "projects.js": ["async function loadChats(", "async function editProject("],
    "voice-chat.js": ["function endTalk(", "async function playAssistantAudio("],
    "composer.js": ["const composerParts = ", "function bindWeb("],
    "chat.js": ["function assistant(", "async function sendOneMessage("],
    "sign-in.js": ["async function welcome("],
    "watcher.js": ["function bindWatcher("],
}

# Module -> the names it owns; True when app.py still offers them too.
MODULES = {
    "common": {"AppError": True, "ModelSwitchRequired": True, "now_iso": True, "local_ollama": True},
    "writer": {"writer_call": True, "writer_assistant_edit": False},
    "game_master": {"game_master_call": True, "gm_catalog": False, "gm_cloud_reply": False, "gm_player_call": False},
    "credentials": {"CredentialStore": True, "EncryptedCredentialVault": True},
    "web_search": {"vi_web_search": True, "enrich_sources": True, "web_followup": True, "us_summary": True,
                   "public_page": True, "external_search": False, "get_public": False},
}


def page_scripts():
    return re.findall(r'<script defer src="/([\w-]+\.js)"', (WEB / "index.html").read_text(encoding="utf-8"))


class PageScriptTests(unittest.TestCase):
    def test_every_page_script_is_served_as_javascript(self):
        with tempfile.TemporaryDirectory() as folder:
            state = StudioState(Path(folder))
            server = StudioServer(("127.0.0.1", 0), Handler, state)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                for name in page_scripts():
                    with self.subTest(name):
                        connection = HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                        connection.request("GET", "/" + name)
                        response = connection.getresponse()
                        body = response.read()
                        connection.close()
                        self.assertEqual(response.status, 200)
                        self.assertIn("javascript", response.getheader("Content-Type"))
                        self.assertTrue(body)
            finally:
                server.shutdown()
                server.server_close()
                thread.join()

    def test_moved_code_lives_in_its_own_file_only(self):
        app = (WEB / "app.js").read_text(encoding="utf-8")
        for name, marks in SCRIPTS.items():
            text = (WEB / name).read_text(encoding="utf-8")
            for mark in marks:
                with self.subTest(mark):
                    self.assertIn(mark, text)
                    self.assertNotIn(mark, app)

    def test_scripts_load_in_an_order_that_works(self):
        order = page_scripts()
        self.assertEqual(len(order), len(set(order)))
        self.assertGreater(order.index("game-master.js"), order.index("app.js"))
        # init() uses these as soon as app.js runs.
        self.assertLess(order.index("writer.js"), order.index("app.js"))
        self.assertLess(order.index("notes-widget.js"), order.index("app.js"))
        self.assertLess(order.index("dashboard.js"), order.index("app.js"))
        # core.js holds the helpers of the files between it and app.js, which starts the page.
        first, last = order.index("core.js"), order.index("app.js")
        for name in ("settings-cards", "settings", "messages", "projects", "voice-chat", "composer", "chat", "sign-in", "watcher", "loulou"):
            with self.subTest(name):
                self.assertTrue(first < order.index(name + ".js") < last)
        # The records of the widgets are read as soon as dashboard.js runs.
        self.assertLess(order.index("dashboard-widgets.js"), order.index("dashboard.js"))

    def test_the_dashboard_style_loads_right_after_the_shell(self):
        page = (WEB / "index.html").read_text(encoding="utf-8")
        sheets = re.findall(r'<link rel="stylesheet" href="/([\w-]+\.css)"', page)
        self.assertEqual(sheets[sheets.index("shell.css") + 1], "dashboard.css")
        shell = (WEB / "shell.css").read_text(encoding="utf-8")
        for mark in (".daily-", ".dw-", ".dashboard-", "#dashboard-options"):
            with self.subTest(mark):
                self.assertNotIn(mark, shell)
        with tempfile.TemporaryDirectory() as folder:
            server = StudioServer(("127.0.0.1", 0), Handler, StudioState(Path(folder)))
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                connection = HTTPConnection("127.0.0.1", server.server_port, timeout=5)
                connection.request("GET", "/dashboard.css")
                response = connection.getresponse()
                self.assertEqual(response.status, 200)
                self.assertIn("text/css", response.getheader("Content-Type"))
                self.assertIn(".daily-dashboard", response.read().decode())
                connection.close()
            finally:
                server.shutdown()
                server.server_close()
                thread.join()


def missing_globals(module):
    """Names the module's functions read that exist nowhere: a call to one would be a NameError."""
    known = set(vars(module)) | set(dir(builtins))
    missing = set()

    def visit(code):
        for step in dis.get_instructions(code):
            if step.opname == "LOAD_GLOBAL" and step.argval not in known:
                missing.add(step.argval)
        for inner in code.co_consts:
            if hasattr(inner, "co_code"):
                visit(inner)

    visit(compile(Path(module.__file__).read_text(encoding="utf-8"), module.__file__, "exec"))
    return missing


class BackendModuleTests(unittest.TestCase):
    def test_moved_names_belong_to_their_module(self):
        for name, owned in MODULES.items():
            module = importlib.import_module("backend." + name)
            for item, offered in owned.items():
                with self.subTest(module=name, item=item):
                    self.assertEqual(getattr(module, item).__module__, module.__name__)
                    if offered:
                        self.assertIs(getattr(app, item), getattr(module, item))

    def test_no_module_reads_a_name_it_does_not_have(self):
        for name in ["app", *MODULES]:
            with self.subTest(name):
                self.assertEqual(missing_globals(importlib.import_module("backend." + name)), set())

    def test_the_server_script_starts_without_the_package(self):
        run = subprocess.run([sys.executable, "-c", "import app; print(app.StudioServer.__name__)"],
                             cwd=ROOT / "backend", capture_output=True, text=True, timeout=30)
        self.assertEqual((run.returncode, run.stdout.strip()), (0, "StudioServer"), run.stderr[-500:])


if __name__ == "__main__":
    unittest.main()
