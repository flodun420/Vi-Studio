"""The clock, the events, the cards and the period guard, up to the exact text sent to a narrator."""
import copy
import json
import unittest
from unittest.mock import patch

from backend import app, game_master, gm_dossiers, gm_local, gm_lore, gm_time

WAR, EMPIRE, COLD = PERIODS = ("starwars-mandalorian-wars", "starwars-revans-empire", "starwars-galactic-cold-war")
NAMES = {WAR: "Mandalorian Wars", EMPIRE: "Revan's Empire", COLD: "Galactic Cold War"}
DAY = 1440


def secrets(dossier):
    return [(c["id"], c[k]) for c in dossier["cards"] if c.get("gm_only") for k in ("truth", "show", "knows", "belief") if c.get(k)]


class Clock(unittest.TestCase):
    def spent(self, action, world="Taris", **context):
        return gm_time.elapsed(action, world, context)

    def test_how_long_actions_take(self):
        for action, minutes in (("I ask the bartender about the guards.", 1), ("Je parle au garde.", 1), ("I nod", 1), ("Martin hungry!!!", 1),
                                ("Override the elevator controls to drop directly into the docking bay sub-level.", 1),
                                ("Sprint down the dark alleyway before Brask can clear the doorway.", 1),
                                ("I search the hangar.", 15), ("Je fouille la cale.", 15), ("Examine the coordinates on your datapad", 15),
                                ("we walk back to my ship, the Silver Snaps", 15), ("Je marche jusqu'au marché.", 15),
                                ("I walk across the city.", 45), ("I take a speeder to the spaceport.", 45), ("I hike through the forest.", 30),
                                ("I go to sleep.", 480), ("Je dors un peu.", 480), ("I wait three hours.", 180), ("I wait for him.", 30),
                                ("J'attends deux jours.", 2 * DAY), ("I lie low for 2 weeks.", 14 * DAY), ("Let one day pass.", DAY)):
            self.assertEqual(self.spent(action), minutes, action)
        self.assertEqual(self.spent("", opening=True), 0)
        self.assertEqual(self.spent("", continuing=True), 1)
        self.assertEqual(self.spent("I shoot.", resolution={"outcomes": [{"skill": "blasters"}]}), 1)

    def test_waiting_until_morning_follows_the_clock(self):
        for now, minutes in ((18 * 60, 14 * 60), (3 * 60, 5 * 60), (8 * 60, DAY)):
            self.assertEqual(gm_time.elapsed("Let time pass until morning.", "Taris", {}, now), minutes)

    def test_travel_takes_hours_and_depends_on_the_distance(self):
        near, far = self.spent("I fly to Telos."), self.spent("Je pars pour Coruscant.")
        self.assertGreater(far, near)
        self.assertEqual((near, far), (120, 600))
        self.assertEqual(self.spent("I travel to the upper city of Taris."), 45)
        self.assertEqual(self.spent("How long does it take to fly to Coruscant?"), 1)
        self.assertEqual(self.spent("I tell him the story of my trip to Coruscant."), 1)
        self.assertEqual(self.spent("Check the navigation computer for an unmarked hyperspace route."), 1)

    def test_the_world_a_player_sets_out_for(self):
        for action, world, minutes in (
                ("Je pars pour Coruscant", "Coruscant", 600), ("Je voyage de Taris à Coruscant", "Coruscant", 600),
                ("I travel from Taris to Coruscant", "Coruscant", 600), ("Je quitte Taris pour Coruscant", "Coruscant", 600),
                ("I leave Taris for Coruscant", "Coruscant", 600), ("I leave Taris and fly to Coruscant", "Coruscant", 600),
                ("Je pars de Taris pour rejoindre Coruscant", "Coruscant", 600), ("I fly a Telos freighter to Coruscant", "Coruscant", 600),
                ("Je pars sans attendre pour Coruscant", "Coruscant", 600), ("Je ne pars que pour Coruscant", "Coruscant", 600),
                ("Je refuse de rester, je pars pour Coruscant", "Coruscant", 600), ("I can't wait to fly to Coruscant", "Coruscant", 600),
                ("Je retourne au temple de Dantooine", "Dantooine", 120), ("I fly from Taris to the temple of Dantooine", "Dantooine", 120),
                ("Je pars de Taris", None, 1), ("I fly away from Taris", None, 1), ("Je quitte Taris", None, 1),
                ("I leave a note for Coruscant security", None, 1)):
            self.assertEqual((gm_time.destination(action), self.spent(action)), (world, minutes), action)
        self.assertEqual(gm_time.destination("I leave Taris and jump into hyperspace"), "Hyperspace")

    def test_what_the_player_refuses_takes_no_time(self):
        for action in ("Je ne pars pas pour Coruscant.", "I refuse to fly to Coruscant.", "I do not travel to Coruscant.",
                       "I never return to Coruscant", "I don't want to go to Coruscant", "Je ne dors pas", "I don't sleep",
                       "I do not wait two hours", "Je n'attends pas jusqu'au matin", "Je refuse de dormir."):
            self.assertEqual((gm_time.destination(action), self.spent(action), gm_time.waits(action)), (None, 1, False), action)
        self.assertEqual(self.spent("J'attends deux heures"), 120)
        self.assertEqual(self.spent("I don't sleep, I search the room"), 15)
        self.assertEqual(self.spent("Je ne dors pas. Tu viens ?"), 1)
        self.assertTrue(gm_time.waits("I don't leave until morning."))

    def test_being_is_not_following(self):
        for action in ("Je suis prêt", "Je suis assis", "Je suis blessé", "Je suis un pilote", "Je suis le capitaine", "Je suis sur la piste d'atterrissage",
                       "Je suis couvert de traces de sang"):
            self.assertEqual(self.spent(action), 1, action)
        for action in ("Je suis le garde à distance", "Je le suis discrètement", "Je suis ses traces", "Je les suis", "Je suis le garde jusqu'à la porte",
                       "I follow the guard"):
            self.assertEqual(self.spent(action), 15, action)

    def test_a_jump_leaves_the_world_behind(self):
        self.assertEqual(self.spent("Engage the hyperdrive and jump into the void before customs reacquires your signature."), 60)
        dossier = gm_dossiers.load(WAR)
        state = gm_time.arrive(dossier, gm_time.begin(dossier, "Taris"), "Hyperspace")
        self.assertEqual((state["world"], state["minute"]), ("Hyperspace", gm_time.START + 60))
        self.assertEqual(gm_time.clean(dossier, state)["world"], "Hyperspace")
        there = gm_time.arrive(dossier, state, "Coruscant, customs hall")
        self.assertEqual((there["world"], there["minute"]), ("Coruscant", state["minute"] + 360))
        self.assertEqual(gm_time.world_in("jump to hyperspace, bound for Telos"), "Telos")

    def test_every_starting_world_has_a_distance(self):
        for name in PERIODS:
            lists = gm_dossiers.load(name)["starting_worlds"]
            for row in lists["worlds"] + lists.get("class_worlds", []):
                self.assertIsNotNone(gm_time.world_in(row["world"]), row["world"])

    def test_a_game_starts_after_the_events_of_day_zero(self):
        for name, done in ((WAR, []), (EMPIRE, ["foerost"]), (COLD, ["treaty_day"])):
            dossier = gm_dossiers.load(name)
            state = gm_time.begin(dossier, "Taris")
            self.assertEqual([e["id"] for e in state["done"]], done)
            self.assertEqual(gm_time.phase(dossier, state), dossier["start_phase"])
            label = gm_time.label(dossier, state)
            self.assertTrue(label.endswith("Day 1 · 18:00 · Taris"), label)
            self.assertEqual(label.startswith("Year 10 after the Treaty"), name == COLD)
            self.assertNotIn("BBY", label)

    def test_a_long_wait_stops_at_each_event_in_order(self):
        for name in PERIODS:
            dossier = gm_dossiers.load(name)
            state, order = gm_time.begin(dossier, "Taris"), []
            for _ in range(60):
                state, fired = gm_time.advance(dossier, state, 60 * DAY)
                if fired:
                    self.assertEqual(state["minute"], fired["day"] * DAY + gm_time.EVENT_HOUR * 60)
                    order.append(fired["id"])
                    state = gm_time.settle(dossier, state, fired)
            expected = [e["id"] for e in dossier["events"] if e["day"] > 0]
            self.assertEqual(order, expected)
            self.assertEqual(gm_time.phase(dossier, state), 5)
            self.assertIsNone(gm_time.upcoming(dossier, state))

    def test_outcomes_need_a_recorded_success_and_never_rewrite_the_past(self):
        dossier = gm_dossiers.load(COLD)
        state = gm_time.begin(dossier, "Taris")
        report = {"result": "prevented", "how": "The squad stayed."}
        self.assertEqual(gm_time.settle(dossier, state, None, report, True)["done"], state["done"], "too early")
        near, fired = gm_time.advance(dossier, state, 18 * DAY)
        self.assertIsNone(fired)
        self.assertEqual(gm_time.settle(dossier, near, None, report, False)["done"], near["done"], "no success")
        after = gm_time.settle(dossier, near, None, report, True)
        self.assertEqual(after["done"][-1], {"id": "ord_mantell", "result": "prevented", "how": "The squad stayed."})
        self.assertEqual(after["shift"], 10, "in the Cold War this buys time")
        self.assertEqual(gm_time.upcoming(dossier, after)["id"], "prince")
        self.assertEqual(after["done"][0], state["done"][0])
        late = gm_time.settle(dossier, near, None, {"result": "delayed", "how": "x"}, True)
        self.assertEqual((late["shift"], gm_time.upcoming(dossier, late)["id"]), (15, "ord_mantell"))
        self.assertNotIn("ord_mantell", gm_time.happened(after))
        now, fired = gm_time.advance(dossier, state, 60 * DAY)
        self.assertEqual(gm_time.settle(dossier, now, fired, None, True)["done"][-1]["result"], "happened")

    def test_a_full_threat_clock_brings_the_next_event_closer(self):
        dossier = gm_dossiers.load(WAR)
        state = gm_time.begin(dossier, "Taris")
        closer = gm_time.hurry(dossier, state)
        self.assertLess(gm_time.moment(dossier, closer), gm_time.moment(dossier, state))
        self.assertGreater(gm_time.moment(dossier, closer), closer["minute"])

    def test_deadlines_are_kept_shown_and_dropped(self):
        dossier = gm_dossiers.load(WAR)
        state = gm_time.learn(gm_time.begin(dossier, "Taris"), {"text": "The shuttle leaves", "hours": 6})
        self.assertEqual(state["deadlines"], [{"text": "The shuttle leaves", "at": 18 * 60 + 360}])
        for bad in (None, {}, {"text": "", "hours": 3}, {"text": "x", "hours": -1}, {"text": "x", "hours": "soon"}, {"text": "x", "hours": True}):
            self.assertEqual(gm_time.learn(state, bad), state)
        later, _ = gm_time.advance(dossier, state, 400)
        self.assertEqual(gm_time.brief(dossier, later, None)["missed"], ["The shuttle leaves"])
        later, _ = gm_time.advance(dossier, later, 2 * DAY)
        self.assertEqual(later["deadlines"], [])

    def test_a_damaged_clock_starts_again(self):
        dossier = gm_dossiers.load(WAR)
        for raw in (None, 4, {}, {"minute": "x"}, {"minute": -5, "done": []}, {"minute": 5, "done": [{"id": "nope"}], "shift": 0}):
            state = gm_time.clean(dossier, raw, "Rodia")
            self.assertEqual(state["minute"], 1080)
        good = gm_time.begin(dossier, "Taris")
        self.assertEqual(gm_time.clean(dossier, json.loads(json.dumps(good)), "Rodia"), good)


