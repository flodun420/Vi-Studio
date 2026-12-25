"""A narrator that moves the story on: news after quiet turns, no worn images, whole actions, one retry."""
import copy
import json
from unittest.mock import patch

from backend import app, game_master, gm_period, gm_scene
from tests.test_gm_period import WAR, Requests as Base

TALES = ["Ilsa folds the ration wrapper again. A loose panel ticks behind you.",
         "The loose panel is ticking. She looks at the fuel board.",
         "K1D3 turns its dome. Ilsa has folded a ration wrapper into a bird.",
         "Behind the loose panels, water drips. The ration wrapper lies on the table.",
         "The pump starts. Ilsa smiles at K1D3."]


class Fresh(Base):
    def text(self, sent):
        return json.dumps(sent[0][0], ensure_ascii=False)

    def test_worn_pairs_are_found_whatever_their_form(self):
        self.assertEqual(sorted(gm_scene.worn(TALES)), ["loose panel", "ration wrapper"])
        self.assertEqual(gm_scene.worn(TALES, "I pick up the wrapper."), ["loose panel"])
        self.assertEqual(gm_scene.worn(TALES[:2]), [])
        self.assertEqual(gm_scene.worn(["Mira Tane waits here."] * 5 + ["Then Mira Tane left."] * 3, ), [])
        self.assertEqual(gm_scene.worn(["", None, 3]), [])

    def test_a_cloud_narrator_is_told_what_is_worn(self):
        story = [["Look", tale] for tale in TALES]
        _, sent = self.cloud(self.context(WAR, story=story))
        self.assertIn("Already used too often: ", self.text(sent))
        # What the scene is about stays allowed.
        _, sent = self.cloud(self.context(WAR, story=story, worldState={"location": "Taris", "objective": "Repair the panel"}))
        self.assertIn("Already used too often: ration wrapper.", self.text(sent))
        _, sent = self.cloud(self.context(WAR, story=story[:2]))
        self.assertNotIn("Already used too often", self.text(sent))

    def test_news_comes_after_two_quiet_turns(self):
        calm, seen = None, []
        for turn in range(7):
            result, sent = self.cloud(self.context(WAR, calm=calm, turnsPlayed=turn + 1))
            seen.append("Nothing new has happened" in self.text(sent))
            self.assertNotIn('"calm"', self.text(sent).replace("\\", ""))
            calm = result["calm"]
        self.assertEqual(seen, [False, False, True, False, False, True, False])

    def test_the_news_changes_and_is_rarely_a_danger(self):
        self.assertGreaterEqual(len(gm_period.NEWS), 8)
        self.assertEqual(len({gm_period.news(turn) for turn in range(3, 3 + 3 * len(gm_period.NEWS), 3)}), len(gm_period.NEWS))
        self.assertLessEqual(sum("trouble" in row for row in gm_period.NEWS), 2)

    def test_events_rolls_trips_and_fights_are_not_quiet(self):
        for extra in ({"resolution": {"success": True}}, {"action": "I fly to Dantooine."}, {"enemies": [{"name": "Thug", "hp": 5}]}, {"downfall": "Robbed."}):
            result, sent = self.cloud(self.context(WAR, calm=2, **extra))
            self.assertNotIn("Nothing new has happened", self.text(sent), extra)
            self.assertEqual(result["calm"], 0, extra)
        result, _ = self.cloud(self.context(WAR, calm=1), self.scene(check={"skill": "stealth", "dc": "easy", "stakes": "Being seen"}))
        self.assertEqual(result["calm"], 0)
        # A pause the player asked for stays a pause.
        result, sent = self.cloud(self.context(WAR, calm=2, action="Let three hours pass."))
        self.assertNotIn("Nothing new has happened", self.text(sent))
        self.assertEqual(self.cloud(self.context(WAR, calm="x"))[0]["calm"], 1)

    def test_local_narrators_get_the_news_too(self):
        result, sent = self.local(self.context(WAR, calm=2))
        self.assertIn("Nothing new has happened", json.dumps(sent[0]))
        self.assertEqual(result["calm"], 0)

    def test_an_action_left_out_is_written_again_once(self):
        ask = self.context(WAR, action="I go back to the ship and ask Ilsa about the Rodian.")
        half = self.scene("You finish your soup.", left="Going back to the ship and asking Ilsa")
        result, sent = self.cloud(copy.deepcopy(ask), half, self.scene("Ilsa puts the map down."))
        self.assertEqual((len(sent), result["narration"]), (2, "Ilsa puts the map down."))
        self.assertIn("Going back to the ship and asking Ilsa", sent[1][0][-1]["content"])
        self.assertNotIn("left", result)
        result, sent = self.cloud(copy.deepcopy(ask), half)
        self.assertEqual((len(sent), result["narration"]), (2, "You finish your soup."))
        # A second try that goes wrong never costs the first scene.
        for failed in ({"narration": "Cut"}, self.scene("")):
            result, sent = self.cloud(copy.deepcopy(ask), half, failed)
            self.assertEqual((len(sent), result["narration"]), (2, "You finish your soup."))
        # A roll comes first, and a scene without a player's action owes nothing.
        roll = {"skill": "stealth", "dc": "easy", "stakes": "Being seen"}
        self.assertEqual(len(self.cloud(copy.deepcopy(ask), {**half, "check": roll})[1]), 1)
        self.assertEqual(len(self.cloud(self.context(WAR, continuing=True), half)[1]), 1)
        self.assertEqual(len(self.cloud(self.context(WAR, resolution={"success": True}), half)[1]), 1)

    def test_other_games_stay_as_they_were(self):
        context = self.context(WAR, calm=2, story=[["Look", t] for t in TALES])
        del context["dossier"]
        result, sent = self.cloud(context, self.scene(left="x"))
        self.assertEqual(len(sent), 1)
        self.assertNotIn("calm", result)
        for words in ("Already used too often", "Nothing new has happened"):
            self.assertNotIn(words, self.text(sent))
        self.assertNotIn("left", sent[0][1]["properties"])

    def test_an_incomplete_reply_is_asked_again_once(self):
        result, sent = self.cloud(self.context(WAR), {"narration": "Half"}, self.scene("Whole."))
        self.assertEqual((len(sent), result["narration"]), (2, "Whole."))
        with self.assertRaises(app.AppError) as caught:
            self.cloud(self.context(WAR), {"narration": "Half"})
        self.assertEqual(caught.exception.code, "gm_turn")

    def test_an_empty_answer_from_open_webui_is_asked_again_too(self):
        whole = {"message": {"content": json.dumps(self.scene("Whole."))}, "done_reason": "stop"}
        bad = app.AppError(502, "gm_turn", "Unexpected model reply via Open WebUI.")
        down = app.AppError(502, "gm_cloud", "Open WebUI cloud model returned HTTP 429.")
        call = lambda: game_master.game_master_call({"op": "turn", "provider": "gemini", "model": "cloud", "context": self.context(WAR)}, object())
        with patch.object(game_master, "gm_catalog", return_value=(["cloud"], "hit")):
            with patch.object(game_master, "gm_cloud_reply", side_effect=[bad, whole]):
                self.assertEqual(call()["narration"], "Whole.")
            with patch.object(game_master, "gm_cloud_reply", side_effect=[down, whole]) as asked, self.assertRaises(app.AppError):
                call()
            self.assertEqual(asked.call_count, 1)


del Base
