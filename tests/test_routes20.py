"""HTTP coverage for routes that previously had no test. Isolated data, dummy secrets."""
import io
import json
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from backend import app


class Keys:
    mode = "test"

    def __init__(self):
        self.saved = {"open-webui": "dummy", "vi-bridge": "dummy"}

    def get(self, name):
        return self.saved.get(name)

    def put(self, name, secret):
        self.saved[name] = secret
        return True

    def available(self):
        return True


class RouteCase(unittest.TestCase):
    def serve(self, credentials=None):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name, credentials)
        self.state.services = Mock()
        server = app.StudioServer(("127.0.0.1", 0), app.Handler)
        server.state = self.state
        self.url = "http://127.0.0.1:" + str(server.server_port)
        self.cookie = server.browser_session.cookie().split(";")[0]
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever, args=(.01,), daemon=True).start()

    def call(self, path, body=None, raw=None, cookie=True, kind="application/json"):
        headers = {"Origin": self.url, "Content-Type": kind}
        if cookie:
            headers["Cookie"] = self.cookie
        data = raw if raw is not None else None if body is None else json.dumps(body).encode()
        try:
            with urlopen(Request(self.url + path, data, headers), timeout=5) as r:
                status, content = r.status, r.read()
        except HTTPError as error:
            with error:
                status, content = error.code, error.read()
        try:
            return status, json.loads(content)
        except ValueError:
            return status, content.decode()


class Commands(unittest.TestCase):
    def test_file_requests_are_not_applications(self):
        for text in ("ouvre le fichier notes.md", "Vi, ouvre notes.md", "open file notes.md", "open report.PDF",
                     "ouvre mon dossier Images", "peux-tu ouvrir le fichier notes.md", "can you open my file please", "open my last document", "close notes.txt"):
            with self.subTest(text):
                self.assertIsNone(app.bridge_intent(text))
                self.assertEqual(app.command_preview(text), {"kind": "file_unavailable"})

    def test_applications_with_similar_names_still_open(self):
        for text, target in (("open file manager", "file manager"), ("open Document Viewer", "document viewer"),
                             ("ouvre l'application fichiers", "fichiers"), ("open org.kde.dolphin", "org.kde.dolphin")):
            with self.subTest(text):
                self.assertEqual(app.bridge_intent(text), ("open", target))


