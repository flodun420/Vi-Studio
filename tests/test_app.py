import io
import json
import tempfile
import unittest
import types
import sqlite3
from urllib.error import HTTPError
from unittest.mock import patch

from backend.app import AppError, CredentialStore, EncryptedCredentialVault, Handler, ModelSwitchRequired, StudioState, build_chat_payload, execute_desktop_tool, normalize_models
from backend.integrations import LocalServices, ServiceFailure


class FakeCredentials:
    def __init__(self):
        self.values = {}

    def available(self):
        return True

    def get(self, service):
        return self.values.get(service)

    def put(self, service, secret):
        self.values[service] = secret
        return True

    def clear(self, service):
        self.values.pop(service, None)
        return True


class FakeHeaders(dict):
    def get(self, key, default=None):
        return super().get(key, default)


class FakeResponse:
    status = 200

    def __init__(self, value):
        self.value = json.dumps(value).encode()
        self.headers = FakeHeaders({"Content-Type": "application/json"})

    def read(self, size=-1):
        return self.value if size < 0 else self.value[:size]

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


class FakeOpener:
    def __init__(self, responses):
        self.responses = list(responses)
        self.requests = []

    def open(self, request, timeout=10):
        self.requests.append(request)
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            if hasattr(item, "close"):
                item.close()
            raise item
        if hasattr(item, "__enter__"):
            return item
        return FakeResponse(item)


class ModelNormalizationTests(unittest.TestCase):
    def test_keeps_accessible_model_ids_and_friendly_names(self):
        models = normalize_models({"data": [
            {"id": "vi:latest", "name": "Vi"},
            {"id": "vi-clone-77ab", "name": "Vi (Clone)"},
            {"id": "council-2026", "info": {"name": "Council"}},
            {"model": {"id": "swgm-r4"}, "title": "SWGM"},
        ]})
        self.assertEqual({m["id"] for m in models}, {"vi:latest", "vi-clone-77ab", "council-2026", "swgm-r4"})
        self.assertEqual({m["name"] for m in models}, {"Vi", "Vi (Clone)", "Council", "SWGM"})

    def test_accepts_versioned_response_shapes_and_deduplicates_exact_ids(self):
        models = normalize_models({"models": [{"model_id": "council"}, {"id": "council", "name": "Council"}, "swgm"]})
        self.assertEqual(models, [{"id": "council", "name": "Council"}, {"id": "swgm", "name": "swgm"}])

    def test_combines_accessible_models_from_both_routes(self):
        opener = FakeOpener([{"data": [{"id": "vi:latest", "name": "Vi"}]}, {"models": [{"id": "council-2026", "name": "Council"}, {"id": "swgm-r4", "name": "SWGM"}]}])
        with tempfile.TemporaryDirectory() as temp:
            creds = FakeCredentials(); creds.put("open-webui", "test-secret")
            state = StudioState(temp, creds, opener)
            self.assertEqual({model["id"] for model in state.fetch_models()}, {"vi:latest", "council-2026", "swgm-r4"})
        self.assertTrue(opener.requests[0].full_url.endswith("/api/models"))
        self.assertTrue(opener.requests[1].full_url.endswith("/api/v1/models"))
        self.assertEqual(opener.requests[0].get_header("Authorization"), "Bearer test-secret")

    def test_uses_versioned_route_when_unversioned_route_is_missing(self):
        opener = FakeOpener([HTTPError("http://localhost/api/models", 404, "missing", {}, io.BytesIO()), {"data": [{"id": "swgm"}]}])
        with tempfile.TemporaryDirectory() as temp:
            creds = FakeCredentials(); creds.put("open-webui", "test-secret")
            state = StudioState(temp, creds, opener)
            self.assertEqual(state.fetch_models(), [{"id": "swgm", "name": "swgm"}])
        self.assertEqual(len(opener.requests), 2)

    def test_legacy_monitor_tool_is_only_enabled_by_model_permission(self):
        messages = [{"role": "user", "content": "check CPU"}]
        disabled = build_chat_payload("cloud-new-model", messages, {})
        self.assertNotIn("tool_ids", disabled)
        enabled = build_chat_payload("vi:latest", messages, {"system_monitor": True})
        self.assertNotIn("tool_ids", enabled)
        self.assertEqual([tool["function"]["name"] for tool in enabled["tools"]], ["vi_get_system_report"])
        controlled = build_chat_payload("local-model", messages, {"application_control": True}, [{"id": "com.spotify.Client", "permission": "full_control"}])
        self.assertEqual({tool["function"]["name"] for tool in controlled["tools"]}, {"vi_open_application", "vi_close_application"})
        self.assertEqual(controlled["tools"][0]["function"]["parameters"]["properties"]["app_id"]["enum"], ["com.spotify.Client"])
        open_only = build_chat_payload("local-model", messages, {"application_control": True}, [{"id": "systemsettings", "permission": "open_only"}])
        self.assertEqual([tool["function"]["name"] for tool in open_only["tools"]], ["vi_open_application"])
        combined = build_chat_payload("local-model", messages, {"system_monitor": True, "application_control": True}, [{"id": "com.spotify.Client", "permission": "full_control"}])
        self.assertNotIn("tool_ids", combined)
        self.assertNotIn("params", combined)
        self.assertEqual({tool["function"]["name"] for tool in combined["tools"]}, {"vi_get_system_report", "vi_open_application", "vi_close_application"})
        cloud_default = build_chat_payload("new-cloud-model", messages, {"application_control": False})
        self.assertNotIn("tools", cloud_default)

    def test_legacy_server_side_tool_protocol_is_restored_without_mixing_protocols(self):
        apps = [{"id": "com.spotify.Client", "permission": "full_control"}]
        legacy = build_chat_payload("vi:latest", [{"role": "user", "content": "Open Spotify"}],
                                    {"system_monitor": True, "application_control": True}, apps,
                                    legacy_monitor_available=True)
        self.assertEqual(legacy["tool_ids"], ["vi_system_monitor"])
        self.assertEqual(legacy["params"], {"function_calling": "legacy"})
        self.assertNotIn("tools", legacy)
        self.assertNotIn("tool_choice", legacy)
        monitor_only = build_chat_payload("model", [{"role": "user", "content": "CPU"}],
                                          {"system_monitor": True}, apps, legacy_monitor_available=True)
        self.assertNotIn("tool_ids", monitor_only)
        self.assertEqual([tool["function"]["name"] for tool in monitor_only["tools"]], ["vi_get_system_report"])
        app_only = build_chat_payload("model", [{"role": "user", "content": "Open Spotify"}],
                                      {"application_control": True}, apps, legacy_monitor_available=True)
        self.assertNotIn("tool_ids", app_only)
        self.assertEqual({tool["function"]["name"] for tool in app_only["tools"]},
                         {"vi_open_application", "vi_close_application"})

    def test_legacy_protocol_payload_keeps_exact_model_auth_and_endpoint(self):
        opener = FakeOpener([{"applications": [{"id": "spotify", "permission": "full_control"}],
                              "openwebui_tools": [{"id": "vi_system_monitor"}]}])
        permission = {"system_monitor": True, "application_control": True}
        payload = build_chat_payload("exact:model-id", [{"role": "user", "content": "Open Spotify"}],
                                     permission, [{"id": "spotify", "permission": "full_control"}], True)
        request = __import__("urllib.request", fromlist=["Request"]).Request(
            "http://127.0.0.1:3000/api/chat/completions", data=json.dumps(payload).encode(),
            headers={"Authorization": "Bearer dummy-key", "Content-Type": "application/json", "Accept": "text/event-stream"},
            method="POST")
        self.assertEqual(request.full_url, "http://127.0.0.1:3000/api/chat/completions")
        self.assertEqual(request.get_header("Authorization"), "Bearer dummy-key")
        sent = json.loads(request.data)
        self.assertEqual(sent["model"], "exact:model-id")
        self.assertEqual(sent["tool_ids"], ["vi_system_monitor"])
        self.assertEqual(sent["params"]["function_calling"], "legacy")
        self.assertNotIn("tools", sent)

    def test_auth_failure_does_not_retry_or_expose_response(self):
        opener = FakeOpener([HTTPError("http://localhost/api/models", 403, "denied", {}, io.BytesIO(b"secret-bearing body"))])
        with tempfile.TemporaryDirectory() as temp:
            creds = FakeCredentials(); creds.put("open-webui", "never-log-me")
            state = StudioState(temp, creds, opener)
            with self.assertRaises(AppError) as caught:
                state.fetch_models()
        self.assertEqual(caught.exception.code, "openwebui_auth")
        self.assertNotIn("never-log-me", caught.exception.message)
        self.assertEqual(len(opener.requests), 1)


