"""What the backend modules share: service addresses, errors, the clock and the local Ollama call."""
import json
import re
import unicodedata
from datetime import datetime, timezone
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

if __package__:
    from . import gm_local
else:
    import gm_local

OPEN_WEBUI = "http://127.0.0.1:3000"
VI_BRIDGE = "http://127.0.0.1:8765"
KOKORO = "http://127.0.0.1:8880"
OLLAMA = "http://127.0.0.1:11434"


class AppError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


class ModelSwitchRequired(AppError):
    def __init__(self):
        super().__init__(409, "model_switch_confirmation_required",
                         "This conversation belongs to another model. Confirm before sending its history to the selected model.")


def clean_color(value) -> str:
    """A color the person picked, as #rrggbb, or '' for none. It ends up in a style attribute."""
    if not isinstance(value, str) or value and not re.fullmatch(r"#[0-9a-f]{6}", value):
        raise AppError(400, "invalid_color", "Choose a color from the list.")
    return value


def folded(text) -> str:
    """Text as a search compares it, also an SQLite function: capitals and the way an accent is written do not count, the accent does."""
    return unicodedata.normalize("NFC", str(text or "")).casefold()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def local_ollama(path, payload=None, *, feature):
    from http.client import HTTPException

    class NoRedirect(HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None

    try:
        req = Request(OLLAMA + path, data=json.dumps(payload).encode() if payload else None,
                      headers={"Content-Type": "application/json"})
        with build_opener(ProxyHandler({}), NoRedirect()).open(req, timeout=120 if payload else 5) as response:
            return json.load(response)
    except HTTPError as exc:
        if feature == "gm":
            try:
                category = gm_local.error_category(exc.read(4096))
            except (OSError, EOFError, HTTPException):
                category = "unknown"
            finally:
                exc.close()
            suggestion = {
                "memory": "Memory allocation failed. Free memory or use a smaller model.",
                "context": "Context limit reported. Shorten the request.",
                "gpu": "GPU error reported. Check Ollama logs.",
                "format": "Output format rejected. Check Ollama compatibility.",
                "runner": "Model runner error. Check Ollama logs.",
                "unknown": "Cause unknown. Check Ollama logs.",
            }[category]
            error = AppError(502, "gm_http", f"Ollama returned HTTP {exc.code}. {suggestion}")
            error.gm_diagnosis = category
            raise error from exc
        exc.close()
        raise AppError(502, feature + "_http", f"Ollama returned HTTP {exc.code}. Check the model and available memory.") from exc
    except TimeoutError as exc:
        raise AppError(504, feature + "_timeout", "Ollama timed out. Try a smaller model or switch provider.") from exc
    except ValueError as exc:
        raise AppError(502, feature + "_invalid", "Ollama returned unreadable JSON.") from exc
    except OSError as exc:
        message = ("Local Ollama unavailable. Your note is still editable." if feature == "writer"
                   else "Local Ollama is unavailable.")
        raise AppError(503, feature + "_offline", message) from exc
