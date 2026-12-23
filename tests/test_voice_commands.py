"""Spoken app commands in English and French, custom phrases, spoken conversation."""
import json
import sqlite3
import tempfile
import time
import unittest
from unittest.mock import Mock

from backend import app, voice_commands as vc
from tests.test_ear import Keys
from tests.test_routes20 import RouteCase

NAMES = [
    {"kind": "folder", "id": "p1", "name": "Dune Rising", "parent": "", "top": True},
    {"kind": "folder", "id": "n1", "name": "Notes & Documents", "parent": "Dune Rising", "top": False},
    {"kind": "folder", "id": "n2", "name": "Notes & Documents", "parent": "Other", "top": False},
    {"kind": "Project", "id": "a1", "name": "Garden", "parent": "", "top": True},
    {"kind": "Campaign", "id": "c1", "name": "Neverwinter", "parent": "", "top": True},
]


def action(text, shortcuts=None, names=NAMES):
    found = vc.match(text, shortcuts or {}, names)
    return found and (found.get("ui"), found.get("arg"))


class MatchTests(unittest.TestCase):
    def test_pages_and_widgets_in_both_languages(self):
        for text, expected in (
                ("Go to Writer.", ("page", "writer")), ("Va dans writer", ("page", "writer")),
                ("Ouvre les réglages", ("page", "settings")), ("open quick note widget", ("quicknote", "open")),
                ("Ouvre mes notes", ("writer", "notes")), ("ferme mes notes", ("quicknote", "close")),
                ("open the music widget", ("music", "open")), ("mets la musique en pause", ("music", "pause")),
                ("next song", ("music", "next")), ("open LouLou tracker", ("loulou", "open")),
                ("ouvre les tâches", ("planner", "tasks")), ("Peux-tu ouvrir l'agenda, s'il te plaît ?", ("planner", "calendar")),
                ("nouvelle conversation", ("shortcut", "/new")), ("open Vi Core settings", ("settings", 4))):
            self.assertEqual(action(text), expected, text)

    def test_every_built_in_command_has_working_english_and_french_phrases(self):
        rows = vc.commands()
        self.assertGreater(len(rows), 30)
        for row in (r for r in rows if not r.get("pattern")):
            for language in ("en", "fr"):
                self.assertTrue(row[language], row["label"])
                for phrase in row[language]:
                    found = vc.match(phrase, {}, [])
                    self.assertEqual(found and found["label"], row["label"], phrase)

    def test_names_of_folders_projects_and_campaigns(self):
        self.assertEqual(action("Go to Dune Rising"), ("folder", "p1"))
        self.assertEqual(action("ouvre le projet Garden"), ("result", {"kind": "Project", "id": "a1"}))
        self.assertEqual(action("open campaign Neverwinter"), ("result", {"kind": "Campaign", "id": "c1"}))
        self.assertEqual(action("va dans Notes & Documents de Dune Rising"), ("folder", "n1"))
        self.assertEqual(action("go to Notes and Documents in Other"), ("folder", "n2"))
        self.assertIn("Several", vc.match("open notes and documents", {}, NAMES)["say"])
        self.assertIn("can't find", vc.match("go to Atlantis", {}, NAMES)["say"])
        self.assertIsNone(vc.match("open spotify", {}, NAMES))      # left to Vi Bridge
        self.assertIsNone(vc.match("who's Elon Musk", {}, NAMES))

    def test_projects_and_folders_invite_a_discussion(self):
        self.assertEqual(vc.match("go to Dune Rising", {}, NAMES)["after"], "discuss")
        self.assertEqual(vc.match("go to writer", {}, NAMES)["after"], "more")

    def test_custom_phrases_point_at_any_command(self):
        self.assertEqual(action("Mon univers !", {"mon univers": "go to Dune Rising"}), ("folder", "p1"))
        self.assertEqual(vc.expand("Spotify.", {"spotify": "open spotify"}), "open spotify")
        self.assertEqual(vc.expand("Écoute ça", {"ecoute ca": "open music"}), "open music")


MEDIA = NAMES + [
    {"kind": "Game", "id": "starwars", "name": "Star Wars", "parent": "", "top": True, "stock": True},
    {"kind": "Game", "id": "set_abc", "name": "Dark Sun", "parent": "", "top": True, "stock": False},
    {"kind": "Track", "id": "t1", "name": "Time", "parent": "Hans Zimmer", "top": True},
    {"kind": "Album", "id": "", "name": "Inception", "parent": "Hans Zimmer", "top": True},
    {"kind": "Artist", "id": "", "name": "Hans Zimmer", "parent": "", "top": True},
    {"kind": "Playlist", "id": "pl1", "name": "Focus", "parent": "", "top": True},
]


