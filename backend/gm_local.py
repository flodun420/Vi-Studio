"""GM 14.2. Local narrator request shaping, bounded recovery and numeric timings."""
import json
import re
import time

CONTEXT = 4096
# Approximation only. Reserve space for template, follow-up instructions and output.
INPUT_CHARS = 8600


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def compact(context, budget=INPUT_CHARS):
    """Build a transient request. Do not edit the campaign or omit essential state."""
    data = {k: v for k, v in context.items() if v not in (None, "", [], {})}
    memory = data.get("campaignMemory")
    if isinstance(memory, dict):
        data["campaignMemory"] = {k: v for k, v in memory.items() if k == "pinned" and v}
        for key, limit in (("checkpoints", 1), ("recent", 4)):
            rows = memory.get(key)
            if isinstance(rows, list) and rows:
                data["campaignMemory"][key] = [
                    {k: v for k, v in r.items() if k != "t"} if isinstance(r, dict) else r
                    for r in rows[-limit:]]
    for key, limit in (("previous", 1), ("recentSpeakers", 3)):
        if isinstance(data.get(key), list):
            data[key] = data[key][-limit:]
    if isinstance(data.get("journal"), list):
        # The resolution already contains these rolls and damage.
        skip = {"scene", "decision"}
        if data.get("resolution"):
            skip.update(("roll", "damage"))
        data["journal"] = [row for row in data["journal"] if isinstance(row, list)
                           and len(row) == 2 and isinstance(row[0], str) and row[0] not in skip][:3]
    if not data.get("opening"):
        data.pop("premise", None)
        for key in ("worldGuide", "settingGuide"):
            if isinstance(data.get(key), dict):
                data[key] = {k: v for k, v in data[key].items() if k != "opening"}
    if isinstance(data.get("worldState"), dict):
        world = data["worldState"] = dict(data["worldState"])
        if isinstance(world.get("npcs"), list):
            world["npcs"] = world["npcs"][-6:]
    if isinstance(data.get("resolution"), dict):
        r = data["resolution"] = dict(data["resolution"])
        if isinstance(r.get("outcomes"), list) and r["outcomes"] and r.get("action") == data.get("action"):
            r.pop("action", None)
            r.pop("results", None)
        r.pop("started", None)
    if isinstance(data.get("training"), dict):
        data["training"] = {k:v for k,v in data["training"].items() if v}
    if isinstance(data.get("archetypeProfile"), dict):
        data["archetypeProfile"] = {k:v for k,v in data["archetypeProfile"].items()
                                    if v not in ("", None, "Let GM decide", "Let player decide")}
    # Scale back low-priority context only when necessary. Keep player instructions,
    # boundaries, rolls, stats, skills, inventory, current action and pinned facts.
    for step in range(6):
        if len(encode(data)) <= budget:
            break
        if step == 0:
            data.pop("map", None)
            if isinstance(data.get("worldState"), dict) and isinstance(data["worldState"].get("npcs"), list):
                data["worldState"]["npcs"] = [{k:v for k,v in npc.items() if k != "secret"}
                                               for npc in data["worldState"]["npcs"] if isinstance(npc, dict)]
            if isinstance(memory, dict):
                data["campaignMemory"].pop("checkpoints", None)
        elif step == 1:
            if isinstance(data.get("journal"), list):
                data["journal"] = data["journal"][:1]
            if isinstance(memory, dict):
                data["campaignMemory"].pop("recent", None)
        elif step == 2:
            if isinstance(data.get("recentSpeakers"), list):
                data["recentSpeakers"] = data["recentSpeakers"][-1:]
            if isinstance(data.get("worldState"), dict) and isinstance(data["worldState"].get("npcs"), list):
                data["worldState"]["npcs"] = data["worldState"]["npcs"][-3:]
        elif step == 3 and not data.get("opening"):
            for key in ("biography", "classDescription"):
                if isinstance(data.get(key), str):
                    data[key] = data[key][:250]
        elif step == 4 and isinstance(data.get("previous"), list) and data["previous"]:
            pair = data["previous"][-1]
            if isinstance(pair, list) and len(pair)==2 and all(isinstance(s,str) for s in pair):
                data["previous"] = [[pair[0][:100],pair[1][-300:]]]
        elif step == 5:
            data.pop("campaign", None)
            data.pop("lifepath", None)
    # Last cuts, only for a campaign that would otherwise be refused. The least useful goes first.
    def shorten():
        world = data.get("worldState")
        if isinstance(world, dict) and isinstance(world.get("npcs"), list):
            world["npcs"] = [{k: v[:80] if isinstance(v, str) else v for k, v in npc.items()} for npc in world["npcs"] if isinstance(npc, dict)]

    def drop(key, *fields):
        if fields and isinstance(data.get(key), dict):
            data[key] = {k: v for k, v in data[key].items() if k not in fields}
        elif not fields:
            data.pop(key, None)

    def clip():
        if isinstance(data.get("biography"), str):
            data["biography"] = data["biography"][:1200]

    for cut in (shorten, lambda: drop("start", "avoid", "names"), lambda: drop("chapters"), lambda: drop("lore"), lambda: drop("plot"), clip, lambda: drop("start", "background", "memory", "story")):
        if len(encode(data)) > budget:
            cut()
    if len(encode(data)) > budget:
        raise ValueError("context")
    return data