class Cards(unittest.TestCase):
    def pick(self, name, action="", location="", days=0, limit=3):
        dossier = gm_dossiers.load(name)
        state = gm_time.begin(dossier)
        for _ in range(80):
            if state["minute"] >= days * DAY:
                break
            state, fired = gm_time.advance(dossier, state, days * DAY - state["minute"])
            state = gm_time.settle(dossier, state, fired) if fired else state
        return gm_lore.cards(dossier, state, {"action": action, "worldState": {"location": location}}, limit)

    def test_keys_work_in_both_languages_and_without_accents(self):
        for action in ("I walk to the upper city", "Je monte à la ville haute", "JE MONTE A LA VILLE HAUTE"):
            self.assertIn("taris_before", [c["id"] for c in self.pick(WAR, action)], action)
        self.assertEqual(self.pick(WAR, "I tie my shoes."), [])

    def test_the_action_counts_more_than_the_place(self):
        self.assertEqual(self.pick(WAR, "I ask about Dxun", "Taris")[0]["id"], "dxun")

    def test_a_place_changes_with_the_events(self):
        before = {c["id"] for c in self.pick(WAR, "Taris")}
        after = {c["id"] for c in self.pick(WAR, "Taris", days=100)}
        self.assertIn("taris_before", before)
        self.assertNotIn("taris_before", after)

    def test_no_secret_card_at_any_time(self):
        for name in PERIODS:
            dossier = gm_dossiers.load(name)
            hidden = {c["id"] for c in dossier["cards"] if c.get("gm_only")}
            words = " ".join(k for c in dossier["cards"] for k in c["keys"])
            for days in (0, 200, 1100):
                self.assertFalse(hidden & {c["id"] for c in self.pick(name, words, days=days, limit=500)})

    def test_limit(self):
        self.assertEqual(len(self.pick(EMPIRE, "Revan Malak Taris Telos Korriban Dantooine")), 3)


