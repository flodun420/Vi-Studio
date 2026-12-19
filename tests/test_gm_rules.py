import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
import gm_rules as g  # noqa: E402

ATTRS = {"might": 0, "reflex": 3, "grit": 1, "wits": 1, "insight": -1, "presence": 2}


def seq(*values):
    it = iter(values)
    return lambda sides: next(it)


class GmRulesTests(unittest.TestCase):
    def setUp(self):
        self.pack = g.load_pack(ROOT / "packs" / "star-wars.pack.json")
        self.sheet = g.new_character(self.pack, "smuggler", "Test", ATTRS)

    def test_pack_loads_and_prompt_mentions_rules(self):
        self.assertEqual(self.pack["id"], "star-wars")
        self.assertIn("roll_request", g.gm_prompt(self.pack))

    def test_every_archetype_builds_a_character(self):
        for a in self.pack["archetypes"]:
            s = g.new_character(self.pack, a["id"], "X", ATTRS)
            self.assertGreater(s["vitality"], 0)
        s = g.new_character(self.pack, "hidden_adept", "X", ATTRS)
        self.assertEqual(s["force"]["pool"], 3)
        self.assertNotIn("force", self.sheet)

    def test_character_rejects_bad_attributes(self):
        with self.assertRaises(g.PackError):
            g.new_character(self.pack, "smuggler", "X", {**ATTRS, "might": 3})

    def test_derived_stats(self):
        self.assertEqual(self.sheet["vitality_max"], 14)
        self.assertEqual(self.sheet["guard"], 10 + 3 + 1)

    def test_check_degrees(self):
        # piloting = reflex 3 + rank 2 = +5
        r = g.check_payload(self.pack, self.sheet, "piloting", "moderate", roller=seq(10))
        self.assertEqual((r["total"], r["dc"], r["degree"], r["expr"]), (15, 12, "success", "1d20+5"))
        self.assertEqual(g.check_payload(self.pack, self.sheet, "piloting", 10, roller=seq(15))["degree"], "strong")
        self.assertEqual(g.check_payload(self.pack, self.sheet, "piloting", 20, roller=seq(5))["degree"], "complication")
        self.assertEqual(g.check_payload(self.pack, self.sheet, "piloting", 17, roller=seq(8))["degree"], "fail")
        c = g.check_payload(self.pack, self.sheet, "piloting", "heroic", roller=seq(20))
        self.assertEqual((c["degree"], c["crit"], c["success"]), ("critical", "crit", True))
        f = g.check_payload(self.pack, self.sheet, "piloting", "easy", roller=seq(1))
        self.assertEqual((f["degree"], f["crit"], f["success"]), ("complication", "fumble", False))

    def test_advantage_drops_one_die(self):
        r = g.check_payload(self.pack, self.sheet, "stealth", 12, mode="adv", roller=seq(4, 17))
        self.assertEqual([d.get("dropped", False) for d in r["dice"]], [True, False])
        self.assertEqual(r["total"], 17 + 3)
        r = g.check_payload(self.pack, self.sheet, "stealth", 12, mode="dis", roller=seq(4, 17))
        self.assertEqual([d.get("dropped", False) for d in r["dice"]], [False, True])

    def test_real_rng_stays_in_range(self):
        for _ in range(200):
            v = g.check_payload(self.pack, self.sheet, "piloting", 10)["dice"][0]["value"]
            self.assertTrue(1 <= v <= 20)

    def test_state_changes_are_validated(self):
        changes = [
            {"type": "hp", "delta": -99}, {"type": "hp", "delta": 3},
            {"type": "credits", "delta": -500}, {"type": "credits", "delta": -50},
            {"type": "item_add", "item": "medpac", "qty": 2}, {"type": "item_add", "item": "custom:Rusty key"},
            {"type": "item_add", "item": "death_star"}, {"type": "item_remove", "item": "comlink"},
            {"type": "item_remove", "item": "comlink"}, {"type": "meter", "id": "attention", "delta": 9},
            {"type": "force", "delta": 1}, {"type": "teleport"},
        ]
        s, applied, rejected = g.apply_changes(self.pack, self.sheet, changes)
        self.assertEqual(s["vitality"], 3)
        self.assertEqual(s["credits"], 150)
        self.assertEqual(s["meters"]["attention"], 5)
        inv = {r["id"]: r["qty"] for r in s["inventory"]}
        self.assertEqual((inv["medpac"], inv["custom:Rusty key"], "comlink" in inv), (2, 1, False))
        self.assertEqual(sorted(r["change"]["type"] for r in rejected),
                         ["credits", "force", "item_add", "item_remove", "teleport"])
        self.assertEqual(self.sheet["vitality"], 14)  # original sheet untouched

    def test_armor_changes_guard(self):
        s, _, _ = g.apply_changes(self.pack, self.sheet, [{"type": "item_add", "item": "combat_armor"}])
        self.assertEqual(s["guard"], 10 + 3 + 2)


if __name__ == "__main__":
    unittest.main()
