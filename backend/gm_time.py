"""Game time and major events of a period. Code owns both; the narrator only hears about them."""
import re

if __package__:
    from .gm_intent import wanted
    from .gm_start import plain
else:
    from gm_intent import wanted
    from gm_start import plain

DAY = 1440
START = 18 * 60          # Day 1, 18:00: what is dated day 0 has just happened.
EVENT_HOUR = 9
NEAR = 5 * DAY           # A success can only touch the next event this close to it.
DELAY, RELIEF = 15, 10   # Days gained by a delay, and by a prevented incident in the Cold War.
RESULTS = ("prevented", "delayed", "changed")

# Where a ship is between two worlds.
VOID = "Hyperspace"
# Ring of each world, Core 0 to far Rim 4. Invented for play: the dossiers give no distances.
RING = {"Coruscant": 0, "Alderaan": 0, "Duro": 0, "Tython": 0, "Corellia": 0, "Foerost": 1, "Arkania": 1, "Balmorra": 1,
        "Kashyyyk": 2, "Ithor": 2, "Manaan": 2, "Iridonia": 2, "Onderon": 3, "Dxun": 3, "Nar Shaddaa": 3, "Hutta": 3,
        "Ord Mantell": 3, "Quesh": 3, "Taris": 4, "Telos": 4, "Dantooine": 4, "Korriban": 4, "Rodia": 4, "Ryloth": 4,
        "Cathar": 4, "Cadomai": 4, "Tatooine": 4, "Voss": 4, "Dromund Kaas": 4, "Hoth": 4, "Belsavis": 4, "Serroco": 4,
        "Vanquo": 4, "Jebble": 4, "Flashpoint Station": 4, "Malachor": 4, "Csilla": 4, VOID: 2}
ALIAS = {"dreshdae": "Korriban", "ahto city": "Manaan", "kaas city": "Dromund Kaas", "kaas": "Dromund Kaas", "iziz": "Onderon", "hyperespace": VOID}
WORLDS = {**{plain(name): name for name in RING}, **ALIAS}

MOVE = r"(?:walk|stroll|march|make (?:my|our) way|head(?: back)? to|go(?: back)? to|goes to|return to|marche|vais (?:a|au|aux|jusqu)|retourne|rejoins|me rends)"
TALK = re.compile(r"\?|^\W*(?:i|je|j')\s*(?:ask|tell|say|explain|answer|discuss|demande|dis|raconte|explique|reponds|parle)\b|^\s*[\"“«]")
WAIT = re.compile(r"\b(?:wait|rest|stay|sleep|lie low|lay low|hide|train|work|later|let|attends?|reste|repose|dors|cache|entraine|travaille|patiente|plus tard|laisse)\b")
PAUSE = re.compile(r"^\W*(?:i |we |je |j'|nous )?(?:wait|rest|train|lie low|lay low|let time pass|attends|patiente|me repose|m'entraine)\b")
MORNING = re.compile(r"\b(?:until (?:the )?(?:next )?(?:morning|dawn|sunrise)|jusqu'(?:au (?:petit )?matin|a l'aube))\b")
SLEEP = re.compile(r"\b(?:sleep|go to bed|for the night|long rest|dors|dormir|me couche|pour la nuit)\b")
TRAVEL = re.compile(r"\b(?:travel|fly|jump|sail|set course|head|leave for|go to|return to|shuttle to|ship to|transport to|"
                    r"voyage|vole|pars|rejoins|cap sur|vais a|retourne|embarque|decolle)\b")
# The longest name first: "kaas" is also the end of "dromund kaas".
NAMED = re.compile(r"(?<!\w)(?:" + "|".join(re.escape(key) for key in sorted(WORLDS, key=len, reverse=True)) + r")(?!\w)")
LEAVE = re.compile(r"\b(?:leave|leaving|quitte|quittons|quitter) (?=(?:the planet |la planete )?" + NAMED.pattern + ")")
# What stands just before a world: where one goes, or where one comes from. "a" is only a direction in French.
PLANET = r"\s*(?:(?:the |la )?(?:planete?|moon|lune)(?: of| de)? )?$"
TOWARDS = re.compile(r"\b(?:to|for|towards?|vers|pour|jusqu'a)\b" + PLANET)
TOWARDS_A = re.compile(r"\ba\b" + PLANET)
AWAY = re.compile(r"(?:\b(?:from|depuis|loin de|leave|leaving|quitte|quittons|quitter)|\b(?:voyage|vole|pars|decolle|embarque|retourne) de)\b" + PLANET)
ENGLISH = re.compile(r"\b(?:i|we|my|our|the)\b")
JUMP = re.compile(r"\b(?:(?:engage|activate|punch|hit|trigger|fire up|active|enclenche|lance) (?:the |l')?hyper\w+|(?:jump|leap|escape|flee)(?: in)?(?:to)? (?:hyperspace|lightspeed|light speed)|"
                  r"make the jump|enter hyperspace|(?:passe|saute|entre) (?:en|dans l')\s?hyperespace)\b")
