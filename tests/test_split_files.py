"""The page scripts and backend modules split out of app.js and app.py."""
import re
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path

from backend.app import Handler, StudioServer, StudioState

WEB = Path(__file__).resolve().parents[1] / "web"
# File -> top-level names it owns.
SCRIPTS = {
    "game-master.js": ["window.__viGm=true"],
    "writer.js": ["function imageViewer(", "function writer(", "let noteGuard=", "function setupNotes("],
    "notes-widget.js": ["function mountViPresets(", "function bindNotes("],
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


if __name__ == "__main__":
    unittest.main()
