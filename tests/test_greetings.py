import json
import sys
import tempfile
import unittest
from http.client import HTTPConnection
from pathlib import Path
from threading import Thread

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import app  # noqa: E402


class GreetingSettingsTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = temp.name
        self.state = app.StudioState(self.folder)

    def test_the_original_greeting_comes_with_thirty_variations(self):
        greetings = self.state.settings()["greetings"]
        self.assertEqual(len(set(greetings)), 31)
        for expected in ("Welcome back, Flo", "So, you came back to me", "You need me again, uh?",
                         "Your Vi is ready", "Ready to blast", "Fun or business today?"):
            self.assertIn(expected, greetings)

    def test_an_edited_list_is_tidied_and_kept(self):
        self.state.save_settings({"greetings": ["  Hello you ", "", "Again?", "Hello you"]})
        self.assertEqual(app.StudioState(self.folder).settings()["greetings"], ["Hello you", "Again?"])

    def test_an_empty_list_brings_the_defaults_back(self):
        self.state.save_settings({"greetings": ["Only me"]})
        self.state.save_settings({"greetings": []})
        self.assertEqual(len(self.state.settings()["greetings"]), 31)

    def test_bad_lists_are_refused_and_change_nothing(self):
        self.state.save_settings({"greetings": ["Keep me"]})
        for bad in ("Hello", [1], ["x" * 81], ["m%d" % i for i in range(101)]):
            with self.subTest(bad=bad), self.assertRaises(app.AppError) as raised:
                self.state.save_settings({"greetings": bad})
            self.assertEqual(raised.exception.status, 400)
        self.assertEqual(self.state.settings()["greetings"], ["Keep me"])

    def test_one_message_lasts_the_whole_run(self):
        first = self.state.settings()["greeting"]
        self.assertIn(first, self.state.settings()["greetings"])
        self.assertEqual({self.state.settings()["greeting"] for _ in range(20)}, {first})

    def test_every_restart_brings_another_message(self):
        self.state.save_settings({"greetings": ["One", "Two", "Three"]})
        seen = [app.StudioState(self.folder).settings()["greeting"] for _ in range(12)]
        self.assertTrue(all(a != b for a, b in zip(seen, seen[1:])), seen)

    def test_editing_the_list_only_replaces_a_message_that_was_removed(self):
        self.state.save_settings({"greetings": ["Alpha"]})
        self.assertEqual(self.state.settings()["greeting"], "Alpha")
        self.assertEqual(self.state.save_settings({"greetings": ["Beta", "Alpha"]})["greeting"], "Alpha")
        self.assertEqual(self.state.save_settings({"greetings": ["Gamma"]})["greeting"], "Gamma")

    def test_the_message_size_is_kept_and_stays_within_bounds(self):
        self.assertEqual(self.state.settings()["greeting_size"], 100)
        self.state.save_settings({"greeting_size": 150})
        self.assertEqual(app.StudioState(self.folder).settings()["greeting_size"], 150)
        for bad in (49, 251, "150", True, 120.5):
            with self.subTest(bad=bad), self.assertRaises(app.AppError) as raised:
                self.state.save_settings({"greeting_size": bad})
            self.assertEqual(raised.exception.status, 400)
        self.assertEqual(self.state.settings()["greeting_size"], 150)

    def test_the_unlock_screen_has_its_own_messages(self):
        self.assertEqual(self.state.settings()["entry_greetings"], ["Welcome back, Flo"])
        self.assertEqual(self.state.entry_greeting(), "Welcome back, Flo")
        self.state.save_settings({"entry_greetings": [" Knock knock ", "Who goes there?"]})
        first = self.state.entry_greeting()
        self.assertIn(first, ["Knock knock", "Who goes there?"])
        self.assertEqual(self.state.entry_greeting(), first)
        self.assertNotEqual(app.StudioState(self.folder).entry_greeting(), first)
        self.state.save_settings({"entry_greetings": []})
        self.assertEqual(self.state.entry_greeting(), "Welcome back, Flo")

    def test_the_locked_screen_can_read_its_message_and_nothing_else(self):
        self.state.save_settings({"entry_greetings": ["Knock knock"]})
        self.state.credentials.create_vault("dummy-password-123")
        self.state.credentials.lock_vault()
        server = app.StudioServer(("127.0.0.1", 0), app.Handler)
        server.state = self.state
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        Thread(target=server.serve_forever, args=(.02,), daemon=True).start()

        def get(path, cookie=""):
            conn = HTTPConnection(*server.server_address, timeout=3)
            try:
                conn.request("GET", path, headers={"Cookie": cookie} if cookie else {})
                response = conn.getresponse()
                return response.status, response.read(), response.getheader("Set-Cookie")
            finally:
                conn.close()

        cookie = get("/")[2].split(";")[0]
        self.assertEqual(json.loads(get("/api/chat/access", cookie)[1])["entry_greeting"], "Knock knock")
        self.assertEqual(get("/api/settings", cookie)[0], 428)


if __name__ == "__main__":
    unittest.main()