WALK = re.compile(r"\b" + MOVE + r"\b")
RIDE = re.compile(r"\b(?:(?:take|ride|drive|catch|prends|conduis) (?:\w+ ){0,3}(?:speeder|taxi|tram|airbus|swoop|train|shuttle|navette)|" + MOVE + r"\b.*\b(?:across (?:the )?(?:city|town|district)|(?:upper|lower) city|a travers la ville)|traverse la ville|cross the (?:city|town))\b")
HIKE = re.compile(r"\b(?:hike|trek|randonnee|" + MOVE + r"\b.*\b(?:through|across|dans|a travers) (?:the |la |le |les )?(?:forest|jungle|desert|swamps?|mountains?|foret|marais|montagnes?))\b")
# Things one reaches in a few steps.
STEPS = re.compile(r"\b(?:doors?|window|table|counter|bar|booth|console|cockpit|chair|seat|bed|corner|stairs|ladder|ramp|lift|him|her|them|porte|fenetre|comptoir|siege|lit|lui|elle|echelle)\b")
SEARCH = re.compile(r"\b(?:search|investigate|examine|inspect|repair|study|explore|follow|fouille|enquete|examine|inspecte|repare|etudie|explore)\b")
# "Je suis" is "I am" far more often than "I follow".
FOLLOW = re.compile(r"\b(?:le|la|les) suis\b|\bsuis\b[^,.;]*(?:\b(?:a distance|de loin|discretement)\b|\bjusqu')|"
                    r"\bsuis (?:la|une|cette|leurs?|sa|ses|son|des|les) (?:\w+ )?(?:traces?|pistes?)\b")
SPAN = re.compile(r"\b(\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten|une?|deux|trois|quatre|cinq|sept|huit|neuf|dix)\s+"
                  r"(minutes?|hours?|heures?|days?|jours?|weeks?|semaines?|months?|mois)\b")
NUMBERS = {w: n for n, words in enumerate(("", "a an one un une", "two deux", "three trois", "four quatre", "five cinq", "six",
                                           "seven sept", "eight huit", "nine neuf", "ten dix")) for w in words.split()}
UNITS = {"m": 1, "h": 60, "d": DAY, "j": DAY, "w": 7 * DAY, "s": 7 * DAY}


def world_in(text):
    """The first known world named in a text. Hyperspace only counts when no world is named."""
    text, found = plain(text), []
    for key, name in WORLDS.items():
        hit = re.search(r"(?<!\w)" + re.escape(key) + r"(?!\w)", text)
        if hit:
            found.append((name == VOID, hit.start(), -len(key), name))
    return min(found)[3] if found else None


def trip(origin, target):
    """Minutes from one world to another: 2 to 10 hours, or 1 to enter hyperspace."""
    if origin == target or target == VOID:
        return 45 if origin == target else 60
    return 120 * (1 + abs(RING[target] - RING.get(origin, 2)))


def talks(action):
    """True for words only. A question mark counts even next to what the player refuses."""
    return bool(TALK.search(plain(action)) or TALK.search(wanted(action)))


def bound(text, start=0):
    """The world a trip leads to: one introduced by "to", else one that is not where the player leaves from."""
    clear, french, other = [], [], []
    for hit in NAMED.finditer(text, start):
        before, name = text[:hit.start()], WORLDS[hit[0]]
        if name == VOID or AWAY.search(before):
            continue
        group = clear if TOWARDS.search(before) else french if TOWARDS_A.search(before) and not ENGLISH.search(before) else other
        group.append(name)
    return next(iter(clear + french + other), None)


def destination(action):
    """The world a player sets out for, or None."""
    text = wanted(action)
    if talks(action):
        return None
    if JUMP.search(text):
        return bound(text) or VOID
    moves = [move.start() for move in (TRAVEL.search(text), LEAVE.search(text)) if move]
    return bound(text, min(moves)) if moves else None


