import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import Mock
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import app  # noqa: E402
import capture  # noqa: E402

NOW = datetime(2027, 1, 6, 14, 0)     # a Wednesday afternoon


class Parsing(unittest.TestCase):
    def check(self, said, kind, title, when=None):
        found = capture.parse(said, NOW)
        self.assertIsNotNone(found, said)
        self.assertEqual((found["kind"], found["title"], found["when"]), (kind, title, when), said)

    def test_a_reminder_with_a_time_is_an_event(self):
        self.check("Rappelle-moi d'appeler le vétérinaire demain à 10 h.", "event", "Appeler le vétérinaire", "2027-01-07T10:00")
        self.check("remind me to call the vet tomorrow at 10:30", "event", "Call the vet", "2027-01-07T10:30")
        self.check("Vi, remind me to stretch in 30 minutes", "event", "Stretch", "2027-01-06T14:30")
        self.check("rappelle-moi de sortir dans 2 heures", "event", "Sortir", "2027-01-06T16:00")
        self.check("remind me on January 12 at 6pm to pay rent", "event", "Pay rent", "2027-01-12T18:00")
        self.check("rappelle moi le 12 janvier à 9h15 de payer", "event", "Payer", "2027-01-12T09:15")

    def test_a_passed_time_without_a_day_means_tomorrow(self):
        self.check("remind me to sleep at 10", "event", "Sleep", "2027-01-07T10:00")
        self.check("remind me to sleep at 10 pm", "event", "Sleep", "2027-01-06T22:00")

    def test_a_reminder_without_a_time_is_a_task(self):
        self.check("remind me to pay rent on friday", "task", "Pay rent", "2027-01-08")
        self.check("rappelle-moi de ranger", "task", "Ranger")

    def test_tasks(self):
        self.check("add task pay rent friday", "task", "Pay rent", "2027-01-08")
        self.check("ajoute une tâche : laver la voiture après-demain", "task", "Laver la voiture", "2027-01-08")
        self.check("new task call mom next wednesday", "task", "Call mom", "2027-01-13")
        self.check("add task standup tomorrow at 9", "event", "Standup", "2027-01-07T09:00")

    def test_notes_keep_their_words(self):
        self.check("note que le chapitre 3 manque de tension demain", "note", "le chapitre 3 manque de tension demain")
        self.check("take a note: buy dice", "note", "buy dice")

    def test_loulou_meals(self):
        self.assertEqual(capture.parse("LouLou a mangé 200 g", NOW)["grams"], 200)
        self.assertEqual(capture.parse("Lou Lou ate 87,5 grams.", NOW)["grams"], 87.5)

    def test_ordinary_sentences_are_left_alone(self):
        for said in ("open quick note", "nouvelle note", "what is on my list", "how do reminders work", "note"):
            self.assertIsNone(capture.parse(said, NOW), said)


