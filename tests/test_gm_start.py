"""The draw behind "Your start": its rules, its variety, and what may leave the server."""
import json
from pathlib import Path
import random
import re
import unittest

from backend import app, game_master, gm_dossiers, gm_names, gm_start

PERIODS = ("starwars-mandalorian-wars", "starwars-revans-empire", "starwars-galactic-cold-war")
AGENT = {"starwars-mandalorian-wars": "Information Broker", "starwars-revans-empire": "Double Agent",
         "starwars-galactic-cold-war": "Imperial Agent"}


def heroes(dossier):
    texts = dossier["contexts"]["texts"]
    species = sorted({t["for"] for t in texts if t["category"] == "species"})
    classes = sorted({t["for"] for t in texts if t["category"] == "class"})
    return [(s, c) for s in species for c in classes]


class Draw(unittest.TestCase):
    def test_a_hundred_starts_never_break_a_rule(self):
        for name in PERIODS:
            dossier = gm_dossiers.load(name)
            texts = {t["id"]: t for t in dossier["contexts"]["texts"]}
            memories = {m["id"]: m for m in dossier["contexts"].get("memories", [])}
            worlds = {w["world"] for part in ("worlds", "class_worlds") for w in dossier["starting_worlds"].get(part, [])}
            rng, log, people = random.Random(4), [], heroes(dossier)
            for n in range(100):
                species, klass = people[n * 7 % len(people)]
                start = gm_start.draw(dossier, {"species": species, "class": klass}, log, rng)
                where = (name, n, species, klass)
                self.assertIn(start["world"]["name"], worlds, where)
                if log:
                    self.assertNotEqual(start["world"]["name"], log[-1]["world"], where)
                lead = texts[start["class"]["id"]]
                self.assertEqual((lead["category"], lead["for"]), ("class", klass), where)
                self.assertNotIn(species, lead.get("excludes", []), where)
                pair = [species, klass] in dossier["contexts"]["excluded_pairs"]
                if pair:
                    self.assertIsNone(start["species"], where)
                if start["species"]:
                    back = texts[start["species"]["id"]]
                    self.assertEqual(back["for"], species, where)
                    self.assertNotEqual(back["topic"], lead["topic"], where)
                    self.assertNotIn(klass, back.get("excludes", []), where)
                for line in (start["species"], start["class"]):
                    if line:
                        self.assertIn(dossier["start_phase"], texts[line["id"]].get("phases", [dossier["start_phase"]]), where)
                if memories:
                    self.assertFalse({species, klass} & set(memories[start["memory"]["id"]].get("excludes", [])), where)
                else:
                    self.assertIsNone(start["memory"])
                self.assertTrue(start["story"]["id"])
                log.append(gm_start.record(start))

    def test_the_same_hero_gets_three_different_starts(self):
        for name in PERIODS:
            dossier = gm_dossiers.load(name)
            for seed in range(20):
                rng, log = random.Random(seed), []
                for _ in range(3):
                    log.append(gm_start.record(gm_start.draw(dossier, {"species": "Human", "class": "Smuggler"}, log, rng)))
                for key in ("world", "class", "story"):
                    values = [row[key] for row in log]
                    self.assertGreaterEqual(len(set(values)), 2, (name, seed, key))
                self.assertEqual(len({json.dumps(row, sort_keys=True) for row in log}), 3)

    def test_home_world_comes_up_about_as_often_as_promised(self):
        for name, low, high in ((PERIODS[0], .5, .7), (PERIODS[1], .5, .7)):
            dossier, rng = gm_dossiers.load(name), random.Random(1)
            home = next(w["world"] for w in dossier["starting_worlds"]["worlds"] if w["species"] == "Rodian")
            hits = sum(gm_start.draw(dossier, {"species": "Rodian", "class": "Mechanic"}, [], rng)["world"]["name"] == home for _ in range(800))
            self.assertTrue(low < hits / 800 < high, (name, hits))

    def test_the_biography_and_the_instructions_choose_the_world_first(self):
        dossier = gm_dossiers.load(PERIODS[0])
        for hero in ({"bio": "I was born on Arkania."}, {"instructions": "Commence sur Arkania.", "bio": "I grew up on Rodia."}):
            for seed in range(10):
                start = gm_start.draw(dossier, {"species": "Human", "class": "Smuggler", **hero}, [], random.Random(seed))
                self.assertEqual((start["world"]["name"], start["world"]["from"]), ("Arkania", "you"))

    def test_page_class_names_match_the_dossiers(self):
        for name in PERIODS:
            dossier = gm_dossiers.load(name)
            for shown in ("Republic Medic", "Bounty hunter", AGENT[name]):
                self.assertIsNotNone(gm_start.draw(dossier, {"species": "Human", "class": shown}, [], random.Random(1))["class"], shown)

    def test_a_class_of_your_own_gets_a_situation_too(self):
        for name in PERIODS:
            dossier, log = gm_dossiers.load(name), []
            for n in range(4):
                start = gm_start.draw(dossier, {"species": "Human", "class": "Circus owner"}, log, random.Random(n))
                self.assertTrue(start["class"]["text"])
                log.append(gm_start.record(start))
            self.assertEqual(len({row["class"] for row in log}), 4)
        off = {"off": [t["id"] for t in dossier["contexts"]["texts"] if t["for"] == "Smuggler"]}
        start = gm_start.draw(gm_start.edited(dossier, off), {"species": "Human", "class": "Smuggler"}, [], random.Random(1))
        self.assertIsNone(start["class"], "the player switched them all off")

    def test_beginnings_and_themes_change_from_game_to_game(self):
        dossier = gm_dossiers.load(PERIODS[0])
        for seed in range(20):
            rng, log = random.Random(seed), []
            for _ in range(6):
                start = gm_start.draw(dossier, {"species": "Human", "class": "Smuggler"}, log, rng)
                recent = {m for row in log[-3:] for m in row["motifs"]}
                self.assertEqual({gm_start.MOTIFS[m][0] for m in recent - set(start["motifs"])}, set(start["avoid"]))
                log.append(gm_start.record(start))
            self.assertEqual(len({row["mood"] for row in log}), 6)
        moods = [gm_start.draw(dossier, {"species": "Human", "class": "Medic"}, [], random.Random(n))["mood"]["id"] for n in range(400)]
        self.assertLess(moods.count("danger") / 400, .2)

    def test_the_player_can_read_and_pick_every_choice(self):
        for name in PERIODS:
            dossier, hero = gm_dossiers.load(name), {"species": "Human", "class": "Smuggler"}
            start = gm_start.draw(dossier, hero, [], random.Random(1))
            for line in gm_start.LINES:
                rows = gm_start.options(dossier, hero, line)
                if line == "memory" and not rows:
                    continue
                self.assertGreaterEqual(len(rows), 3, (name, line))
                self.assertEqual(len({r["id"] for r in rows}), len(rows))
                for row in rows:
                    new = gm_start.choose(dossier, hero, start, line, row["id"], [])
                    self.assertEqual(new[line].get("name") if line == "world" else new[line]["id"], row["id"])
                    self.assertEqual({k: new[k] for k in gm_start.LINES if k != line}, {k: start[k] for k in gm_start.LINES if k != line})
            self.assertIsNone(gm_start.choose(dossier, hero, start, "class", "nope", []))

    def test_changing_one_line_keeps_the_others_and_the_rules(self):
        dossier, rng = gm_dossiers.load(PERIODS[1]), random.Random(2)
        hero = {"species": "Human", "class": "Smuggler"}
        start = gm_start.draw(dossier, hero, [], rng)
        for line in gm_start.LINES:
            new = gm_start.change(dossier, hero, start, line, [], rng)
            self.assertNotEqual(new[line], start[line], line)
            self.assertEqual({k: v for k, v in new.items() if k not in (line, "motifs", "avoid")}, {k: v for k, v in start.items() if k not in (line, "motifs", "avoid")})
            texts = {t["id"]: t["topic"] for t in dossier["contexts"]["texts"]}
            self.assertNotEqual(texts[new["class"]["id"]], texts[new["species"]["id"]])

    def test_player_edits_to_the_contexts_are_used(self):
        dossier = gm_dossiers.load(PERIODS[1])
        mine = {"off": [t["id"] for t in dossier["contexts"]["texts"] if t["for"] == "Smuggler"],
                "added": [{"id": "own_1", "category": "class", "for": "Smuggler", "text": "You owe a favor to a lighthouse keeper."}]}
        start = gm_start.draw(gm_start.edited(dossier, mine), {"species": "Human", "class": "Smuggler"}, [], random.Random(3))
        self.assertEqual(start["class"]["text"], "You owe a favor to a lighthouse keeper.")
        self.assertIs(gm_start.edited(dossier, None), dossier)
        self.assertNotIn("own_1", json.dumps(gm_dossiers.load(PERIODS[1])))


