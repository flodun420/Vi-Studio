"""Vi Core 2.0 reading. Isolated data; Open WebUI, Ollama and Open-Meteo are simulated."""
import io
import json
from datetime import datetime
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from backend import app, culture, gm_store, loulou, planner, vi_context
from tests.test_routes20 import Keys, RouteCase

ALL = ["planner", "weather", "loulou", "writer", "game"]


class Core(RouteCase):
    def setUp(self):
        self.serve(Keys())
        self.sent = []
        self.models = {"data": [
            {"id": "gemma3:4b", "owned_by": "ollama", "ollama": {"digest": "abc"}},
            {"id": "vi", "name": "Vi", "owned_by": "ollama", "info": {"base_model_id": "gemma3:4b"}},
            {"id": "gemini", "owned_by": "openai"},
            {"id": "big-cloud", "owned_by": "ollama"},
            {"id": "elsewhere", "owned_by": "ollama"},
            {"id": "external", "owned_by": "ollama", "connection_type": "external", "ollama": {"digest": "abc"}},
            {"id": "wraps-cloud", "owned_by": "ollama", "info": {"base_model_id": "gemini"}},
        ]}
        self.tags = {"models": [{"name": "gemma3:4b", "digest": "abc"}, {"name": "external", "digest": "abc"},
                                {"name": "big-cloud", "remote_host": "https://ollama.com"}]}

        def upstream(request, timeout):
            if request.full_url.endswith("/models"):
                return io.BytesIO(json.dumps(self.models).encode())
            self.sent.append(json.loads(request.data))
            chunk = {"choices": [{"delta": {"content": "Answer"}, "finish_reason": "stop"}]}
            return io.BytesIO(("data: " + json.dumps(chunk) + "\n\ndata: [DONE]\n\n").encode())
        self.state.http_open = upstream
        self.state.available_tools = lambda: {}
        self.state.model_tool_ids = lambda name: []
        fake = patch.object(app, "local_ollama", side_effect=lambda path, *a, **k: self.tags)
        fake.start()
        self.addCleanup(fake.stop)

    def enable(self, sources=ALL, **extra):
        return self.call("/api/settings", {"vi_core": {"enabled": True, "sources": sources}, **extra})

    def ask(self, text, model="vi", chat=None, **extra):
        chat = chat or self.state.create_chat(model)["id"]
        reply = self.call("/api/chat/stream", {"chat_id": chat, "model_id": model, "message": text, "direct_bridge": True, **extra})
        return chat, reply

    def system(self):
        return "\n".join(m["content"] for m in self.sent[-1]["messages"] if m["role"] == "system")

    def fill(self):
        now = datetime.now().replace(microsecond=0)
        loulou.change(self.state, {"op": "save", "kind": "walk", "moment": now.strftime("%Y-%m-%dT%H:%M"), "value": 1800, "note": "Park"})
        with self.state.db_session() as db:
            planner.schema(db)
        app.writer_call(self.state, {"op": "new", "title": "Lighthouse"})
        with self.state.db_session() as db:
            db.execute("UPDATE writer_notes SET body='The lamp went dark at midnight.'")
        game = {"id": "g1", "name": "Cold cargo", "lastPlayedAt": 2, "sheet": {"name": "Scout", "hp": 7, "hpMax": 10, "photo": "x" * 5000},
                "worldState": {"location": "Hangar", "objective": "Escape"}, "scene": [{"action": "Hide", "narration": "A patrol arrives."}],
                "journal": [{"kind": "event", "text": "Found a key"}]}
        gm_store.change(self.state, {"op": "save", "id": "g1", "rev": 0, "data": json.dumps(game)})

    # Settings
    def test_everything_is_off_by_default(self):
        self.fill()
        self.assertEqual(self.call("/api/settings")[1]["vi_core"], {"enabled": False, "sources": []})
        self.ask("Did LouLou go out today?")
        self.assertNotIn("Park", json.dumps(self.sent))

    def test_settings_are_validated_and_kept(self):
        place = {"name": "Home", "lat": 43.9, "lon": 4.8}
        status, body = self.enable(["loulou", "game", "loulou"], dashboard_preferences={"weather_location": place, "briefing_sources": ["planner"]})
        self.assertEqual((status, body["vi_core"]), (200, {"enabled": True, "sources": ["loulou", "game"]}))
        self.assertEqual(self.call("/api/settings")[1]["dashboard_preferences"], {"weather_location": place, "briefing_sources": ["planner"]})
        self.call("/api/settings", {"dashboard_preferences": {"briefing_sources": []}})
        self.assertEqual(self.call("/api/settings")[1]["dashboard_preferences"], {"weather_location": place, "briefing_sources": []})
        self.call("/api/settings", {"dashboard_preferences": {"weather_location": None}})
        self.assertEqual(self.call("/api/settings")[1]["dashboard_preferences"], {"briefing_sources": []})
        for bad in ({"vi_core": {"enabled": 1, "sources": []}}, {"vi_core": {"enabled": True, "sources": ["files"]}}, {"vi_core": []},
                    {"dashboard_preferences": {"weather_location": {"name": "x", "lat": 91, "lon": 0}}},
                    {"dashboard_preferences": {"weather_location": {"name": "x", "lat": float("nan"), "lon": 0}}},
                    {"dashboard_preferences": {"briefing_sources": ["secrets"]}}):
            with self.subTest(str(bad)):
                self.assertEqual(self.call("/api/settings", bad)[0], 400)

    # Choosing sources
    def test_questions_choose_only_the_needed_source(self):
        cases = {"loulou": ["Did LouLou go out today?", "LouLou est sortie ?"],
                 "weather": ["What's the weather?", "Quel temps fait-il ?", "Quelle est la météo demain ?", "Va-t-il pleuvoir ?"],
                 "writer": ["Where was I in my novel?", "Où j'en étais dans mon roman ?", "Continue my story", "What should I write next?"],
                 "game": ["Summarize my game", "Résume ma partie", "What happened in my campaign?"],
                 "planner": ["What are my tasks?", "Quels sont mes rendez-vous ?", "What's on my calendar?"]}
        for source, questions in cases.items():
            for text in questions:
                with self.subTest(text):
                    self.assertEqual(vi_context.requested(text), [source])
        for text in ("What's my day like?", "Qu'est-ce que j'ai aujourd'hui ?", "Give me my daily briefing", "Fais-moi le briefing"):
            with self.subTest(text):
                self.assertEqual(vi_context.requested(text), ["briefing"])
        for text in ("Explain photosynthesis", "Write a story about a dragon", "What is a video game?", "Je suis parti hier", "CPU temperature", ""):
            with self.subTest(text):
                self.assertEqual(vi_context.requested(text), [])

    def test_the_games_are_read_under_both_names(self):
        for text in ("What is in my quest log?", "What's in my questlog?", "Show my games"):
            with self.subTest(text):
                self.assertEqual(vi_context.requested(text), ["games"])
        self.assertEqual(vi_context.SOURCES["games"], "Quest Log")

    def test_briefing_respects_both_choices(self):
        settings = {"vi_core": {"enabled": True, "sources": ["loulou", "game"]}, "dashboard_preferences": {"briefing_sources": ["game", "writer"]}}
        self.assertEqual(vi_context.select(settings, "my briefing"), (["game"], []))
        self.assertEqual(vi_context.select(settings, "my novel"), ([], ["writer"]))

    def test_briefing_can_include_games_and_culture(self):
        status, _ = self.enable(["games", "culture"], dashboard_preferences={"briefing_sources": ["games", "culture"]})
        self.assertEqual(status, 200)
        preferences = self.call("/api/settings")[1]["dashboard_preferences"]
        self.assertEqual(preferences["briefing_sources"], ["games", "culture"])
        settings = {"vi_core": {"enabled": True, "sources": ["games", "culture"]}, "dashboard_preferences": preferences}
        self.assertEqual(vi_context.select(settings, "my briefing"), (["games", "culture"], []))

    # Local or cloud
    def test_only_proven_local_models_count_as_local(self):
        expected = {"gemma3:4b": True, "vi": True, "gemini": False, "big-cloud": False, "elsewhere": False,
                    "external": False, "wraps-cloud": False, "missing": False, "": False}
        for model, local in expected.items():
            with self.subTest(model):
                self.assertIs(self.state.is_local_model(model), local)
        self.models["data"][1]["info"]["base_model_id"] = "vi"
        self.assertFalse(self.state.is_local_model("vi"))
        with patch.object(app, "local_ollama", side_effect=app.AppError(502, "x", "x")):
            self.assertFalse(self.state.is_local_model("gemma3:4b"))

    # Answers
    def test_local_model_receives_only_the_requested_source_and_no_tools(self):
        self.fill()
        self.enable(model_tool_permissions={"vi": {"application_control": True, "system_monitor": True}})
        chat, (status, stream) = self.ask("Did LouLou go out today?")
        self.assertEqual(status, 200)
        self.assertIn("Park", self.system())
        # Other sources appear by name in the overview only; their content is not read.
        for private in ("lamp went dark", "A patrol arrives"):
            self.assertNotIn(private, self.system())
        self.assertNotIn("Cold cargo", self.system().split("<studio_data>")[1].split("</studio_data>")[0])
        self.assertFalse(self.sent[-1].get("tool_ids"))
        self.assertNotIn("tools", self.sent[-1])
        self.assertIn("vi_core.read", stream)
        reply = self.state.get_chat(chat)["messages"][-1]
        self.assertEqual(reply["tool_actions"], [{"action": "vi_core.read", "status": "LouLou"}])
        self.assertFalse(reply["side_effects_possible"])

    def test_writer_and_game_summaries(self):
        self.fill()
        self.enable()
        self.ask("Where was I in my novel?")
        self.assertIn("The lamp went dark at midnight.", self.system())
        self.ask("Résume ma partie")
        for expected in ("Cold cargo", "Hangar", "A patrol arrives.", "7"):
            self.assertIn(expected, self.system())
        self.assertNotIn("xxxx", self.system())

    def test_cloud_model_never_receives_personal_data(self):
        self.fill()
        self.enable()
        self.ask("Résume ma partie", model="gemini")
        self.assertNotIn("Cold cargo", json.dumps(self.sent))
        self.assertIn("not a local model", self.system())

    def use_local(self, permissions=None):
        status, _ = self.call("/api/settings", {"vi_local_model": "vi", "model_tool_permissions": permissions or {}})
        self.assertEqual(status, 200)

    def test_local_model_setting(self):
        self.assertEqual(self.call("/api/settings")[1]["vi_local_model"], "")
        for bad in ("gemini", "big-cloud", "missing", 3):
            with self.subTest(bad):
                self.assertEqual(self.call("/api/settings", {"vi_local_model": bad})[0], 400)
        self.use_local()
        self.assertEqual(self.call("/api/core/models"), (200, {"local": ["gemma3:4b", "vi"]}))
        self.assertEqual(self.call("/api/settings", {"vi_local_model": ""})[1]["vi_local_model"], "")

    def test_commands_use_the_local_model_without_switching_conversation(self):
        self.state.services.bridge_applications.return_value = [{"name": "Spotify", "id": "spotify", "permission": "full_control"}]
        self.state.services.bridge_application_action.return_value = {"application": "Spotify"}
        self.state.save_settings({"model_tool_permissions": {"vi": {"application_control": True}}})
        chat, _ = self.ask("ouvre spotify", model="gemini")
        self.state.services.bridge_application_action.assert_not_called()
        self.use_local({"vi": {"application_control": True}})
        self.ask("ouvre spotify", model="gemini", chat=chat)
        self.state.services.bridge_application_action.assert_called_once_with("dummy", "spotify", "open")
        self.assertEqual(self.sent, [])
        saved = self.state.get_chat(chat)
        self.assertEqual((saved["model_id"], saved["messages"][-1]["model_id"]), ("gemini", "vi"))
        self.assertEqual(self.ask("Thanks", model="gemini", chat=chat)[1][0], 200)
        # Repeating the command still needs a confirmation.
        target = self.state.get_chat(chat)["messages"][3]["id"]
        status, body = self.ask("", model="gemini", chat=chat, operation="regenerate", message_id=target)[1]
        self.assertEqual((status, body["error"]["code"]), (409, "side_effect_confirmation"))
        user = self.state.get_chat(chat)["messages"][2]["id"]
        self.assertEqual(self.call(f"/api/chats/{chat}/messages/{user}/branch", {"model_id": "gemini"})[0], 409)

    def test_personal_question_is_answered_locally_and_never_sent_to_cloud(self):
        self.fill()
        self.enable()
        self.use_local()
        chat, _ = self.ask("Explain tides", model="gemini")
        stream = self.ask("Did LouLou go out today?", model="gemini", chat=chat)[1][1]
        self.assertEqual(self.sent[-1]["model"], "vi")
        self.assertIn("Park", self.system())
        self.assertIn('"model": "vi"', stream)
        saved = self.state.get_chat(chat)
        self.assertEqual((saved["model_id"], saved["messages"][-1]["model_id"]), ("gemini", "vi"))
        self.assertEqual(self.ask("Go on", model="gemini", chat=chat)[1][0], 200)
        sent = json.dumps(self.sent[-1])
        self.assertEqual(self.sent[-1]["model"], "gemini")
        for private in ("Park", "LouLou go out"):
            self.assertNotIn(private, sent)
        self.assertIn("Explain tides", sent)

    def test_later_local_replies_are_not_sent_to_cloud_either(self):
        self.fill()
        self.enable()
        chat, _ = self.ask("Résume ma partie")
        self.ask("Repeat what you told me", chat=chat)
        self.ask("Go on", model="gemini", chat=chat, confirm_model_switch=True)
        sent = json.dumps(self.sent[-1])
        for private in ("Résume", "Repeat what you told me", "Cold cargo"):
            self.assertNotIn(private, sent)
        self.ask("And now?", model="gemini", chat=chat)
        self.assertIn("Go on", json.dumps(self.sent[-1]))

    def test_widget_history_is_filtered_for_cloud(self):
        turns = [{"role": "user", "content": "Where was I?"}, {"role": "assistant", "content": "Private"}]
        body = {"turns": turns, "message": "Go on", "model_id": "gemini", "personal": True, "direct_bridge": True}
        self.assertEqual(self.call("/api/widget/stream", body)[0], 409)
        meta = [{"model": "gemini"}, {"model": "vi", "read": True}]
        self.assertEqual(self.call("/api/widget/stream", {**body, "history": meta})[0], 200)
        self.assertNotIn("Private", json.dumps(self.sent[-1]))
        self.assertNotIn("Where was I?", json.dumps(self.sent[-1]))

    def test_unverified_local_model_reads_nothing(self):
        self.fill()
        self.enable()
        self.use_local()
        with patch.object(app, "local_ollama", side_effect=app.AppError(502, "x", "x")):
            self.ask("Résume ma partie", model="gemini")
        self.assertEqual(self.sent[-1]["model"], "gemini")
        self.assertNotIn("Cold cargo", json.dumps(self.sent))

    def test_saved_widget_conversation_stays_personal(self):
        turns = [{"role": "user", "content": "Hi"}, {"role": "assistant", "content": "Private"}]
        read = {"action": "vi_core.read", "status": "Game Master"}
        saved = self.call("/api/widget/save", {"turns": turns, "model_id": "vi", "metadata": [{}, {"actions": [read]}]})[1]["chat"]
        self.assertFalse(saved["messages"][-1]["side_effects_possible"])
        self.assertEqual(self.ask("Go on", model="gemini", chat=saved["id"], confirm_model_switch=True)[1][0], 200)
        self.assertNotIn("Private", json.dumps(self.sent[-1]))

    def test_disabled_source_and_missing_data_are_stated(self):
        self.enable(["weather", "game"])
        self.ask("Where was I in my novel?")
        self.assertIn("Writer is turned off", self.system())
        self.ask("Résume ma partie")
        self.assertIn("No campaign", self.system())
        self.ask("What's the weather?")
        self.assertIn("No location", self.system())

    def test_failure_of_one_source_does_not_stop_the_answer(self):
        self.enable(["loulou", "game"], dashboard_preferences={"briefing_sources": ["loulou", "game"]})
        with patch.object(loulou, "read", side_effect=OSError("disk")):
            self.assertEqual(self.ask("my briefing")[1][0], 200)
        self.assertIn("LouLou: Unavailable", self.system())
        self.assertNotIn("disk", self.system())

    def test_weather_summary(self):
        self.enable(dashboard_preferences={"weather_location": {"name": "Home", "lat": 43.9, "lon": 4.8}})
        data = {"current": {"temperature_2m": 12.4, "weather_code": 61}, "daily": {"time": ["2026-12-22"], "temperature_2m_min": [5],
                "temperature_2m_max": [14], "precipitation_probability_max": [80]}}
        with patch.object(vi_context, "fetch_weather", return_value=data) as fetch:
            self.ask("Quel temps fait-il ?")
        fetch.assert_called_once_with(43.9, 4.8)
        for expected in ("Home", "12.4", "rain", "80"):
            self.assertIn(expected, self.system())

    def test_weather_reading_keeps_three_days_of_the_week(self):
        self.enable(dashboard_preferences={"weather_location": {"name": "Home", "lat": 43.9, "lon": 4.8}})
        days = [f"2027-03-{n}" for n in range(12, 19)]
        data = {"current": {"temperature_2m": 12.4, "weather_code": 0}, "daily": {"time": days, "temperature_2m_min": [5] * 7,
                "temperature_2m_max": [14] * 7, "precipitation_probability_max": [80] * 7, "weather_code": [0] * 7}}
        with patch.object(vi_context, "fetch_weather", return_value=data):
            self.ask("Quel temps fait-il ?")
        self.assertIn(days[2], self.system())
        self.assertNotIn(days[3], self.system())

    def test_weather_request_asks_for_hours_and_a_week(self):
        hours = [f"2026-12-{22 + n // 24}T{n % 24:02d}:00" for n in range(168)]
        answer = json.dumps({"current": {"time": hours[10], "temperature_2m": 12.4, "weather_code": 3},
                             "hourly": {"time": hours, "temperature_2m": [-12.4] * 168, "weather_code": [99] * 168,
                                        "precipitation_probability": [100] * 168},
                             "daily": {"time": hours[::24], "temperature_2m_max": [14.5] * 7, "temperature_2m_min": [-5.5] * 7,
                                       "precipitation_probability_max": [100] * 7, "weather_code": [99] * 7}}).encode()
        asked, sizes = [], []

        class Answer(io.BytesIO):
            def read(self, size=-1):
                sizes.append(size)
                return super().read(size)

        class Opener:
            def open(self, request, timeout):
                asked.append(request.full_url)
                return Answer(answer)

        with patch.object(vi_context, "build_opener", return_value=Opener()):
            data = vi_context.fetch_weather(43.9, 4.8)
        query = parse_qs(urlsplit(asked[0]).query)
        self.assertEqual(query["hourly"], ["temperature_2m,weather_code,precipitation_probability"])
        self.assertIn("weather_code", query["daily"][0].split(","))
        self.assertEqual(query["forecast_days"], ["7"])
        self.assertEqual(len(data["hourly"]["time"]), 168)
        # A whole week still fits under the reading limit.
        self.assertEqual(sizes, [65537])
        self.assertLess(len(answer), 65536)

    def test_preview_shows_what_vi_can_read(self):
        self.fill()
        self.assertEqual(self.call("/api/core/preview?source=game")[0], 409)
        self.enable(["game"])
        status, body = self.call("/api/core/preview?source=game")
        self.assertEqual(status, 200)
        self.assertIn("Cold cargo", body["text"])
        self.assertEqual(self.call("/api/core/preview?source=writer")[0], 409)

    # Language
    def test_vi_always_answers_in_english(self):
        for text in ("Bonjour, explique la photosynthèse", "Explain photosynthesis"):
            self.ask(text)
            self.assertIn("Always reply in English", self.system())
            self.assertEqual(self.sent[-1]["messages"][-1]["content"], text + vi_context.REPLY_REMINDER)
        self.assertNotIn("Reply in English", json.dumps(self.state.get_chat(self.state.list_chats()[0]["id"])["messages"]))
        self.call("/api/widget/stream", {"turns": [], "model_id": "vi", "message": "Bonjour"})
        self.assertIn("Always reply in English", self.system())
        chat = self.state.create_chat("vi")["id"]
        page = [{"id": 1, "url": "https://example.com", "title": "T", "snippet": "S"}]
        with patch.object(app, "vi_web_search", return_value=page), patch.object(app, "enrich_sources", side_effect=lambda q, s: s):
            self.call("/api/chat/web-stream", {"chat_id": chat, "model_id": "vi", "message": "actualités du jour"})
        self.assertIn("Always reply in English", self.system())
        self.assertNotIn("language of the question", self.system())


class CultureDetails(RouteCase):
    def test_a_favorite_work_is_said_to_be_one(self):
        self.serve(Keys())
        for title, favorite in (("Liked made up", True), ("Other made up", False)):
            culture.change(self.state, {"op": "add", "work": {"kind": "film", "title": title, "favorite": favorite}})
        lines = vi_context.READERS["culture"](self.state, "", vi_context.ROOM, "").splitlines()
        self.assertEqual(lines, ["Liked made up (film): to discover, favorite", "Other made up (film): to discover"])
