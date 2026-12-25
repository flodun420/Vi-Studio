"""The draw behind "Your start". Code picks from the dossier; the player keeps, changes or removes each line."""
import copy
import random
import re
import unicodedata

if __package__:
    from . import gm_names
else:
    import gm_names

LINES = ("mood", "world", "class", "species", "memory", "story")
# The answers of "Your adventure". A row may list some: "company" and "ties" keep it from a hero who
# answered something else, "focus" says what it leans towards. No list fits every hero.
ANSWERS = {
    "focus": ("Exploration", "Espionage", "Survival", "Political intrigue", "The Force", "Underworld"),
    "ties": ("Independent", "Local community", "Military command", "Criminal syndicate", "A Force tradition"),
    "company": ("Alone", "A trusted companion", "A small crew", "An uneasy ally"),
}
# Used when a period has no story types of its own.
STORIES = [
    {"id": "investigation", "name": "The investigation", "seed": "Something happened here. Everyone saw part of it, and nobody tells the same part.", "focus": ["Espionage", "Exploration"]},
    {"id": "escape", "name": "The escape", "seed": "Getting out is possible. Getting out with everyone is not, unless somebody has a better idea.", "focus": ["Survival"]},
    {"id": "heist", "name": "The heist", "seed": "What everyone needs is under guard, and one of the guards would like to talk.", "focus": ["Underworld"]},
    {"id": "siege", "name": "The siege", "seed": "The place holds for a few days. The argument inside is as dangerous as the enemy outside.", "focus": ["Survival", "Political intrigue"]},
    {"id": "trial", "name": "The trial", "seed": "A judgment is near. The hero knows something that helps the wrong person.", "focus": ["Political intrigue"]},
    {"id": "rescue", "name": "The rescue", "seed": "Someone must be brought back, and they have reasons to stay.", "focus": ["Survival"]},
    {"id": "workshop", "name": "The project", "seed": "A few people are building something useful together. It could work, if they agreed on what it is for."},
    {"id": "voyage", "name": "The voyage", "seed": "The place at the end of the trip matters less than who gets off on the way.", "focus": ["Exploration"]},
    {"id": "legend", "name": "The legend", "seed": "A local story is told in four versions. One of them can be visited.", "focus": ["Exploration", "The Force"]},
    {"id": "festival", "name": "The festival", "seed": "The whole district prepares for one evening. It means something different to each family."},
    {"id": "rivalry", "name": "The rivalry", "seed": "Somebody wants the same thing as the hero, plays fair, and is slightly ahead.", "focus": ["Underworld"]},
]
# How the first scene feels. Danger is one case among ten.
MOODS = [
    {"id": "ordinary", "name": "An ordinary day", "text": "A normal working day. Nothing is wrong. One small detail is out of place, and it can wait."},
    {"id": "arrival", "name": "An arrival", "text": "The character has just arrived in a place they do not know, with time to look around."},
    {"id": "journey", "name": "On the road", "text": "The character is travelling with other people. The trip is long, and somebody has brought too much food.",
     "company": ["A trusted companion", "A small crew", "An uneasy ally"]},
    {"id": "party", "name": "A celebration", "text": "People are celebrating something. The character is a guest, and is expected to join in."},
    {"id": "discovery", "name": "A discovery", "text": "The character finds something beautiful or strange. Nobody else has noticed it, and nobody is after it."},
    {"id": "friend", "name": "An old friend", "text": "The character meets somebody they are glad to see. They want nothing except to talk."},
    {"id": "contest", "name": "A game", "text": "A friendly contest is about to begin: a race, a bet, a cooking match. Winning is not vital, but people do care."},
    {"id": "puzzle", "name": "A small puzzle", "text": "Something harmless makes no sense. Working it out would be fun, and nobody is in a hurry."},
    {"id": "alone", "name": "A quiet moment", "text": "The character is alone, in a place they like, with a decision they have been putting off."},
    {"id": "danger", "name": "Sudden danger", "text": "Something goes wrong in the first minute, and the character is close enough to matter."},
]
# For a class the player invented, or one the period has nothing for.
ANYONE = [
    {"id": "any_letter", "text": "A letter has followed you across three addresses. It is an invitation, and the date is tomorrow."},
    {"id": "any_shop", "text": "You have been left in charge of a friend’s shop for a week. It sells something you know nothing about."},
    {"id": "any_map", "text": "You bought an old star chart for its frame. One of the places on it is real, and it is close.", "focus": ["Exploration"]},
    {"id": "any_record", "text": "You hold a small local record nobody else cares about. Somebody has just come to beat it, politely."},
    {"id": "any_teacher", "text": "The person who taught you everything has retired here. They say you still do it wrong, and they may be right."},
    {"id": "any_animal", "text": "An animal has decided that you are its home. It is not a rare one, and it does not listen."},
    {"id": "any_signal", "text": "Every night, at the same hour, your receiver picks up someone playing music very badly. Tonight they got better."},
    {"id": "any_job", "text": "You have accepted an easy job in a place where everyone is oddly cheerful. The pay is honest."},
    {"id": "any_double", "text": "People here greet you warmly by another name. Whoever it belongs to was clearly well liked."},
    {"id": "any_expedition", "text": "A small expedition has one place left. The others are amateurs, and they are very well prepared.", "focus": ["Exploration"]},
]
# Themes that make two games feel alike: what the narrator reads, and how to spot them.
MOTIFS = {
    "debt": ("a debt to repay", r"\b(?:debts?|owes?)\b"),
    "cargo": ("a suspicious cargo", r"\b(?:cargo|crates?|suitcases?|convoy|contraband|false bottom)\b"),
    "papers": ("forged or secret papers", r"\b(?:papers|forged|permit|certificate|false identit\w+|invasion plans)\b"),
    "betrayal": ("a friend who betrayed the hero", r"\b(?:betray\w*|sold|selling you|traitor|spy)\b"),
    "hunted": ("a chase or an arrest", r"\b(?:arrest\w*|hunt\w*|target|contract|wanted)\b"),
    "plea": ("a stranger who needs the hero", r"\b(?:begs?|asks? (?:you )?for help|promised|passenger|protect)\b"),
}
CLASSES = {"republic medic": "medic", "imperial spy": "imperial agent"}


