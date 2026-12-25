"""One narrated turn inside a period: what goes out, and what is kept from the reply."""
if __package__:
    from . import gm_dossiers, gm_lore, gm_plot, gm_scene, gm_time
else:
    import gm_dossiers, gm_lore, gm_plot, gm_scene, gm_time

# For a period without its own advice.
CRAFT = ["Give each important character one habit, one worry and one thing they will not say.",
         "Show the war through prices, queues, letters and empty chairs before showing it through battles.",
         "Let people be wrong, and let them have a good reason.",
         "When a choice matters, give each side a real cost. Most choices may be small.",
         "Let quiet scenes stay quiet. One precise detail is enough."]
# What a narrator writes when nobody asks for anything else.
STOCK = (" Unless start, biography or the player asks for it, do not open on a stranger with a secret, a suspicious cargo, forged papers, a debt,"
         " or guards about to arrive.")
# The usual instructions push every scene towards danger. A period game follows its own mood.
CALMER = (("Start or continue in the middle of the action. ", "Follow the pace the player sets. Not every turn needs a threat. Most people want nothing from the character: "
           "let some be busy, kind, funny or indifferent. "),
          ("Give 4 to 7 distinct actionable choices. ", "Give 4 to 7 distinct actionable choices, among them one calm or curious, one that refuses or leaves, and at most two dangerous. "),
          ("an immediate objective, return", "a small first aim, return"),
          ("why they are here and what they stand to lose, ", "and why they are here, "),
          ("End at a meaningful decision before the player acts. ", "End where the player is free to choose what to do. "),
          ("Give immediate stakes. ", "Follow start.mood. "))
HELD = ("dossier", "time", "threatFull", "plot", "callback", "secret", "calm")
# After a few quiet turns, one of these, in turn. Most are no threat.
QUIET = 2
NEWS = ("someone present says plainly what they want, or answers what they avoided so far",
        "a person nobody expected comes in, with business of their own",
        "a message, a letter or a piece of news reaches the character and changes their plans",
        "someone makes a real offer or an invitation, with a price or a time limit",
        "a small practical trouble needs a decision now",
        "the character learns something true about this place or a person here",
        "someone does an unexpected kindness, or something funny happens, and it brings people closer",
        "a consequence of something the character did earlier shows up")
# What the page writes when the player typed nothing.
UNASKED = ("Continue after the latest recorded roll.", "Wake up after the fall.", "Open the first scene.")


def news(turn):
    return NEWS[(turn if type(turn) is int else 0) % len(NEWS)]