def tagged(dossier):
    """Every row of one period that may carry answer tags, by line."""
    contexts = dossier["contexts"]
    return {"class": [t for t in contexts["texts"] if t["category"] == "class"] + gm_start.ANYONE,
            "species": [t for t in contexts["texts"] if t["category"] == "species"],
            "memory": contexts.get("memories", []), "mood": gm_start.MOODS,
            "story": dossier.get("story_types") or gm_start.STORIES}


def fits(row, answers):
    return all(not row.get(key) or answers.get(key) is None or answers[key] in row[key] for key in ("company", "ties"))


class Answers(unittest.TestCase):
    """What the player said in "Your adventure" bounds the draw of the first scene."""

    def mine(self, name=PERIODS[1]):
        return json.loads(json.dumps(gm_dossiers.load(name)))

    def test_every_tag_is_an_answer_of_the_page(self):
        page = (Path(__file__).parents[1] / "web" / "game-master.js").read_text(encoding="utf-8")
        for key, labels in gm_start.ANSWERS.items():
            offered = re.search(r"\['" + key + r"','[^']*',\[([^\]]*)\]\]", page)[1]
            self.assertEqual(re.findall(r"'([^']*)'", offered), list(labels), key)
        for name in PERIODS:
            for line, rows in tagged(gm_dossiers.load(name)).items():
                for row in rows:
                    for key, labels in gm_start.ANSWERS.items():
                        if key in row:
                            self.assertTrue(row[key] and set(row[key]) <= set(labels), (name, row["id"], key))

    def test_every_focus_has_a_story_type_in_each_period(self):
        for name in PERIODS:
            rows = tagged(gm_dossiers.load(name))["story"]
            for label in gm_start.ANSWERS["focus"]:
                self.assertTrue([r for r in rows if label in r.get("focus", [])], (name, label))

    def test_a_draw_never_contradicts_who_is_with_you_or_who_you_answer_to(self):
        for name in PERIODS:
            dossier = gm_dossiers.load(name)
            rows = {line: {r["id"]: r for r in part} for line, part in tagged(dossier).items()}
            for company, ties in (("Alone", "Independent"), ("Alone", "Criminal syndicate"), ("A small crew", "Military command")):
                answers = {"company": company, "ties": ties}
                rng, log, people = random.Random(7), [], heroes(dossier)
                for n in range(300):
                    species, klass = people[n * 7 % len(people)]
                    hero = {"species": species, "class": klass, **answers}
                    start = gm_start.draw(dossier, hero, log, rng)
                    if n % 9 == 0:
                        for line in ("mood", "class", "species", "memory", "story"):
                            start = gm_start.change(dossier, hero, start, line, log, rng)
                    for line, known in rows.items():
                        if start[line]:
                            self.assertTrue(fits(known[start[line]["id"]], answers), (name, start[line]["id"], company, ties))
                    log.append(gm_start.record(start))

    def test_a_row_that_does_not_fit_cannot_be_listed_or_chosen(self):
        dossier, hero = self.mine(), {"species": "Human", "class": "Smuggler", "company": "Alone"}
        start = gm_start.draw(dossier, hero, [], random.Random(1))
        rows = [t for t in dossier["contexts"]["texts"] if t["for"] in ("Smuggler", "Human")]
        for row in (rows[0], rows[-1], dossier["contexts"]["memories"][0], dossier["story_types"][0]):
            row["company"] = ["A small crew"]
            line = "story" if "seed" in row else "memory" if row["id"].startswith("memory") else row["category"]
            self.assertNotIn(row["id"], [r["id"] for r in gm_start.options(dossier, hero, line)])
            self.assertIsNone(gm_start.choose(dossier, hero, start, line, row["id"], []))
            self.assertIn(row["id"], [r["id"] for r in gm_start.options(dossier, {**hero, "company": "A small crew"}, line)])

    def test_nothing_fitting_falls_back_to_anyone_and_switched_off_stays_empty(self):
        dossier = self.mine()
        for row in dossier["contexts"]["texts"] + dossier["contexts"]["memories"]:
            row["company"] = ["A small crew"]
        hero = {"species": "Human", "class": "Smuggler", "company": "Alone"}
        start = gm_start.draw(dossier, hero, [], random.Random(1))
        self.assertIn(start["class"]["id"], [r["id"] for r in gm_start.ANYONE])
        self.assertEqual((start["species"], start["memory"]), (None, None))
        off = {"off": [t["id"] for t in dossier["contexts"]["texts"] if t["for"] == "Smuggler"]}
        self.assertIsNone(gm_start.draw(gm_start.edited(dossier, off), hero, [], random.Random(1))["class"])

    def test_focus_leads_the_story_and_the_class_but_games_still_differ(self):
        dossier = self.mine()
        lead = [t for t in dossier["contexts"]["texts"] if t["for"] == "Smuggler"]
        for row in lead + dossier["story_types"]:
            row.pop("focus", None)
        lead[2]["focus"] = dossier["story_types"][4]["focus"] = ["The Force"]
        hero = {"species": "Human", "class": "Smuggler", "focus": "The Force"}
        wanted = (lead[2]["id"], dossier["story_types"][4]["id"])
        for seed in range(30):
            rng = random.Random(seed)
            start = gm_start.draw(dossier, hero, [], rng)
            self.assertEqual((start["class"]["id"], start["story"]["id"]), wanted)
            again = gm_start.draw(dossier, hero, [gm_start.record(start)], rng)
            self.assertNotEqual(again["class"]["id"], wanted[0])
            self.assertNotEqual(again["story"]["id"], wanted[1])
            other = gm_start.change(dossier, hero, start, "story", [], rng)
            self.assertNotEqual(other["story"]["id"], wanted[1])
            self.assertEqual(gm_start.change(dossier, hero, other, "story", [], rng)["story"]["id"], wanted[1])
        for line, first in (("class", wanted[0]), ("story", wanted[1])):
            listed = [r["id"] for r in gm_start.options(dossier, hero, line)]
            self.assertEqual(listed[0], first)
            self.assertEqual(sorted(listed), sorted(r["id"] for r in gm_start.options(dossier, {**hero, "focus": None}, line)))

    def test_an_unknown_answer_is_free(self):
        dossier, hero = gm_dossiers.load(PERIODS[0]), {"species": "Human", "class": "Smuggler"}
        for bad in ("Let GM decide", "Nope", 4, ["Alone"], {"a": 1}, None):
            odd = {**hero, "company": bad, "ties": bad, "focus": bad}
            for seed in range(5):
                self.assertEqual(gm_start.draw(dossier, odd, [], random.Random(seed)), gm_start.draw(dossier, hero, [], random.Random(seed)))

    def test_no_tag_leaves_the_server(self):
        for name in PERIODS:
            dossier, rng = gm_dossiers.load(name), random.Random(3)
            hero = {"species": "Human", "class": "Smuggler", "company": "A small crew", "focus": "Underworld", "ties": "Independent"}
            start = gm_start.draw(dossier, hero, [], rng)
            seen = [start] + [gm_start.change(dossier, hero, start, line, [], rng) for line in gm_start.LINES]
            for line in gm_start.LINES:
                rows = gm_start.options(dossier, hero, line)
                self.assertTrue(all(set(r) == {"id", "name", "text"} for r in rows), (name, line))
                seen += [gm_start.choose(dossier, hero, start, line, r["id"], []) for r in rows]
            for row in seen:
                for line in gm_start.LINES:
                    self.assertFalse(set(row[line] or {}) & set(gm_start.ANSWERS), (name, line))