def plain(text):
    text = unicodedata.normalize("NFD", str(text or ""))
    return "".join(c for c in text if not unicodedata.combining(c)).casefold().replace("’", "'")


def kind(name):
    name = plain(name).strip()
    return CLASSES.get(name, name)


def places(world):
    """The proper names a player would type for a world: "Dreshdae, on Korriban" gives both."""
    skip = {"The", "Customs", "Senate", "City", "Station"}
    return [w for w in re.findall(r"[A-Z][\w-]{3,}", world) if w not in skip]


def named_world(rows, *texts):
    """The first world the player wrote about. Instructions are read before the biography."""
    for text in texts:
        found = []
        for row in rows:
            for place in places(row["world"]):
                hit = re.search(r"(?<!\w)" + re.escape(plain(place)) + r"(?!\w)", plain(text))
                if hit:
                    found.append((hit.start(), rows.index(row)))
        if found:
            return rows[min(found)[1]]
    return None


def edited(dossier, changes):
    """The dossier with the player's own contexts. The original is never touched."""
    if not isinstance(changes, dict) or not any(changes.get(k) for k in ("off", "text", "added")):
        return dossier
    dossier = copy.deepcopy(dossier)
    off = set(x for x in changes.get("off") or [] if isinstance(x, str))
    text = changes.get("text") if isinstance(changes.get("text"), dict) else {}
    contexts = dossier["contexts"]
    # A class whose situations are all switched off stays without one.
    contexts["known"] = sorted({row["for"] for row in contexts["texts"] if row["category"] == "class"})
    for key in ("texts", "memories"):
        rows = [row for row in contexts.get(key, []) if row["id"] not in off]
        for row in rows:
            new = text.get(row["id"])
            if isinstance(new, str) and new.strip():
                row["text"] = new.strip()[:400]
        if key in contexts:
            contexts[key] = rows
    for row in (changes.get("added") or [])[:60]:
        if isinstance(row, dict) and row.get("category") in ("class", "species") and all(
                isinstance(row.get(k), str) and row[k].strip() for k in ("id", "for", "text")):
            contexts["texts"].append({"id": row["id"][:60], "category": row["category"], "topic": row["id"][:60],
                                      "for": row["for"].strip()[:60], "text": row["text"].strip()[:400]})
    return dossier


def allowed(row, phase, species, klass, happened=()):
    if row.get("phases") and phase not in row["phases"]:
        return False
    if row.get("before_event") in happened or (row.get("after_event") and row["after_event"] not in happened):
        return False
    return not {kind(x) for x in row.get("excludes", [])} & {kind(species), kind(klass)}