class CredentialStoreTests(unittest.TestCase):
    def test_detects_wallet_disabled_without_attempting_to_modify_it(self):
        with tempfile.TemporaryDirectory() as temp:
            config = __import__("pathlib").Path(temp) / "kwalletrc"
            config.write_text("[Wallet]\nEnabled=false\nUse One Wallet=true\nDefault Wallet=kdewallet\n[org.freedesktop.secrets]\napiEnabled=true\n")
            store = CredentialStore(executable="", kwallet_executable="kwallet-query", wallet_config=config, mode="system_keyring")
            self.assertFalse(store.kwallet_enabled)
            self.assertTrue(store.secret_service_configured)
            with patch("backend.app.subprocess.run") as run:
                self.assertFalse(store.put("open-webui", "test-only"))
                run.assert_not_called()
        self.assertIn("disabled", store.failure_message())

    def test_detects_kde_wallet_name_from_wallet_configuration(self):
        with tempfile.TemporaryDirectory() as temp:
            config = __import__("pathlib").Path(temp) / "kwalletrc"
            config.write_text("[Wallet]\nUse One Wallet=false\nLocal Wallet=personal-vault\nDefault Wallet=network-vault\n")
            store = CredentialStore(executable=None, kwallet_executable="kwallet-query", wallet_config=config)
        self.assertEqual(store.wallet_name, "personal-vault")

    def test_falls_back_to_kde_wallet_when_secret_service_is_unavailable(self):
        with tempfile.TemporaryDirectory() as temp:
            config = __import__("pathlib").Path(temp) / "kwalletrc"
            config.write_text("[Wallet]\nEnabled=true\nUse One Wallet=true\nDefault Wallet=kdewallet\n")
            store = CredentialStore(executable="secret-tool", kwallet_executable="kwallet-query", wallet_config=config, mode="system_keyring")
        failed = __import__("subprocess").CompletedProcess([], 1, "", "service unavailable")
        saved = __import__("subprocess").CompletedProcess([], 0, "", "")
        with patch("backend.app.subprocess.run", side_effect=[failed, saved]) as run:
            self.assertTrue(store.put("open-webui", "test-key-value"))
        secret_call, wallet_call = run.call_args_list
        self.assertIn("test-key-value", secret_call.kwargs["input"])
        self.assertNotIn("test-key-value", " ".join(wallet_call.args[0]))
        self.assertEqual(wallet_call.kwargs["input"], "test-key-value\n")
        self.assertIn("Passwords", wallet_call.args[0])
        self.assertIn("org.vi.studio:open-webui", wallet_call.args[0])

    def test_reads_saved_key_from_kde_wallet_fallback(self):
        with tempfile.TemporaryDirectory() as temp:
            config = __import__("pathlib").Path(temp) / "kwalletrc"
            config.write_text("[Wallet]\nEnabled=true\nUse One Wallet=true\nDefault Wallet=kdewallet\n")
            store = CredentialStore(executable="secret-tool", kwallet_executable="kwallet-query", wallet_config=config, mode="system_keyring")
        failed = __import__("subprocess").CompletedProcess([], 1, "", "service unavailable")
        found = __import__("subprocess").CompletedProcess([], 0, "retrieved-test-value\n", "")
        with patch("backend.app.subprocess.run", side_effect=[failed, found]):
            self.assertEqual(store.get("vi-bridge"), "retrieved-test-value")

    def test_reports_wallet_failure_without_returning_command_output(self):
        with tempfile.TemporaryDirectory() as temp:
            config = __import__("pathlib").Path(temp) / "kwalletrc"
            config.write_text("[Wallet]\nEnabled=true\nUse One Wallet=true\nDefault Wallet=kdewallet\n")
            store = CredentialStore(executable=None, kwallet_executable="kwallet-query", wallet_config=config, mode="system_keyring")
        failure = __import__("subprocess").CompletedProcess([], 3, "", "private diagnostic")
        with patch("backend.app.subprocess.run", return_value=failure):
            self.assertFalse(store.put("open-webui", "test-key-value"))
        self.assertIn("Passwords folder", store.failure_message())
        self.assertNotIn("private diagnostic", store.failure_message())

    def test_real_encrypted_vault_dummy_credential_create_read_delete_roundtrip(self):
        with tempfile.TemporaryDirectory() as temp:
            path = __import__("pathlib").Path(temp) / "credentials.vault"
            vault = EncryptedCredentialVault(path)
            master = "temporary-test-master-password"
            dummy = "vi-studio-dummy-credential-73c2"
            vault.create(master)
            vault.put("open-webui", dummy)
            encrypted = path.read_bytes()
            self.assertNotIn(dummy.encode(), encrypted)
            self.assertNotIn(master.encode(), encrypted)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            vault.lock()
            self.assertIsNone(vault.get("open-webui"))
            with self.assertRaises(AppError):
                vault.unlock("incorrect-temporary-master")
            vault.unlock(master)
            self.assertEqual(vault.get("open-webui"), dummy)
            vault.clear("open-webui")
            vault.lock()
            vault.unlock(master)
            self.assertIsNone(vault.get("open-webui"))
            self.assertNotIn(dummy.encode(), path.read_bytes())

    def test_selected_vault_never_invokes_system_keyring(self):
        with tempfile.TemporaryDirectory() as temp:
            root = __import__("pathlib").Path(temp)
            path = root / "credentials.vault"
            store = CredentialStore(executable="secret-tool", kwallet_executable="kwallet-query", vault_path=path)
            dummy = "roundtrip-dummy-secret-45ac"
            with patch("backend.app.subprocess.run") as run:
                self.assertFalse(store.put("vi-bridge", dummy))
                self.assertIsNone(store.get("vi-bridge"))
                self.assertFalse(store.clear("vi-bridge"))
                run.assert_not_called()
            store.create_vault("roundtrip-test-master-password")
            with patch("backend.app.subprocess.run") as run:
                self.assertTrue(store.put("vi-bridge", dummy))
                self.assertEqual(store.get("vi-bridge"), dummy)
                self.assertTrue(store.clear("vi-bridge"))
                self.assertIsNone(store.get("vi-bridge"))
                run.assert_not_called()
            self.assertNotIn(dummy.encode(), path.read_bytes())

    def test_system_keyring_mode_never_uses_local_vault(self):
        with tempfile.TemporaryDirectory() as temp:
            path = __import__("pathlib").Path(temp) / "credentials.vault"
            store = CredentialStore(executable="secret-tool", kwallet_executable="", vault_path=path, mode="system_keyring")
            with patch("backend.app.subprocess.run", return_value=__import__("subprocess").CompletedProcess([], 0, "", "")) as run:
                self.assertTrue(store.put("open-webui", "dummy-key-only"))
                self.assertFalse(path.exists())
                self.assertEqual(run.call_count, 1)