class Names(unittest.TestCase):
    def test_every_species_has_names(self):
        for name in PERIODS:
            for species, _ in heroes(gm_dossiers.load(name)):
                self.assertGreaterEqual(len(gm_names.NAMES[species].split("|")), 8, species)

    def test_names_are_new_and_varied(self):
        rng, used = random.Random(1), []
        for _ in range(5):
            cast = gm_names.suggest("Duros", rng, used)
            self.assertEqual(len({p["species"] for p in cast}), 6)
            self.assertFalse({p["name"] for p in cast} & set(used))
            used += [p["name"] for p in cast]


class Request(unittest.TestCase):
    """The page asks through the usual Game Master route. No model is needed."""

    def test_draw_and_change_through_the_route(self):
        hero = {"species": "Human", "class": "Smuggler"}
        start = game_master.game_master_call({"op": "start", "dossier": PERIODS[1], "hero": hero, "log": []})["start"]
        self.assertEqual(set(start), set(gm_start.LINES) | {"names", "motifs", "avoid"})
        new = game_master.game_master_call({"op": "start", "dossier": PERIODS[1], "hero": hero, "log": [], "start": start, "change": "class"})["start"]
        self.assertNotEqual(new["class"]["id"], start["class"]["id"])
        body = {"op": "start", "dossier": PERIODS[1], "hero": hero, "log": [], "start": start}
        rows = game_master.game_master_call({**body, "list": "class"})["options"]
        self.assertEqual(set(rows[0]), {"id", "name", "text"})
        new = game_master.game_master_call({**body, "change": "class", "pick": rows[-1]["id"]})["start"]
        self.assertEqual(new["class"]["id"], rows[-1]["id"])
        for bad in ({"list": "moon"}, {"change": "class", "pick": "nope"}, {"change": "class", "pick": 4}):
            with self.assertRaises(app.AppError):
                game_master.game_master_call({**body, **bad})

    def test_bad_requests_are_refused(self):
        for body in ({"dossier": "nope"}, {"dossier": PERIODS[1], "hero": []}, {"dossier": PERIODS[1], "hero": {}, "start": 4, "change": "class"},
                     {"dossier": PERIODS[1], "hero": {}, "start": {}, "change": "moon"}):
            with self.assertRaises(app.AppError):
                game_master.game_master_call({"op": "start", **body})

    def test_a_draw_never_carries_a_secret_or_the_future(self):
        for name in PERIODS:
            dossier = gm_dossiers.load(name)
            for species, klass in heroes(dossier):
                text = json.dumps(gm_start.draw(dossier, {"species": species, "class": klass}, [], random.Random(5)), ensure_ascii=False)
                self.assertEqual([w["world"] for w in dossier["starting_worlds"]["worlds"] if w["war_arrives"] in text], [])
                self.assertEqual([c["id"] for c in dossier["cards"] if c.get("gm_only") and c["truth"] in text], [])


if __name__ == "__main__":
    unittest.main()
