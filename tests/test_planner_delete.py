import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import app  # noqa: E402
import planner  # noqa: E402


class DeleteTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name)

    def add(self, **fields):
        base = dict(op="save", title="Gone", notes="", category="", project="", priority="normal")
        return planner.change(self.state, {**base, **fields})["id"]

    def count(self, table):
        with self.state.db_session() as db:
            return db.execute("SELECT count(*) FROM " + table).fetchone()[0]

    def test_a_task_is_removed_with_its_subtasks_and_history(self):
        task = self.add(kind="task")
        planner.change(self.state, {"op": "step_add", "id": task, "title": "part"})
        kept = self.add(kind="task", title="Kept")
        planner.change(self.state, {"op": "delete", "id": task})
        self.assertEqual([self.count(t) for t in ("planner_items", "planner_steps", "planner_history")], [1, 0, 1])
        planner.change(self.state, {"op": "archive", "id": kept})
        planner.change(self.state, {"op": "delete", "id": kept})     # from the archive too
        self.assertEqual(self.count("planner_items"), 0)

    def test_a_repeating_event_is_removed_as_a_whole_series(self):
        event = self.add(kind="event", start="2027-01-05T10:00", end="2027-01-05T11:00", repeat="daily", reminder=-1)
        planner.change(self.state, {"op": "skip_occurrence", "id": event, "occurrence": "2027-01-06T10:00"})
        planner.change(self.state, {"op": "delete", "id": event})
        self.assertEqual([self.count(t) for t in ("planner_items", "planner_exceptions")], [0, 0])

    def test_deleting_needs_an_existing_item(self):
        for ident in (None, "missing"):
            with self.assertRaises(planner.PlannerError):
                planner.change(self.state, {"op": "delete", "id": ident})


if __name__ == "__main__":
    unittest.main()
