"""Static checks for the 2026-12-17 UI pass. They read the web files only."""
import pathlib
import re
import unittest

WEB = pathlib.Path(__file__).resolve().parents[1] / "web"


def read(name):
    return (WEB / name).read_text(encoding="utf-8")


class UiPassTests(unittest.TestCase):
    def test_assistant_side_gap_is_compact(self):
        self.assertNotIn("3cm", read("app.css"))

    def test_icon_only_buttons_use_svg(self):
        self.assertIsNone(re.search(r">[\u21bb\u2304]</button>", read("app.js")))

    def test_favicon_is_inline(self):
        self.assertRegex(read("index.html"), r'<link rel="icon"[^>]+href="data:image/svg\+xml')

    def test_dashboard_has_no_fake_numbering(self):
        self.assertIsNone(re.search(r'card-kicker">0\d \u00b7 ', read("app.js")))

    def test_settings_is_grouped_and_keeps_its_controls(self):
        js = read("app.js")
        self.assertEqual(js.count('class="settings-group"'), 3)
        self.assertIn("Watcher panel", js)
        for ident in ("ops-card", "wt-mode"):
            self.assertIn(f'id="{ident}"', js, ident)

    def test_main_focus_ring_is_suppressed(self):
        self.assertIn("#main-content:focus", read("app.css"))


if __name__ == "__main__":
    unittest.main()
