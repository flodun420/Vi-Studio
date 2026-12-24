"""Capture by voice or text: planner reminders and tasks, quick notes, LouLou meals.

Fixed English and French phrases are read here. A model is only asked about a sentence
that starts like a capture and that the phrases cannot date. Only the user's own words
come in: never pass model or document output to this module.
"""
from datetime import date, datetime, time, timedelta
import json
import random
import re
import time as clock
import unicodedata

if __package__:
    from . import loulou, planner
else:
    import loulou, planner

DONE = ("OK.", "Alright, done.", "Added.", "Done.")
HELP = "Nothing saved. Try “remind me to call the vet tomorrow at 10”."
MAX_ASKED = 200

COURTESY = r"^(?:(?:hey |ok )?(?:vi|vee)\b[,!: ]*)?(?:(?:can|could|would) you |please |peux[- ]tu |tu peux )?"
MEAL = r"lou ?lou (?:a mang[eé]|a eu|has eaten|ate|had) (\d+(?:[.,]\d+)?) ?(?:g|gr|grams?|grammes?)"
NOTE = (r"(?:note (?:que |qu'|that |: ?)|(?:prends?|ajoute) (?:une )?note(?: que | qu'| ?: ?| )|"
        r"(?:take|add) (?:a )?note(?: that | ?: ?| ))(.+)")
REMINDER = r"(?:rappelle[- ]moi|remind me)\b(?: ?: ?| )(.+)"
TASK = r"(?:ajoute(?:r)? (?:une |la )?t[aâ]che|nouvelle t[aâ]che|add (?:a )?task|new task)(?: ?: ?| )(.+)"
# Words the phrases cannot turn into a date: the model is asked instead of guessing.
VAGUE = (r"\b(?:morning|afternoon|evening|tonight|night|next month|week[- ]?end|later|soon|sometime|every|each|"
         r"matin|apr[eè]s[- ]midi|soir|nuit|mois prochain|plus tard|bient[oô]t|tous les|toutes les|chaque)\b")
TRIGGER = r"(?:rappelle[- ]moi|remind me|ajoute|add|note)\b"
ASKS = r"(?:rappelle[- ]moi|remind me)\b"   # nothing else than a capture can mean this

WEEKDAYS = {name: i % 7 for i, name in enumerate(
    "monday tuesday wednesday thursday friday saturday sunday lundi mardi mercredi jeudi vendredi samedi dimanche".split())}