def answer(hero, key):
    """What the player answered, or None when it is left to the Game Master."""
    value = hero.get(key)
    return value if isinstance(value, str) and value in ANSWERS[key] else None


def fitting(rows, hero):
    """The rows that do not contradict who is with the hero, or whom they answer to."""
    said = [(key, answer(hero, key)) for key in ("company", "ties")]
    return [row for row in rows if all(not value or not row.get(key) or value in row[key] for key, value in said)]


def leans(row, focus):
    return focus in (row.get("focus") or [])


def pick(rows, log, key, rng, games=3, focus=None):
    """Prefer a line the last games did not use, then what draws the player, then new themes."""
    recent, tired = {row.get(key) for row in log[-games:]}, worn(log)
    fresh = [row for row in rows if row["id"] not in recent] or rows
    fresh = [row for row in fresh if leans(row, focus)] or fresh
    other = [row for row in fresh if not set(motifs(row.get("text"))) & tired]
    return rng.choice(other or fresh) if rows else None


def motifs(*texts):
    text = " ".join(str(t or "") for t in texts)
    return [name for name, (_, rule) in MOTIFS.items() if re.search(rule, text, re.I)]


def worn(log):
    """Themes of the last three games."""
    return {m for row in log[-3:] for m in (row.get("motifs") if isinstance(row.get("motifs"), list) else []) if isinstance(m, str) and m in MOTIFS}


def finish(start, log):
    """Note the themes of this start, and those of the last games it should stay away from."""
    own = motifs(*((start.get(k) or {}).get("text") for k in ("class", "species")))
    return {**start, "motifs": own, "avoid": [MOTIFS[m][0] for m in MOTIFS if m in worn(log) and m not in own]}


def _world(dossier, hero, log, rng, avoid=None):
    lists = dossier["starting_worlds"]
    rows = [{**w, "home": True} for w in lists["worlds"]] + lists.get("class_worlds", [])
    chosen = None if avoid else named_world(rows, hero.get("instructions"), hero.get("bio"))
    if chosen:
        return {"name": chosen["world"], "opening": chosen["opening"], "from": "you"}
    last = {avoid} if avoid else {log[-1].get("world")} if log else set()
    home = [w for w in lists["worlds"] if kind(w["species"]) == kind(hero.get("species")) and w["world"] not in last]
    trade = [w for w in lists.get("class_worlds", []) if kind(w["class"]) == kind(hero.get("class")) and w["world"] not in last]
    taken = {w["world"] for w in home + trade}
    others = [w for w in rows if w["world"] not in last and w["world"] not in taken]
    roll = rng.random()
    if home and roll < .6:
        found, source = rng.choice(home), "home"
    elif trade and roll >= .6 and roll < .85:
        found, source = rng.choice(trade), "class"
    else:
        found, source = rng.choice(others or home or trade), "elsewhere"
    return {"name": found["world"], "opening": found["opening"], "from": source}


def _contexts(dossier, hero, category):
    """Every situation this hero may get."""
    species, klass = hero.get("species"), hero.get("class")
    if category == "species" and [kind(species), kind(klass)] in [[kind(a), kind(b)] for a, b in dossier["contexts"].get("excluded_pairs", [])]:
        return []
    own = species if category == "species" else klass
    rows = [t for t in dossier["contexts"]["texts"] if t["category"] == category and kind(t["for"]) == kind(own)
            and allowed(t, dossier.get("start_phase"), species, klass)]
    known = {kind(name) for name in dossier["contexts"].get("known", [])} | {kind(t["for"]) for t in dossier["contexts"]["texts"] if t["category"] == "class"}
    if category != "class":
        return fitting(rows, hero)
    if not rows and kind(own) not in known:
        rows = ANYONE
    # A hero nothing of their class fits still gets a situation.
    return fitting(rows, hero) or (fitting(ANYONE, hero) if rows else [])


def _context(dossier, hero, category, log, rng, topics=(), avoid=None):
    rows = [t for t in _contexts(dossier, hero, category) if (t.get("topic") is None or t["topic"] not in topics) and t["id"] != avoid]
    found = pick(rows, log, category, rng, focus=answer(hero, "focus") if category == "class" else None)
    return found and {"id": found["id"], "text": found["text"]}


def _memories(dossier, hero):
    rows = [m for m in dossier["contexts"].get("memories", []) if allowed(m, dossier.get("start_phase"), hero.get("species"), hero.get("class"))]
    return fitting(rows, hero)


