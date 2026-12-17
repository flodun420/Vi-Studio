"""Narrow HTTP adapters for local Vi services. No shell command execution."""
from __future__ import annotations

import json
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request


class ServiceFailure(Exception):
    def __init__(self, service: str, message: str, status: int | None = None):
        super().__init__(message)
        self.service = service
        self.status = status


class LocalServices:
    def __init__(self, opener: Any, bridge_url: str, openwebui_url: str, kokoro_url: str, ollama_url: str = "http://127.0.0.1:11434"):
        self.opener = opener
        self.bridge_url = bridge_url.rstrip("/")
        self.openwebui_url = openwebui_url.rstrip("/")
        self.kokoro_url = kokoro_url.rstrip("/")
        self.ollama_url = ollama_url.rstrip("/")

    def _request(self, url: str, *, key: str = "", method: str = "GET", body: bytes | None = None,
                 content_type: str = "application/json", timeout: float = 6, limit: int = 2_000_000,
                 bearer: str = "") -> tuple[int, bytes, str]:
        headers = {"Accept": "application/json"}
        if key:
            headers["X-API-Key"] = key
        if bearer:
            headers["Authorization"] = "Bearer " + bearer
        if body is not None:
            headers["Content-Type"] = content_type
        request = Request(url, data=body, headers=headers, method=method)
        try:
            response = self.opener.open(request, timeout=timeout)
            with response:
                status = response.status
                response_type = response.headers.get("Content-Type", "application/octet-stream")
                raw = response.read(limit + 1)
        except HTTPError as exc:
            raise ServiceFailure(url, "The local service rejected the request.", exc.code) from None
        except (URLError, TimeoutError, OSError):
            raise ServiceFailure(url, "The local service is unavailable.") from None
        if len(raw) > limit:
            raise ServiceFailure(url, "The local service response was too large.", 502)
        return status, raw, response_type

    def json(self, url: str, *, key: str = "", timeout: float = 6) -> dict[str, Any]:
        status, raw, _ = self._request(url, key=key, timeout=timeout)
        if status >= 400:
            raise ServiceFailure(url, "The local service returned an error.", status)
        try:
            value = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ServiceFailure(url, "The local service returned invalid JSON.", 502) from None
        if not isinstance(value, dict):
            raise ServiceFailure(url, "The local service returned an unexpected response.", 502)
        return value

    def _probe(self, url: str, bearer: str = "", method: str = "GET") -> str:
        request = Request(url, headers={"Accept": "application/json", **({"Authorization": "Bearer " + bearer} if bearer else {})}, method=method)
        try:
            response = self.opener.open(request, timeout=3)
            with response:
                return "online" if response.status < 400 else "unavailable"
        except HTTPError as exc:
            if exc.code in (401, 403):
                return "unauthorized"
            # The transcription route accepts POST with multipart audio. A
            # method rejection on GET confirms the endpoint is reachable.
            if exc.code == 405:
                return "online"
            return "unavailable"
        except (URLError, TimeoutError, OSError):
            return "unavailable"

    def test_connections(self, bridge_key: str, openwebui_key: str = "") -> dict[str, Any]:
        results: dict[str, Any] = {}
        for name, url, key in (("openwebui", self.openwebui_url + "/health", ""),
                               ("bridge", self.bridge_url + "/", bridge_key),
                               ("kokoro", self.kokoro_url + "/v1/audio/voices", ""),
                               ("ollama", self.ollama_url + "/api/tags", "")):
            if name == "bridge" and not key:
                results[name] = {"status": "credential_missing"}
                continue
            try:
                self.json(url, key=key, timeout=3)
                results[name] = {"status": "online"}
            except ServiceFailure as exc:
                results[name] = {"status": "unauthorized" if exc.status in (401, 403) else "unavailable"}
        results["whisper"] = {"status": "credential_missing" if not openwebui_key else
                              self._probe(self.openwebui_url + "/api/v1/audio/transcriptions", openwebui_key)}
        return results

    def bridge_snapshot(self, key: str) -> tuple[dict[str, Any], dict[str, str]]:
        report: dict[str, Any] = {}
        try:
            report = self.json(self.bridge_url + "/report", key=key, timeout=8)
        except ServiceFailure as exc:
            if exc.status in (401, 403):
                raise
        statuses: dict[str, str] = {}
        for endpoint in ("system", "gpu", "temperatures"):
            if isinstance(report.get(endpoint), dict):
                statuses[endpoint] = "online"
                continue
            try:
                report[endpoint] = self.json(self.bridge_url + "/" + endpoint, key=key, timeout=5)
                statuses[endpoint] = "online"
            except ServiceFailure as exc:
                statuses[endpoint] = "unauthorized" if exc.status in (401, 403) else "unavailable"
        return report, statuses

    def bridge_applications(self, key: str) -> list[dict[str, Any]]:
        data = self.json(self.bridge_url + "/applications", key=key, timeout=5)
        apps = data.get("applications")
        if not isinstance(apps, list):
            raise ServiceFailure(self.bridge_url, "Vi Bridge returned an invalid application list.", 502)
        return [item for item in apps if isinstance(item, dict) and isinstance(item.get("id"), str)]

    def bridge_application_action(self, key: str, app_id: str, action: str) -> dict[str, Any]:
        if action not in ("open", "close") or not isinstance(app_id, str) or len(app_id) > 160:
            raise ServiceFailure(self.bridge_url, "Choose an available application and supported action.", 400)
        apps = self.bridge_applications(key)
        app = next((item for item in apps if item.get("id") == app_id), None)
        if not app:
            raise ServiceFailure(self.bridge_url, "Vi Bridge does not list this application.", 404)
        if action == "close" and app.get("permission") != "full_control":
            raise ServiceFailure(self.bridge_url, "Closing this application is not authorized by Vi Bridge.", 403)
        body = json.dumps({"app_id": app_id}).encode("utf-8")
        status, raw, _ = self._request(
            f"{self.bridge_url}/applications/{action}", key=key, method="POST", body=body,
            timeout=10, limit=64_000,
        )
        try:
            result = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ServiceFailure(self.bridge_url, "Vi Bridge returned an invalid action result.", 502) from None
        if status >= 400 or not isinstance(result, dict) or result.get("success") is not True:
            raise ServiceFailure(self.bridge_url, "Vi Bridge did not confirm the application action.", status)
        return {"success": True, "application": str(result.get("application", app.get("name", app_id))), "action": action}

    def kokoro_voices(self) -> dict[str, Any]:
        return self.json(self.kokoro_url + "/v1/audio/voices", timeout=6)

    def kokoro_speech(self, payload: dict[str, Any]) -> tuple[bytes, str]:
        text = payload.get("input")
        voice = payload.get("voice")
        if not isinstance(text, str) or not text.strip() or len(text) > 20_000:
            raise ServiceFailure(self.kokoro_url, "Enter text of up to 20,000 characters.", 400)
        if not isinstance(voice, str) or not voice or len(voice) > 128:
            raise ServiceFailure(self.kokoro_url, "Choose an available voice.", 400)
        body = json.dumps({"model": "kokoro", "voice": voice, "input": text, "response_format": "mp3"}).encode("utf-8")
        _, raw, content_type = self._request(self.kokoro_url + "/v1/audio/speech", method="POST", body=body,
                                              timeout=90, limit=32_000_000)
        return raw, content_type

    def transcribe(self, key: str, body: bytes, content_type: str) -> dict[str, Any]:
        if not key:
            raise ServiceFailure(self.openwebui_url, "Save an Open WebUI API key in Settings first.", 428)
        status, raw, _ = self._request(
            self.openwebui_url + "/api/v1/audio/transcriptions", method="POST", body=body,
            content_type=content_type, timeout=90, limit=2_000_000, bearer=key,
        )
        if status >= 400:
            raise ServiceFailure(self.openwebui_url, "Open WebUI rejected audio transcription.", status)
        try:
            value = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ServiceFailure(self.openwebui_url, "Open WebUI returned an invalid transcription response.", 502) from None
        if not isinstance(value, dict) or not isinstance(value.get("text"), str):
            raise ServiceFailure(self.openwebui_url, "Open WebUI returned no transcription text.", 502)
        return {"text": value["text"]}
