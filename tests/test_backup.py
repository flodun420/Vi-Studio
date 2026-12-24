import sqlite3
import stat
import sys
import tempfile
import unittest
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import app  # noqa: E402
import backup  # noqa: E402

DAY = date(2027, 1, 10)


class BackupTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.state = app.StudioState(temp.name)
        self.daily = self.home / "backups" / "daily"

    def names(self):
        return sorted(p.name for p in self.daily.iterdir())

    def test_the_database_and_the_vault_are_copied_privately(self):
        self.state.save_settings({"selected_model": "kept"})
        (self.home / "credentials.vault").write_bytes(b"sealed")
        target = backup.run(self.state, DAY)
        with closing(sqlite3.connect(target / "vi-studio.sqlite3")) as db:
            self.assertEqual(db.execute("SELECT value FROM settings WHERE key='selected_model'").fetchone()[0], "kept")
        self.assertEqual((target / "credentials.vault").read_bytes(), b"sealed")
        self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o700)
        for name in ("vi-studio.sqlite3", "credentials.vault"):
            self.assertEqual(stat.S_IMODE((target / name).stat().st_mode), 0o600, name)

    def test_only_one_copy_is_made_each_day(self):
        self.assertIsNotNone(backup.run(self.state, DAY))
        self.assertIsNone(backup.run(self.state, DAY))

    def test_seven_days_are_kept_and_nothing_else_is_touched(self):
        other = self.home / "backups" / "before-something.sqlite3"
        other.parent.mkdir(exist_ok=True)
        other.write_bytes(b"x")
        (self.daily / "my-own-folder").mkdir(parents=True)
        for offset in range(9):
            backup.run(self.state, DAY + timedelta(days=offset))
        self.assertEqual(self.names(), [str(DAY + timedelta(days=n)) for n in range(2, 9)] + ["my-own-folder"])
        self.assertTrue(other.exists())

    def test_a_failed_copy_is_not_presented_as_done(self):
        (self.home / "credentials.vault").mkdir()      # cannot be copied as a file
        with self.assertRaises(OSError):
            backup.run(self.state, DAY)
        self.assertEqual(self.names(), [])
        self.assertIsNone(backup.latest(self.state))

    def test_settings_report_the_last_backup(self):
        self.assertIsNone(self.state.settings()["last_backup"])
        backup.run(self.state, DAY)
        self.assertEqual(self.state.settings()["last_backup"], str(DAY))


if __name__ == "__main__":
    unittest.main()