class CatalogTwoTests(unittest.TestCase):
    def check(self, cases):
        for text, expected in cases:
            self.assertEqual(action(text, names=MEDIA), expected, text)

    def test_writer_sections(self):
        self.check([(text, ("writer", section)) for section, texts in (
            ("notes", ("open quick notes", "ouvre mes notes", "va dans les notes rapides", "go to writer quick notes")),
            ("projects", ("go to projects", "ouvre mes projets", "show writer projects", "va dans les projets")),
            ("resources", ("open World & Files", "go to world and files", "ouvre monde et fichiers", "va dans univers et fichiers")),
            ("trash", ("open trash", "ouvre la corbeille", "go to writer trash", "va à la corbeille"))) for text in texts])
        self.check([("open quick note", ("quicknote", "open")), ("ouvre une note rapide", ("quicknote", "open")),
                    ("close quick notes", ("quicknote", "close")), ("ferme mes notes", ("quicknote", "close"))])

    def test_game_master(self):
        new = lambda ident, stock: ("game", {"op": "new-game", "id": ident, "stock": stock})
        self.check([
            ("new game in Star Wars", new("starwars", True)), ("nouvelle partie dans Star Wars", new("starwars", True)),
            ("start a new game in Dark Sun", new("set_abc", False)), ("lance une nouvelle partie dans Dark Sun", new("set_abc", False)),
            ("open Star Wars setting", ("game", {"op": "show-game", "id": "starwars"})),
            ("ouvre le jeu Dark Sun", ("game", {"op": "show-game", "id": "set_abc"})),
            ("open game settings", ("game", {"op": "settings"})), ("ouvre les réglages du jeu", ("game", {"op": "settings"})),
            ("new campaign", ("game", {"op": "new"})), ("nouvelle partie", ("game", {"op": "new"})),
            ("open saved campaigns", ("game", {"op": "campaigns"})), ("ouvre mes campagnes", ("game", {"op": "campaigns"})),
            ("montre les parties sauvegardées", ("game", {"op": "campaigns"})),
            ("continue my last campaign", ("game", {"op": "last"})), ("reprends ma dernière partie", ("game", {"op": "last"})),
            ("continue Neverwinter", ("result", {"kind": "Campaign", "id": "c1"})),
            ("reprends la campagne Neverwinter", ("result", {"kind": "Campaign", "id": "c1"}))])
        self.assertIn("can't find", vc.match("new game in Narnia", {}, MEDIA)["say"])

    def test_music_volume(self):
        self.check([(text, ("music", arg)) for arg, texts in (
            ("volume up", ("volume up", "turn up the volume", "louder", "monte le son", "augmente le volume", "plus fort")),
            ("volume down", ("volume down", "turn the volume down", "quieter", "baisse le son", "diminue le volume", "moins fort")),
            ("mute", ("mute", "mute the music", "coupe le son")),
            ("unmute", ("unmute", "remets le son"))) for text in texts])
        self.check([("set volume to 40", ("music", {"volume": 40})), ("volume at 75%", ("music", {"volume": 75})),
                    ("mets le volume à 30 %", ("music", {"volume": 30})), ("volume 100 percent", ("music", {"volume": 100}))])

    def test_music_by_title_album_artist_and_playlist(self):
        track = ("music", {"kind": "Track", "id": "t1", "name": "Time", "artist": "Hans Zimmer"})
        album = ("music", {"kind": "Album", "id": "", "name": "Inception", "artist": "Hans Zimmer"})
        playlist = ("music", {"kind": "Playlist", "id": "pl1", "name": "Focus", "artist": ""})
        self.check([("play Time", track), ("joue la chanson Time", track), ("play the song Time by Hans Zimmer", track),
                    ("play album Inception", album), ("mets l'album Inception", album), ("écoute Inception", album),
                    ("play playlist Focus", playlist), ("lance la playlist Focus", playlist), ("play my Focus playlist", playlist),
                    ("play Hans Zimmer", ("music", {"kind": "Artist", "id": "", "name": "Hans Zimmer", "artist": ""}))])
        self.assertIn("can't find", vc.match("play album Atlantis", {}, MEDIA)["say"])
        self.assertIsNone(vc.match("lance spotify", {}, MEDIA))
        self.assertEqual(action("play music", names=MEDIA), ("music", "play"))

    def test_close_confirmation_phrases(self):
        self.check([(text, ("quiet_close", {"app": "spotify", "quiet": True})) for text in (
            "stop asking before closing Spotify", "don't ask before closing Spotify", "never ask before closing Spotify",
            "always close Spotify without asking", "close Spotify without confirmation from now on",
            "no confirmation to close Spotify", "ne me demande plus pour fermer Spotify",
            "ne demande pas avant de fermer Spotify", "toujours fermer Spotify sans confirmation",
            "ferme toujours Spotify sans demander", "plus de confirmation pour fermer Spotify")])
        self.check([(text, ("quiet_close", {"app": "spotify", "quiet": False})) for text in (
            "ask before closing Spotify", "ask me before closing Spotify", "require confirmation to close Spotify",
            "demande confirmation pour fermer Spotify", "redemande avant de fermer Spotify",
            "demande-moi avant de fermer Spotify")])


