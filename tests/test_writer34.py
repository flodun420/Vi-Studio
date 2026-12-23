"""Quick Note folders. Isolated temporary database."""
import tempfile
import unittest

from backend import app, planner


class NoteFoldersTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name)

    def call(self, op, **data):
        return app.writer_call(self.state, dict(op=op, **data))

    def catalog(self):
        data = self.call("catalog")
        return {n["id"]: n for n in data["nodes"]}, {d["id"]: d for d in data["docs"]}

    def test_notes_can_be_captured_and_moved_into_a_note_folder(self):
        folder = self.call("noteFolder", name="Ideas")["node"]
        captured = self.call("capture", body="One", node=folder, path=["Ideas"])["id"]
        loose = self.call("new", title="Two")["note"]
        self.call("move", id=loose["id"], rev=loose["rev"], node=folder)
        nodes, docs = self.catalog()
        self.assertEqual(nodes[folder]["kind"], "NoteFolder")
        self.assertEqual({docs[captured]["node"], docs[loose["id"]]["node"]}, {folder})

    def test_note_folders_hold_notes_only(self):
        folder = self.call("noteFolder", name="Ideas")["node"]
        with self.assertRaises(app.AppError):
            self.call("folder", node=folder, name="Nested")
        with self.assertRaises(app.AppError):
            self.call("noteFolder", name="ideas")

    def test_removing_a_note_folder_keeps_its_notes(self):
        folder = self.call("noteFolder", name="Ideas")["node"]
        note = self.call("capture", body="One", node=folder, path=["Ideas"])["id"]
        self.call("removeNoteFolder", id=folder)
        nodes, docs = self.catalog()
        self.assertNotIn(folder, nodes)
        self.assertEqual(docs[note]["node"], "")

    def test_note_folder_is_not_a_project(self):
        self.call("noteFolder", name="Ideas")
        with self.state.db_session() as db:
            self.assertEqual([p for p in planner.projects(db) if p["source"] == "Writer"], [])


if __name__ == "__main__":
    unittest.main()
