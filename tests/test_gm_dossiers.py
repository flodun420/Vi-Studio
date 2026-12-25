"""Old Republic dossiers: they load, stay on the server, and keep their secrets."""
from http.client import HTTPConnection
import json
from pathlib import Path
import re
import tempfile
from threading import Thread
import unittest
from unittest.mock import patch

from backend import app, game_master, gm_dossiers

ROOT = Path(__file__).resolve().parents[1]
PERIODS = {"starwars-mandalorian-wars": "Mandalorian Wars",
           "starwars-revans-empire": "Revan's Empire",
           "starwars-galactic-cold-war": "Galactic Cold War"}


def secrets(dossier):
    """Text only a secret card holds. Failures name the card id, never its content."""
    return [(card["id"], card[key]) for card in dossier["cards"] if card.get("gm_only")
            for key in ("truth", "show") if card.get(key)]


class Dossiers(unittest.TestCase):
    def test_the_three_periods_load(self):
        for name, period in PERIODS.items():
            dossier = gm_dossiers.load(name)
            self.assertEqual((dossier["id"], dossier["period"]), (name, period))
            self.assertTrue(dossier["cards"] and dossier["events"] and dossier["contexts"]["texts"])

    def test_optional_parts_may_be_missing(self):
        self.assertNotIn("story_types", gm_dossiers.load("starwars-mandalorian-wars"))
        self.assertIn("story_types", gm_dossiers.load("starwars-revans-empire"))

    def test_unknown_unsafe_or_damaged_dossiers_are_ignored(self):
        for name in (None, 3, "", "starwars-nothing", "../gm_profiles", "/etc/passwd"):
            self.assertIsNone(gm_dossiers.load(name))
        with tempfile.TemporaryDirectory() as folder, patch.object(gm_dossiers, "FOLDER", Path(folder)):
            for name, text in (("broken", "{"), ("list", "[]"), ("other", '{"id":"elsewhere","cards":[]}')):
                Path(folder, name + ".json").write_text(text)
                self.assertIsNone(gm_dossiers.load(name))

    def test_player_cards_leave_out_every_secret(self):
        for name in PERIODS:
            dossier = gm_dossiers.load(name)
            self.assertTrue(secrets(dossier))
            cards = gm_dossiers.player_cards(dossier)
            self.assertFalse([c["id"] for c in cards if c.get("gm_only")])
            self.assertEqual(len(cards) + sum(bool(c.get("gm_only")) for c in dossier["cards"]), len(dossier["cards"]))

    def test_the_page_holds_no_secret(self):
        page = "".join(p.read_text() for p in (ROOT / "web").glob("*.js"))
        for name in PERIODS:
            self.assertEqual([i for i, text in secrets(gm_dossiers.load(name)) if text in page], [])

    def test_the_server_never_serves_a_dossier(self):
        server = app.StudioServer(("127.0.0.1", 0), app.Handler)
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            for path in ("/starwars-revans-empire.json", "/dossiers/starwars-revans-empire.json", "/backend/dossiers/starwars-revans-empire.json"):
                connection = HTTPConnection(*server.server_address, timeout=5)
                connection.request("GET", path)
                self.assertNotEqual(connection.getresponse().status, 200)
                connection.close()
        finally:
            server.shutdown(); server.server_close()


class Narrator(unittest.TestCase):
    def request(self, period):
        sent = []

        def local(path, body=None, **options):
            if path == "/api/tags":
                return {"models": [{"name": "local"}]}
            sent.append(json.dumps(body, ensure_ascii=False))
            return {"message": {"content": json.dumps({"check": None, "narration": "The door opens."})}, "done_reason": "stop"}

        context = {"setting": "Star Wars", "era": "Old Republic", "period": period, "action": "I look around."}
        with patch.object(game_master, "local_ollama", side_effect=local):
            game_master.game_master_call(dict(op="turn", model="local", context=context))
        return sent[0]

    def test_no_secret_reaches_the_narrator(self):
        for name, period in PERIODS.items():
            text = self.request(period)
            self.assertEqual([i for i, secret in secrets(gm_dossiers.load(name)) if secret in text], [])

    def test_period_texts_only_say_what_people_know(self):
        empire, cold, war = (self.request(p) for p in ("Revan's Empire", "Galactic Cold War", "Mandalorian Wars"))
        self.assertIn("3959", empire); self.assertNotIn("Star Forge", empire)
        self.assertIn("Treaty of Coruscant", cold); self.assertNotIn("Vitiate", cold)
        self.assertRegex(war, r"At first the Jedi Council refuses")
        self.assertRegex(war, r"later it lets the Revanchists")
        page = (ROOT / "web/game-master.js").read_text()
        self.assertFalse(re.search(r"Star Forge|Vitiate", page))


if __name__ == "__main__":
    unittest.main()
