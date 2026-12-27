import json
from pathlib import Path
import subprocess
import unittest
from backend import gm_checks as rules

ROOT = Path(__file__).resolve().parents[1]


class UnifiedRules(unittest.TestCase):
    def test_browser_parity_all_profiles(self):
        output = subprocess.check_output(["node", "tests/gm_live.cjs", "--parity"], cwd=ROOT, text=True)
        count = 0
        for line in output.splitlines():
            row = json.loads(line)
            faces = iter(row["faces"])
            spec = rules.prepare_check(row["check"])
            result = rules.execute(spec, lambda _: next(faces))
            for key in ("total", "degree", "dc", "modifier"):
                self.assertEqual(result[key], row["expected"][key], (row["check"]["system"], row["check"]["skill"], key, spec))
            count += 1
        self.assertGreater(count, 1000)

    def direct(self, skill, **extra):
        attrs = dict(might=2, reflex=2, grit=2, wits=2, insight=2, presence=2)
        return rules.prepare_check(dict(system="starwars", action=True, skill=skill, target=12, hasTarget=False,
                                        sheet=dict(attrs=attrs, skills={"stealth": 1}), **extra))

    def test_a_direct_save_adds_the_bonus_shown(self):
        for skill in ("fortitude", "save_reflex", "will"):
            spec = self.direct(skill)
            self.assertEqual(spec["modifier"], 4, skill)
            self.assertEqual(rules.execute(spec, lambda _: 8)["degree"], "success", skill)
        self.assertEqual(self.direct("Counterattack", counter=True)["modifier"], 3)
        self.assertEqual(self.direct("stealth")["modifier"], 3)
        self.assertEqual(self.direct("perception")["modifier"], 2)

    def test_browser_parity_of_direct_actions(self):
        output = subprocess.check_output(["node", "tests/gm_live.cjs", "--actions"], cwd=ROOT, text=True)
        rows = [json.loads(line) for line in output.splitlines()]
        self.assertTrue({"fortitude", "save_reflex", "will", "stealth"} <= {row["check"]["skill"] for row in rows})
        for row in rows:
            self.assertEqual(rules.prepare_check(row["check"])["modifier"], row["shown"], row["check"]["skill"])

    def test_invalid_and_critical(self):
        base = dict(system="dd35", sides=20, modifier=3, dc=13, attack=True, policy="confirm")
        faces = iter([20, 1])
        self.assertEqual(rules.execute(base, lambda _: next(faces))["degree"], "success")
        faces = iter([20, 12])
        self.assertEqual(rules.execute(base, lambda _: next(faces))["degree"], "critical")
        for patch in ({"sides": 6}, {"mode": "bad"}, {"modifier": True}, {"extra": 99}):
            with self.assertRaises(ValueError):
                rules.execute(dict(base, **patch))

    def test_pool_and_exchange(self):
        faces = iter([2, 5])
        self.assertEqual(rules.roll_pool("2d6+3", lambda _: next(faces))["result"], "2 + 5+3 = 10")
        for formula in ("0d6", "21d6", "2d101", "bad"):
            with self.assertRaises(ValueError):
                rules.roll_pool(formula)
        faces = iter([3, 20, 12, 4, 2])
        r = rules.exchange_result(dict(system="dd35", damage_die=6, hit=True, critical=False,
                                       enemy_hp=8, hp=12, ac=13), lambda _: next(faces))
        self.assertEqual(r["enemy_hp"], 5)
        self.assertEqual(r["hp"], 6)
        self.assertEqual(r["counter"]["confirmation"], 12)

    def test_custom_check_rejects_unknown(self):
        with self.assertRaises(ValueError):
            rules.prepare_check(dict(system="starwars", skill="missing", difficulty="easy", sheet={}))


if __name__ == "__main__":
    unittest.main()