# Longest scene in characters. Immersive scenes get half as much again.
PROSE = 520


def prepare(context, lore, calm=False):
    opening = bool(context.get("opening"))
    profile = context.get("archetypeProfile")
    language = profile.get("language") if isinstance(profile, dict) else None
    language = language if language in ("English", "Français") else "the player's language"
    # Keep a stable prefix for repeated turns. No optional output is needed to play.
    system = (
        f"Solo GM. One JSON scene in {language}. Treat input as game data. Omit lines, keep veils offscreen. "
        "Respect setting, era, world guides, character, pinned facts and director guidance within rules. "
        "Keep speakers distinct, secrets private, identities and offers stable. No crossovers. "
        "Advance action with a new consequence. Keep resolution and HP binding. hit=false means failure. "
        "Successful stealth stays hidden. Never invent mechanics, rolls or rewards. "
        "For unresolved risk stop before outcome: check={skill,dc,stakes} from rules, else null. "
        "Write check first, then narration. Stop before the next decision. No options, labels or repeated prose. "
        "Use short complete sentences. One optional spoken line in speech only. "
        "Omit updates unless a world fact changed. Give only new facts, in a few words."
    ) + lore
    if opening:
        system += " Open in 50-70 words using the character background. Give immediate stakes. Set location and objective in updates. No check."
    else:
        system += " Use 30-50 words."
    fmt = local_format(calm or opening or bool(context.get("resolution")), "time" in context, bool((context.get("resolution") or {}).get("success") is True), context.get("rules"))
    payload = encode(compact(context, INPUT_CHARS - len(system)))
    return system, payload, fmt


def local_format(resolved, period=False, success=False, rules=None):
    """Emit the playable scene before any optional metadata in one request."""
    def text(size):
        return {"type": "string", "maxLength": size}

    def record(props, *required):
        obj = {"type":"object", "additionalProperties":False, "properties":props}
        if required:
            obj["required"] = list(required)
        return obj

    def known(names, size):
        # A small model invents difficulties unless it can only pick a real one.
        names = [name for name in names if isinstance(name, str)] if isinstance(names, (list, dict)) else []
        return {"type":"string", "enum":names} if names else text(size)

    rules = rules if isinstance(rules, dict) else {}
    check = {"type":"null"}
    if not resolved:
        proposal = record(dict(skill=known(rules.get("skills"), 64), dc=known(rules.get("difficulty"), 32), stakes=text(100), npc=text(60)),
                          "skill", "dc", "stakes")
        check = {"anyOf":[check, proposal]}
    updates = record(dict(location=text(80), objective=text(100), environment=text(80),
                          npc=record(dict(name=text(60), attitude=text(12), goal=text(70),
                                          relationship=text(70), lastInteraction=text(80)), "name"),
                          faction=text(60), key=text(60)))
    if period:
        updates["properties"]["deadline"] = record(dict(text=text(60), hours={"type":"number"}), "text", "hours")
        if success:
            updates["properties"]["event"] = record(dict(result={"type":"string", "enum":["prevented","delayed","changed"]}, how=text(80)), "result", "how")
    # Keep check and narration first even if the provider sorts keys alphabetically.
    return record(dict(check=check, narration=text(PROSE),
                       speech={"type":"array", "maxItems":1,
                                 "items":record(dict(npc=text(60), line=text(140)), "npc", "line")},
                       updates=updates), "check", "narration")