class Guard(unittest.TestCase):
    def found(self, name, text, phase=1, player=""):
        blocked, warned = gm_lore.guard(gm_dossiers.load(name), phase, text, player)
        return bool(blocked), bool(warned)

    def test_other_periods_are_blocked_and_soft_rules_only_noted(self):
        self.assertEqual(self.found(EMPIRE, "Two stormtroopers block the door."), (True, False))
        self.assertEqual(self.found(EMPIRE, "The Empire is coming."), (False, True))
        self.assertEqual(self.found(COLD, "Un chasseur TIE passe."), (True, False))
        self.assertEqual(self.found(EMPIRE, "Two Sith troopers block the door."), (False, False))

    def test_a_word_the_player_used_first_is_free(self):
        self.assertEqual(self.found(EMPIRE, "The stormtrooper toy squeaks.", player="I show my stormtrooper toy."), (False, False))

    def test_rules_that_end_with_a_phase(self):
        for name in PERIODS:
            dossier = gm_dossiers.load(name)
            for rule in (r for r in dossier["forbidden"] if r.get("before_phase")):
                early = gm_lore.rules(dossier, rule["before_phase"] - 1)
                late = gm_lore.rules(dossier, rule["before_phase"])
                self.assertIn(rule, early)
                self.assertNotIn(rule, late)

    def test_removing_only_the_wrong_sentence(self):
        dossier = gm_dossiers.load(EMPIRE)
        text = gm_lore.strip(dossier, 1, "The door opens. Two stormtroopers wait. You smell rain.", "")
        self.assertEqual(text, "The door opens. You smell rain.")