class Saving(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name)
        self.asked = []

    def rows(self, sql):
        with self.state.db_session() as db:
            return [tuple(r) for r in db.execute(sql)]

    def say(self, text, answer=None):
        def ask(model, prompt):
            self.asked.append(model)
            if isinstance(answer, Exception):
                raise answer
            return answer
        return app.capture_text(self.state, text, now=NOW, ask=ask)

    def test_each_kind_is_saved_at_once_and_acknowledged(self):
        for said in ("remind me to call the vet tomorrow at 10", "add task pay rent friday",
                     "note that dice are low", "LouLou ate 200 g"):
            self.assertIn(self.say(said), capture.DONE)
        self.assertEqual(self.rows("SELECT kind,title,start,due,reminder FROM planner_items ORDER BY kind"),
                         [("event", "Call the vet", "2027-01-07T10:00", "", 0), ("task", "Pay rent", "", "2027-01-08", -1)])
        self.assertEqual(self.rows("SELECT body FROM writer_notes"), [("dice are low",)])
        self.assertEqual(self.rows("SELECT kind,value,moment FROM loulou_entries"), [("meal", 200.0, "2027-01-06T14:00")])
        self.assertEqual(self.asked, [])

    def test_the_auto_model_reads_what_the_phrases_miss(self):
        self.state.save_settings({"selected_model": "cloud-one"})
        answer = '```json\n{"type":"event","title":"Dentist","date":"2027-01-09","time":"08:00"}\n```'
        self.assertIn(self.say("add the dentist saturday morning at eight", answer), capture.DONE)
        self.assertEqual(self.asked, ["cloud-one"])
        self.assertEqual(self.rows("SELECT title,start FROM planner_items"), [("Dentist", "2027-01-09T08:00")])

    def test_an_ordinary_message_never_reaches_the_model(self):
        self.state.save_settings({"selected_model": "cloud-one"})
        self.assertIsNone(self.say("tell me a story about a dragon", '{"type":"task","title":"x"}'))
        self.assertEqual(self.asked, [])

    def test_a_request_the_model_calls_no_capture_stays_a_message(self):
        self.state.save_settings({"selected_model": "cloud-one"})
        self.assertIsNone(self.say("add a twist to this scene", '{"type":"none"}'))

    def test_vague_dates_are_left_to_the_model(self):
        for said in ("remind me to call mom next month", "rappelle-moi de sortir le chien ce soir",
                     "add task water plants every monday"):
            self.assertIsNone(capture.parse(said, NOW), said)

    def test_an_invalid_answer_saves_nothing(self):
        self.state.save_settings({"selected_model": "cloud-one"})
        for answer in ("sure!", '{"type":"event","title":"x","date":"soon","time":"08:00"}', OSError("down"), '[1]'):
            self.assertEqual(self.say("remind me to call mom next month", answer), capture.HELP, str(answer))
        self.assertEqual(self.say("add the dentist saturday", OSError("down")), None)
        self.assertEqual(capture.parse("remind me to pay rent", NOW)["kind"], "task")

    def test_the_local_model_takes_over_when_the_auto_model_fails(self):
        self.state.local_models = lambda wanted=None: list(wanted or [])
        self.state.save_settings({"selected_model": "cloud-one"})
        with self.state.db_session() as db:
            db.execute("INSERT INTO settings(key,value) VALUES('vi_local_model','local-one')")

        def ask(model, prompt):
            self.asked.append(model)
            if model == "cloud-one":
                raise OSError("down")
            return '{"type":"task","title":"Call mom","date":"2027-01-12","time":null}'
        self.assertIn(app.capture_text(self.state, "remind me to call mom next month", now=NOW, ask=ask), capture.DONE)
        self.assertEqual(self.asked, ["cloud-one", "local-one"])

    def test_each_model_call_is_timed_without_the_sentence(self):
        self.state.save_settings({"selected_model": "cloud-one"})
        lines = []
        app.capture_text(self.state, "add the secret dentist saturday", now=NOW, log=lines.append,
                         ask=lambda m, p: '{"type":"task","title":"Secret dentist","date":null,"time":null}')
        app.capture_text(self.state, "add task secret plan", now=NOW, log=lines.append)
        app.capture_text(self.state, "remind me to call mom next month", now=NOW, log=lines.append,
                         ask=Mock(side_effect=OSError("secret")))
        self.assertRegex(lines[0], r"^Capture · cloud-one · \d+\.\d s · answered$")
        self.assertEqual(lines[1], "Capture · fixed phrase, no model")
        self.assertRegex(lines[2], r"^Capture · cloud-one · \d+\.\d s · failed$")
        self.assertNotIn("secret", " ".join(lines).lower())

    def test_a_refused_call_says_why(self):
        self.state.save_settings({"selected_model": "cloud-one"})
        lines = []
        app.capture_text(self.state, "remind me to call mom next month", now=NOW, log=lines.append,
                         ask=Mock(side_effect=HTTPError("u", 429, "Too Many Requests", {}, None)))
        self.assertRegex(lines[0], r"· failed \(HTTP 429, usage limit\)$")

    def test_the_model_chosen_where_flo_writes_does_the_task(self):
        self.state.local_models = lambda wanted=None: list(wanted or [])
        self.state.save_settings({"selected_model": "cloud-one"})
        def ask(model, prompt):
            self.asked.append(model)
            return '{"type":"task","title":"Call mom","date":null,"time":null}'
        app.capture_text(self.state, "remind me to call mom next month", now=NOW, ask=ask, model="gemini")
        app.capture_text(self.state, "remind me to call mom next month", now=NOW, ask=ask)
        self.assertEqual(self.asked, ["gemini", "cloud-one"])

    def test_next_week_means_in_seven_days_without_a_model(self):
        for said in ("remind me to call mom next week", "rappelle-moi d'appeler maman la semaine prochaine"):
            self.assertEqual(capture.parse(said, NOW)["when"], "2027-01-13", said)
        self.assertEqual(capture.parse("remind me next week at 10 to call mom", NOW)["when"], "2027-01-13T10:00")
        self.assertIsNone(capture.parse("remind me to call mom next week on friday", NOW))

    def test_without_a_model_a_vague_add_stays_a_message(self):
        self.assertIsNone(self.say("add a twist to this scene"))


if __name__ == "__main__":
    unittest.main()
