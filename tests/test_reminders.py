import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import app  # noqa: E402
import loulou  # noqa: E402
import planner  # noqa: E402
import reminders  # noqa: E402


class ReminderTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = temp.name
        self.state = app.StudioState(self.folder)
        self.sent, self.spoken = [], []

    def notify(self, title, body):
        self.sent.append(body)
        return True

    def tick(self, when, notify=None):
        return reminders.tick(self.state, datetime.fromisoformat(when), notify or self.notify, self.spoken.append)

    def add(self, **fields):
        base = dict(op="save", title="Vet", notes="", category="", project="", priority="normal")
        return planner.change(self.state, {**base, **fields})

    def event(self, start="2027-01-05T10:00", reminder=30, **fields):
        return self.add(kind="event", title=fields.pop("title", "Dentist"), start=start,
                        end=start[:11] + "11:00", reminder=reminder, repeat=fields.pop("repeat", "none"), **fields)

    def test_an_event_is_announced_once_at_its_reminder_time(self):
        self.event()
        self.assertEqual(self.tick("2027-01-05T09:29"), 0)
        self.assertEqual(self.tick("2027-01-05T09:30"), 1)
        self.assertEqual(self.tick("2027-01-05T09:31"), 0)
        self.assertEqual(self.sent, ["10:00 · Dentist"])

    def test_an_event_without_a_reminder_stays_silent(self):
        self.event(reminder=-1)
        self.assertEqual(self.tick("2027-01-05T10:00"), 0)

    def test_a_restart_does_not_repeat_a_reminder(self):
        self.event()
        self.tick("2027-01-05T09:30")
        self.state = app.StudioState(self.folder)
        self.assertEqual(self.tick("2027-01-05T09:40"), 0)

    def test_a_missed_reminder_is_sent_for_one_day_only(self):
        self.event()
        self.assertEqual(self.tick("2027-01-06T09:30"), 0)
        self.assertEqual(self.tick("2027-01-06T09:29"), 1)

    def test_several_due_reminders_make_one_notification(self):
        self.event()
        self.event(title="Meeting")
        self.assertEqual(self.tick("2027-01-05T09:45"), 2)
        self.assertEqual(len(self.sent), 1)
        self.assertIn("Dentist", self.sent[0])
        self.assertIn("Meeting", self.sent[0])

    def test_each_occurrence_of_a_repeating_event_is_announced(self):
        self.event(repeat="daily")
        self.tick("2027-01-05T09:30")
        self.assertEqual(self.tick("2027-01-06T09:30"), 1)

    def test_a_due_task_is_announced_at_nine_until_done(self):
        task = self.add(kind="task", title="Pay rent", due="2027-01-05")
        self.assertEqual(self.tick("2027-01-05T08:59"), 0)
        self.assertEqual(self.tick("2027-01-05T09:00"), 1)
        self.assertEqual(self.sent, ["Task due · Pay rent"])
        self.add(kind="task", title="Pay rent", due="2027-01-07", id=task["id"])
        self.assertEqual(self.tick("2027-01-07T09:00"), 1)

    def test_a_vet_visit_is_announced_an_hour_before(self):
        loulou.change(self.state, {"op": "save", "kind": "vet", "moment": "2027-01-05T15:00", "note": "Vaccine"})
        self.assertEqual(self.tick("2027-01-05T13:59"), 0)
        self.assertEqual(self.tick("2027-01-05T14:00"), 1)
        self.assertEqual(self.sent, ["15:00 · LouLou vet: Vaccine"])

    def test_a_failed_notification_is_tried_again(self):
        self.event()
        self.assertEqual(self.tick("2027-01-05T09:30", notify=lambda title, body: False), 0)
        self.assertEqual(self.tick("2027-01-05T09:31"), 1)

    def test_a_database_without_planner_or_loulou_is_fine(self):
        self.assertEqual(self.tick("2027-01-05T09:30"), 0)

    def test_the_switches_are_kept_and_speech_is_off_by_default(self):
        self.assertEqual(self.state.settings()["desktop_reminders"], {"enabled": True, "speak": False})
        self.event()
        self.state.save_settings({"desktop_reminders": {"enabled": False}})
        self.assertEqual(self.tick("2027-01-05T09:30"), 0)
        self.state.save_settings({"desktop_reminders": {"enabled": True, "speak": True}})
        self.assertEqual(self.tick("2027-01-05T09:30"), 1)
        self.assertEqual(self.spoken, ["10:00 · Dentist"])

    def test_invalid_switches_are_refused(self):
        with self.assertRaises(app.AppError):
            self.state.save_settings({"desktop_reminders": {"loud": True}})


if __name__ == "__main__":
    unittest.main()
