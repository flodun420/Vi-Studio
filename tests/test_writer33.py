"""Writer folders for projects and Quick Note ordering. Isolated temporary database."""
import tempfile
import unittest

from backend import app


class WriterFoldersTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name)

    def call(self, op, **data):
        return app.writer_call(self.state, dict(op=op, **data))

    def nodes(self):
        return {n["id"]: n for n in self.call("catalog")["nodes"]}

    def test_folder_holds_projects_of_different_formats(self):
        folder = self.call("universe", name="Aster")["node"]
        novel = self.call("project", name="Saga", kind="Novel", universe=folder)["node"]
        story = self.call("project", name="Tale", kind="Short story")["node"]
        self.call("projectMeta", node=story, universe=folder)
        nodes = self.nodes()
        self.assertEqual(nodes[folder]["kind"], "Universe")
        for project in (novel, story):
            self.assertIsNone(nodes[project]["parent"])
            self.assertEqual(nodes[project]["meta"]["universe"], folder)

    def test_removing_a_folder_keeps_its_projects(self):
        folder = self.call("universe", name="Aster")["node"]
        novel = self.call("project", name="Saga", kind="Novel", universe=folder)["node"]
        self.call("removeUniverse", id=folder)
        nodes = self.nodes()
        self.assertNotIn(folder, nodes)
        self.assertFalse(nodes[novel]["meta"]["universe"])

    def test_folder_rejects_documents_and_unknown_folders(self):
        folder = self.call("universe", name="Aster")["node"]
        for op, data in (("new", {"node": folder}), ("folder", {"node": folder, "name": "Loose"})):
            with self.assertRaises(app.AppError):
                self.call(op, **data)
        with self.assertRaises(app.AppError):
            self.call("project", name="Saga", kind="Novel", universe="missing")

    def test_folder_is_not_offered_as_a_planner_project(self):
        from backend import planner
        self.call("universe", name="Aster")
        self.call("project", name="Saga", kind="Novel")
        with self.state.db_session() as db:
            names = [p["name"] for p in planner.projects(db) if p["source"] == "Writer"]
        self.assertEqual(names, ["Saga"])

    def test_quick_notes_can_be_reordered(self):
        first = self.call("new", title="A")["note"]["id"]
        second = self.call("new", title="B")["note"]["id"]
        self.call("reorder", node="", group="documents", ids=[second, first])
        order = {d["id"]: d["sortOrder"] for d in self.call("catalog")["docs"]}
        self.assertEqual((order[second], order[first]), ("0", "1"))


if __name__ == "__main__":
    unittest.main()
