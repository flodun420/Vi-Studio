"""Room for the answer of a local model: the question and the answer share its context. Simulated services, made-up texts."""
import json

from backend import app
from tests import test_vi_context as base
from tests.test_routes20 import RouteCase

STORY = "Write a story of 2000 words about a lighthouse keeper."


class Room(RouteCase):
    setUp = base.Core.setUp

    def ask(self, text, model="gemma3:4b", chat=None, path="/api/chat/stream", **more):
        chat = chat or self.state.create_chat(model)["id"]
        status, out = self.call(path, {"chat_id": chat, "model_id": model, "message": text, "direct_bridge": True,
                                       "confirm_model_switch": True, **more})
        self.assertEqual(status, 200, out)
        return self.sent[-1]

    def written(self, *answers, model="gemma3:4b"):
        """A conversation whose answers were all cut by the limit."""
        chat = self.state.create_chat(model)["id"]
        for number, answer in enumerate(answers):
            self.state.prepare_turn(chat, model, "Continue exactly where you stopped." if number else STORY)
            self.state.finish_turn(chat, model, answer, "complete", cut=True)
        return chat

    def size(self, payload):
        return sum(app.tokens(m["content"]) for m in payload["messages"])

    def test_a_local_model_gets_its_context(self):
        for model in ("gemma3:4b", "vi"):
            with self.subTest(model):
                self.assertEqual(self.ask("Hello", model)["options"], {"num_ctx": app.CONTEXT})
        self.assertEqual(self.ask("Hello", path="/api/widget/stream", turns=[])["options"], {"num_ctx": app.CONTEXT})

    def test_other_models_are_sent_as_before(self):
        chat = self.written("lamp " * 9000, model="gemini")
        for model in ("gemini", "big-cloud", "elsewhere"):
            with self.subTest(model):
                sent = self.ask("Continue exactly where you stopped.", model, chat)
                self.assertNotIn("options", sent)
                self.assertIn("lamp " * 8999, json.dumps(sent))

    def test_every_continue_leaves_room_for_an_answer(self):
        part = "The keeper lit the lamp and watched the grey sea. " * 130
        for count in range(1, 6):
            with self.subTest(count):
                chat = self.written(*(part + f"End of part {n}." for n in range(1, count + 1)))
                sent = self.ask("Continue exactly where you stopped.", chat=chat)
                self.assertLessEqual(self.size(sent), app.CONTEXT - app.ANSWER_ROOM)
                self.assertTrue(sent["messages"][-2]["content"].endswith(f"End of part {count}."))
                self.assertTrue(sent["messages"][-1]["content"].startswith("Continue exactly where you stopped."))
                self.assertEqual(sent["messages"][0]["role"], "system")
                # What the person sees is whole.
                self.assertEqual(self.state.get_chat(chat)["messages"][1]["content"], (part + "End of part 1.").strip())

    def test_one_very_long_answer_keeps_its_end(self):
        chat = self.written("lamp " * 9000 + "The end is near.")
        sent = self.ask("Continue exactly where you stopped.", chat=chat)
        self.assertLessEqual(self.size(sent), app.CONTEXT - app.ANSWER_ROOM)
        kept = sent["messages"][-2]
        self.assertEqual(kept["role"], "assistant")
        self.assertTrue(kept["content"].startswith("lamp ") and kept["content"].endswith("The end is near."))

    def test_a_short_conversation_is_sent_whole(self):
        chat = self.written("The keeper slept.", "The sea rose.")
        sent = self.ask("Continue exactly where you stopped.", chat=chat)
        turns = [m["content"] for m in sent["messages"] if m["role"] != "system"]
        self.assertEqual(turns[:-1], [STORY, "The keeper slept.", "Continue exactly where you stopped.", "The sea rose."])

    def test_the_message_itself_is_never_shortened(self):
        text = "Read this. " + "word " * 9000
        chat = self.written("The keeper slept.")
        sent = self.ask(text, chat=chat)
        self.assertTrue(sent["messages"][-1]["content"].startswith(text.strip()))

    def test_a_conversation_without_any_message_is_left_alone(self):
        system = [{"role": "system", "content": "Be brief."}]
        self.assertEqual(app.leave_room(system), system)