class NameTests(unittest.TestCase):
    def test_read_from_studio_data_without_binned_folders(self):
        with tempfile.TemporaryDirectory() as temp:
            state = app.StudioState(temp, Keys())
            self.assertEqual([n["name"] for n in vc.names(state) if n["kind"] != "Game"], ["Personal workspace"])
            with sqlite3.connect(state.db_path) as db:
                db.executescript("""CREATE TABLE writer_nodes(id TEXT,parent TEXT,name TEXT,kind TEXT);
                    CREATE TABLE writer_bin(root TEXT, stamp TEXT);
                    INSERT INTO writer_nodes VALUES('p',NULL,'Dune','Play'),('f','p','Acts','Folder'),
                      ('x',NULL,'Old','Play'),('y','x','Old child','Folder');
                    INSERT INTO writer_bin VALUES('x','now');""")
            self.assertEqual({(n["name"], n["parent"]) for n in vc.names(state) if n["kind"] == "folder"}, {("Dune", ""), ("Acts", "Dune")})


class GameAndMusicNameTests(unittest.TestCase):
    def test_games_tracks_and_playlists_come_from_studio_data(self):
        with tempfile.TemporaryDirectory() as temp:
            state = app.StudioState(temp, Keys())
            with sqlite3.connect(state.db_path) as db:
                db.executescript("""CREATE TABLE IF NOT EXISTS gm_campaigns(id TEXT,rev INTEGER,data TEXT,deleted INTEGER);
                    CREATE TABLE IF NOT EXISTS music_tracks(id TEXT,title TEXT,artist TEXT,album TEXT,available INTEGER);
                    CREATE TABLE IF NOT EXISTS music_playlists(id TEXT,name TEXT);""")
                db.execute("DELETE FROM gm_campaigns")
                db.execute("INSERT INTO gm_campaigns(id,rev,data,deleted) VALUES('@library',1,?,0)", (json.dumps(
                    {"settings": [{"id": "set_abc", "name": "Dark Sun"}], "catalog": {"dnd": {"name": "Faerun"}}}),))
            games = {(e["id"], e["name"]) for e in vc.names(state) if e["kind"] == "Game"}
            self.assertLessEqual({("set_abc", "Dark Sun"), ("dnd", "Faerun"), ("starwars", "Star Wars"),
                                  ("middle", "Middle-Earth"), ("cyberpunk", "Cyberpunk")}, games)
            self.assertEqual(vc.music(state), [])


class CloseConfirmationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name, Keys())
        services = self.state.services = Mock()
        services.kokoro_speech.return_value = (b"audio", "audio/mpeg")
        services.bridge_applications.return_value = [
            {"id": "spotify.desktop", "name": "Spotify", "permission": "full_control"},
            {"id": "steam.desktop", "name": "Steam", "permission": "full_control"}]
        services.bridge_application_action.return_value = {"application": "Spotify"}
        self.state.credentials.get = lambda name: "dummy"
        self.state.save_settings({"selected_model": "m", "model_tool_permissions": {"m": {"application_control": True}}})
        self.sent = []
        self.ear = self.state.ear
        self.ear.send = self.sent.append
        self.ear.snapshot()

    def say(self, text):
        self.state.services.transcribe.return_value = {"text": text}
        self.ear.handle(b"RIFF", False)
        return self.sent[-1]

    def closed(self):
        return self.state.services.bridge_application_action.call_count

    def test_only_listed_apps_close_without_a_question(self):
        self.assertFalse(self.state.closes_quietly("spotify"))
        self.say("close Spotify")
        self.assertEqual(self.closed(), 0)
        self.say("no")
        self.state.save_settings({"quiet_close": ["spotify.desktop"]})
        self.assertTrue(self.state.closes_quietly("Spotify"))
        self.assertFalse(self.state.closes_quietly("Steam"))
        self.say("ferme Spotify")
        self.assertEqual(self.closed(), 1)
        self.assertFalse(app.preview_for(self.state, "close spotify")["confirm"])
        self.assertTrue(app.preview_for(self.state, "close steam")["confirm"])

    def test_turning_the_question_off_by_voice_needs_one_yes(self):
        self.say("stop asking before closing Spotify")
        self.assertEqual(self.state.settings()["quiet_close"], [])
        self.say("yes")
        self.assertEqual(self.state.settings()["quiet_close"], ["spotify.desktop"])
        self.say("ask before closing Spotify")
        self.assertEqual(self.state.settings()["quiet_close"], [])

    def test_other_close_verbs(self):
        for text in ("exit spotify", "fermer spotify", "quitter spotify", "quitte spotify"):
            self.assertEqual(app.bridge_intent(text), ("close", "spotify"), text)

    def test_invalid_lists_are_refused(self):
        for value in ("spotify", [1], ["x" * 200]):
            with self.assertRaises(app.AppError):
                self.state.save_settings({"quiet_close": value})


class TypedCommandTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name, Keys())

    def test_a_typed_built_in_phrase_names_its_action(self):
        found = app.describe_command(self.state, "mets le son à 60")
        self.assertEqual((found["ui"], found["arg"]), ("music", {"volume": 60}))
        self.assertIsNone(found["say"])

    def test_a_short_unknown_name_is_answered_but_a_sentence_stays_a_message(self):
        self.assertIn("can't find", app.describe_command(self.state, "go to Atlantis")["say"])
        self.assertIsNone(app.describe_command(self.state, "go to the shop and buy some bread for tonight")["say"])
        self.assertIsNone(app.describe_command(self.state, "who's Elon Musk")["say"])


class KeyboardParityTests(unittest.TestCase):
    def test_every_page_phrase_typed_so_far_also_works_spoken(self):
        for route, texts in {
                "writer": ("Vi, va sur writer", "peux-tu m'amener à writer", "tu peux m’emmener au writer", "take me to writer",
                           "go to the writer page", "emmène-moi sur writer", "va sur le writer", "ouvre la page writer"),
                "dashboard": ("retourne au dashboard", "va au tableau de bord", "go home"),
                "game-master": ("switch to game master", "va dans le game master", "m'amener au game master"),
                "assistant": ("va sur l’assistant",), "library": ("ouvre le builder", "go to builder")}.items():
            for text in texts:
                self.assertEqual(action(text, names=[]), ("page", route), text)
        for text in ("go to writer and write a poem", "What is a game master?", "writer", "go", "open spotify"):
            self.assertIsNone(action(text, names=[]) and action(text, names=[])[0], text)

    def test_every_typed_shortcut_word_also_works_spoken(self):
        for expected, texts in {
                ("quicknote", "open"): ("ouvre une nouvelle note", "nouvelle note", "ouvre une note"),
                ("shortcut", "/log all"): ("ouvre le journal", "montre les logs", "open logs", "show logs"),
                ("shortcut", "/watcher"): ("ouvre vi watcher", "show vi watcher", "open watcher"),
                ("shortcut", "/save"): ("sauvegarde", "save"),
                ("shortcut", "/unload"): ("décharge les modèles", "free memory", "libère la mémoire"),
                ("settings", 4): ("commandes", "commands", "ouvre les commandes", "aide"),
                ("search", ""): ("recherche", "search"),
                ("page", "library"): ("ouvre la bibliothèque de vi",)}.items():
            for text in texts:
                self.assertEqual(action(text, names=[]), expected, text)


class ConversationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name, Keys())
        self.state.save_settings({"vi_voice": {"follow_up": 4}})
        services = self.state.services = Mock()
        services.kokoro_speech.return_value = (b"audio", "audio/mpeg")
        self.sent = []
        self.ear = self.state.ear
        self.ear.send = self.sent.append
        self.ear.snapshot()                   # a Studio page is polling

    def say(self, text):
        self.state.services.transcribe.return_value = {"text": text}
        self.ear.handle(b"RIFF", False)
        return self.sent[-1]

    def spoken(self):
        return [c.args[0]["input"] for c in self.state.services.kokoro_speech.call_args_list]

    def actions(self):
        return [(a["ui"], a["arg"]) for a in self.ear.snapshot()["actions"]]

    def test_command_reaches_the_page_then_anything_else_for_four_seconds(self):
        reply = self.say("Go to Writer.")
        self.assertEqual(self.actions(), [("page", "writer")])
        self.assertEqual(self.spoken(), ["Anything else?"])
        self.assertEqual((reply["cmd"], reply["seconds"]), ("listen", 4))

    def test_project_then_wanna_discuss_then_a_question_starts_a_voice_chat(self):
        with unittest.mock.patch.object(vc, "names", return_value=NAMES):
            self.say("go to Dune Rising")
        self.assertEqual(self.spoken(), ["Wanna discuss?"])
        reply = self.say("Who's Elon Musk?")
        self.assertEqual(self.actions()[-1], ("chat", "Who's Elon Musk?"))
        self.assertEqual(reply["cmd"], "busy")
        self.assertTrue(self.ear.chatting)

    def test_yes_opens_an_empty_voice_chat_and_no_ends(self):
        with unittest.mock.patch.object(vc, "names", return_value=NAMES):
            self.say("go to Dune Rising")
            self.say("Yes.")
            self.assertEqual(self.actions()[-1], ("chat", ""))
            self.ear.chat(False)
            self.assertEqual(self.sent[-1]["cmd"], "standby")
            self.say("go to Dune Rising")
            self.assertEqual(self.say("Non.")["cmd"], "standby")

    def test_thanks_and_noise_do_not_start_a_chat(self):
        self.say("go to writer")
        self.assertEqual(self.say("Thank you.")["cmd"], "standby")
        self.assertEqual(self.say("hmm okay")["cmd"], "standby")
        self.assertEqual(self.actions(), [("page", "writer")])

    def tasks(self):
        with self.state.db_session() as db:
            return [r[0] for r in db.execute("SELECT title FROM planner_items")]

    def test_a_spoken_capture_is_saved_and_acknowledged_without_a_question(self):
        for said in ("Add task pay rent.", "Vi, add task water plants."):
            reply = self.say(said)
            self.assertIn(self.spoken()[-1], app.capture.DONE, said)
            self.assertEqual(reply["cmd"], "listen")
        self.assertEqual(sorted(self.tasks()), ["Pay rent", "Water plants"])
        self.assertEqual(self.actions(), [("log", "Capture · fixed phrase, no model")] * 2)

    def test_a_spoken_capture_goes_to_the_model_shown_in_the_widget(self):
        asked = []
        self.ear.chosen = "gemini"
        with unittest.mock.patch.object(app, "ask_capture_model",
                                        side_effect=lambda state, model, messages: asked.append(model) or '{"type":"none"}'):
            self.say("remind me to call mom next month")
        self.assertEqual(asked[0], "gemini")

    def test_a_capture_needs_no_open_page(self):
        self.ear.seen = None
        self.say("add task pay rent")
        self.assertEqual(self.tasks(), ["Pay rent"])

    def test_without_an_open_page_nothing_is_claimed(self):
        self.ear.seen = None
        self.assertEqual(self.say("go to writer")["cmd"], "standby")
        self.assertIn("Open Vi Studio", self.spoken()[-1])

    def test_a_vanished_page_releases_the_chat(self):
        self.say("who is Elon Musk")
        self.ear.seen = time.monotonic() - 60
        self.ear.check_chat()
        self.assertFalse(self.ear.chatting)
        self.assertEqual(self.sent[-1]["cmd"], "standby")


class RouteTests(RouteCase):
    def test_catalog_dry_run_and_chat_state(self):
        self.serve(Keys())
        self.state.services.bridge_applications.return_value = [{"id": "spotify", "name": "Spotify"}]
        status, data = self.call("/api/voice/commands")
        self.assertEqual(status, 200)
        self.assertIn("open spotify", [t["value"] for t in data["targets"]])
        self.assertTrue(all(row["en"] and row["fr"] for row in data["commands"]))
        self.assertEqual(self.call("/api/voice/commands", {"text": "va dans writer"})[1]["label"], "Go to Writer")
        self.assertEqual(self.call("/api/voice/commands", {"text": "open spotify"})[1]["label"], "Open application: spotify")
        self.assertEqual(self.call("/api/voice/commands", {"text": "tell me a story"})[1]["label"], "Voice chat")
        self.assertEqual(self.call("/api/ear", {"action": "chat", "active": True})[0], 200)
        self.assertEqual(self.call("/api/ear?since=999")[0], 200)


if __name__ == "__main__":
    unittest.main()