class Requests(unittest.TestCase):
    """Real requests, with the model call replaced."""

    def context(self, name, **extra):
        return {"setting": "Star Wars", "era": "Old Republic", "period": NAMES[name], "dossier": name,
                "action": "I look around.", "worldState": {"location": "Taris", "npcs": [], "factions": [], "keys": [], "clock": 0},
                "rules": {"skills": ["stealth"], "difficulty": {"easy": 10}}, **extra}

    def local(self, context, *replies):
        sent, queue = [], list(replies) or [{"check": None, "narration": "The door opens."}]

        def ollama(path, body=None, **options):
            if path == "/api/tags":
                return {"models": [{"name": "local"}]}
            sent.append(body)
            return {"message": {"content": json.dumps(queue.pop(0) if len(queue) > 1 else queue[0])}, "done_reason": "stop"}

        with patch.object(game_master, "local_ollama", side_effect=ollama):
            result = game_master.game_master_call({"op": "turn", "model": "local", "context": context, "technical": True})
        return result, sent

    def cloud(self, context, *replies):
        sent, queue = [], list(replies) or [self.scene()]

        def reply(state, model, messages, schema):
            sent.append((copy.deepcopy(messages), schema))
            return {"message": {"content": json.dumps(queue.pop(0) if len(queue) > 1 else queue[0])}, "done_reason": "stop"}

        with patch.object(game_master, "gm_catalog", return_value=(["cloud"], "hit")), patch.object(game_master, "gm_cloud_reply", side_effect=reply):
            result = game_master.game_master_call({"op": "turn", "provider": "gemini", "model": "cloud", "context": context, "technical": True}, object())
        return result, sent

    @staticmethod
    def scene(narration="The door opens.", **extra):
        return {"narration": narration, "choices": ["Wait", "Run", "Talk", "Hide"], "dialogue": [], "world": {}, "check": None, **extra}


