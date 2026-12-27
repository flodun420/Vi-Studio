"""Direct Claude API access for the Game Master and the Assistant, over HTTPS with the standard library."""
import json
import re
from urllib.error import HTTPError
from urllib.request import Request

if __package__:
    from .common import AppError
else:
    from common import AppError

API = "https://api.anthropic.com/v1/"
VERSION = "2026-10-21"
FALLBACK = "server-side-fallback-2026-07-01"
MAX_TOKENS = 16000
# Dollars per million tokens: input, output, cache read. A cache write costs 1.25 x input.
PRICES = {"claude-opus-5-6": (4, 20, .2), "claude-sonnet-5-6": (2, 10, .1), "claude-haiku-5-5": (.1, .5, .01), "claude-fable-5-2": (8, 40, .2)}
LIMITS = ("minItems", "maxItems", "minLength", "maxLength", "minimum", "maximum")


def strict(node):
    """The schema form the API accepts: every field listed, optional ones may be null, no size limits."""
    if isinstance(node, list):
        return [strict(value) for value in node]
    if not isinstance(node, dict):
        return node
    node = {key: value for key, value in node.items() if key not in LIMITS}
    if node.get("type") == "object" and isinstance(node.get("properties"), dict):
        required = node.get("required", [])
        fields = {key: strict(value) if key in required else {"anyOf": [strict(value), {"type": "null"}]} for key, value in node["properties"].items()}
        return {**node, "properties": fields, "required": list(fields), "additionalProperties": False}
    return {key: strict(value) for key, value in node.items()}


def prune(value):
    """Undo `strict`: an optional field left null was simply not given."""
    if isinstance(value, dict):
        return {key: prune(item) for key, item in value.items() if item is not None or key == "check"}
    return [prune(item) for item in value] if isinstance(value, list) else value


def body(model, messages, schema):
    system = [{"type": "text", "text": messages[0]["content"], "cache_control": {"type": "ephemeral"}}]
    data = {"model": model, "max_tokens": MAX_TOKENS, "stream": True, "system": system, "messages": messages[1:],
            "output_config": {"effort": "medium", "format": {"type": "json_schema", "schema": strict(schema)}}}
    if "haiku" not in model:
        # When a safety check declines a scene, the API retries it on another Claude model.
        data["fallbacks"] = "default"
    return data


