"""Colors given to conversations, projects, notes and folders. Isolated temporary database."""
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from backend import app

RED, BLUE = "#ff9aa5", "#8dbbff"


class ColorTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.state = app.StudioState(self.folder)

    def writer(self, op, **data):
        return app.writer_call(self.state, dict(op=op, **data))

    def writer_colors(self):
        data = self.writer("catalog")
        return {item["id"]: item["color"] for item in data["nodes"] + data["docs"]}

    def refused(self, call, *args, **kwargs):
        with self.assertRaises(app.AppError) as caught:
            call(*args, **kwargs)
        return caught.exception.status

    def test_a_conversation_keeps_its_color_and_its_place_in_history(self):
        chat = self.state.create_chat("model")
        self.assertEqual(chat["color"], "")
        self.assertEqual(self.state.color_chat(chat["id"], RED), {"id": chat["id"], "color": RED})
        row = self.state.list_chats()[0]
        self.assertEqual((row["color"], row["updated_at"]), (RED, chat["updated_at"]))
        self.state.color_chat(chat["id"], "")
        self.assertEqual(self.state.list_chats()[0]["color"], "")

    def test_a_conversation_color_must_be_a_color_of_a_known_conversation(self):
        chat = self.state.create_chat("model")["id"]
        for bad in (None, 3, "red", "#fff", "#FF9AA5;x", 'x" onload="', RED + "\n"):
            with self.subTest(bad):
                self.assertEqual(self.refused(self.state.color_chat, chat, bad), 400)
        self.assertEqual(self.refused(self.state.color_chat, "missing", RED), 404)

    def test_a_project_color_is_saved_with_its_settings(self):
        project = self.state.create_project("Garden")["id"]
        self.assertEqual(self.state.project_settings(project)["color"], "")
        fields = dict(name="Garden", instructions="", memory="", files=[])
        saved = self.state.project_settings(project, dict(fields, revision=0, color=BLUE))
        self.assertEqual(saved["color"], BLUE)
        # A caller that knows nothing about colors leaves it alone.
        self.assertEqual(self.state.project_settings(project, dict(fields, revision=1))["color"], BLUE)
        self.assertEqual({p["id"]: p["color"] for p in self.state.list_projects()}, {"personal": "", project: BLUE})
        self.assertEqual(self.refused(self.state.project_settings, project, dict(fields, revision=2, color="blue")), 400)

    def test_writer_colors_notes_and_every_kind_of_folder(self):
        project = self.writer("project", name="Novel", kind="Blank")["node"]
        items = [self.writer("new", title="Loose")["note"]["id"], project,
                 self.writer("folder", node=project, name="Inside")["node"],
                 self.writer("universe", name="Shelf")["node"], self.writer("noteFolder", name="Ideas")["node"]]
        self.writer("new", title="Plain")
        for item in items:
            self.writer("color", id=item, color=RED)
        colors = self.writer_colors()
        self.assertEqual({colors[item] for item in items}, {RED})
        self.assertEqual({color for item, color in colors.items() if item not in items}, {""})
        self.writer("color", id=project, color="")
        self.assertEqual(self.writer_colors()[project], "")

    def test_coloring_a_note_does_not_disturb_an_open_editor(self):
        note = self.writer("new", title="Draft")["note"]
        self.writer("color", id=note["id"], color=RED)
        saved = self.writer("save", id=note["id"], rev=note["rev"], title="Draft", body="Text", meta={"type": "Text"})
        self.assertEqual(saved["note"]["body"], "Text")
        self.assertEqual(self.writer_colors()[note["id"]], RED)

    def test_writer_refuses_unknown_items_and_bad_colors(self):
        note = self.writer("new", title="Draft")["note"]["id"]
        for data in (dict(id="missing", color=RED), dict(id=None, color=RED), dict(id=note, color="red"), dict(id=note)):
            with self.subTest(data):
                self.assertEqual(self.refused(self.writer, "color", **data), 400)

    def test_deleting_an_item_forgets_its_color(self):
        note = self.writer("new", title="Draft")["note"]
        folder = self.writer("noteFolder", name="Ideas")["node"]
        for item in (note["id"], folder):
            self.writer("color", id=item, color=RED)
        self.writer("deleteDocument", id=note["id"], rev=note["rev"], confirm=True)
        self.writer("removeNoteFolder", id=folder)
        with self.state.db_session() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM writer_colors").fetchone()[0], 0)

    def test_an_existing_database_gains_colors_and_keeps_its_conversations(self):
        chat = self.state.create_chat("model")["id"]
        path = next(self.folder.glob("*.sqlite3"))
        with closing(sqlite3.connect(path)) as db:
            db.execute("ALTER TABLE chats DROP COLUMN color")
            db.execute("ALTER TABLE projects DROP COLUMN color")
            db.commit()
        again = app.StudioState(self.folder)
        self.assertEqual([(c["id"], c["color"]) for c in again.list_chats()], [(chat, "")])
        self.assertEqual(again.list_projects()[0]["color"], "")


if __name__ == "__main__":
    unittest.main()
