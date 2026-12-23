"""The Writer catalog also writes, so it has to wait its turn for the database."""
import sqlite3
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import app  # noqa: E402


class CatalogLockTests(unittest.TestCase):
    def test_the_catalog_waits_for_another_writer_instead_of_failing(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        state = app.StudioState(temp.name)
        for title in ("One", "Two", "Three"):
            app.writer_call(state, {"op": "new", "title": title})
        with state.db_session() as db:
            db.execute("DELETE FROM writer_links")      # the catalog has to index them again
        other = sqlite3.connect(state.db_path, check_same_thread=False, isolation_level=None)
        self.addCleanup(other.close)
        other.execute("BEGIN IMMEDIATE")                # another request is in the middle of saving
        release = threading.Timer(0.3, other.execute, args=("ROLLBACK",))
        release.start()
        self.addCleanup(release.join)
        titles = {doc["title"] for doc in app.writer_call(state, {"op": "catalog"})["docs"]}
        self.assertLessEqual({"One", "Two", "Three"}, titles)


if __name__ == "__main__":
    unittest.main()