def cost(model, usage):
    price = PRICES.get(model)
    if not price:
        return None
    count = {key: usage.get(key) or 0 for key in ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")}
    prompt = count["input_tokens"] + count["cache_read_input_tokens"] + count["cache_creation_input_tokens"]
    factor = 5 if "haiku" in model and prompt > 100_000 else 1
    return factor * (count["input_tokens"] * price[0] + count["cache_creation_input_tokens"] * price[0] * 1.25
                     + count["cache_read_input_tokens"] * price[2] + count["output_tokens"] * price[1]) / 1e6


def draft(raw):
    """The narration readable so far in an unfinished JSON reply."""
    start = re.search(r'"narration"\s*:\s*"', raw)
    if not start:
        return ""
    text = re.match(r'(?:[^"\\]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*', raw[start.end():])[0]
    try:
        return json.loads('"' + text + '"', strict=False)
    except ValueError:
        return ""


def send(state, path, data=None, timeout=180):
    key = state.credentials.get("anthropic")
    if not key:
        raise AppError(428, "gm_key", "Save an Anthropic API key in Settings, or unlock your vault.")
    headers = {"Content-Type": "application/json", "x-api-key": key, "anthropic-version": VERSION}
    if data and "fallbacks" in data:
        headers["anthropic-beta"] = FALLBACK
    try:
        return state.http_open(Request(API + path, data=json.dumps(data).encode() if data else None, headers=headers), timeout=timeout if data else 15)
    except HTTPError as exc:
        exc.close()
        if exc.code in (401, 403):
            raise AppError(502, "gm_key", "Anthropic refused the API key. Check it in Settings.") from None
        reason = {429: "Rate or spending limit reached. Wait a moment or check your account.", 529: "Claude is overloaded. Try again shortly.",
                  400: "The request was refused. Check your credit balance."}.get(exc.code, "Try again shortly.")
        raise AppError(502, "gm_cloud", f"Claude returned HTTP {exc.code}. {reason}") from None
    except OSError:
        raise AppError(503, "gm_cloud", "Claude did not respond. Check your internet connection.") from None


def models(state):
    try:
        with send(state, "models?limit=100") as response:
            listed = {row["id"] for row in json.load(response)["data"]}
    except (ValueError, KeyError, TypeError) as exc:
        raise AppError(502, "gm_cloud", "Unexpected reply from the Claude API.") from exc
    # Cheapest first: the first one is the default.
    return [name for name in sorted(PRICES, key=lambda name: PRICES[name][1]) if name in listed]


def read(response, on_text):
    """Collect one streamed reply. Only the last text block holds the answer."""
    text, stop, model, usage, shown = "", None, None, {}, ""
    for line in response:
        if not line.startswith(b"data:"):
            continue
        event = json.loads(line[5:])
        kind = event.get("type")
        if kind == "message_start":
            model, usage = event["message"].get("model"), dict(event["message"].get("usage") or {})
        elif kind == "content_block_start" and event["content_block"].get("type") == "text":
            text = event["content_block"].get("text") or ""
        elif kind == "content_block_delta" and event["delta"].get("type") == "text_delta":
            text += event["delta"]["text"]
            now = draft(text) if on_text else ""
            if len(now) > len(shown):
                shown = now
                on_text(now)
        elif kind == "message_delta":
            stop = event["delta"].get("stop_reason") or stop
            usage.update({key: n for key, n in (event.get("usage") or {}).items() if n is not None})
        elif kind == "error":
            raise AppError(502, "gm_cloud", "Claude stopped before the end. Try again.")
    return text, stop, model, usage


def serves(state, model):
    """Whether this model id goes straight to Anthropic."""
    return isinstance(model, str) and model in PRICES and bool(state.credentials.get("anthropic"))


def label(model):
    family, *version = model.removeprefix("claude-").split("-")
    return f"Claude {family.title()} {'.'.join(version)} · Claude API"


def chat_body(payload):
    """The Claude form of an Open WebUI chat request: system text apart, roles alternating, the user first."""
    system, turns = [], []
    for message in payload["messages"]:
        role, content = message["role"], message["content"]
        if not content.strip():
            continue
        if role == "system":
            system.append(content)
        elif turns and turns[-1]["role"] == role:
            turns[-1]["content"] += "\n\n" + content
        elif turns or role == "user":
            turns.append({"role": role, "content": content})
    data = {"model": payload["model"], "max_tokens": MAX_TOKENS, "stream": True, "messages": turns, "output_config": {"effort": "medium"}}
    if system:
        data["system"] = "\n\n".join(system)
    if payload.get("tools"):
        data["tools"] = [{"name": tool["function"]["name"], "description": tool["function"]["description"],
                          "input_schema": tool["function"]["parameters"]} for tool in payload["tools"]]
    if "haiku" not in payload["model"]:
        data["fallbacks"] = "default"
    return data


class Chat:
    """One streamed answer, read line by line in the format Open WebUI uses."""

    def __init__(self, response):
        self.response = response

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.response.close()

    def __iter__(self):
        for line in self.response:
            if not line.startswith(b"data:"):
                continue
            packet = self.convert(json.loads(line[5:]))
            if packet:
                yield b"data: " + json.dumps(packet).encode()

    @staticmethod
    def convert(event):
        kind, delta = event.get("type"), event.get("delta") or {}
        part = finish = None
        if kind == "error":
            return {"error": {"message": "Claude stopped before the end. Try again."}}
        if kind == "content_block_start" and event["content_block"].get("type") == "tool_use":
            part = {"tool_calls": [{"index": event["index"], "function": {"name": event["content_block"]["name"]}}]}
        elif kind == "content_block_start" and event["content_block"].get("text"):
            part = {"content": event["content_block"]["text"]}
        elif delta.get("type") == "text_delta":
            part = {"content": delta["text"]}
        elif delta.get("type") == "input_json_delta":
            part = {"tool_calls": [{"index": event["index"], "function": {"arguments": delta["partial_json"]}}]}
        elif kind == "message_delta" and delta.get("stop_reason"):
            if delta["stop_reason"] == "refusal":
                return {"error": {"message": "Claude declined this request. Reword it or choose another model."}}
            finish = {"max_tokens": "length", "tool_use": "tool_calls"}.get(delta["stop_reason"], "stop")
        return {"choices": [{"delta": part or {}, "finish_reason": finish}]} if part or finish else None


def chat(state, payload, timeout=180):
    return Chat(send(state, "messages", chat_body(payload), timeout))


def ask(state, model, messages, timeout=100):
    """One plain answer, for short tasks."""
    text = ""
    try:
        with chat(state, {"model": model, "messages": messages}, timeout) as lines:
            for line in lines:
                packet = json.loads(line[5:])
                if packet.get("error"):
                    raise AppError(502, "claude", packet["error"]["message"])
                choice = packet["choices"][0]
                if choice.get("finish_reason") == "length":
                    raise AppError(502, "claude_cut", "The answer was cut short. Try a shorter text.")
                text += choice["delta"].get("content", "")
    except OSError:
        raise AppError(503, "claude", "The connection to Claude was lost. Try again.") from None
    except (ValueError, KeyError, TypeError) as exc:
        raise AppError(502, "claude", "Unexpected reply from the Claude API.") from exc
    return text


def reply(state, model, messages, schema, on_text=None):
    data, spent = body(model, messages, schema), 0
    for attempt in range(2):
        try:
            with send(state, "messages", data) as response:
                text, stop, used, usage = read(response, on_text)
        except OSError:
            raise AppError(503, "gm_cloud", "The connection to Claude was lost. Try again.") from None
        except (ValueError, KeyError, TypeError) as exc:
            raise AppError(502, "gm_cloud", "Unexpected reply from the Claude API.") from exc
        spent += cost(used, usage) or cost(model, usage) or 0
        if stop == "refusal":
            raise AppError(502, "gm_refusal", "Claude declined this scene. Reword the action or choose another narrator.")
        if stop != "schema_enforcement_failed":
            break
    else:
        raise AppError(502, "gm_turn", "Claude sent an incomplete scene. Try again.")
    if stop != "max_tokens":
        try:
            text = json.dumps(prune(json.loads(text)), ensure_ascii=False)
        except ValueError as exc:
            raise AppError(502, "gm_turn", "Claude sent an incomplete scene. Try again.") from exc
    read_tokens, written = usage.get("cache_read_input_tokens") or 0, usage.get("cache_creation_input_tokens") or 0
    return {"message": {"content": text}, "done_reason": "length" if stop == "max_tokens" else "stop", "cost": spent,
            "usage": {"prompt_tokens": (usage.get("input_tokens") or 0) + read_tokens + written, "completion_tokens": usage.get("output_tokens") or 0,
                      "cached_tokens": read_tokens}}
