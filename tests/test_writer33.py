"""Writer folders for projects and Quick Note ordering. Isolated temporary database."""
import json
import tempfile
import unittest
from pathlib import Path

from backend import app, writer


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


class SceneOrderTest(unittest.TestCase):
    """A scene keeps the place the user gave it, whatever is saved later."""

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name)
        project = self.call("project", name="Saga", kind="Blank")["node"]
        self.folder = self.call("folder", node=project, name="Scenes")["node"]
        self.ids = {name: self.call("new", node=self.folder, title=name, meta={"type": "Scene"})["note"]["id"]
                    for name in "ABC"}
        self.write("C", "old words")

    def call(self, op, **data):
        return app.writer_call(self.state, dict(op=op, **data))

    def get(self, name):
        return self.call("get", id=self.ids[name])

    def write(self, name, body, **extra):
        note = self.get(name)["note"]
        data = dict(id=note["id"], rev=note["rev"], title=note["title"], body=body,
                    meta={"type": "Scene"}, checkpoint=True)
        data.update(extra)
        return self.call("save", **data)

    def order(self):
        self.call("reorder", node=self.folder, group="documents", ids=[self.ids[n] for n in "CAB"])

    def ranks(self):
        docs = {d["id"]: d["sortOrder"] for d in self.call("catalog")["docs"]}
        return [docs[self.ids[n]] for n in "CAB"]

    def test_a_save_keeps_the_ranks(self):
        self.order()
        self.write("C", "new words", meta={})
        self.assertEqual(self.ranks(), ["0", "1", "2"])
        self.assertEqual(self.get("C")["note"]["body"], "new words")

    def test_a_restore_keeps_the_ranks(self):
        older = self.get("C")["note"]["rev"]
        self.write("C", "new words")
        self.order()
        note = self.get("C")["note"]
        self.call("restore", id=note["id"], rev=note["rev"], target=older)
        self.assertEqual(self.ranks(), ["0", "1", "2"])
        self.assertEqual(self.get("C")["note"]["body"], "old words")

    def test_a_stale_rank_from_the_page_is_ignored(self):
        self.order()
        self.write("C", "new words", meta={"type": "Scene", "sortOrder": "2"})
        self.assertEqual(self.ranks(), ["0", "1", "2"])

    def test_saving_nothing_new_keeps_the_revision(self):
        self.order()
        before = self.get("C")["note"]["rev"]
        self.write("C", "old words")
        self.assertEqual(self.get("C")["note"]["rev"], before)

    def test_a_copy_has_no_rank(self):
        self.order()
        note = self.get("C")["note"]
        copy = self.call("copy", id=note["id"], rev=note["rev"], node=self.folder)["id"]
        docs = {d["id"]: d["sortOrder"] for d in self.call("catalog")["docs"]}
        self.assertEqual(docs[copy], "")


class WordCountTest(unittest.TestCase):
    """The page counts from the same list in tests-frontend/writer33.spec.js."""

    def test_words_are_counted_as_the_shared_list_says(self):
        cases = json.loads(Path(__file__).with_name("word_counts.json").read_text(encoding="utf-8"))
        for text, count in cases:
            with self.subTest(text=text):
                self.assertEqual(writer.count_words(text), count)


if __name__ == "__main__":
    unittest.main()