class IntegrationTests(unittest.TestCase):
    def test_conversation_stream_keeps_vi_clone_model_even_if_desktop_selector_is_council(self):
        class StreamResponse(FakeResponse):
            def __init__(self):
                self.status = 200
                self.headers = FakeHeaders({"Content-Type": "text/event-stream"})
                self.lines = [b'data: {"choices":[{"delta":{"content":"Ready."}}]}\n', b'data: [DONE]\n']
            def __iter__(self): return iter(self.lines)

        opener = FakeOpener([
            {"data": []},
            {"meta": {"toolIds": []}},
            StreamResponse(),
        ])
        credentials = FakeCredentials(); credentials.put("open-webui", "dummy-openwebui-key")
        with tempfile.TemporaryDirectory() as temp:
            state = StudioState(temp, credentials, opener)
            state.is_local_model = lambda name: True
            state.save_settings({
                "selected_model": "vi-clone:latest",
                "desktop_action_model": "council:latest",
                "model_tool_permissions": {"vi-clone:latest": {"system_monitor": True, "application_control": True}},
            })
            chat = state.create_chat("vi-clone:latest")
            handler = object.__new__(Handler)
            handler.server = types.SimpleNamespace(state=state)
            handler._sse = types.MethodType(lambda self, event: None, handler)
            handler.send_response = types.MethodType(lambda self, code: None, handler)
            handler.send_header = types.MethodType(lambda self, key, value: None, handler)
            handler.end_headers = types.MethodType(lambda self: None, handler)
            handler.json_response = types.MethodType(lambda self, code, payload: None, handler)
            handler.stream_chat({"chat_id": chat["id"], "model_id": "vi-clone:latest", "message": "Check my GPU usage"})
            payload = json.loads(opener.requests[-1].data)
            self.assertEqual(payload["model"], "vi-clone:latest")
            self.assertNotEqual(payload["model"], state.settings()["desktop_action_model"])
            self.assertIn("vi_get_system_report", [tool["function"]["name"] for tool in payload["tools"]])

    def test_chat_stream_restores_legacy_execution_and_does_not_run_tools_twice(self):
        class StreamResponse(FakeResponse):
            def __init__(self):
                self.status = 200
                self.headers = FakeHeaders({"Content-Type": "text/event-stream"})
                self.lines = [
                    b'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"open_application","arguments":"{\\"app_id\\":\\"spotify\\"}"}}]}}]}\n',
                    b'data: {"choices":[{"delta":{"content":"Vi Bridge accepted the Spotify request."}}]}\n',
                    b'data: [DONE]\n',
                ]
            def __iter__(self): return iter(self.lines)

        opener = FakeOpener([
            {"data": [{"id": "vi_system_monitor", "name": "Vi System Monitor"}]},
            {"applications": [{"id": "spotify", "name": "Spotify", "permission": "full_control"}]},
            {"meta": {"toolIds": ["vi_system_monitor"]}},
            StreamResponse(),
        ])
        credentials = FakeCredentials(); credentials.put("open-webui", "dummy-openwebui-key"); credentials.put("vi-bridge", "dummy-bridge-key")
        with tempfile.TemporaryDirectory() as temp:
            state = StudioState(temp, credentials, opener)
            state.is_local_model = lambda name: True
            state.save_settings({"model_tool_permissions": {"vi:latest": {"system_monitor": True, "application_control": True}}})
            chat = state.create_chat("vi:latest")
            handler = object.__new__(Handler)
            handler.server = types.SimpleNamespace(state=state)
            events, statuses = [], []
            handler._sse = types.MethodType(lambda self, event: events.append(event), handler)
            handler.send_response = types.MethodType(lambda self, code: statuses.append(code), handler)
            handler.send_header = types.MethodType(lambda self, key, value: None, handler)
            handler.end_headers = types.MethodType(lambda self: None, handler)
            handler.json_response = types.MethodType(lambda self, code, payload: statuses.append((code, payload)), handler)
            handler.stream_chat({"chat_id": chat["id"], "model_id": "vi:latest", "message": "Open Spotify"})
            chat_request = opener.requests[-1]
            payload = json.loads(chat_request.data)
            self.assertEqual(chat_request.full_url, "http://127.0.0.1:3000/api/chat/completions")
            self.assertEqual(chat_request.get_header("Authorization"), "Bearer dummy-openwebui-key")
            self.assertEqual(payload["model"], "vi:latest")
            self.assertEqual(payload["tool_ids"], ["vi_system_monitor"])
            self.assertEqual(payload["params"], {"function_calling": "legacy"})
            self.assertNotIn("tools", payload)
            self.assertTrue(any("/api/v1/models/model?id=vi%3Alatest" in request.full_url for request in opener.requests))
            self.assertFalse(any(request.full_url.endswith("/applications/open") for request in opener.requests))
            self.assertEqual(state.get_chat(chat["id"])["messages"][-1]["content"], "Vi Bridge accepted the Spotify request.")
            self.assertEqual(events[-1]["type"], "done")

    def test_connection_diagnostics_include_services_and_whisper_method_probe(self):
        whisper_405 = HTTPError("http://openwebui/api/v1/audio/transcriptions", 405, "method not allowed", {}, io.BytesIO())
        opener = FakeOpener([{"status": "ok"}, {"status": "ok"}, {"voices": []}, {"models": []}, whisper_405])
        services = LocalServices(opener, "http://127.0.0.1:8765", "http://127.0.0.1:3000", "http://127.0.0.1:8880")
        result = services.test_connections("dummy-bridge-key", "dummy-openwebui-key")
        self.assertEqual(result["whisper"]["status"], "online")
        self.assertEqual(opener.requests[-1].get_header("Authorization"), "Bearer dummy-openwebui-key")
        self.assertEqual(opener.requests[-1].get_method(), "GET")

    def test_application_execution_is_limited_to_bridge_catalog_and_never_uses_shell(self):
        opener = FakeOpener([{"applications": [{"id": "com.spotify.Client", "name": "Spotify", "permission": "full_control"}]}, {"success": True, "application": "Spotify"}])
        services = LocalServices(opener, "http://127.0.0.1:8765", "http://127.0.0.1:3000", "http://127.0.0.1:8880")
        result = services.bridge_application_action("dummy-bridge-key", "com.spotify.Client", "open")
        self.assertEqual(result, {"success": True, "application": "Spotify", "action": "open"})
        self.assertTrue(opener.requests[0].full_url.endswith("/applications"))
        self.assertTrue(opener.requests[1].full_url.endswith("/applications/open"))
        self.assertNotIn("shell", opener.requests[1].full_url)
        self.assertEqual(json.loads(opener.requests[1].data), {"app_id": "com.spotify.Client"})

    def test_model_tool_dispatch_requires_permission_and_returns_bridge_ack_only(self):
        opener = FakeOpener([{"applications": [{"id": "com.spotify.Client", "name": "Spotify", "permission": "full_control"}]}, {"success": True, "application": "Spotify"}])
        services = LocalServices(opener, "http://127.0.0.1:8765", "http://127.0.0.1:3000", "http://127.0.0.1:8880")
        denied = execute_desktop_tool("vi_open_application", '{"app_id":"com.spotify.Client"}', {}, services, "dummy")
        self.assertEqual(denied["status"], "failed")
        self.assertEqual(len(opener.requests), 0)
        accepted = execute_desktop_tool("vi_open_application", '{"app_id":"com.spotify.Client"}', {"application_control": True}, services, "dummy")
        self.assertEqual(accepted["status"], "accepted")
        self.assertIn("accepted the open request", accepted["message"])
        self.assertNotIn("application opened", accepted["message"].lower())

    def test_read_only_monitor_tool_does_not_require_application_control(self):
        opener = FakeOpener([{"system": {"cpu_usage_percent": 12}, "gpu": {"gpu_usage_percent": 3}, "temperatures": {"temperatures_c": {}}}])
        services = LocalServices(opener, "http://127.0.0.1:8765", "http://127.0.0.1:3000", "http://127.0.0.1:8880")
        result = execute_desktop_tool("vi_get_system_report", "{}", {"system_monitor": True, "application_control": False}, services, "dummy-bridge-key")
        self.assertEqual(result["status"], "completed")
        self.assertIn("cpu_usage_percent", result["message"])
        self.assertTrue(opener.requests[0].full_url.endswith("/report"))
        self.assertEqual(opener.requests[0].get_header("X-api-key"), "dummy-bridge-key")

    def test_close_rejected_for_open_only_application_before_action_request(self):
        opener = FakeOpener([{"applications": [{"id": "systemsettings", "name": "Settings", "permission": "open_only"}]}])
        services = LocalServices(opener, "http://127.0.0.1:8765", "http://127.0.0.1:3000", "http://127.0.0.1:8880")
        with self.assertRaises(ServiceFailure):
            services.bridge_application_action("dummy-bridge-key", "systemsettings", "close")
        self.assertEqual(len(opener.requests), 1)

    def test_whisper_forwarding_uses_bearer_auth_and_preserves_multipart(self):
        opener = FakeOpener([{"text": "dummy transcription"}])
        services = LocalServices(opener, "http://127.0.0.1:8765", "http://127.0.0.1:3000", "http://127.0.0.1:8880")
        result = services.transcribe("dummy-openwebui-key", b"multipart-dummy-audio", "multipart/form-data; boundary=dummy")
        self.assertEqual(result["text"], "dummy transcription")
        request = opener.requests[0]
        self.assertEqual(request.get_header("Authorization"), "Bearer dummy-openwebui-key")
        self.assertEqual(request.get_header("Content-type"), "multipart/form-data; boundary=dummy")
        self.assertEqual(request.data, b"multipart-dummy-audio")
        self.assertIsNone(request.get_header("X-api-key"))

    def test_bridge_report_failure_falls_back_to_real_fixed_read_only_routes(self):
        report_error = HTTPError("http://bridge/report", 500, "unavailable", {}, io.BytesIO())
        opener = FakeOpener([report_error, {"cpu_usage_percent": 20}, {"gpu_usage_percent": 4}, {"temperatures_c": {"CPU": 50}}])
        services = LocalServices(opener, "http://127.0.0.1:8765", "http://127.0.0.1:3000", "http://127.0.0.1:8880")
        report, statuses = services.bridge_snapshot("dummy")
        self.assertEqual(statuses, {"system": "online", "gpu": "online", "temperatures": "online"})
        self.assertEqual(report["system"]["cpu_usage_percent"], 20)
        self.assertEqual([r.full_url.rsplit("/", 1)[-1] for r in opener.requests], ["report", "system", "gpu", "temperatures"])

    def test_voice_speech_proxy_uses_local_kokoro_and_no_cloud_endpoint(self):
        opener = FakeOpener([{"voices": ["af_heart"]}])
        services = LocalServices(opener, "http://127.0.0.1:8765", "http://127.0.0.1:3000", "http://127.0.0.1:8880")
        self.assertEqual(services.kokoro_voices()["voices"], ["af_heart"])
        self.assertEqual(opener.requests[0].full_url, "http://127.0.0.1:8880/v1/audio/voices")


class PersistenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.state = StudioState(self.temp.name, FakeCredentials())

    def tearDown(self):
        self.temp.cleanup()

    def test_model_switch_requires_confirmation_before_persisting_user_turn(self):
        chat = self.state.create_chat("vi:latest")
        self.state.prepare_turn(chat["id"], "vi:latest", "Hello")
        before = len(self.state.get_chat(chat["id"])["messages"])
        with self.assertRaises(ModelSwitchRequired):
            self.state.prepare_turn(chat["id"], "council-2026", "Private context")
        self.assertEqual(len(self.state.get_chat(chat["id"])["messages"]), before)
        self.state.prepare_turn(chat["id"], "council-2026", "Continue", allow_model_switch=True)
        self.assertEqual(self.state.get_chat(chat["id"])["model_id"], "council-2026")

    def test_regeneration_preserves_response_versions_and_requires_repeat_confirmation(self):
        chat = self.state.create_chat("vi:latest")
        self.state.prepare_turn(chat["id"], "vi:latest", "What is the CPU usage?")
        self.state.finish_turn(chat["id"], "vi:latest", "CPU is at 20%.", "complete")
        first = self.state.get_chat(chat["id"])["messages"][-1]
        self.state.finish_turn(chat["id"], "vi:latest", "CPU usage is 22%.", "complete",
                               replace_message_id=first["id"], side_effects_possible=True)
        updated = self.state.get_chat(chat["id"])["messages"][-1]
        self.assertEqual(updated["content"], "CPU usage is 22%.")
        self.assertEqual(updated["active_version"], 1)
        self.assertEqual([v["content"] for v in updated["versions"]], ["CPU is at 20%.", "CPU usage is 22%."])
        selected = self.state.select_message_version(first["id"], 0)
        self.assertEqual(selected["messages"][-1]["content"], "CPU is at 20%.")

        with self.assertRaises(AppError) as caught:
            self.state.regenerate_context(chat["id"], "vi:latest", first["id"], False)
        self.assertEqual(caught.exception.code, "side_effect_confirmation")

    def test_edit_branch_keeps_parent_chat_and_history_intact(self):
        chat = self.state.create_chat("vi:latest")
        self.state.prepare_turn(chat["id"], "vi:latest", "First question")
        self.state.finish_turn(chat["id"], "vi:latest", "First answer", "complete")
        self.state.prepare_turn(chat["id"], "vi:latest", "Old second question")
        original = self.state.get_chat(chat["id"])
        target = next(message for message in original["messages"] if message["content"] == "Old second question")
        branch = self.state.branch_before_user(chat["id"], target["id"], "vi:latest")
        self.assertEqual(branch["parent_chat_id"], chat["id"])
        self.assertEqual([m["content"] for m in branch["messages"]], ["First question", "First answer"])
        self.state.prepare_turn(branch["id"], "vi:latest", "Edited second question")
        self.assertEqual([m["content"] for m in self.state.get_chat(chat["id"])["messages"]],
                         [m["content"] for m in original["messages"]])
        self.assertEqual(self.state.get_chat(branch["id"])["messages"][-1]["content"], "Edited second question")

    def test_branch_refuses_unconfirmed_replay_of_tool_side_effects(self):
        chat = self.state.create_chat("vi:latest")
        self.state.prepare_turn(chat["id"], "vi:latest", "Open Spotify")
        self.state.mark_last_turn_side_effects_possible(chat["id"])
        self.state.finish_turn(chat["id"], "vi:latest", "Bridge accepted request", "complete",
                               tool_actions=[{"action": "open", "application": "Spotify"}],
                               side_effects_possible=True)
        user = self.state.get_chat(chat["id"])["messages"][0]
        with self.assertRaises(AppError) as caught:
            self.state.branch_before_user(chat["id"], user["id"], "vi:latest")
        self.assertEqual(caught.exception.code, "side_effect_confirmation")
        branch = self.state.branch_before_user(chat["id"], user["id"], "vi:latest", True)
        self.assertEqual(branch["messages"], [])

    def test_diagnostics_reports_tool_model_permissions_and_never_credentials(self):
        opener = FakeOpener([
            {"status": "ok"}, {"status": "ok"}, {"voices": []}, {"models": []}, {"status": "ok"},
            {"data": [{"id": "vi_system_monitor", "name": "Vi System Monitor"}]},
            {"applications": [{"id": "spotify", "name": "Spotify", "permission": "full_control"}]},
            {"data": [{"id": "local:latest", "name": "Local"}]},
            {"models": [{"id": "local:latest", "name": "Local"}]},
            {"meta": {"toolIds": ["vi_system_monitor"]}},
        ])
        credentials = FakeCredentials(); credentials.put("open-webui", "dummy-openwebui-key"); credentials.put("vi-bridge", "dummy-bridge-key")
        state = StudioState(self.temp.name, credentials, opener)
        state.save_settings({"selected_model": "local:latest", "model_tool_permissions": {"local:latest": {"system_monitor": True, "application_control": True}}})
        result = state.diagnostics()
        self.assertEqual(result["connections"]["vi_system_monitor"]["status"], "online")
        self.assertEqual(result["connections"]["selected_model"]["status"], "online")
        self.assertEqual(result["connections"]["desktop_control"]["status"], "online")
        self.assertEqual(result["connections"]["whisper"]["status"], "online")
        self.assertIn("selected Open WebUI model", result["connections"]["vi_system_monitor"]["message"])
        serialized = json.dumps(result)
        self.assertNotIn("dummy-openwebui-key", serialized)
        self.assertNotIn("dummy-bridge-key", serialized)

    def test_existing_database_migration_preserves_conversation_and_seeds_response_version(self):
        legacy_dir = tempfile.TemporaryDirectory()
        try:
            path = __import__("pathlib").Path(legacy_dir.name) / "vi-studio.sqlite3"
            with sqlite3.connect(path) as db:
                db.executescript("""
                    CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL,created_at TEXT NOT NULL);
                    CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
                    CREATE TABLE chats(id TEXT PRIMARY KEY,legacy_source_id TEXT UNIQUE,title TEXT NOT NULL,model_id TEXT NOT NULL DEFAULT '',project_id TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
                    CREATE TABLE messages(id INTEGER PRIMARY KEY AUTOINCREMENT,chat_id TEXT NOT NULL,role TEXT NOT NULL,content TEXT NOT NULL,model_id TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'complete',created_at TEXT NOT NULL);
                    INSERT INTO projects VALUES('personal','Personal workspace','2026-01-01T00:00:00Z');
                    INSERT INTO chats(id,title,model_id,project_id,created_at,updated_at) VALUES('preserve-me','Saved chat','vi:latest','personal','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z');
                    INSERT INTO messages(chat_id,role,content,model_id,status,created_at) VALUES('preserve-me','user','Keep this prompt','vi:latest','complete','2026-01-01T00:00:00Z');
                    INSERT INTO messages(chat_id,role,content,model_id,status,created_at) VALUES('preserve-me','assistant','Keep this answer','vi:latest','complete','2026-01-01T00:00:01Z');
                """)
            migrated = StudioState(legacy_dir.name, FakeCredentials())
            chat = migrated.get_chat("preserve-me")
            self.assertEqual([message["content"] for message in chat["messages"]], ["Keep this prompt", "Keep this answer"])
            self.assertEqual(chat["messages"][1]["versions"], [{"version_index": 0, "content": "Keep this answer",
                                                                "model_id": "vi:latest", "status": "complete", "cut": False}])
        finally:
            legacy_dir.cleanup()

    def test_legacy_import_is_deduplicated_backed_up_and_ignores_settings(self):
        fixture = {"source": "vi-history-v3", "records": {"old-1": {
            "time": 1700000000000, "model": "swgm-r4",
            "messages": [{"role": "user", "content": "A saved idea"}, {"role": "assistant", "content": "A reply"}],
        }}, "vi-cfg": {"api_key": "must-not-import"}}
        first = self.state.import_legacy(fixture)
        second = self.state.import_legacy(fixture)
        self.assertEqual(first["imported"], 1)
        self.assertEqual(second["imported"], 0)
        self.assertTrue(first["backup_created"])
        chats = self.state.list_chats()
        self.assertEqual(len(chats), 1)
        self.assertEqual(chats[0]["model_id"], "swgm-r4")
        with self.state.db_session() as db:
            values = " ".join(str(row[0]) for row in db.execute("SELECT key,value FROM settings"))
        self.assertNotIn("must-not-import", values)
        self.assertTrue(list(self.state.backup_dir.glob("before-legacy-import-*.sqlite3")))

    def test_credential_storage_mode_persists_across_server_state_restart(self):
        self.state.save_settings({"credential_storage_mode": "system_keyring"})
        self.assertEqual(self.state.settings()["credential_storage_mode"], "system_keyring")
        restarted = StudioState(self.temp.name, FakeCredentials())
        self.assertEqual(restarted.credentials.mode, "system_keyring")
        with self.assertRaises(AppError):
            restarted.save_settings({"credential_storage_mode": "plaintext"})

    def test_new_model_tool_permissions_default_to_disabled_and_persist(self):
        self.assertEqual(self.state.model_permission("new-cloud-model"), {"system_monitor": False, "application_control": False})
        self.state.save_settings({"model_tool_permissions": {"vi:latest": {"system_monitor": True, "application_control": False}}})
        restarted = StudioState(self.temp.name, FakeCredentials())
        self.assertEqual(restarted.model_permission("vi:latest"), {"system_monitor": True, "application_control": False})
        self.assertEqual(restarted.model_permission("new-cloud-model"), {"system_monitor": False, "application_control": False})

    def test_initial_vi_permission_grant_is_limited_and_one_time(self):
        state = self.state
        state.save_settings({"model_tool_permissions": {
            "council:latest": {"system_monitor": False, "application_control": False},
            "vi:latest": {"system_monitor": False, "application_control": False},
        }})
        settings = state.save_settings({"initialize_vi_permissions": True, "vi_models": [
            {"id": "vi:latest", "name": "Vi"},
            {"id": "vi-clone:latest", "name": "Vi (Clone)"},
            {"id": "council:latest", "name": "Council"},
        ]})
        self.assertEqual(settings["model_tool_permissions"]["vi:latest"], {"system_monitor": True, "application_control": True})
        self.assertEqual(settings["model_tool_permissions"]["vi-clone:latest"], {"system_monitor": True, "application_control": True})
        self.assertEqual(settings["model_tool_permissions"]["council:latest"], {"system_monitor": False, "application_control": False})
        state.save_settings({"model_tool_permissions": {**settings["model_tool_permissions"], "vi:latest": {"system_monitor": False, "application_control": False}}})
        later = state.save_settings({"initialize_vi_permissions": True, "vi_models": [{"id": "vi:latest", "name": "Vi"}]})
        self.assertFalse(later["model_tool_permissions"]["vi:latest"]["system_monitor"])

    def test_desktop_action_model_id_persists_without_affecting_chat_model(self):
        state = self.state
        saved = state.save_settings({"selected_model": "vi-clone:latest", "desktop_action_model": "vi:latest"})
        self.assertEqual(saved["selected_model"], "vi-clone:latest")
        self.assertEqual(saved["desktop_action_model"], "vi:latest")
        restarted = StudioState(self.temp.name, FakeCredentials())
        self.assertEqual(restarted.settings()["desktop_action_model"], "vi:latest")
        self.assertEqual(restarted.settings()["selected_model"], "vi-clone:latest")

    def test_voice_preferences_only_store_supported_fields(self):
        with self.assertRaises(AppError):
            self.state.save_settings({"voice_preferences": {"auto_play": True, "speed": 5, "voices": {}}})
        self.state.save_settings({"voice_preferences": {"auto_play": True, "speed": 1.25, "voices": {"vi:latest": "af_heart"}}})
        self.assertEqual(self.state.settings()["voice_preferences"]["voices"]["vi:latest"], "af_heart")

    def test_settings_do_not_store_credential_values(self):
        self.state.credentials.put("open-webui", "private-api-key")
        self.state.save_settings({"selected_model": "council-2026", "watcher_enabled": True})
        settings = self.state.settings()
        self.assertTrue(settings["openwebui_credential_saved"])
        with self.state.db_session() as db:
            serialized = str(db.execute("SELECT key,value FROM settings").fetchall())
        self.assertNotIn("private-api-key", serialized)

    def test_watcher_reads_only_allowlisted_read_only_endpoints(self):
        self.state.credentials.put("vi-bridge", "bridge-private")
        self.state.save_settings({"watcher_enabled": True})
        report = {"system": {"computer": "test-host", "cpu_usage_percent": 31, "ram_used_percent": 44, "disk_free_gb": 20, "r2d2_free_gb": 80}, "gpu": {"gpu_name": "Test GPU", "gpu_usage_percent": 22, "vram_used_mb": 500, "temperature_c": 47}, "temperatures": {"temperatures_c": {"CPU": 55}}}
        opener = FakeOpener([report, {"status": True}, {"bridge": "online"}, {"voices": ["af_heart"]}, {"models": []}])
        self.state.opener = opener
        self.state.services.opener = opener
        snapshot = self.state.watcher_snapshot()
        self.assertEqual(snapshot["status"], "online")
        self.assertEqual(snapshot["sources"]["gpu"], "online")
        self.assertEqual([request.full_url.rsplit("/", 1)[-1] for request in opener.requests], ["report", "health", "", "voices", "tags"])
        self.assertEqual(opener.requests[0].get_header("X-api-key"), "bridge-private")
        self.assertTrue(all(request.get_method() == "GET" for request in opener.requests))


if __name__ == "__main__":
    unittest.main()
