"""Static checks for the 2026-12-17 UI pass. They read the web files only."""
import pathlib
import re
import unittest

WEB = pathlib.Path(__file__).resolve().parents[1] / "web"


def read(name):
    return (WEB / name).read_text(encoding="utf-8")


def page_code():
    return "\n".join(read(name) for name in ("app.js", "core.js", "settings.js", "settings-cards.js", "messages.js",
                                              "projects.js", "composer.js", "chat.js", "sign-in.js", "watcher.js",
                                              "loulou.js", "voice-chat.js", "writer.js", "notes-widget.js", "game-master.js"))


class UiPassTests(unittest.TestCase):
    def test_assistant_side_gap_is_compact(self):
        css = read("app.css")
        self.assertRegex(css, r"#app:has\(#assistant-layout\)\s*\{[^}]*--side-gap:\s*clamp\(10px,\s*calc\(50vw - 548px\),\s*28px\)")
        self.assertRegex(css, r"#main-content:has\(#assistant-layout\)\s*\{[^}]*padding:\s*var\(--top-gap\) var\(--side-gap\)")

    def test_icon_only_buttons_use_svg(self):
        self.assertIsNone(re.search(r">[\u21bb\u2304]</button>", page_code()))

    def test_favicon_is_inline(self):
        self.assertRegex(read("index.html"), r'<link rel="icon"[^>]+href="data:image/svg\+xml')

    def test_dashboard_has_no_fake_numbering(self):
        self.assertIsNone(re.search(r'card-kicker">0\d \u00b7 ', page_code()))

    def test_settings_is_grouped_and_keeps_its_controls(self):
        js = page_code()
        self.assertEqual(js.count('class="settings-group"'), 3)
        self.assertIn("Watcher panel", js)
        for ident in ("ops-card", "wt-mode"):
            self.assertIn(f'id="{ident}"', js, ident)

    def test_main_focus_ring_is_suppressed(self):
        self.assertIn("#main-content:focus", read("app.css"))


if __name__ == "__main__":
    unittest.main()