def _remember(dossier, found):
    return found and {"id": found["id"], "text": found["text"], "title": dossier["contexts"].get("memories_title") or "A memory of the last war"}


def _memory(dossier, hero, log, rng, avoid=None):
    return _remember(dossier, pick([m for m in _memories(dossier, hero) if m["id"] != avoid], log, "memory", rng))


def _mood(hero, log, rng, avoid=None):
    found = pick([m for m in fitting(MOODS, hero) if m["id"] != avoid], log, "mood", rng, 6)
    return {k: found[k] for k in ("id", "name", "text")}


def _stories(dossier, hero):
    return fitting(dossier.get("story_types") or STORIES, hero)


def _story(dossier, hero, log, rng, avoid=None):
    rows = [s for s in _stories(dossier, hero) if s["id"] != avoid]
    found = pick(rows, log, "story", rng, focus=answer(hero, "focus"))
    return found and {k: found[k] for k in ("id", "name", "seed")}


def topic(dossier, line):
    return {t.get("topic") for t in dossier["contexts"]["texts"] if line and t["id"] == line.get("id")}


def draw(dossier, hero, log, rng=None):
    """The class context leads. The species context never repeats its topic."""
    rng = rng or random.SystemRandom()
    lead = _context(dossier, hero, "class", log, rng)
    return finish({"mood": _mood(hero, log, rng), "world": _world(dossier, hero, log, rng), "class": lead,
            "species": _context(dossier, hero, "species", log, rng, topic(dossier, lead)),
            "memory": _memory(dossier, hero, log, rng), "story": _story(dossier, hero, log, rng),
            "names": gm_names.suggest(hero.get("species"), rng, [n for row in log for n in row.get("names", [])])}, log)


def change(dossier, hero, start, line, log, rng=None):
    """Draw one line again. The other lines stay as they are."""
    rng = rng or random.SystemRandom()
    old = start.get(line) or {}
    avoid = old.get("name") if line == "world" else old.get("id")
    if line == "world":
        new = _world(dossier, hero, log, rng, avoid or "none")
    elif line in ("class", "species"):
        other = start.get("species" if line == "class" else "class")
        new = _context(dossier, hero, line, log, rng, topic(dossier, other), avoid)
    elif line == "mood":
        new = _mood(hero, log, rng, avoid)
    elif line == "memory":
        new = _memory(dossier, hero, log, rng, avoid)
    else:
        new = _story(dossier, hero, log, rng, avoid)
    return finish({**start, line: new or start.get(line)}, log)


def _worlds(dossier):
    lists = dossier["starting_worlds"]
    return list({w["world"]: w for w in lists.get("class_worlds", []) + lists["worlds"]}.values())


def options(dossier, hero, line):
    """Everything the player may choose for one line. A story type only gives its name."""
    if line == "world":
        return [{"id": w["world"], "name": w["world"], "text": w["opening"]} for w in _worlds(dossier)]
    if line == "story":
        rows = _stories(dossier, hero)
    else:
        rows = fitting(MOODS, hero) if line == "mood" else _memories(dossier, hero) if line == "memory" else _contexts(dossier, hero, line)
    rows = sorted(rows, key=lambda r: not leans(r, answer(hero, "focus")))
    if line == "story":
        return [{"id": s["id"], "name": s["name"], "text": ""} for s in rows]
    return [{"id": r["id"], "name": r.get("name", ""), "text": r["text"]} for r in rows]


def choose(dossier, hero, start, line, wanted, log):
    """The start with the player's own choice on one line, or None."""
    row = next((r for r in options(dossier, hero, line) if r["id"] == wanted), None)
    if row is None:
        return None
    if line == "world":
        new = {"name": row["id"], "opening": row["text"], "from": "you"}
    elif line == "story":
        new = next({k: s[k] for k in ("id", "name", "seed")} for s in dossier.get("story_types") or STORIES if s["id"] == wanted)
    elif line == "memory":
        new = _remember(dossier, row)
    else:
        new = row if line == "mood" else {"id": row["id"], "text": row["text"]}
    return finish({**start, line: new}, log)


def record(start):
    """What the next games should avoid. Identifiers, a world and names only."""
    row = {key: (start.get(key) or {}).get("name" if key == "world" else "id") for key in LINES}
    return {**row, "motifs": start.get("motifs") or [], "names": [p["name"] for p in start.get("names") or []]}
