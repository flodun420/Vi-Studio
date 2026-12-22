"""What a cloud model may do, and when the local model hands over to the Auto model."""
import io
import json

from backend import planner, vi_context
from tests import test_vi_context as base

APPS = {"applications": [{"id": "spotify", "name": "Spotify", "permission": "full_control"}],
        "legacy_monitor_available": True}
HARD = "Explique-moi en détail comment fonctionnent les marées et compare avec le rôle de la lune."


class Cloud(base.Core):
    def grant(self, *models, **extra):
        permissions = {m: {"system_monitor": True, "application_control": True} for m in models}
        status, body = self.call("/api/settings", {"model_tool_permissions": permissions, **extra})
        self.assertEqual(status, 200, body)

    def bridge(self):
        self.state.available_tools = lambda: APPS
        self.state.services.bridge_applications.return_value = APPS["applications"]
        self.state.services.bridge_application_action.return_value = {"application": "Spotify"}
        return self.state.services.bridge_application_action

    def add_task(self):
        planner.change(self.state, {"op": "save", "kind": "task", "title": "Water the plants", "priority": "high"})

    # Applications
    def test_cloud_model_never_opens_an_application_itself(self):
        opened = self.bridge()
        self.grant("gemini")
        chat, (status, stream) = self.ask("ouvre spotify", model="gemini")
        opened.assert_not_called()
        self.assertEqual(status, 200)
        self.assertIn("Local model", stream)

    def test_cloud_model_receives_no_application_tool(self):
        self.bridge()
        self.grant("gemini")
        self.ask("Tell me about tides", model="gemini")
        sent = self.sent[-1]
        self.assertEqual(sent["tool_ids"], [])
        names = [t["function"]["name"] for t in sent.get("tools", [])]
        self.assertEqual(names, ["vi_get_system_report"])

    def test_cloud_tool_call_cannot_open_an_application(self):
        opened = self.bridge()
        # Without the legacy monitor tool, Studio itself executes the returned calls.
        self.call("/api/settings", {"model_tool_permissions": {"gemini": {"application_control": True}}})
        call = {"index": 0, "function": {"name": "vi_open_application", "arguments": '{"app_id":"spotify"}'}}
        chunk = {"choices": [{"delta": {"tool_calls": [call]}, "finish_reason": "tool_calls"}]}
        normal = self.state.http_open
        self.state.http_open = lambda request, timeout: normal(request, timeout) if request.full_url.endswith("/models") \
            else io.BytesIO(("data: " + json.dumps(chunk) + "\n\ndata: [DONE]\n\n").encode())
        self.ask("Play me something", model="gemini")
        opened.assert_not_called()

    def test_local_model_still_receives_application_tools(self):
        self.bridge()
        self.grant("vi")
        self.ask("Tell me about tides", model="vi")
        self.assertEqual(self.sent[-1].get("tool_ids"), ["vi_system_monitor"])

    # Data a cloud model may read
    def test_cloud_tells_the_next_tasks_by_itself(self):
        self.add_task()
        self.fill()
        self.enable()
        self.use_local()
        self.assertEqual(self.call("/api/settings")[1]["vi_core"]["cloud"], ["planner"])
        chat, _ = self.ask("Quelles sont mes prochaines tâches à compléter ?", model="gemini")
        self.assertEqual(self.sent[-1]["model"], "gemini")
        self.assertIn("Water the plants", self.system())
        self.ask("Thanks, go on", model="gemini", chat=chat)
        self.assertIn("prochaines", json.dumps(self.sent[-1], ensure_ascii=False))

    def test_revoking_cloud_access_removes_old_exchanges(self):
        self.add_task()
        self.enable()
        chat, _ = self.ask("What are my tasks?", model="gemini")
        self.call("/api/settings", {"vi_core": {"enabled": True, "sources": base.ALL, "cloud": []}})
        self.ask("Go on", model="gemini", chat=chat)
        self.assertNotIn("What are my tasks?", json.dumps(self.sent[-1]))

    def test_without_cloud_access_tasks_stay_local(self):
        self.add_task()
        self.call("/api/settings", {"vi_core": {"enabled": True, "sources": base.ALL, "cloud": []}})
        self.use_local()
        self.ask("What are my tasks?", model="gemini")
        self.assertEqual(self.sent[-1]["model"], "vi")

    def test_mixed_sources_go_to_the_local_model(self):
        self.add_task()
        self.fill()
        self.enable()
        self.use_local()
        self.ask("What are my tasks and did LouLou go out?", model="gemini")
        self.assertEqual(self.sent[-1]["model"], "vi")

    def test_invalid_cloud_sources_are_refused(self):
        for bad in ("planner", ["secrets"], [3]):
            with self.subTest(bad):
                status, _ = self.call("/api/settings", {"vi_core": {"enabled": True, "sources": [], "cloud": bad}})
                self.assertEqual(status, 400)

    # Complex requests
    def hand_over(self):
        self.use_local()
        status, body = self.call("/api/settings", {"vi_auto_model": "gemini"})
        self.assertEqual((status, body["vi_auto_model"]), (200, "gemini"))

    def test_complex_requests_are_recognised(self):
        for text in (HARD, "Analyse ce texte", "Write a short story about a lighthouse", "Why is the sky blue?",
                     "Aide-moi à organiser ma semaine", "word " * 40):
            with self.subTest(text[:40]):
                self.assertTrue(vi_context.is_complex(text))
        for text in ("Bonjour", "Quel planning demain ?", "Did LouLou go out today?", "Résume ma partie", "Thanks"):
            with self.subTest(text):
                self.assertFalse(vi_context.is_complex(text))

    def test_local_model_hands_a_complex_request_to_auto(self):
        self.hand_over()
        chat, (_, stream) = self.ask(HARD)
        self.assertEqual(self.sent[-1]["model"], "gemini")
        self.assertIn('"model": "gemini"', stream)
        saved = self.state.get_chat(chat)
        self.assertEqual((saved["model_id"], saved["messages"][-1]["model_id"]), ("vi", "gemini"))
        self.ask("Thanks", chat=chat)
        self.assertEqual(self.sent[-1]["model"], "vi")

    def test_another_chosen_model_is_not_replaced(self):
        self.hand_over()
        self.ask(HARD, model="gemma3:4b")
        self.assertEqual(self.sent[-1]["model"], "gemma3:4b")

    def test_private_material_keeps_a_complex_request_local(self):
        self.fill()
        self.enable()
        self.hand_over()
        for text in ("Why did LouLou's walks change this week?", "Explain this file\nsecret\n[End of file]"):
            with self.subTest(text[:30]):
                self.ask(text)
                self.assertEqual(self.sent[-1]["model"], "vi")
        self.state.project_context = lambda chat, prompt: {"instructions": "Private project rules"}
        self.ask(HARD)
        self.assertEqual(self.sent[-1]["model"], "vi")


# Only the tests written above run here; the inherited ones run in test_vi_context.
for name in [n for n in vars(base.Core) if n.startswith("test_")]:
    setattr(Cloud, name, None)