class Turn(Requests):
    def test_the_reply_carries_the_clock(self):
        result, _ = self.local(self.context(WAR, opening=True, start={"world": {"name": "Rodia", "opening": "A dock"}}))
        self.assertEqual(result["time"]["label"], "Day 1 · 18:00 · Rodia")
        result, _ = self.local(self.context(WAR, time=result["time"], action="I sleep."))
        self.assertEqual(result["time"]["label"], "Day 2 · 02:00 · Rodia")

    def test_no_secret_and_no_later_event_in_any_request(self):
        for name in PERIODS:
            dossier = gm_dossiers.load(name)
            state = gm_time.begin(dossier, "Taris")
            words = " ".join(k for c in dossier["cards"] for k in c["keys"])[:1500]
            for step in range(60):
                if state["over"]:
                    break
                context = self.context(name, time=state, action="I wait 60 days. " + (words if step % 3 == 0 else ""))
                coming = gm_time.upcoming(dossier, state)
                left = [e for e in dossier["events"] if e["id"] not in {d["id"] for d in state["done"]}]
                for cloud, (result, sent) in enumerate((self.local(context), self.cloud(context))):
                    text = json.dumps(sent, ensure_ascii=False).replace('\\\\"', '"').replace('\\"', '"')
                    self.assertEqual([i for i, secret in secrets(dossier) if secret in text], [], name)
                    self.assertEqual([e["id"] for e in left[2:] if e["name"] in text], [], (name, step))
                    if coming:
                        # A local model only hears of an event on the day it happens.
                        today = coming["id"] in {d["id"] for d in result["time"]["done"]}
                        self.assertEqual(coming["name"] in text, bool(cloud or today))
                    self.assertNotIn('"dossier"', text)
                state = result["time"]
            self.assertTrue(state["over"])

    def test_cards_follow_the_narrator(self):
        context = self.context(EMPIRE, action="I ask about Revan, Malak and Telos on Taris")
        local, sent = self.local(context)
        lore = json.loads(sent[0]["messages"][1]["content"])["lore"]
        self.assertEqual(len(lore), 2)
        self.assertTrue(all(isinstance(line, str) for line in lore))
        row = next(r for r in local["gmTrace"] if r["stage"] == "lore")
        self.assertEqual(len(row["cards"]), 2)
        _, sent = self.cloud(context)
        lore = json.loads(sent[0][0][1]["content"])["lore"]
        self.assertEqual(len(lore), 3)
        self.assertEqual(set(lore[0]), {"name", "truth", "belief", "knows", "show"})

    def test_craft_advice_is_for_cloud_narrators(self):
        line = gm_dossiers.load(EMPIRE)["gm_craft"]
        _, sent = self.cloud(self.context(EMPIRE))
        self.assertTrue(any(x in sent[0][0][0]["content"] for x in line))
        _, sent = self.local(self.context(EMPIRE))
        self.assertFalse(any(x in sent[0]["messages"][0]["content"] for x in line))

    def test_a_forbidden_word_gets_one_new_try_everywhere(self):
        bad, good = "Two stormtroopers block the door.", "Two Sith troopers block the door."
        result, sent = self.cloud(self.context(EMPIRE), self.scene(bad), self.scene(good))
        self.assertEqual((result["narration"], len(sent)), (good, 2))
        result, sent = self.local(self.context(EMPIRE), {"check": None, "narration": bad}, {"check": None, "narration": good})
        self.assertEqual((result["narration"], len(sent)), (good, 2))
        self.assertIn("period", [r["status"] for r in result["gmTrace"] if r["stage"] == "scene"])

    def test_a_second_failure_drops_the_sentence_then_gives_up(self):
        result, sent = self.cloud(self.context(EMPIRE), self.scene("The door opens. Two stormtroopers wait.",
                                  choices=["Wait", "Run", "Talk", "Salute the stormtroopers"], world={"location": "Stormtrooper base"}))
        self.assertEqual((result["narration"], len(sent)), ("The door opens.", 2))
        self.assertEqual(result["choices"], ["Wait", "Run", "Talk"])
        self.assertNotIn("location", result["world"])
        with self.assertRaises(app.AppError) as caught:
            self.cloud(self.context(EMPIRE), self.scene("Two stormtroopers wait."))
        self.assertEqual(caught.exception.code, "gm_conflict")

    def test_the_narrator_can_report_a_deadline_and_an_outcome(self):
        dossier = gm_dossiers.load(COLD)
        near, _ = gm_time.advance(dossier, gm_time.begin(dossier, "Ord Mantell"), 18 * DAY)
        context = self.context(COLD, time=near, resolution={"action": "I convince them", "success": True, "results": ["ok"]})
        reply = self.scene(event={"result": "prevented", "how": "The squad stayed."}, deadline={"text": "The inspector arrives", "hours": 12})
        result, _ = self.cloud(context, reply)
        self.assertEqual(result["event"], {"name": "An elite Republic squad deserts on Ord Mantell", "result": "prevented"})
        self.assertEqual(result["time"]["deadlines"][0]["text"], "The inspector arrives")
        result, _ = self.local(context, {"check": None, "narration": "They stay.", "updates": {
            "event": {"result": "prevented", "how": "The squad stayed."}, "deadline": {"text": "The inspector arrives", "hours": 12}}})
        self.assertEqual((result["event"]["result"], len(result["time"]["deadlines"])), ("prevented", 1))

    def test_the_threat_clock_is_spent_once(self):
        result, _ = self.local(self.context(WAR, threatFull=True))
        self.assertTrue(result["threatSpent"])
        self.assertLess(result["time"]["shift"], 0)
        result, _ = self.local(self.context(WAR))
        self.assertNotIn("threatSpent", result)

    def test_other_games_are_untouched(self):
        context = self.context(WAR)
        context.pop("dossier")
        result, sent = self.local({**context, "time": {"minute": 4}})
        self.assertNotIn("time", result)
        self.assertNotIn('"time"', sent[0]["messages"][1]["content"])

    def test_a_long_local_campaign_still_fits(self):
        npcs = [{"name": f"Person {i}", "goal": "g" * 200, "secret": "s" * 200, "attitude": "wary", "relationship": "r" * 200, "lastInteraction": "l" * 200} for i in range(6)]
        for name in PERIODS:
            words = " ".join(k for c in gm_dossiers.load(name)["cards"] for k in c["keys"])[:900]
            start = game_master.game_master_call({"op": "start", "dossier": name, "hero": {"species": "Human", "class": "Smuggler"}, "log": []})["start"]
            for opening in (False, True):
                context = self.context(name, opening=opening, start=start, biography="b" * 2400, action=words, campaignInstructions="c" * 800,
                                       campaignMemory={"pinned": ["p" * 100] * 6, "recent": [{"kind": "decision", "text": "t" * 300}] * 8, "checkpoints": []},
                                       previous=[["a" * 300, "n" * 600]] * 2, journal=[["roll", "j" * 320]] * 8, inventory=[["Item", 1]] * 20)
                context["worldState"]["npcs"] = npcs
                _, sent = self.local(context)
                size = sum(len(m["content"]) for m in sent[0]["messages"])
                self.assertLessEqual(size, gm_local.INPUT_CHARS + 60, (name, opening))
                self.assertIn("p" * 100, sent[0]["messages"][1]["content"])


