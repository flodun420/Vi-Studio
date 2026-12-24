"""Renaming a conversation. Isolated temporary database."""
import tempfile
import unittest
from pathlib import Path

from backend import app


class RenameChatTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(Path(temp.name))
        self.chat = self.state.create_chat("model")

    def refused(self, *args):
        with self.assertRaises(app.AppError) as caught:
            self.state.rename_chat(*args)
        return caught.exception.status

    def test_a_new_name_is_kept_without_moving_the_conversation_in_history(self):
        renamed = self.state.rename_chat(self.chat["id"], "  Learning\n  Python ")
        self.assertEqual(renamed, {"id": self.chat["id"], "title": "Learning Python"})
        row = self.state.list_chats()[0]
        self.assertEqual((row["title"], row["updated_at"]), ("Learning Python", self.chat["updated_at"]))

    def test_a_name_must_be_short_text_for_a_known_conversation(self):
        for bad in (None, 3, "", "   ", "x" * 121):
            with self.subTest(bad):
                self.assertEqual(self.refused(self.chat["id"], bad), 400)
        self.assertEqual(self.refused("missing", "Name"), 404)
        self.assertEqual(self.state.list_chats()[0]["title"], "New chat")


if __name__ == "__main__":
    unittest.main()