def asks(action):
    """True for a plain question, which needs no roll."""
    return bool(re.search(r"\?\s*$|^\W*(?:i|je) (?:ask|demande)\b.*\b(?:what|who|where|when|why|how|which|if|whether|quoi|que|qui|ou|quand|pourquoi|comment|si|quel\w*)\b", plain(action)))


def waits(action):
    """True when the player lets time pass on purpose."""
    text = wanted(action)
    return not talks(action) and bool(MORNING.search(text) or (SPAN.search(text) and WAIT.search(text)))


def elapsed(action, world, context, now=START):
    """Minutes an action takes. Most take one: a scene is a moment, not an hour."""
    if context.get("opening"):
        return 0
    if context.get("continuing"):
        return 1
    if context.get("downfall"):
        return 480
    text = wanted(action)
    if talks(action):
        return 1
    if waits(action) and MORNING.search(text):
        return (8 * 60 - now) % DAY or DAY
    if waits(action):
        span = SPAN.search(text)
        size = 30 * DAY if span[2].startswith("mo") else UNITS[span[2][0]]
        return min(60 * DAY, (NUMBERS.get(span[1]) or int(span[1])) * size)
    if SLEEP.search(text):
        return 480
    target = destination(action)
    if target:
        return trip(world, target)
    resolution = context.get("resolution")
    outcomes = resolution.get("outcomes") if isinstance(resolution, dict) else None
    if isinstance(outcomes, list) and outcomes and isinstance(outcomes[0], dict) and outcomes[0].get("skill") in ("blasters", "melee"):
        return 1
    if RIDE.search(text):
        return 45
    if HIKE.search(text):
        return 30
    if WALK.search(text) and not STEPS.search(text):
        return 15
    if SEARCH.search(text) or FOLLOW.search(text):
        return 15
    return 30 if PAUSE.search(text) else 1


def upcoming(dossier, state):
    done = {row["id"] for row in state["done"]}
    return next((event for event in dossier["events"] if event["id"] not in done), None)


def moment(dossier, state):
    """Minute of the next event. A moved event can never fall in the past."""
    event = upcoming(dossier, state)
    return None if event is None else max(state["minute"], (event["day"] + state["shift"]) * DAY + EVENT_HOUR * 60)


def happened(state):
    return {row["id"] for row in state["done"] if row["result"] in ("happened", "changed")}


def phase(dossier, state):
    done = {row["id"] for row in state["done"]}
    return max([dossier["start_phase"]] + [event["phase"] for event in dossier["events"] if event["id"] in done])


def label(dossier, state):
    n, minute = phase(dossier, state), state["minute"]
    dates = next((p.get("dates", "") for p in dossier["phases"] if p["n"] == n), "")
    # Only a calendar people of the period use themselves.
    year = dates.capitalize() + " after the Treaty · " if re.fullmatch(r"year \d+", dates) else ""
    place = " · " + state["world"] if state["world"] else ""
    return f"{year}Day {minute // DAY + 1} · {minute % DAY // 60:02d}:{minute % 60:02d}{place}"


def stamp(dossier, state):
    return {**state, "label": label(dossier, state), "over": upcoming(dossier, state) is None}


def begin(dossier, world=""):
    done = [{"id": e["id"], "result": "happened"} for e in dossier["events"] if e["day"] == 0]
    return stamp(dossier, {"minute": START, "shift": 0, "world": world_in(world) or "", "done": done, "deadlines": []})


def clean(dossier, raw, world=""):
    """Read the clock kept by the page. Anything unreadable starts a new one."""
    try:
        known = {event["id"] for event in dossier["events"]}
        done = [{k: str(row[k])[:200] for k in ("id", "result", "how") if k in row} for row in raw["done"]]
        dues = [{"text": str(d["text"])[:100], "at": d["at"]} for d in raw["deadlines"][:4]]
        numbers = [raw["minute"], raw["shift"]] + [d["at"] for d in dues]
        if (not all(type(n) is int and abs(n) < 10 ** 7 for n in numbers) or raw["minute"] < 0
                or len({row["id"] for row in done}) != len(done)
                or not all(row["id"] in known and row["result"] in ("happened", "prevented", "changed") for row in done)):
            raise ValueError
        place = raw.get("world")
        return stamp(dossier, {"minute": raw["minute"], "shift": raw["shift"], "world": place if place in RING else "", "done": done, "deadlines": dues})
    except (KeyError, TypeError, ValueError, AttributeError):
        return begin(dossier, world)