MONTHS = {name: i % 12 + 1 for i, name in enumerate(
    "january february march april may june july august september october november december "
    "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split())}
MONTHS.update({"fevrier": 2, "aout": 8, "decembre": 12})
BEFORE = r"(?:\b(?:pour|on|by|for|d'ici) )?"
DAY_NAME = "|".join(WEEKDAYS)
MONTH_NAME = "|".join(MONTHS)


def tidy(text):
    text = unicodedata.normalize("NFC", str(text)).replace("’", "'")
    text = " ".join(text.split()).rstrip(" .!?")
    return re.sub(COURTESY, "", text, flags=re.I)


def cut(text, pattern):
    """The match, and the text without it."""
    found = re.search(pattern, text, re.I)
    if not found:
        return None, text
    return found, (text[:found.start()] + " " + text[found.end():]).strip()


def next_date(today, month, day):
    for year in (today.year, today.year + 1):
        try:
            found = date(year, month, day)
        except ValueError:
            continue
        if found >= today:
            return found
    return None


def read_day(text, today):
    found, rest = cut(text, r"\b(?:next week|(?:la )?semaine prochaine)\b")
    if found:       # "in seven days" (Flo); with a weekday as well, the model decides
        return (None, text) if re.search(rf"\b(?:{DAY_NAME})\b", rest, re.I) else (today + timedelta(days=7), rest)
    for pattern, ahead in ((r"\b(?:apr[eè]s[- ]demain|(?:the )?day after tomorrow)\b", 2),
                           (r"\b(?:demain|tomorrow)\b", 1), (r"\b(?:aujourd'hui|today)\b", 0)):
        found, rest = cut(text, BEFORE + pattern)
        if found:
            return today + timedelta(days=ahead), rest
    for pattern, order in ((rf"\b(?:le |the )?(\d{{1,2}})(?:er|st|nd|rd|th)? (?:of )?({MONTH_NAME})\b", (1, 2)),
                           (rf"\b({MONTH_NAME}) (?:the )?(\d{{1,2}})(?:st|nd|rd|th)?\b", (2, 1))):
        found, rest = cut(text, BEFORE + pattern)
        if found:
            chosen = next_date(today, MONTHS[found[order[1]].lower()], int(found[order[0]]))
            return (chosen, rest) if chosen else (None, text)
    found, rest = cut(text, BEFORE + rf"\b(?:next )?({DAY_NAME})\b(?: prochain)?")
    if found:
        ahead = (WEEKDAYS[found[1].lower()] - today.weekday()) % 7
        return today + timedelta(days=ahead or 7), rest
    return None, text


def read_time(text):
    found, rest = cut(text, r"(?:(?<!\w)[aà]|\bat) (?:midi|noon)\b")
    if found:
        return time(12), rest
    for pattern in (r"(?<!\w)[aà] (\d{1,2}) ?(?:h|heures?|:) ?(\d{2})?(?!\w)",
                    r"\bat (\d{1,2})(?:[:h](\d{2}))? ?(am|pm|a\.m|p\.m)?(?!\w)"):
        found, rest = cut(text, pattern)
        if found:
            hour, minute = int(found[1]), int(found[2] or 0)
            half = (found.lastindex == 3 and found[3] or "").lower()[:1]
            if half:
                hour = hour % 12 + (12 if half == "p" else 0)
            if hour < 24 and minute < 60:
                return time(hour, minute), rest
    return None, text


def read_when(text, now):
    """(due day, or moment), and what is left of the sentence."""
    found, rest = cut(text, r"\b(?:dans|in) (\d{1,4}) (minutes?|mins?|heures?|hours?)\b")
    if found:
        amount = int(found[1])
        step = timedelta(hours=amount) if found[2][0].lower() == "h" else timedelta(minutes=amount)
        return (now + step).strftime("%Y-%m-%dT%H:%M"), rest
    day, text = read_day(text, now.date())
    at, text = read_time(text)
    if at:
        moment = datetime.combine(day or now.date(), at)
        if not day and moment <= now:
            moment += timedelta(days=1)
        return moment.strftime("%Y-%m-%dT%H:%M"), text
    return (str(day) if day else None), text


def title_of(text):
    text = " ".join(text.split()).strip(" ,:;-")
    text = re.sub(r"^(?:de |d'|to |about |que |qu')", "", text, flags=re.I)
    text = re.sub(r" (?:à|at|on|pour|for|le|de|to)$", "", text, flags=re.I).strip(" ,:;-")
    return text[:1].upper() + text[1:200]


def parse(text, now):
    """What a fixed phrase asks to keep, or None."""
    said = tidy(text)
    found = re.fullmatch(MEAL, said, re.I)
    if found:
        return {"kind": "meal", "title": "", "when": None, "grams": float(found[1].replace(",", "."))}
    found = re.fullmatch(NOTE, said, re.I)
    if found:
        return {"kind": "note", "title": found[1].strip(), "when": None}
    found = re.fullmatch(REMINDER, said, re.I) or re.fullmatch(TASK, said, re.I)
    if not found or re.search(VAGUE, found[1], re.I):
        return None
    when, rest = read_when(found[1], now)
    title = title_of(rest)
    if not title or re.search(r"\b(?:next week|semaine prochaine)\b", title, re.I):
        return None
    return {"kind": "event" if when and "T" in when else "task", "title": title, "when": when}


def from_model(answer):
    """A model's card, checked field by field. None means "not a capture"; ValueError, unusable."""
    card = json.loads(re.sub(r"^```(?:json)?\s*|\s*```$", "", str(answer).strip()))
    if not isinstance(card, dict):
        raise ValueError("card")
    kind = card.get("type")
    if kind == "none":
        return None
    title, day, at, grams = (card.get(k) for k in ("title", "date", "time", "grams"))
    if kind == "meal":
        if type(grams) not in (int, float) or not 0 < grams <= 100000:
            raise ValueError("grams")
        return {"kind": "meal", "title": "", "when": None, "grams": grams}
    if kind not in ("event", "task", "note") or not isinstance(title, str) or not 0 < len(title.strip()) <= 200:
        raise ValueError("card")
    when = None
    if day is not None and kind != "note":
        when = str(date.fromisoformat(day))
        if at is not None:
            when = datetime.combine(date.fromisoformat(day), time.fromisoformat(at)).strftime("%Y-%m-%dT%H:%M")
    if kind != "note":
        kind = "event" if when and "T" in when else "task"
    return {"kind": kind, "title": title.strip(), "when": when}


def instructions(now):
    return ("You file one request from the user. Answer with JSON only: "
            '{"type":"event"|"task"|"note"|"meal"|"none","title":string,"date":"YYYY-MM-DD"|null,'
            '"time":"HH:MM"|null,"grams":number|null}. "meal" is food eaten by the pet LouLou. '
            'Use "none" when the request is not about keeping a reminder, task, note or meal. '
            "Keep the title in the user's words, without the date. Now is " + now.strftime("%A %Y-%m-%d %H:%M") + ".")


def save(state, item, now, save_note):
    if item["kind"] == "meal":
        loulou.change(state, {"op": "save", "kind": "meal", "value": item["grams"], "moment": now.strftime("%Y-%m-%dT%H:%M")})
    elif item["kind"] == "note":
        save_note(item["title"])
    else:
        fields = {"op": "save", "kind": item["kind"], "title": item["title"], "notes": "", "category": "",
                  "project": "", "priority": "normal"}
        if item["kind"] == "event":
            end = datetime.fromisoformat(item["when"]) + timedelta(minutes=30)
            fields.update(start=item["when"], end=end.isoformat(timespec="minutes"), reminder=0, repeat="none")
        else:
            fields["due"] = item["when"] or ""
        planner.change(state, fields)


def capture(state, text, now, models, ask, save_note, log=lambda line: None):
    """Keep what the sentence asks for and return what Vi says, or None for an ordinary message."""
    item = parse(text, now)
    said = tidy(text)
    if item:
        log("Capture · fixed phrase, no model")
    else:
        if len(said) > MAX_ASKED or not re.match(TRIGGER, said, re.I):
            return None
        usable = False
        for model in models:
            started, outcome = clock.monotonic(), "failed"
            try:
                item = from_model(ask(model, [{"role": "system", "content": instructions(now)},
                                              {"role": "user", "content": said}]))
                usable, outcome = True, "answered"
                break
            except Exception as exc:     # an unreachable or muddled model: try the next one
                code = getattr(exc, "code", None)
                if code:
                    outcome = f"failed (HTTP {code}" + (", usage limit)" if code == 429 else ")")
                continue
            finally:              # the model and its time only, never the sentence
                log(f"Capture · {model} · {clock.monotonic() - started:.1f} s · {outcome}")
        if not item:
            return HELP if not usable and re.match(ASKS, said, re.I) else None
    try:
        save(state, item, now, save_note)
    except (planner.PlannerError, loulou.TrackerError):
        return HELP
    return random.choice(DONE)