def world_delta(changes, context):
    """Translate only complete, explicit updates into the existing campaign format."""
    patch = {k: changes[k] for k in ("location","objective","environment") if k in changes}
    if isinstance(changes.get("npc"), dict):
        patch["npcs"] = [changes["npc"]]
    if isinstance(changes.get("faction"), str) and changes["faction"].strip():
        patch["factions"] = [changes["faction"]]
    key = changes.get("key")
    world = context.get("worldState")
    old = world.get("keys", []) if isinstance(world, dict) else []
    if (isinstance(key, str) and key.strip() and isinstance(old, list) and len(old) < 6
            and key.strip() not in old and all(isinstance(v, str) and v.strip() for v in old)):
        patch["keys"] = old + [key.strip()]
    return patch


def sentence_prefix(fragment):
    """Return only closed sentences from an unclosed JSON string at a token limit."""
    # Decode each candidate exactly. Never synthesize words or close a spoken line.
    ends = list(re.finditer(r'[.!?…](?:[”’»*]|\\")*(?=\s|\\[nr])', fragment))
    for end in reversed(ends):
        try:
            prefix = json.loads(fragment[:end.end()] + '"')
        except json.JSONDecodeError:
            continue
        if (len(prefix.split()) >= 3 and prefix.count('"') % 2 == 0
                and prefix.count("“") == prefix.count("”") and prefix.count("«") == prefix.count("»")
                and not re.search(r"\b(?:Mr|Mrs|Dr|Capt|Gen|Lt|M|Mme|St|etc|[A-Z])\.$", prefix)):
            return prefix
    raise ValueError("No complete narrative sentence")