def advance(dossier, state, minutes):
    """Move time forward. Stops at the next event, so at most one happens per turn."""
    target, stop, fired = state["minute"] + max(0, minutes), moment(dossier, state), None
    if stop is not None and minutes > 0 and target >= stop:
        target, fired = stop, upcoming(dossier, state)
    dues = [d for d in state["deadlines"] if d["at"] >= target - DAY]
    return stamp(dossier, {**state, "minute": target, "deadlines": dues}), fired


def settle(dossier, state, fired, report=None, success=False):
    """Record what became of the next event. Only a recorded success can turn it."""
    event = fired or upcoming(dossier, state)
    result = report.get("result") if isinstance(report, dict) else None
    near = event is not None and (fired or moment(dossier, state) - state["minute"] <= NEAR)
    if not (near and success and result in RESULTS):
        if not fired:
            return state
        return stamp(dossier, {**state, "done": state["done"] + [{"id": event["id"], "result": "happened"}]})
    if result == "delayed":
        return stamp(dossier, {**state, "shift": state["shift"] + DELAY})
    how = str(report.get("how") or "").strip()[:200]
    relief = RELIEF if result == "prevented" and dossier.get("period") == "Galactic Cold War" else 0
    return stamp(dossier, {**state, "shift": state["shift"] + relief,
                           "done": state["done"] + [{"id": event["id"], "result": result, **({"how": how} if how else {})}]})


def hurry(dossier, state):
    """A full threat clock cuts the wait before the next event by a third."""
    stop = moment(dossier, state)
    cut = 0 if stop is None else (stop - state["minute"]) // DAY // 3
    return stamp(dossier, {**state, "shift": state["shift"] - cut})


def learn(state, deadline):
    """Keep a deadline the character has just heard of."""
    text = deadline.get("text") if isinstance(deadline, dict) else None
    hours = deadline.get("hours") if isinstance(deadline, dict) else None
    if not isinstance(text, str) or not text.strip() or type(hours) not in (int, float) or not 0 < hours <= 24 * 60:
        return state
    row = {"text": text.strip()[:100], "at": state["minute"] + round(hours * 60)}
    return {**state, "deadlines": ([d for d in state["deadlines"] if plain(d["text"]) != plain(row["text"])] + [row])[-4:]}


def arrive(dossier, state, location):
    """Follow the scene to another world. An unannounced trip still takes its time."""
    world = world_in(location)
    if not world or world == state["world"]:
        return state
    stop, spent = moment(dossier, state), trip(state["world"], world) if state["world"] else 0
    minute = state["minute"] + spent if stop is None else max(state["minute"], min(state["minute"] + spent, stop - 5))
    return stamp(dossier, {**state, "world": world, "minute": minute})


def span(minutes):
    if minutes >= 2 * DAY:
        return f"{minutes // DAY} days"
    return f"{round(minutes / 60)} h" if minutes >= 60 else f"{max(1, minutes)} min"


def brief(dossier, state, fired):
    """What the narrator may know: the past, now, and only the next event."""
    names = {event["id"]: event for event in dossier["events"]}
    hour = state["minute"] % DAY // 60
    part = "night" if hour < 6 or hour >= 22 else "morning" if hour < 12 else "afternoon" if hour < 18 else "evening"
    view = {"now": f"{label(dossier, state)}, {part}",
            "past": [names[row["id"]]["name"] + ("" if row["result"] == "happened" else f" ({row['result']}: {row.get('how', '')})") for row in state["done"][-3:]]}
    if fired:
        view["today"] = {"event": fired["name"], "ifNobodyActs": fired["if_nobody_acts"]}
        state = {**state, "done": state["done"] + [{"id": fired["id"], "result": "happened"}]}
    following = upcoming(dossier, state)
    if following:
        view["next"] = {"event": following["name"], "in": span(moment(dossier, state) - state["minute"])}
    ahead = [f"{d['text']}: in {span(d['at'] - state['minute'])}" for d in state["deadlines"] if d["at"] > state["minute"]]
    missed = [d["text"] for d in state["deadlines"] if d["at"] <= state["minute"]]
    return {k: v for k, v in {**view, "deadlines": ahead, "missed": missed}.items() if v}