class Turn:
    """Built before the request. `close` turns the reply into the new clock."""

    def __init__(self, dossier, context, held, cloud, trace):
        start = context.get("start") if isinstance(context.get("start"), dict) else {}
        world = (start.get("world") or {}).get("name", "")
        self.dossier, self.cloud, self.owed = dossier, cloud, False
        self.state = gm_time.clean(dossier, held["time"], world)
        self.spent = held["threatFull"] is True and not self.state["over"]
        if self.spent:
            self.state = gm_time.hurry(dossier, self.state)
        action = context.get("action")
        minutes = gm_time.elapsed(action, self.state["world"], context, self.state["minute"] % gm_time.DAY)
        told = not (context.get("opening") or context.get("continuing") or context.get("downfall"))
        self.travel = gm_time.destination(action) if told and not gm_time.waits(action) else None
        if self.travel == self.state["world"]:
            self.travel = None
        self.state, self.fired = gm_time.advance(dossier, self.state, minutes)
        if self.travel and not self.fired:
            self.state = gm_time.stamp(dossier, {**self.state, "world": self.travel})
        self.phase = gm_time.phase(dossier, self.state)
        profile = context.get("archetypeProfile") if isinstance(context.get("archetypeProfile"), dict) else {}
        self.player = " ".join(str(x or "") for x in (context.get("action"), context.get("biography"), context.get("campaignInstructions"),
                               context.get("directorInstructions"), context.get("character"), profile.get("motivation"), profile.get("background")))
        self.success = isinstance(context.get("resolution"), dict) and context["resolution"].get("success") is True
        context["time"] = gm_time.brief(dossier, self.state, self.fired)
        self.hints = " Time is set by the game in time.now. Never skip ahead or state another date."
        if self.fired:
            self.hints += " time.today happens now. Show it as it reaches the character, where they are."
        # A pause the player chose: no roll, and room to tell what happened.
        self.quiet = told and gm_time.waits(action) and not self.fired
        if self.quiet:
            self.hints += f" Exactly {gm_time.span(minutes)} went by since the last scene, no more. Begin at time.now, without a check. Sum up the time that passed in a calm scene. One small thing has changed. Bring danger only if a deadline calls for it."
        # A small model asks for a roll at every turn.
        self.easy = self.quiet or (told and not cloud and (self.travel or gm_time.asks(action)))
        if self.travel and not self.fired:
            context.pop("enemies", None)
            self.hints += f" The trip is over. Open on arrival at {self.travel}. The last place, its people and any fight stay behind, except companions."
        if told and not cloud:
            self.hints += " The first sentence shows what the player's action does."
        if not cloud:
            # A small model announces it, whatever it is told.
            context["time"].pop("next", None)
        if "next" in context["time"]:
            self.hints += " Nobody knows time.next: at most one faint sign, never an announcement."
        self.moment(context, held)
        self.freshness(context, held["calm"], told)
        plot = gm_plot.view(held["plot"], context.get("turnsPlayed"), cloud) if held["plot"] else None
        if plot:
            context["plot"] = plot
            self.hints += " plot is hidden. It acts offstage. At most let plot.clue be noticed, without explaining it. Never say who or why."
        if context.get("chapters") or context.get("story"):
            self.hints += " chapters sum up what is over, story is the current chapter."
        chosen = gm_lore.cards(dossier, self.state, context, 3 if cloud else 2)
        if chosen:
            context["lore"] = [{k: c[k] for k in ("name", "truth", "belief", "knows", "show") if c.get(k)} if cloud else c["truth"][:220] for c in chosen]
            self.hints += " Use lore through people and details, only where it fits. Never lecture."
        trace.append({"stage": "lore", "status": "ok", "cards": [c["id"] for c in chosen]})
        self.begin(context, start)

    def moment(self, context, held):
        """What this scene owes the player, and how long it should be."""
        resolution = context.get("resolution") if isinstance(context.get("resolution"), dict) else {}
        outcomes = resolution.get("outcomes") if isinstance(resolution.get("outcomes"), list) else []
        fight = any(isinstance(row, dict) and row.get("skill") in ("blasters", "melee") for row in outcomes)
        self.pace = "long" if self.fired or self.travel or self.quiet or context.get("downfall") else "short" if fight else ""
        if resolution.get("success") is False:
            self.hints += " The failure opens a new problem or a new chance. Never a dead end."
        if context.get("downfall"):
            self.hints += " The character fell and hours passed. downfall already happened. Open where they wake up, show what it cost and one way forward."
        secret, callback = held["secret"], held["callback"]
        if isinstance(secret, dict) and secret.get("about") in ("lie", "trap") and isinstance(secret.get("noticed"), bool):
            context["secretCheck"] = {"about": secret["about"], "noticed": secret["noticed"]}
            self.hints += " secretCheck is private, never mention it. noticed=true: show the real sign. noticed=false: show nothing wrong, without a hint that something was missed."
        if isinstance(callback, str) and callback.strip():
            context["callback"] = callback.strip()[:160]
            self.hints += " Bring callback back in this scene, changed by time, as a consequence and not a coincidence."

    def freshness(self, context, calm, told):
        """Keep the story moving: something new after quiet turns, no worn image, the whole action."""
        rolled = isinstance(context.get("resolution"), dict)
        enemies = context.get("enemies") if isinstance(context.get("enemies"), list) else []
        self.stirred = bool(self.fired or self.travel or rolled or context.get("opening") or context.get("downfall")
                            or any(isinstance(e, dict) and e.get("hp") != 0 for e in enemies))
        self.calm = calm if type(calm) is int and 0 <= calm <= 99 else 0
        self.due = self.calm >= QUIET and not self.stirred and not self.quiet
        if self.due:
            self.hints += (f" Nothing new has happened for a few turns. In this scene {news(context.get('turnsPlayed'))}."
                           " It fits the place, leaves the player something to do, and does not cut off their action.")
        if not self.cloud:
            return
        story = context.get("story") if isinstance(context.get("story"), list) else []
        world = context.get("worldState") if isinstance(context.get("worldState"), dict) else {}
        subject = " ".join(str(x or "") for x in (context.get("action"), world.get("location"), world.get("objective")))
        used = gm_scene.worn([row[1] for row in story if isinstance(row, list) and len(row) > 1], subject)
        if used:
            self.hints += " Already used too often: " + ", ".join(used) + ". Do not describe these again unless the scene is about them. Show other details and gestures."
        self.owed = told and not self.quiet and not rolled and bool(context.get("action")) and context["action"] not in UNASKED
        if self.owed:
            self.hints += (" Carry out the player's whole action in this scene: every step, every move to another place, every question asked."
                           " Whoever is asked gives a real answer, or refuses and says why. If a step cannot happen, show what stops it."
                           " Set left to the part of the action this scene neither carries out nor explains, or to an empty text. With a check, left stays empty.")

    def missing(self, turn):
        """The part of the player's action a cloud narrator admits leaving out."""
        left = turn.get("left")
        return left.strip()[:200] if self.owed and not turn.get("check") and isinstance(left, str) else ""

    def begin(self, context, start):
        world = context.get("worldState") if isinstance(context.get("worldState"), dict) else {}
        met = {str(n.get("name", "")).casefold() for n in world.get("npcs") or [] if isinstance(n, dict)}
        names = [f"{n['name']} ({n['species']})" for n in start.get("names") or [] if n["name"].casefold() not in met]
        text = {key: (start.get(key) or {}).get("text") for key in ("class", "species", "memory")}
        mood = start.get("mood") or {}
        view = {"hook": text["class"], "story": (start.get("story") or {}).get("seed"), "names": names[:2 if not self.cloud else 6 if context.get("opening") else 3]}
        if context.get("opening"):
            place = start.get("world") or {}
            view = {"mood": mood.get("text"), "world": place.get("name"), "image": place.get("opening"), **view, "background": text["species"], "memory": text["memory"], "avoid": start.get("avoid")}
        context["start"] = {k: v for k, v in view.items() if v}
        if context.get("opening"):
            self.hints += STOCK if self.cloud else " No secret cargo, forged papers, debt or guards, unless start asks."
        if not start:
            context.pop("start")
            return
        self.hints += " start.hook leads the story and start.story shapes it, unnamed. New people take start.names. campaignInstructions, then biography, win over start."
        if context.get("opening"):
            if mood.get("text"):
                self.hints += " Begin as start.mood says, and bring start.hook in through it."
            self.hints += " Open on start.world with start.image. Keep background and memory quiet for now. Do not resemble start.avoid."

    @property
    def craft(self):
        return " Craft: " + " ".join(self.dossier.get("gm_craft") or CRAFT)

    def blocked(self, *texts):
        return gm_lore.guard(self.dossier, self.phase, "\n".join(texts), self.player)

    def strip(self, text):
        return gm_lore.strip(self.dossier, self.phase, text, self.player)

    def close(self, turn, world, checked=False):
        """Clock, deadline and event after the scene is accepted."""
        before = {row["id"] for row in self.state["done"]}
        event = self.fired or gm_time.upcoming(self.dossier, self.state)
        state = gm_time.settle(self.dossier, self.state, self.fired, turn.get("event"), self.success)
        reply = {}
        new = next((row for row in state["done"] if row["id"] not in before), None)
        if new:
            reply["event"] = {"name": event["name"], "result": new["result"]}
        elif state["shift"] > self.state["shift"]:
            reply["event"] = {"name": event["name"], "result": "delayed"}
        # A trip already paid for does not start again because the scene shows the ship on its way.
        place = None if self.travel and gm_time.world_in(world.get("location")) == gm_time.VOID else world.get("location")
        state = gm_time.learn(gm_time.arrive(self.dossier, state, place), turn.get("deadline"))
        if self.spent:
            reply["threatSpent"] = True
        # A pause the player asked for is not a dull turn.
        reply["calm"] = 0 if self.stirred or self.due or checked or "event" in reply else self.calm + (not self.quiet)
        seed = turn.get("seed")
        if isinstance(seed, str) and seed.strip() and not self.blocked(seed)[0]:
            reply["seed"] = seed.strip()[:160]
        return {**reply, "time": {**state, "deadlines": [d for d in state["deadlines"] if d["at"] > state["minute"]]}}


def calmer(prompt):
    for old, new in CALMER:
        prompt = prompt.replace(old, new)
    return prompt


def open_turn(context, cloud, trace):
    """Take the page's private fields out of the request. Without a dossier nothing else changes."""
    context = dict(context)
    held = {key: context.pop(key, None) for key in HELD}
    dossier = gm_dossiers.load(held["dossier"])
    if not dossier:
        context.pop("start", None)
        return context, None
    return context, Turn(dossier, context, held, cloud, trace)


def skip(data):
    """Cheat: move time by days, stopping just before the next major event."""
    dossier = gm_dossiers.load(data.get("dossier"))
    days = data.get("days")
    if not dossier or type(days) is not int or not 0 <= days <= 400:
        return None
    state = gm_time.clean(dossier, data.get("time"), data.get("world"))
    stop, minute = gm_time.moment(dossier, state), state["minute"] + days * gm_time.DAY
    if stop is not None:
        minute = max(state["minute"], min(minute, stop - 5))
    return gm_time.stamp(dossier, {**state, "minute": minute})