class Routes(RouteCase):
    def setUp(self):
        self.serve(Keys())
        self.state.fetch_models = lambda: [{"id": "vi", "name": "vi"}]

    def test_session_is_required(self):
        for path in ("/api/terminal", "/api/widget/stream", "/api/vault/lock", "/api/workspace/release"):
            with self.subTest(path):
                self.assertEqual(self.call(path, {}, cookie=False)[0], 401)

    def test_widget_stream_does_not_store_the_conversation(self):
        self.state.available_tools = lambda: {}
        chunk = {"choices": [{"delta": {"content": "Hello"}, "finish_reason": "stop"}]}
        self.state.http_open = lambda request, timeout: io.BytesIO(("data: " + json.dumps(chunk) + "\n\ndata: [DONE]\n\n").encode())
        status, text = self.call("/api/widget/stream", {"turns": [], "model_id": "vi", "message": "Hi", "direct_bridge": True})
        self.assertEqual(status, 200)
        self.assertIn("Hello", text)
        self.assertEqual(self.state.list_chats(), [])

    def test_widget_conversation_can_be_saved(self):
        turns = [{"role": "user", "content": "Hi"}, {"role": "assistant", "content": "Hello"}]
        status, body = self.call("/api/widget/save", {"turns": turns, "model_id": "vi"})
        self.assertEqual(status, 201)
        self.assertEqual([m["content"] for m in body["chat"]["messages"]], ["Hi", "Hello"])
        self.assertEqual(self.call("/api/widget/save", {"turns": turns[:1], "model_id": "vi"})[0], 400)

    def test_web_stream_without_sources_reports_an_error(self):
        chat = self.state.create_chat("vi")["id"]
        failure = app.AppError(502, "no_sources", "No sources.")
        with patch.object(app, "vi_web_search", side_effect=failure) as search:
            status, body = self.call("/api/chat/web-stream", {"chat_id": chat, "model_id": "vi", "message": "local bakery opening hours"})
        self.assertEqual((status, body["error"]["code"]), (502, "no_sources"))
        search.assert_called_once()

    def test_application_control_needs_model_permission(self):
        action = {"model_id": "vi", "app_id": "org.test.music", "action": "open"}
        self.assertEqual(self.call("/api/tools/application", action)[0], 403)
        self.state.services.bridge_application_action.assert_not_called()
        self.state.save_settings({"model_tool_permissions": {"vi": {"application_control": True, "system_monitor": False}}})
        self.state.services.bridge_application_action.return_value = {"success": True}
        self.assertEqual(self.call("/api/tools/application", action), (200, {"success": True}))
        self.state.services.bridge_application_action.assert_called_once_with("dummy", "org.test.music", "open")

    def test_voice_routes(self):
        self.state.services.kokoro_voices.return_value = {"voices": ["af_heart"]}
        self.assertEqual(self.call("/api/voice/voices"), (200, {"voices": ["af_heart"]}))
        self.state.services.transcribe.return_value = {"text": "go to writer"}
        status, body = self.call("/api/voice/transcribe", raw=b"audio", kind="multipart/form-data; boundary=x")
        self.assertEqual((status, body), (200, {"text": "go to writer"}))
        self.assertEqual(self.state.services.transcribe.call_args.args[:2], ("dummy", b"audio"))

    def test_credentials_are_saved_but_never_returned(self):
        for name, key in (("openwebui", "open-webui"), ("bridge", "vi-bridge"), ("serper", "serper")):
            with self.subTest(name):
                self.assertEqual(self.call("/api/credentials/" + name, {"secret": "test-value-123"}), (200, {"saved": True}))
                self.assertEqual(self.state.credentials.saved[key], "test-value-123")
        self.assertEqual(self.call("/api/credentials/bridge", {"secret": " "})[0], 400)
        self.assertEqual(self.call("/api/credentials/anthropic", {"secret": "test-value-123"})[0], 400)
        self.assertEqual(self.call("/api/credentials/anthropic", {"secret": "sk-ant-test-value-123"}), (200, {"saved": True}))
        self.assertEqual(self.state.credentials.saved["anthropic"], "sk-ant-test-value-123")
        self.assertNotIn("test-value-123", json.dumps(self.call("/api/settings")[1]))

    def test_game_master_scene_is_streamed_then_checked(self):
        def rows():
            return [json.loads(line[6:]) for line in self.call("/api/game-master/stream", {"op": "turn"})[1].split("\n\n") if line]
        def scene(data, state, on_text):
            on_text("Rain")
            return {"narration": "Rain falls."}
        with patch.object(app, "game_master_call", side_effect=scene):
            self.assertEqual(rows(), [{"type": "draft", "text": "Rain"}, {"type": "result", "result": {"narration": "Rain falls."}}])
        with patch.object(app, "game_master_call", side_effect=app.AppError(502, "gm_cloud", "Down.")):
            self.assertEqual((rows()[0]["status"], rows()[0]["error"]["code"]), (502, "gm_cloud"))
        with patch.object(app, "game_master_call", side_effect=KeyError("x")):
            self.assertEqual(rows()[0]["error"]["code"], "gm_turn")

    def test_projects_and_search(self):
        status, body = self.call("/api/projects", {"name": "Lighthouse"})
        self.assertEqual((status, body["project"]["name"]), (201, "Lighthouse"))
        self.assertIn("Lighthouse", [r["title"] for r in self.call("/api/global-search?q=light")[1]["results"]])

    def test_release_unloads_only_running_models(self):
        def ollama(path, body=None, **kwargs):
            return {"models": [{"name": "vi"}]} if path == "/api/ps" else {}
        with patch.object(app, "local_ollama", side_effect=ollama) as local:
            self.assertEqual(self.call("/api/workspace/release", {}), (200, {"released": ["vi"]}))
        self.assertEqual(local.call_args.args, ("/api/generate", {"model": "vi", "keep_alive": 0, "stream": False}))

    def test_terminal_refuses_unknown_sessions_without_starting_a_shell(self):
        with patch.dict(app._terminal, {}, clear=True), patch.object(app.subprocess, "Popen") as popen:
            for op in ("input", "poll", "close", "other"):
                with self.subTest(op):
                    self.assertEqual(self.call("/api/terminal", {"op": op, "id": "missing", "text": "x"})[0], 400)
        popen.assert_not_called()


class Vault(RouteCase):
    def test_lock_blocks_every_action_until_unlock(self):
        self.serve()
        password = "route-test-master-password"
        self.assertEqual(self.call("/api/vault/create", {"password": "short"})[0], 400)
        self.assertEqual(self.call("/api/vault/create", {"password": password})[0], 200)
        self.assertEqual(self.call("/api/vault/lock", {})[0], 200)
        for path in ("/api/terminal", "/api/widget/stream", "/api/tools/application", "/api/commands/preview", "/api/projects"):
            with self.subTest(path):
                self.assertEqual(self.call(path, {"op": "start"})[0], 428)
        self.assertNotEqual(self.call("/api/vault/unlock", {"password": "wrong-master-password"})[0], 200)
        self.assertEqual(self.call("/api/settings")[0], 428)
        self.assertEqual(self.call("/api/vault/unlock", {"password": password})[0], 200)
        self.assertEqual(self.call("/api/settings")[0], 200)


if __name__ == "__main__":
    unittest.main()
