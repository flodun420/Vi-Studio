"""Claude in the Assistant and the Vi widget. Scripted replies, dummy secrets, no network."""
import io
import json
import unittest
from unittest.mock import patch

from backend import app, writer
from tests.test_routes20 import Keys, RouteCase

HAIKU, OPUS = "claude-haiku-5-5", "claude-opus-5-6"


def events(*rows):
    return "".join(f"event: {r['type']}\ndata: {json.dumps(r)}\n\n" for r in rows).encode()


def said(*texts, stop="end_turn"):
    return events({"type": "message_start", "message": {"model": HAIKU, "usage": {}}},
                  {"type": "content_block_start", "index": 0, "content_block": {"type": "thinking", "thinking": ""}},
                  {"type": "content_block_start", "index": 1, "content_block": {"type": "text", "text": ""}},
                  *({"type": "content_block_delta", "index": 1, "delta": {"type": "text_delta", "text": t}} for t in texts),
                  {"type": "message_delta", "delta": {"stop_reason": stop}, "usage": {}}, {"type": "message_stop"})


class ClaudeAssistant(RouteCase):
    def setUp(self):
        keys = Keys()
        keys.saved["anthropic"] = "sk-ant-dummy"
        self.serve(keys)
        self.state.fetch_models = lambda: [{"id": "vi", "name": "vi"}]
        self.state.is_local_model = lambda name: name == "vi"
        self.listed, self.reply, self.sent = [OPUS, HAIKU], said("Hel", "lo"), []
        self.state.http_open = self.open

    def open(self, request, timeout=10):
        self.sent.append(request)
        if "/v1/models" in request.full_url:
            if isinstance(self.listed, Exception):
                raise self.listed
            return io.BytesIO(json.dumps({"data": [{"id": i} for i in self.listed]}).encode())
        return io.BytesIO(self.reply)

    def body(self):
        return json.loads(self.sent[-1].data)

    def test_claude_is_listed_after_open_webui(self):
        status, body = self.call("/api/models")
        self.assertEqual(status, 200)
        self.assertEqual([m["id"] for m in body["models"]], ["vi", HAIKU, OPUS])
        self.assertEqual(body["models"][1]["name"], "Claude Haiku 5.5 · Claude API")

    def test_the_list_survives_without_claude(self):
        self.listed = OSError("offline")
        self.assertEqual([m["id"] for m in self.call("/api/models")[1]["models"]], ["vi"])
        del self.state.credentials.saved["anthropic"]
        self.sent.clear()
        self.assertEqual([m["id"] for m in self.call("/api/models")[1]["models"]], ["vi"])
        self.assertEqual(self.sent, [])

    def test_the_game_master_open_webui_list_has_no_direct_claude(self):
        self.assertEqual(self.call("/api/game-master", {"op": "models", "provider": "gemini"})[1]["models"], ["vi"])

    def test_a_conversation_is_sent_to_anthropic(self):
        chat = self.state.create_chat(HAIKU)["id"]
        for text in ("Hi", "Again"):
            status, out = self.call("/api/chat/stream", {"chat_id": chat, "model_id": HAIKU, "message": text})
            self.assertEqual(status, 200, out)
            self.assertIn('"text": "Hel"', out)
        request, body = self.sent[-1], self.body()
        self.assertEqual(request.full_url, "https://api.anthropic.com/v1/messages")
        self.assertIsNone(request.get_header("Authorization"))
        self.assertEqual([(m["role"], m["content"].split("\n\n[Reply in")[0]) for m in body["messages"]], [("user", "Hi"), ("assistant", "Hello"), ("user", "Again")])
        self.assertIn("Never state or imply", body["system"])
        self.assertNotIn("tools", body)
        self.assertNotIn("fallbacks", body)
        self.assertEqual(self.state.get_chat(chat)["messages"][-1]["content"], "Hello")

    def test_the_widget_can_use_claude_without_an_open_webui_key(self):
        del self.state.credentials.saved["open-webui"]
        status, out = self.call("/api/widget/stream", {"turns": [], "model_id": OPUS, "message": "Hi"})
        self.assertEqual(status, 200, out)
        self.assertIn('"text": "lo"', out)
        self.assertEqual(self.body()["fallbacks"], "default")

    def test_a_refusal_is_reported_and_not_saved_as_an_answer(self):
        self.reply = said("Half", stop="refusal")
        chat = self.state.create_chat(HAIKU)["id"]
        out = self.call("/api/chat/stream", {"chat_id": chat, "model_id": HAIKU, "message": "Hi"})[1]
        self.assertIn("Claude declined", out)
        self.assertNotIn("Open WebUI", out)
        self.assertEqual([m["role"] for m in self.state.get_chat(chat)["messages"]], ["user"])

    def test_monitoring_works_only_when_allowed(self):
        self.reply = events({"type": "message_start", "message": {"model": HAIKU}},
                            {"type": "content_block_start", "index": 0, "content_block": {"type": "tool_use", "id": "t", "name": "vi_get_system_report", "input": {}}},
                            {"type": "content_block_delta", "index": 0, "delta": {"type": "input_json_delta", "partial_json": "{}"}},
                            {"type": "message_delta", "delta": {"stop_reason": "tool_use"}})
        self.state.save_settings({"model_tool_permissions": {HAIKU: {"system_monitor": True, "application_control": False}}})
        chat = self.state.create_chat(HAIKU)["id"]
        with patch.object(app, "execute_desktop_tool", return_value={"status": "ok", "action": "report", "message": "CPU 4%"}) as tool:
            out = self.call("/api/chat/stream", {"chat_id": chat, "model_id": HAIKU, "message": "Tell me about it"})[1]
        self.assertEqual([t["name"] for t in self.body()["tools"]], ["vi_get_system_report"])
        self.assertEqual(tool.call_args.args[:2], ("vi_get_system_report", "{}"))
        self.assertIn("CPU 4%", out)

    def edit(self, model):
        return writer.writer_call(self.state, {"op": "assistant-edit", "text": "a", "task": "b", "model": model})

    def test_a_rewrite_cut_by_claude_is_refused(self):
        self.reply = said("Half", stop="max_tokens")
        with self.assertRaises(app.AppError) as refused:
            self.edit(HAIKU)
        self.assertEqual((refused.exception.status, str(refused.exception)), (502, "No complete suggestion. Try a shorter passage."))

    def test_a_rewrite_cut_by_open_webui_is_refused(self):
        self.reply = json.dumps({"choices": [{"message": {"content": "Half"}, "finish_reason": "length"}]}).encode()
        with self.assertRaises(app.AppError) as refused:
            self.edit("vi")
        self.assertEqual((refused.exception.status, str(refused.exception)), (502, "No complete suggestion. Try a shorter passage."))

    def test_a_finished_rewrite_from_open_webui_is_returned(self):
        self.reply = json.dumps({"choices": [{"message": {"content": "Whole"}, "finish_reason": "stop"}]}).encode()
        self.assertEqual(self.edit("vi"), {"text": "Whole"})

    def test_capture_never_keeps_a_cut_answer(self):
        self.reply = said("Half", stop="max_tokens")
        with self.assertRaises(app.AppError) as refused:
            app.ask_capture_model(self.state, HAIKU, [{"role": "user", "content": "x"}])
        self.assertEqual(str(refused.exception), "The answer was cut short. Try a shorter text.")

    def test_writer_edit_and_capture_use_claude(self):
        self.assertEqual(writer.writer_call(self.state, {"op": "assistant-edit", "text": "a", "task": "b", "model": HAIKU}), {"text": "Hello"})
        self.assertEqual(app.ask_capture_model(self.state, HAIKU, [{"role": "user", "content": "x"}]), "Hello")
        self.assertTrue(all("anthropic.com" in r.full_url for r in self.sent))


if __name__ == "__main__":
    unittest.main()