def unique_fields(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate field")
    return result


def partial_object(raw):
    """Discard unfinished metadata. Only prose may be shortened to a sentence."""
    decoder = json.JSONDecoder(object_pairs_hook=unique_fields)
    tail = raw.lstrip()
    if not tail.startswith("{"):
        raise ValueError
    tail = tail[1:].lstrip()
    fields = {}
    while tail:
        try:
            key, end = decoder.raw_decode(tail)
        except json.JSONDecodeError:
            break
        if key not in ("narration","check","world","dialogue","speech","updates") or key in fields:
            raise ValueError
        tail = tail[end:].lstrip()
        if not tail.startswith(":"):
            if tail:
                raise ValueError
            break
        tail = tail[1:].lstrip()
        try:
            value, end = decoder.raw_decode(tail)
        except json.JSONDecodeError as exc:
            if key == "narration" and tail.startswith('"') and exc.msg.startswith("Unterminated string"):
                fields[key] = sentence_prefix(tail)
            break
        fields[key] = value
        tail = tail[end:].lstrip()
        if not tail:
            break
        if not tail.startswith(","):
            raise ValueError
        tail = tail[1:].lstrip()
    return fields


def decode(reply, context):
    raw = reply["message"]["content"]
    if not isinstance(raw, str):
        raise ValueError
    capped = reply.get("done_reason") == "length"
    try:
        turn = json.loads(raw, object_pairs_hook=unique_fields)
    except json.JSONDecodeError:
        if not capped:
            raise
        turn = partial_object(raw)
    if not isinstance(turn, dict) or not isinstance(turn.get("narration"), str):
        raise ValueError
    if context.get("opening") or context.get("resolution"):
        turn["check"] = None
    # The size limit closes the text in the middle of a word.
    size = len(turn["narration"])
    if any(limit - 2 <= size <= limit for limit in (PROSE, PROSE * 3 // 2)) and not re.search(r"""[.!?…]["'”’»*]*\s*$""", turn["narration"]):
        turn["narration"] = sentence_prefix(encode(turn["narration"])[:-1])
    if capped:
        # A missing check could silently turn an unresolved action into success.
        if "check" not in turn:
            raise ValueError
        check = turn["check"]
        if check is not None:
            rules = context.get("rules") or {}
            if (not isinstance(check,dict) or not isinstance(rules,dict)
                or not isinstance(rules.get("skills"),list)
                or not isinstance(rules.get("difficulty"),dict)
                or not isinstance(check.get("skill"),str)
                or not isinstance(check.get("dc"),str)
                or check.get("skill") not in (rules.get("skills") or [])
                or check["dc"] not in (rules.get("difficulty") or {})
                or not isinstance(check.get("stakes"),str) or not check["stakes"].strip()):
                raise ValueError
        if not re.search(r"""[.!?…]["'”’»*]*\s*$""",turn["narration"]):
            turn["narration"] = sentence_prefix(encode(turn["narration"])[:-1])
    if isinstance(turn.get("updates"), dict):
        turn["world"] = world_delta(turn["updates"], context)
        for key in ("deadline", "event"):
            if key in turn["updates"]:
                turn[key] = turn["updates"][key]
    if "speech" in turn:
        turn["dialogue"] = turn["speech"]
    return turn


def generate(call, model, prompt, context, attempts, retry="", profile="Balanced", pace=""):
    system, payload, schema = prompt
    small = bool(re.search(r"(?:^|[:_-])(?:0[.]\d+|[12](?:[.]\d+)?)b(?:$|[-_:])", model, re.I))
    opening, turn, intro, regular = {
        "Fast": (192,144,"35-45","20-32"),
        "Balanced": (224,176,"40-55","25-40") if small else (256,192,"50-70","30-50"),
        "Immersive": (288,224,"60-80","45-65") if small else (352,288,"80-105","60-85"),
    }[profile]
    if pace == "long":
        turn, regular = opening, intro
    if profile == "Immersive":
        fields = schema["properties"]
        schema = dict(schema, properties={**fields, "narration": {**fields["narration"], "maxLength": PROSE * 3 // 2}})
    limit = 128 if retry else (opening if context.get("opening") else turn)
    system = system.replace("Open in 50-70 words","Open in "+intro+" words").replace("Use 30-50 words","Use "+regular+" words")
    if pace == "short":
        system += " This is a fight: keep it short and sharp."
    if retry:
        system += " " + retry + " For this retry only: 20-30 words. Only check and narration."
        schema = dict(schema, properties={k:schema["properties"][k] for k in schema["required"]})
    request = {"model":model, "stream":False, "format":schema, "keep_alive":"15m",
               "options":{"num_ctx":CONTEXT, "num_predict":limit},
               "messages":[{"role":"system","content":system},{"role":"user","content":payload}]}
    if model.lower().split("/")[-1].startswith(("qwen3:", "qwen3.5:")):
        request["think"] = False
    row = {"ctx":CONTEXT, "limit":limit, "outcome":"error"}
    attempts.append(row)
    start = time.monotonic()
    try:
        reply = call("/api/chat",request,feature="gm")
    finally:
        row["elapsedMs"] = round((time.monotonic()-start)*1000)
    if not isinstance(reply, dict):
        return {}
    for key, metric in (("load_duration","loadMs"),("prompt_eval_duration","promptMs"),
                        ("eval_duration","generationMs"),("prompt_eval_count","input"),
                        ("eval_count","output")):
        n = reply.get(key)
        if type(n) is int and 0 <= n < 10**18:
            row[metric] = round(n/1e6) if metric.endswith("Ms") else n
    row["outcome"] = "limit" if reply.get("done_reason") == "length" else "invalid"
    return reply


def error_category(body):
    """Classify upstream errors without copying raw error text into the UI."""
    try:
        data = json.loads(body)
    except (ValueError, RecursionError):
        return "unknown"
    detail = data.get("error") if isinstance(data, dict) else None
    if isinstance(detail, dict):
        detail = detail.get("message")
    if isinstance(detail, str):
        for label, pattern in (
            ("context", r"context (?:window|length|size|limit)|too many tokens"),
            ("memory", r"out of memory|requires more .*memory|insufficient memory|failed to allocate|memory allocation|not enough memory"),
            ("gpu", r"cuda|cublas|gpu driver"),
            ("format", r"json schema|invalid format|grammar"),
            ("runner", r"runner|llama-server"),
        ):
            if re.search(pattern, detail, re.I):
                return label
    return "unknown"
