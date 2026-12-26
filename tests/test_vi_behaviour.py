"""Who Vi is told it is: identity, style by place, capabilities and date. Upstream is simulated."""
import json
from datetime import datetime
from unittest.mock import patch

from backend import app, gm_store, music, vi_behaviour, vi_context
from tests import test_vi_context as base

ASSISTANT = vi_behaviour.DEFAULTS["assistant"]
WIDGET = vi_behaviour.DEFAULTS["widget"]


class Behaviour(base.Core):
    def widget(self, text, model="vi", **extra):
        return self.call("/api/widget/stream", {"model_id": model, "message": text, "turns": [], **extra})

    def settings(self):
        return self.call("/api/settings")[1]["vi_behaviour"]

    # Place
    def test_the_assistant_gets_identity_date_and_the_full_style(self):
        self.ask("Tell me about tides")
        system = self.system()
        self.assertIn("You are Vi", system)
        self.assertIn(vi_behaviour.DEFAULTS["personality"], system)
        self.assertIn(ASSISTANT, system)
        self.assertNotIn(WIDGET, system)
        self.assertIn(datetime.now().strftime("%A %Y-%m-%d"), system)
        self.assertIn("do not recite", system)

    def test_the_widget_gets_the_short_style(self):
        status, _ = self.widget("Tell me about tides")
        self.assertEqual(status, 200)
        self.assertIn(WIDGET, self.system())
        self.assertNotIn(ASSISTANT, self.system())

    def test_a_saved_chat_continued_in_the_widget_gets_the_short_style(self):
        self.ask("Tell me about tides", surface="widget")
        self.assertIn(WIDGET, self.system())
        self.assertNotIn(ASSISTANT, self.system())

    def test_a_voice_chat_is_worded_for_speech(self):
        for place, extra in (("assistant", {}), ("widget", {"surface": "widget"})):
            with self.subTest(place):
                self.ask("Tell me about tides", **extra)
                self.assertNotIn(vi_behaviour.VOICE[place], self.system())
                self.ask("Tell me about tides", voice=True, **extra)
                self.assertIn(vi_behaviour.VOICE[place], self.system())

    # Edited texts
    def test_an_edited_text_is_used_and_an_empty_one_restores_the_built_in_text(self):
        status, body = self.call("/api/settings", {"vi_behaviour": {"widget": "  Answer like a pirate.  "}})
        self.assertEqual((status, body["vi_behaviour"]["widget"]), (200, "Answer like a pirate."))
        self.assertEqual(body["vi_behaviour"]["assistant"], ASSISTANT)
        self.widget("Tell me about tides")
        self.assertIn("Answer like a pirate.", self.system())
        self.assertNotIn(WIDGET, self.system())
        self.call("/api/settings", {"vi_behaviour": {"widget": ""}})
        self.assertEqual(self.settings()["widget"], WIDGET)

    def test_saving_the_built_in_text_does_not_freeze_it(self):
        self.call("/api/settings", {"vi_behaviour": dict(vi_behaviour.DEFAULTS)})
        with self.state.db_session() as db:
            row = db.execute("SELECT value FROM settings WHERE key='vi_behaviour'").fetchone()
        self.assertNotIn(WIDGET, row[0])

    def test_bad_texts_are_refused_and_change_nothing(self):
        self.call("/api/settings", {"vi_behaviour": {"personality": "Keep me"}})
        for bad in ("text", {"personality": 1}, {"other": "x"}, {"widget": "x" * 1501}):
            with self.subTest(str(bad)[:40]):
                self.assertEqual(self.call("/api/settings", {"vi_behaviour": bad})[0], 400)
        self.assertEqual(self.settings()["personality"], "Keep me")

    # Capabilities
    def test_a_local_model_is_told_every_enabled_source(self):
        self.enable()
        self.ask("Tell me about tides")
        self.assertIn("read-only summaries of: Planner, Weather, LouLou, Writer, Game Master", self.system())

    def share(self, on=True):
        self.assertEqual(self.call("/api/settings", {"personal_info": {"cloud": on}})[0], 200)

    def test_an_unticked_box_gives_a_cloud_model_nothing_to_read(self):
        self.enable()
        self.fill()
        self.ask("What are my tasks?", model="gemini")
        self.assertIn("You cannot read the user's Studio data", self.system())
        self.assertNotIn("Lighthouse", json.dumps(self.sent[-1]))

    def test_a_ticked_box_lets_a_cloud_model_read_every_source(self):
        self.enable()
        self.fill()
        self.share()
        self.ask("Where was I in my novel?", model="gemini")
        self.assertIn("The lamp went dark at midnight.", self.system())
        self.assertIn("read-only summaries of: Planner, Weather, LouLou, Writer, Game Master", self.system())

    def test_unticking_the_box_removes_exchanges_that_used_studio_data(self):
        self.enable()
        self.fill()
        self.share()
        chat, _ = self.ask("Where was I in my novel?", model="gemini")
        self.share(False)
        self.ask("Go on", model="gemini", chat=chat)
        self.assertNotIn("novel", json.dumps(self.sent[-1]["messages"][:-1]))

    def test_vi_core_no_longer_keeps_its_own_cloud_list(self):
        status, body = self.call("/api/settings", {"vi_core": {"enabled": True, "sources": ["planner"], "cloud": ["planner"]}})
        self.assertEqual((status, body["vi_core"]), (200, {"enabled": True, "sources": ["planner"]}))

    def test_without_vi_core_no_studio_data_is_claimed(self):
        self.ask("Tell me about tides")
        self.assertIn("You cannot read the user's Studio data", self.system())

    def test_application_control_is_claimed_only_with_the_tool(self):
        self.ask("Tell me about tides")
        self.assertIn("You cannot open or close desktop applications", self.system())
        self.state.available_tools = lambda: {"applications": [{"id": "spotify", "name": "Spotify", "permission": "full_control"}]}
        self.call("/api/settings", {"model_tool_permissions": {"vi": {"application_control": True}}})
        self.ask("Tell me about tides")
        self.assertIn("You can open or close desktop applications", self.system())

    # Other paths
    def test_project_preferences_come_after_the_style(self):
        project = {"instructions": "Answer in haiku."}
        with patch.object(app.StudioState, "project_context", lambda self, chat, prompt: dict(project)):
            self.ask("Tell me about tides")
        system = self.system()
        self.assertLess(system.index(ASSISTANT), system.index("Answer in haiku."))

    def test_web_search_answers_keep_personality_and_style(self):
        found = [{"id": 1, "url": "https://example.org/a", "title": "Tides", "snippet": "The moon pulls the sea."}]
        with patch.object(app, "vi_web_search", return_value=found), \
                patch.object(app, "enrich_sources", side_effect=lambda query, sources: sources):
            chat = self.state.create_chat("vi")["id"]
            status, _ = self.call("/api/chat/web-stream", {"chat_id": chat, "model_id": "vi", "message": "tides", "surface": "widget"})
        self.assertEqual(status, 200)
        self.assertIn(vi_behaviour.DEFAULTS["personality"], self.system())
        self.assertIn(WIDGET, self.system())

    # A question about what Vi can do is not an order
    def test_a_question_about_applications_reaches_the_model(self):
        for text in ("can you open applications yourself?", "Can you close apps?", "open applications",
                     "peux-tu ouvrir des applications ?", "could you open files yourself?",
                     "tu peux fermer des applications toi-même ?"):
            with self.subTest(text):
                self.assertIsNone(app.bridge_intent(text))
                self.assertEqual(app.command_preview(text)["kind"], "chat")
        self.ask("can you open applications yourself?")
        self.assertIn("applications yourself", self.sent[-1]["messages"][-1]["content"])

    def test_naming_an_application_is_still_an_order(self):
        for text, expected in (("can you open spotify?", ("open", "spotify")), ("ouvre spotify", ("open", "spotify")),
                               ("close the app steam", ("close", "steam")), ("open apple music", ("open", "apple music")),
                               ("open files", ("open", "files"))):
            with self.subTest(text):
                self.assertEqual(app.bridge_intent(text), expected)

    # Personal information
    ABOUT = "My name is Flo. I have a dog called LouLou."

    def about(self, cloud=False):
        status, body = self.call("/api/settings", {"personal_info": {"text": self.ABOUT, "cloud": cloud}})
        self.assertEqual(status, 200, body)

    def test_personal_information_reaches_local_models_only_by_default(self):
        self.assertEqual(self.call("/api/settings")[1]["personal_info"], {"text": "", "cloud": False})
        self.ask("Tell me about tides")
        self.assertNotIn("about_user", self.system())
        self.about()
        self.ask("Tell me about tides")
        self.assertIn(self.ABOUT, self.system())
        self.ask("Tell me about tides", model="gemini")
        self.assertNotIn(self.ABOUT, json.dumps(self.sent[-1]))

    def test_personal_information_reaches_cloud_models_once_allowed(self):
        self.about(cloud=True)
        self.ask("Tell me about tides", model="gemini")
        self.assertIn(self.ABOUT, self.system())

    def test_bad_personal_information_is_refused_and_changes_nothing(self):
        self.about()
        for bad in ("text", {"text": 1}, {"cloud": "yes"}, {"other": 1}, {"text": "x" * 2001}):
            with self.subTest(str(bad)[:40]):
                self.assertEqual(self.call("/api/settings", {"personal_info": bad})[0], 400)
        self.call("/api/settings", {"personal_info": {"cloud": True}})
        self.assertEqual(self.call("/api/settings")[1]["personal_info"], {"text": self.ABOUT, "cloud": True})

    # Text files
    def add(self, section, name, text):
        return self.call("/api/settings", {"vi_files": {"section": section, "name": name, "text": text}})

    def files(self):
        return self.call("/api/settings")[1]["vi_files"]

    def test_a_personality_file_is_sent_with_the_personality(self):
        status, body = self.add("behaviour", "vi.txt", "You love green tea.")
        self.assertEqual((status, body["vi_files"]["behaviour"]), (200, [{"name": "vi.txt", "size": 19}]))
        for model in ("vi", "gemini"):
            with self.subTest(model):
                self.ask("Tell me about tides", model=model)
                self.assertIn("You love green tea.", self.system())
                self.assertIn("vi.txt", self.system())

    def test_a_personal_file_follows_the_share_box(self):
        self.add("personal", "me.md", "Born in Avignon.")
        self.ask("Tell me about tides")
        self.assertIn("Born in Avignon.", self.system())
        self.ask("Tell me about tides", model="gemini")
        self.assertNotIn("Born in Avignon.", json.dumps(self.sent[-1]))
        self.call("/api/settings", {"personal_info": {"cloud": True}})
        self.ask("Tell me about tides", model="gemini")
        self.assertIn("Born in Avignon.", self.system())

    def test_a_file_is_replaced_by_name_and_can_be_removed(self):
        self.add("personal", "me.md", "Old.")
        self.add("personal", "me.md", "Newer text.")
        self.assertEqual(self.files()["personal"], [{"name": "me.md", "size": 11}])
        self.call("/api/settings", {"vi_files": {"section": "personal", "remove": "me.md"}})
        self.assertEqual(self.files(), {"behaviour": [], "personal": []})
        self.ask("Tell me about tides")
        self.assertNotIn("Newer text.", self.system())

    def test_bad_files_are_refused_and_change_nothing(self):
        self.add("personal", "keep.txt", "x" * 15000)
        for section, name, text in (("other", "a.txt", "x"), ("personal", "a.pdf", "x"), ("personal", "../a.txt", "x"),
                                    ("personal", "a.txt", 1), ("personal", "a.txt", ""), ("personal", "more.txt", "x" * 5001)):
            with self.subTest(section=section, name=name, size=len(str(text))):
                self.assertEqual(self.add(section, name, text)[0], 400)
        self.assertEqual(self.files()["personal"], [{"name": "keep.txt", "size": 15000}])

    # Everything in Vi Studio
    EVERY = ["planner", "weather", "loulou", "writer", "game", "chats", "music", "games", "culture"]

    def studio(self):
        self.fill()
        self.assertEqual(self.enable(self.EVERY)[0], 200)

    def add_music(self):
        music.Library(self.state)
        with self.state.db_session() as db:
            db.execute("INSERT INTO music_roots VALUES('r','/nowhere')")
            db.execute("INSERT INTO music_tracks(id,root,relative,size,mtime,dev,ino,title,artist,album,track) "
                       "VALUES('t','r','a.flac',1,1,1,1,'Blue Harbour','The Gulls','Coast','1')")
            db.execute("INSERT INTO music_playlists VALUES('p','Evening mix')")
            db.execute("INSERT INTO music_playlist_tracks VALUES('p','t',0)")

    def test_every_message_carries_an_overview_of_names_only(self):
        self.studio()
        self.add_music()
        with patch.object(vi_context, "fetch_weather", side_effect=AssertionError("no network for an overview")):
            self.ask("Tell me about tides")
        system = self.system()
        for name in ("<studio_overview>", "Lighthouse", "Cold cargo", "Evening mix"):
            self.assertIn(name, system)
        self.assertNotIn("The lamp went dark", system)

    def test_the_overview_follows_the_switch_and_the_share_box(self):
        self.fill()
        self.ask("Tell me about tides")
        self.assertNotIn("studio_overview", self.system())
        self.studio_on = self.enable(self.EVERY)
        self.ask("Tell me about tides", model="gemini")
        self.assertNotIn("Cold cargo", json.dumps(self.sent[-1]))
        self.share()
        self.ask("Tell me about tides", model="gemini")
        self.assertIn("Cold cargo", self.system())

    def test_a_cloud_model_loses_exchanges_that_had_the_overview(self):
        self.studio()
        chat, _ = self.ask("Remember the word banana")
        self.ask("Go on", model="gemini", chat=chat, confirm_model_switch=True)
        self.assertNotIn("banana", json.dumps(self.sent[-1]["messages"][:-1]))

    def test_a_private_conversation_is_not_handed_to_the_cloud_model(self):
        self.studio()
        self.use_local()
        self.assertEqual(self.call("/api/settings", {"vi_auto_model": "gemini"})[0], 200)
        chat, _ = self.ask("Remember the word banana")
        self.ask("Why is the sky blue?", chat=chat)
        self.assertEqual(self.sent[-1]["model"], "vi")
        self.share()
        self.ask("Why is the sky blue?", chat=chat)
        self.assertEqual(self.sent[-1]["model"], "gemini")

    def test_a_world_entry_is_read_with_its_details(self):
        self.studio()
        app.writer_call(self.state, {"op": "new", "title": "Captain Orla"})
        with self.state.db_session() as db:
            note = db.execute("SELECT id FROM writer_notes WHERE title='Captain Orla'").fetchone()[0]
            db.execute("INSERT OR REPLACE INTO writer_details VALUES(?,?)",
                       (note, json.dumps({"type": "Character", "secretFear": "deep water", "blockLayout": "LAYOUTNOISE"})))
        self.ask("Tell me about Captain Orla")
        data = self.system().split("<studio_data>")[1]
        self.assertIn("deep water", data)
        self.assertNotIn("LAYOUTNOISE", data)

    def test_naming_a_document_reads_its_whole_text(self):
        self.studio()
        body = "OPENING LINE. " + "word " * 800 + "CLOSING LINE."
        with self.state.db_session() as db:
            db.execute("UPDATE writer_notes SET body=?", (body,))
        self.ask("What happens in Lighthouse?")
        self.assertIn("OPENING LINE.", self.system())
        self.assertIn("CLOSING LINE.", self.system())

    def test_a_campaign_is_read_as_the_player_sees_it(self):
        self.studio()
        game = {"id": "g2", "name": "Red moon", "lastPlayedAt": 9,
                "sheet": {"name": "Ash", "job": "pilot", "hp": 9, "hpMax": 9, "credits": 40,
                          "inv": [{"id": "datapad", "qty": 1}, {"id": "custom:Old blaster", "qty": 2}]},
                "worldState": {"location": "Dock"}, "secret": {"about": "TOPSECRET"}, "plot": "PLOTSECRET", "downfall": "DOOMSECRET"}
        gm_store.change(self.state, {"op": "save", "id": "g2", "rev": 0, "data": json.dumps(game)})
        self.ask("What is in my inventory in Red moon?")
        sent = json.dumps(self.sent[-1])
        for seen in ("datapad", "Old blaster x2", "pilot"):
            self.assertIn(seen, sent)
        for hidden in ("TOPSECRET", "PLOTSECRET", "DOOMSECRET"):
            self.assertNotIn(hidden, sent)

    def test_an_earlier_conversation_can_be_read_back(self):
        self.studio()
        self.ask("Rocket fuel")
        self.ask("Summarize our conversation about rocket fuel")
        data = self.system().split("<studio_data>")[1]
        self.assertIn("Conversation: Rocket fuel", data)
        self.assertIn("Answer", data)

    def test_the_music_library_can_be_asked_about(self):
        self.studio()
        self.add_music()
        self.ask("What music do I have?")
        data = self.system().split("<studio_data>")[1]
        self.assertIn("Blue Harbour", data)
        self.assertIn("The Gulls", data)

    def test_earlier_source_choices_are_widened_to_everything_once(self):
        with self.state.db_session() as db:
            db.execute("DELETE FROM settings WHERE key='vi_read_all'")
            db.execute("INSERT OR REPLACE INTO settings VALUES('vi_core',?)",
                       (json.dumps({"enabled": True, "sources": ["planner"], "cloud": ["planner"]}),))
        folder = self.state.data_dir
        self.assertEqual(app.StudioState(folder).settings()["vi_core"], {"enabled": True, "sources": self.EVERY})
        self.call("/api/settings", {"vi_core": {"enabled": True, "sources": ["planner"]}})
        self.assertEqual(app.StudioState(folder).settings()["vi_core"]["sources"], ["planner"])


# Only the tests written above run here; the inherited ones run in test_vi_context.
for name in [n for n in vars(base.Core) if n.startswith("test_")]:
    setattr(Behaviour, name, None)
