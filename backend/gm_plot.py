"""The hidden scenario of a campaign, written once before play, and the summaries of closed chapters."""
import base64
import json
import random

if __package__:
    from . import gm_dossiers, gm_lore
    from .common import AppError
    from .gm_start import plain
else:
    import gm_dossiers, gm_lore
    from common import AppError
    from gm_start import plain

TURNS_PER_CLUE = 8
TEXT = {"type": "string"}


def fields(**properties):
    return {"type": "object", "properties": properties, "required": list(properties)}


SCHEMA = fields(truth=TEXT, antagonist=fields(name=TEXT, wants=TEXT), clues={"type": "array", "minItems": 3, "maxItems": 5, "items": TEXT}, falseLead=TEXT)
SYSTEM = (
    "Write the hidden scenario of a solo campaign, for the game master only. In English, plain words, realistic and small in scale. "
    "truth: what is really happening behind start.hook and start.story, in two sentences, with a human reason. "
    "antagonist: one person with a name and an ordinary want, not a monster. clues: 3 to 5 things the character can see, hear or hold, from faint to clear. "
    "falseLead: one honest mistake. secrets are true facts of this period that nobody in play may state: let one of them be a distant cause, in your own words, never copied or explained. "
    "Never plan the major events of history. hero.instructions, then hero.bio, win over everything else. Stay inside the period."
)
SUMMARY = ("Summarise this closed chapter for the game master. Past tense, under 120 words. Keep names, places, promises, debts, injuries, "
           "who knows what, and what is still open. Invent nothing.")


def words(text):
    return plain(text).replace(",", " ").replace(".", " ").split()


def copied(text, secrets):
    """True when eight words in a row come from a secret card."""
    spoken = words(text)
    runs = {tuple(spoken[i:i + 8]) for i in range(len(spoken) - 7)}
    return any(tuple(row[i:i + 8]) in runs for row in map(words, secrets) for i in range(len(row) - 7))


def valid(raw):
    """The scenario with safe sizes, or None."""
    try:
        clues = [str(c).strip()[:200] for c in raw["clues"] if isinstance(c, str) and c.strip()][:5]
        plot = {"truth": raw["truth"].strip()[:600], "antagonist": {k: raw["antagonist"][k].strip()[:160] for k in ("name", "wants")},
                "clues": clues, "falseLead": raw["falseLead"].strip()[:300]}
    except (KeyError, TypeError, AttributeError):
        return None
    return plot if clues and plot["truth"] and plot["antagonist"]["name"] else None


def write(data, ask, cloud):
    dossier, start, hero = gm_dossiers.load(data.get("dossier")), data.get("start"), data.get("hero")
    if not dossier or not isinstance(start, dict) or not isinstance(hero, dict):
        raise AppError(400, "gm_request", "Invalid scenario request.")
    phase = dossier["start_phase"]
    hidden = [c["truth"] for c in dossier["cards"] if c.get("gm_only")]
    near = [c["truth"] for c in dossier["cards"] if c.get("gm_only") and phase in c["phases"]] or hidden
    payload = {"period": dossier["period"], "hero": {k: str(hero.get(k) or "")[:n] for k, n in (("species", 60), ("class", 60), ("bio", 1500), ("instructions", 800))},
               "start": {"world": (start.get("world") or {}).get("name"), "hook": (start.get("class") or {}).get("text"), "story": (start.get("story") or {}).get("seed"),
                         "names": [n["name"] for n in start.get("names") or []][:6]},
               "secrets": random.sample(near, min(len(near), 4 if cloud else 2))}
    for _ in range(2):
        plot = valid(ask(SYSTEM, payload, SCHEMA, 420))
        if plot:
            text = json.dumps(plot, ensure_ascii=False)
            if not copied(text, hidden) and not gm_lore.guard(dossier, phase, text, f"{hero.get('bio')} {hero.get('instructions')}")[0]:
                return {"plot": base64.b64encode(text.encode()).decode()}
    raise AppError(502, "gm_plot", "No hidden story could be written. The game starts without one.")


def view(encoded, turns, cloud):
    """What this scene may use. The narrator gets the next clue, never the whole file at once."""
    try:
        plot = valid(json.loads(base64.b64decode(encoded, validate=True)))
    except (ValueError, TypeError):
        return None
    if not plot:
        return None
    step = min((turns if type(turns) is int and turns > 0 else 0) // TURNS_PER_CLUE, len(plot["clues"]) - 1)
    who = plot["antagonist"]
    if not cloud:
        return {"antagonist": f"{who['name']}: {who['wants']}"[:120], "clue": plot["clues"][step][:120]}
    return {"truth": plot["truth"], "antagonist": who, "falseLead": plot["falseLead"], "found": plot["clues"][:step], "clue": plot["clues"][step]}


def chapter(data, ask, cloud):
    dossier, scenes = gm_dossiers.load(data.get("dossier")), data.get("scenes")
    if not dossier or not isinstance(scenes, list) or not scenes or len(json.dumps(scenes)) > 60000:
        raise AppError(400, "gm_request", "Invalid chapter request.")
    summary = ask(SUMMARY, {"language": data.get("language"), "scenes": scenes}, fields(summary=TEXT), 260).get("summary")
    if not isinstance(summary, str) or not summary.strip():
        raise AppError(502, "gm_turn", "No chapter summary was written.")
    return {"summary": summary.strip()[:1200]}
