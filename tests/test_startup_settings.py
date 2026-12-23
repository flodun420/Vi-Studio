import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import app  # noqa: E402

OFF = {"briefing": False}


class StartupSettingsTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = temp.name
        self.state = app.StudioState(self.folder)

    def test_nothing_is_hidden_and_nothing_starts_by_default(self):
        settings = self.state.settings()
        self.assertEqual(settings["hidden_models"], [])
        self.assertEqual(settings["session_start"], OFF)

    def test_hidden_models_are_saved_once_each_and_kept(self):
        self.state.save_settings({"hidden_models": ["llama3:8b", "gpt-x", "llama3:8b"]})
        self.assertEqual(app.StudioState(self.folder).settings()["hidden_models"], ["llama3:8b", "gpt-x"])
        self.state.save_settings({"hidden_models": []})
        self.assertEqual(self.state.settings()["hidden_models"], [])

    def test_the_briefing_choice_is_kept(self):
        self.state.save_settings({"session_start": {"briefing": True}})
        self.assertEqual(app.StudioState(self.folder).settings()["session_start"], {"briefing": True})

    def test_the_removed_vi_ear_choice_is_dropped_and_the_briefing_one_survives(self):
        # What the previous version stored.
        with self.state.db_session() as db:
            db.execute("INSERT OR REPLACE INTO settings(key, value) VALUES('session_start', ?)",
                       ('{"ear": true, "briefing": true}',))
        self.assertEqual(self.state.settings()["session_start"], {"briefing": True})
        self.state.save_settings({"session_start": {"ear": True}})
        self.assertEqual(self.state.settings()["session_start"], {"briefing": True})

    def test_bad_values_are_refused_and_change_nothing(self):
        for bad in ({"hidden_models": "gpt-x"}, {"hidden_models": [1]}, {"hidden_models": [""]},
                    {"hidden_models": ["x" * 301]}, {"session_start": []},
                    {"session_start": {"briefing": "yes"}}, {"session_start": {"boot": True}}):
            with self.subTest(bad=bad), self.assertRaises(app.AppError) as raised:
                self.state.save_settings(bad)
            self.assertEqual(raised.exception.status, 400)
        self.assertEqual(self.state.settings()["hidden_models"], [])
        self.assertEqual(self.state.settings()["session_start"], OFF)


if __name__ == "__main__":
    unittest.main()
