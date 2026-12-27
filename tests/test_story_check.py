import json
import tempfile
import types
import unittest
from unittest.mock import patch

from backend import app, story_check


class Models:
    def available(self):
        return True

    def get(self, name):
        return "dummy" if name == "open-webui" else None


class StoryCheckTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.state = app.StudioState(self.temp.name, Models())
        self.state.assistant_models = lambda: [{"id": "local", "name": "L"}, {"id": "cloud", "name": "C"}]
        self.state.is_local_model = lambda model: model == "local"
        self.play = self.call("project", name="Harbour", kind="Play", guided=True, starter=True)["node"]
        nodes = self.call("catalog")["nodes"]
        acts = next(n["id"] for n in nodes if n["parent"] == self.play and n["name"] == "Acts")
        self.act = next(n["id"] for n in nodes if n["parent"] == acts)
        self.first = self.doc("Scene 1", "Mara has grey eyes.")
        self.second = self.doc("Scene 2", "The night was quiet.")
        self.third = self.doc("Scene 10", "Mara's green eyes opened.")
        cast = next(n["id"] for n in nodes if n["parent"] == self.play and n["name"] == "Characters")
        self.mara = self.doc("Mara Vance", "Born in the north.", cast, "Character")
        self.doc("Otto", "Never mentioned.", cast, "Character")
        self.sent = []

    def tearDown(self):
        self.temp.cleanup()

    def call(self, op, **data):
        return app.writer_call(self.state, dict(op=op, **data))

    def doc(self, title, body, node=None, kind="Scene"):
        note = self.call("new", node=node or self.act, title=title, meta={"type": kind})["note"]
        self.call("save", id=note["id"], rev=note["rev"], title=title, body=body, meta={"type": kind})
        return note["id"]

    def check(self, scope, key, model="local", reply='{"issues":[]}'):
        def fake(state, model, messages):
            self.sent.append(messages)
            return reply
        with patch.object(story_check, "ask", fake):
            return story_check.check(self.state, scope, key, model)

    def test_a_scene_is_read_with_the_one_before_and_the_named_sheets(self):
        report = self.check("scene", self.third)
        self.assertEqual([d["title"] for d in report["documents"]], ["Scene 2", "Scene 10", "Mara Vance"])
        self.assertIn("involve document 2", self.sent[0][0]["content"])

    def test_a_project_is_read_whole_in_order(self):
        report = self.check("project", self.play)
        self.assertEqual([d["title"] for d in report["documents"]], ["Scene 1", "Scene 2", "Scene 10", "Mara Vance", "Otto"])

    def test_quotes_are_looked_up_and_invented_ones_marked(self):
        reply = json.dumps({"issues": [{"subject": "Eye colour", "a": {"doc": 1, "quote": "grey  eyes"},
                                        "b": {"doc": 3, "quote": "blue eyes"}}]})
        report = self.check("project", self.play, reply="```json\n" + reply + "\n```")
        places = report["issues"][0]["places"]
        self.assertEqual([(p["id"], p["found"]) for p in places], [(self.first, True), (self.third, False)])
        self.assertIn("quote not found word for word", story_check.markdown(report))

    def test_a_quote_is_found_through_bold_and_italic(self):
        self.doc("Scene 1b", "Her *grey* eyes **never** closed.")
        reply = json.dumps({"issues": [{"subject": "Eyes", "a": {"doc": 2, "quote": "grey eyes never closed"},
                                        "b": {"doc": 1, "quote": "grey eyes"}}]})
        places = self.check("project", self.play, reply=reply)["issues"][0]["places"]
        self.assertTrue(all(p["found"] for p in places), places)

    def test_an_empty_quote_is_never_found(self):
        documents = [{"id": "d", "title": "T", "meta": {}, "body": "L’été brûlait. A *mot* stood."}]

        def found(quote):
            reply = json.dumps({"issues": [{"subject": "s", "a": {"doc": 1, "quote": quote}}]})
            return story_check.issues(reply, documents)[0]["places"][0]["found"]

        for quote in ("", "   ", "***", "«»", '""', "…"):
            self.assertFalse(found(quote), repr(quote))
        for quote in ("l'été", "mot"):
            self.assertTrue(found(quote), repr(quote))
        self.assertTrue(found("*mot*"))

    def test_a_reply_that_is_not_a_list_is_kept_as_text(self):
        report = self.check("project", self.play, reply="I see no problem.")
        self.assertEqual(report["raw"], "I see no problem.")

    def test_a_cloud_model_gets_nothing_without_the_share_box(self):
        with self.assertRaises(app.AppError) as caught:
            self.check("project", self.play, "cloud")
        self.assertEqual((caught.exception.code, self.sent), ("story_private", []))

    def test_a_ticked_share_box_lets_a_cloud_model_read(self):
        self.state.save_settings({"personal_info": {"text": "", "cloud": True}})
        self.check("project", self.play, "cloud")
        self.assertEqual(len(self.sent), 1)

    def test_a_long_story_is_refused_whole(self):
        self.doc("Scene 11", "word " * 2000)
        with self.assertRaises(app.AppError) as caught:
            self.check("project", self.play)
        self.assertEqual((caught.exception.code, self.sent), ("story_too_long", []))

    def test_archived_and_note_documents_are_never_read(self):
        nodes = self.call("catalog")["nodes"]
        cast = next(n["id"] for n in nodes if n["parent"] == self.play and n["name"] == "Notes & Documents")
        self.doc("Idea", "Mara has red eyes.", cast, "Text")
        note = next(d for d in self.call("catalog")["docs"] if d["id"] == self.second)
        self.call("save", id=self.second, rev=note["rev"], title="Scene 2", body="Gone.", meta={"type": "Scene", "status": "Archived"})
        titles = [d["title"] for d in self.check("project", self.play)["documents"]]
        self.assertNotIn("Idea", titles)
        self.assertNotIn("Scene 2", titles)

    def test_the_assistant_wording_names_one_project_or_document(self):
        documents = self.call("checkTargets")["projects"][0]["documents"]
        label = next(d for d in documents if d.endswith("/ Scene 2"))
        self.assertEqual(label, "Harbour / Acts / Act 1 / Scene 2")
        self.assertEqual(story_check.from_message(self.state, "Check document: " + label), ("scene", self.second))
        self.assertEqual(story_check.from_message(self.state, "Check project: harbour"), ("project", self.play))
        self.assertIsNone(story_check.from_message(self.state, "Check project: my ideas please"))

    def test_the_assistant_answers_a_check_and_keeps_its_documents(self):
        chat = self.state.create_chat("local")
        events = []
        handler = object.__new__(app.Handler)
        handler.server = types.SimpleNamespace(state=self.state)
        for name in ("send_response", "send_header", "end_headers", "json_response"):
            setattr(handler, name, lambda *args: None)
        handler._sse = events.append
        reply = json.dumps({"issues": [{"subject": "Eye colour", "a": {"doc": 1, "quote": "grey eyes"},
                                        "b": {"doc": 3, "quote": "green eyes"}}]})
        with patch.object(story_check, "ask", lambda *args: reply):
            handler.stream_chat({"chat_id": chat["id"], "model_id": "local", "message": "Check project: Harbour"})
        answer = self.state.get_chat(chat["id"])["messages"][-1]
        self.assertIn("Eye colour", answer["content"])
        self.assertEqual(events[0]["text"], answer["content"])
        self.assertEqual([d["id"] for d in answer["tool_actions"][0]["documents"]], [self.first, self.third])
        self.assertFalse(app.has_effects(answer["tool_actions"]))


if __name__ == "__main__":
    unittest.main()
