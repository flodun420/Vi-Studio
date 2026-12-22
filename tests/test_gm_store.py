"""Game Master campaigns in SQLite. Isolated data, no model or browser."""
import json
import stat

from tests.test_routes20 import Keys, RouteCase

PATH = "/api/game-master/campaigns"


def campaign(name="Lighthouse", **extra):
    return json.dumps({"id": "c1", "name": name, "journal": [], **extra}, ensure_ascii=False)


class Campaigns(RouteCase):
    def setUp(self):
        self.serve(Keys())

    def save(self, rev=0, data=None, key="c1"):
        return self.call(PATH, {"op": "save", "id": key, "rev": rev, "data": campaign() if data is None else data})

    def items(self):
        return {row["id"]: row for row in self.call(PATH)[1]["items"]}

    def test_exact_text_survives_a_round_trip(self):
        text = campaign("Épée 🗡", ratio=1.0, lone="@").replace("@", "\\ud83d")
        self.assertEqual(self.save(data=text), (200, {"rev": 1}))
        self.assertEqual(self.items()["c1"], {"id": "c1", "rev": 1, "deleted": False, "data": text})

    def test_stale_revision_never_overwrites(self):
        self.save()
        self.assertEqual(self.save(1, campaign("Second")), (200, {"rev": 2}))
        for rev in (0, 1):
            status, body = self.save(rev, campaign("Stale"))
            self.assertEqual((status, body["error"]["code"]), (409, "campaign_conflict"))
        self.assertEqual(self.call(PATH, {"op": "delete", "id": "c1", "rev": 1})[0], 409)
        self.assertEqual(json.loads(self.items()["c1"]["data"])["name"], "Second")

    def test_repeating_a_lost_save_is_harmless(self):
        self.save()
        self.assertEqual(self.save(), (200, {"rev": 1}))

    def test_delete_removes_the_content_and_can_be_followed_by_a_restore(self):
        self.save()
        self.assertEqual(self.call(PATH, {"op": "delete", "id": "c1", "rev": 1}), (200, {"rev": 2}))
        self.assertEqual(self.items()["c1"], {"id": "c1", "rev": 2, "deleted": True, "data": ""})
        self.assertEqual(self.save(2), (200, {"rev": 3}))
        self.assertFalse(self.items()["c1"]["deleted"])
        self.assertEqual(self.call(PATH, {"op": "delete", "id": "missing", "rev": 1}), (200, {"rev": 0}))

    def test_backup_is_private_and_written_once(self):
        text = json.dumps({"v": 1, "campaigns": [json.loads(campaign())]})
        for _ in range(2):
            self.assertEqual(self.call(PATH, {"op": "backup", "data": text}), (200, {"saved": True}))
        files = list(self.state.backup_dir.glob("game-master-*.json"))
        self.assertEqual(len(files), 1)
        self.assertEqual(files[0].read_text("utf-8"), text)
        self.assertEqual(stat.S_IMODE(files[0].stat().st_mode), 0o600)

    def test_invalid_requests_change_nothing(self):
        bad = [{"op": "save", "id": i, "rev": 0, "data": "{}"} for i in ("", "../x", "a" * 129, 4, None)]
        bad += [{"op": "save", "id": "c1", "rev": r, "data": "{}"} for r in (-1, True, "1", None)]
        bad += [{"op": "save", "id": "c1", "rev": 0, "data": d} for d in ("[]", "{", "", None, {"id": "c1"})]
        bad += [{"op": "backup", "data": "nope"}, {"op": "purge"}, []]
        for body in bad:
            with self.subTest(str(body)[:80]):
                self.assertEqual(self.call(PATH, body)[0], 400)
        self.assertEqual(self.items(), {})
        self.assertEqual(self.call(PATH, cookie=False)[0], 401)