class Craft(Requests):
    """What a good host does: consequences, callbacks, secret rolls and the right length."""

    def sent(self, cloud=False, **extra):
        result, sent = (self.cloud if cloud else self.local)(self.context(EMPIRE, **extra))
        messages = sent[0][0] if cloud else sent[0]["messages"]
        return result, messages[0]["content"], json.loads(messages[1]["content"]), sent[0]

    def test_a_failure_opens_something(self):
        for cloud in (False, True):
            _, system, _, _ = self.sent(cloud, resolution={"action": "I jump", "success": False, "results": ["fail"]})
            self.assertIn("Never a dead end", system)
            _, system, _, _ = self.sent(cloud, resolution={"action": "I jump", "success": True, "results": ["ok"]})
            self.assertNotIn("Never a dead end", system)

    def test_a_callback_is_asked_once(self):
        _, system, context, _ = self.sent(callback="The cracked datapad")
        self.assertEqual(context["callback"], "The cracked datapad")
        self.assertIn("callback", system)
        _, system, context, _ = self.sent()
        self.assertNotIn("callback", system)

    def test_a_secret_roll_never_says_it_failed(self):
        for noticed in (True, False):
            _, system, context, _ = self.sent(secret={"about": "lie", "noticed": noticed})
            self.assertEqual(context["secretCheck"], {"about": "lie", "noticed": noticed})
            self.assertIn("secretCheck is private", system)
        _, _, context, _ = self.sent(secret={"about": "x", "noticed": 3})
        self.assertNotIn("secretCheck", context)

    def test_waking_up_after_a_fall(self):
        result, system, context, _ = self.sent(downfall="Captured by the patrol.", action="Wake up after the fall.")
        self.assertIn("downfall", system)
        self.assertEqual(context["downfall"], "Captured by the patrol.")
        self.assertEqual(result["time"]["minute"], gm_time.START + 480)

    def test_length_follows_the_moment(self):
        fight = {"action": "I shoot", "success": True, "outcomes": [{"skill": "blasters", "hit": True}]}
        words = lambda text: int(__import__("re").findall(r"narration under (\d+) words", text)[-1])
        normal, short, long = (words(self.sent(True, **extra)[1]) for extra in ({}, {"resolution": fight}, {"action": "I fly to Coruscant."}))
        self.assertLess(short, normal)
        self.assertGreater(long, normal)
        limits = [self.sent(**extra)[3]["options"]["num_predict"] for extra in ({}, {"action": "I fly to Coruscant."})]
        self.assertGreater(limits[1], limits[0])

    def test_letting_time_pass_is_a_quiet_scene(self):
        _, sent = self.cloud(self.context(WAR, action="Let three hours pass."))
        self.assertIn("Sum up the time that passed", json.dumps(sent[0][0]))
        _, sent = self.cloud(self.context(WAR, action="I nod."))
        self.assertNotIn("Sum up the time that passed", json.dumps(sent[0][0]))

    def test_a_pause_says_how_long_and_never_asks_for_a_roll(self):
        roll = {"skill": "stealth", "dc": "easy", "stakes": "Being seen"}
        night = self.context(WAR, action="Let time pass until morning.", time={"minute": 1080, "world": "Taris"})
        result, sent = self.cloud(copy.deepcopy(night), self.scene(check=roll))
        self.assertIn("Exactly 14 h", json.dumps(sent[0][0]))
        self.assertIsNone(result["check"])
        result, sent = self.local(night, {"check": roll, "narration": "The night was calm."})
        self.assertIsNone(result["check"])
        self.assertEqual(sent[0]["format"]["properties"]["check"], {"type": "null"})
        self.assertGreater(sent[0]["options"]["num_predict"], self.local(self.context(WAR))[1][0]["options"]["num_predict"])

    def test_nothing_follows_a_stray_brace(self):
        result, _ = self.local(self.context(WAR), {"check": None, "narration": "He taps it gently. The lamp goes out.”}” 18:00 · Taris, evening. 10.0 ·."})
        self.assertNotIn("18:00", result["narration"])
        self.assertIn("The lamp goes out.", result["narration"])

    def test_a_scene_cut_at_the_size_limit_ends_on_a_whole_sentence(self):
        long = ("The rain falls on the old market, and nobody seems to mind it. " * 9)[:519] + "h"
        result, _ = self.local(self.context(WAR), {"check": None, "narration": "A lamp swings over the door. " + long[29:]})
        self.assertTrue(result["narration"].endswith("mind it."), result["narration"][-40:])
        result, _ = self.local(self.context(WAR), {"check": None, "narration": "The lamp goes out. 3960 BBY. Time.now: Day 1 · 18:00 · Rodia"})
        self.assertEqual(result["narration"], "The lamp goes out.")

    def test_a_local_scene_meets_two_new_people_at_most(self):
        start = game_master.game_master_call({"op": "start", "dossier": WAR, "hero": {"species": "Human", "class": "Smuggler"}, "log": []})["start"]
        _, sent = self.local(self.context(WAR, opening=True, start=start))
        self.assertLessEqual(len(json.loads(sent[0]["messages"][1]["content"])["start"]["names"]), 2)

    def test_a_local_model_never_reads_the_next_event(self):
        # A small model announced it days early, word for word.
        for opening in (False, True):
            _, sent = self.local(self.context(WAR, opening=opening))
            self.assertNotIn("next", json.loads(sent[0]["messages"][1]["content"])["time"])
            self.assertNotIn("time.next", sent[0]["messages"][0]["content"])
        _, sent = self.cloud(self.context(WAR))
        self.assertIn("time.next", json.dumps(sent[0][0]))

    def test_a_sentence_already_told_is_not_told_again(self):
        old = "The humid air clings to you, thick with the scent of blossoms."
        context = self.context(WAR, previous=[["", old + " Bastien waits by the ramp with his datapad and says nothing at all to anyone."]])
        fresh = "You punch the controls and the heavy doors groan open. Rain streams into the clearing. Bastien jumps back, startled, and drops everything."
        result, sent = self.local(context, {"check": None, "narration": fresh + " " + old})
        self.assertEqual((result["narration"], len(sent)), (fresh, 1))

    def test_a_trip_leaves_the_fight_behind(self):
        for call in (self.cloud, self.local):
            _, sent = call(self.context(WAR, action="I fly to Coruscant.", enemies=[{"name": "Angry Guard", "hp": 3, "defense": 13}]))
            self.assertNotIn("Angry Guard", json.dumps(sent))
            self.assertIn("Open on arrival at Coruscant", json.dumps(sent))

    def test_a_trip_is_paid_once_and_a_refused_one_never(self):
        start = gm_time.begin(gm_dossiers.load(WAR), "Taris")
        there = {"world": {"location": "Coruscant, customs hall"}}
        for action in ("Je voyage de Taris à Coruscant.", "I leave Taris and fly to Coruscant."):
            result, _ = self.cloud(self.context(WAR, action=action, time=start), self.scene(**there))
            self.assertEqual((result["time"]["world"], result["time"]["minute"] - start["minute"]), ("Coruscant", 600), action)
        plain, _ = self.cloud(self.context(WAR, action="I nod.", time=start))
        for action in ("Je ne pars pas pour Coruscant.", "I refuse to fly to Coruscant.", "Je ne dors pas.", "I do not wait two hours."):
            result, sent = self.cloud(self.context(WAR, action=action, time=start))
            self.assertEqual((result["time"], result.get("event")), (plain["time"], plain.get("event")), action)
            self.assertNotIn("Open on arrival", json.dumps(sent[0][0]))

    def test_a_local_question_needs_no_roll(self):
        roll = {"skill": "stealth", "dc": "easy", "stakes": "The room"}
        for action, kept in (("I ask the nearest person what they are eating.", False), ("Where are we?", False), ("I fly to Coruscant.", False), ("I sneak past the guard.", True)):
            result, _ = self.local(self.context(WAR, action=action), {"check": roll, "narration": "The door opens."})
            self.assertEqual(bool(result["check"]), kept, action)

    def test_a_local_roll_can_only_name_real_skills(self):
        _, sent = self.local(self.context(WAR))
        check = sent[0]["format"]["properties"]["check"]["anyOf"][1]["properties"]
        self.assertEqual((check["skill"]["enum"], check["dc"]["enum"]), (["stealth"], ["easy"]))

    def test_the_opening_follows_its_mood_and_not_always_danger(self):
        start = {"mood": {"id": "party", "name": "A celebration", "text": "People are celebrating."}, "world": {"name": "Rodia", "opening": "A dock"},
                 "avoid": ["a debt to repay"]}
        for call in (self.cloud, self.local):
            _, sent = call(self.context(WAR, opening=True, start=start))
            messages = sent[0][0] if call == self.cloud else sent[0]["messages"]
            text = " ".join(m["content"] for m in messages)
            self.assertIn("People are celebrating.", text)
            self.assertIn("a debt to repay", text)
            for old in ("middle of the action", "immediate stakes", "immediate objective", "stand to lose"):
                self.assertNotIn(old, text)
        _, sent = self.cloud({**self.context(WAR, opening=True), "dossier": None})
        self.assertIn("middle of the action", sent[0][0][0]["content"])

    def test_choices_leave_room_for_a_calm_one(self):
        _, sent = self.cloud(self.context(WAR))
        self.assertIn("one calm or curious", sent[0][0][0]["content"])

    def test_the_player_rolls_for_their_own_action(self):
        rules = {"skills": ["stealth"], "difficulty": {"easy": 10}}
        world = {"npcs": [{"name": "Quill"}]}
        for stakes, npc in (("If you fail, the enforcer closes in.", None), ("Quill may give you away.", "Quill")):
            check = {"skill": "stealth", "dc": "easy", "stakes": stakes, "npc": "Quill"}
            result, _ = self.cloud(self.context(WAR, rules=rules), self.scene(check=check, world=world))
            self.assertEqual(result["check"].get("npc"), npc, stakes)

    def test_a_scene_told_again_is_written_again(self):
        old = ("The scent of fried syn and damp earth clings to the air as her darting eyes betray her unease. The crate, secured with a Republic seal, "
               "looks far heavier than spare parts should. Your instincts flare, a low growl building in your chest.")
        near = old.replace("clings to", "fills").replace("Your instincts flare", "You feel your instincts flare")
        context = self.context(WAR, previous=[["I nod", "Rain."], ["ok", old]])
        scene = lambda text: {"check": None, "narration": text}
        result, sent = self.local(context, scene(near), scene("A cook drops a plate of hot noodles in front of you."))
        self.assertEqual((len(sent), result["narration"]), (2, "A cook drops a plate of hot noodles in front of you."))
        result, sent = self.local(context, scene(near), scene(near + " A cook drops a plate of hot noodles in front of you."))
        self.assertEqual(result["narration"], "A cook drops a plate of hot noodles in front of you.")
        with self.assertRaises(app.AppError) as raised:
            self.local(context, scene(near), scene(near))
        self.assertEqual(raised.exception.code, "gm_repeat")

    def test_a_cloud_scene_can_leave_a_seed(self):
        result, sent = self.cloud(self.context(EMPIRE), self.scene(seed="A cracked datapad under the seat"))
        self.assertIn("seed", sent[0][1]["properties"])
        self.assertEqual(result["seed"], "A cracked datapad under the seat")


class Skip(unittest.TestCase):
    def test_the_cheat_moves_time_but_never_past_an_event(self):
        dossier = gm_dossiers.load(WAR)
        call = lambda **k: game_master.game_master_call({"op": "time", "dossier": WAR, **k})["time"]
        state = call(time=None, world="Taris", days=1)
        self.assertEqual(state["label"], "Day 2 · 18:00 · Taris")
        state = call(time=state, days=400)
        self.assertEqual(state["minute"], gm_time.moment(dossier, state) - 5)
        self.assertEqual(state["done"], [])


if __name__ == "__main__":
    unittest.main()
