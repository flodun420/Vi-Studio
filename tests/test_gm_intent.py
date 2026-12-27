"""What a player refuses, in both languages. The rest of the action must stay whole."""
import unittest

from backend.gm_intent import refuses, wanted


class Intent(unittest.TestCase):
    def test_a_full_refusal_leaves_nothing(self):
        for action in ("Je ne pars pas pour Coruscant.", "I refuse to fly to Coruscant.", "Je ne dors pas", "I won't go to Coruscant.",
                       "I will not sleep.", "I never return to Coruscant", "I'm not going to wait two hours.", "Je refuse.", "I decline.",
                       "Je rejette son offre.", "Non merci.", "No thanks!", "Pas question de partir.", "Il est hors de question de dormir ici.", "Il n'est pas question de partir.",
                       "No way.", "I hold my fire.", "Je retiens mon tir.", "Je n’attends plus.", "Je ne signe rien.", "I refuse to stay and sleep.", "Je refuse de rester et dormir.", "I can't sleep.",
                       "Je pars pas pour Coruscant.", "No."):
            self.assertEqual(wanted(action), "", action)
            self.assertTrue(refuses(action), action)

    def test_only_the_refused_part_goes(self):
        for action, kept, gone in (
                ("Je refuse de rester, je pars pour Coruscant", ["pars pour coruscant"], "rester"),
                ("Je ne reste pas ici et je pars pour Coruscant", ["pars pour coruscant"], "reste"),
                ("I don't sleep, I search the room", ["search the room"], "sleep"),
                ("Je pars sans attendre pour Coruscant", ["pars", "coruscant"], "attendre"),
                ("I fly to Coruscant without stopping to sleep", ["fly to coruscant"], "sleep"),
                ("I refuse to stay but fly to Coruscant", ["fly to coruscant"], "stay"),
                ("Je ne dors pas puis je fouille la cale", ["fouille la cale"], "dors"),
                ("I fly to Coruscant and never look back", ["fly to coruscant"], "never"),
                ("Je refuse l'offre et pars pour Telos", ["pars pour telos"], "offre"),
                ("Je ne reste pas et vais à Telos", ["vais a telos"], "reste"),
                ("I refuse the offer and fly to Telos", ["fly to telos"], "offer"),
                ("Je n'ai pas le choix : j'accepte", ["j'accepte"], "choix")):
            self.assertTrue(refuses(action), action)
            for words in kept:
                self.assertIn(words, wanted(action), action)
            self.assertNotIn(gone, wanted(action), action)

    def test_what_only_looks_like_a_refusal(self):
        for action, kept in (("Je ne pars que pour Coruscant", "pars que pour coruscant"), ("I can't wait to fly to Coruscant", "fly to coruscant"),
                             ("Je n'hésite pas à partir pour Coruscant", "partir pour coruscant"), ("I don't hesitate to shoot", "shoot"),
                             ("Je ne refuse pas le marché", "le marche"), ("I don't stop shooting", "shooting"),
                             ("I look around, there is no way out", "no way out"), ("Je fais un pas vers la porte", "un pas vers la porte"),
                             ("I fly to Coruscant.", "i fly to coruscant.")):
            self.assertIn(kept, wanted(action), action)
            self.assertFalse(refuses(action), action)

    def test_the_refusal_of_someone_else_is_not_the_player_s(self):
        for action, kept in (("Je suis le garde qui refuse de parler", "je suis le garde"), ("I pay the man who won't trust me", "i pay the man"),
                             ("Le marchand refuse, je paie le double", "je paie le double"), ("If he will not talk, I shoot", "i shoot")):
            self.assertEqual(wanted(action), kept, action)
            self.assertFalse(refuses(action), action)

    def test_nothing_to_read(self):
        for action in (None, "", "  "):
            self.assertEqual((wanted(action), refuses(action)), ("", False))


if __name__ == "__main__":
    unittest.main()
