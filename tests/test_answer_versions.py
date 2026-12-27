"""Answers of the Assistant: versions, unfinished answers, search and projects. Made-up texts, dummy keys, no network."""
import io
import json
import sqlite3
import tempfile
import unicodedata
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from backend import app
from tests import test_vi_context as base
from tests.test_claude_assistant import HAIKU, events, said
from tests.test_routes20 import Keys, RouteCase

# The tables as they were before a version kept its author.
BEFORE = """
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE assistant_project_settings (
        project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL, instructions TEXT NOT NULL,
        memory TEXT NOT NULL, files TEXT NOT NULL
    );
    CREATE TABLE chats (
        id TEXT PRIMARY KEY, legacy_source_id TEXT UNIQUE, title TEXT NOT NULL,
        model_id TEXT NOT NULL DEFAULT '', project_id TEXT NOT NULL REFERENCES projects(id),
        parent_chat_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('user','assistant')),
        content TEXT NOT NULL, model_id TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'complete', created_at TEXT NOT NULL,
        active_version INTEGER NOT NULL DEFAULT 0,
        tool_actions TEXT NOT NULL DEFAULT '[]',
        side_effects_possible INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE message_versions (
        message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        version_index INTEGER NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL,
        PRIMARY KEY(message_id, version_index)
    );
    INSERT INTO projects VALUES('personal','Personal workspace','2026-01-01');
    INSERT INTO chats(id,title,model_id,project_id,created_at,updated_at) VALUES('old','Tides','c','personal','2026-01-01','2026-01-01');
    INSERT INTO messages(id,chat_id,role,content,model_id,status,created_at,active_version) VALUES
        (1,'old','user','Question','a','complete','2026-01-01',0),
        (2,'old','assistant','Only','a','complete','2026-01-01',0),
        (3,'old','user','Again','c','complete','2026-01-01',0),
        (4,'old','assistant','Third','c','complete','2026-01-01',2),
        (5,'old','user','More','c','complete','2026-01-01',0),
        (6,'old','assistant','Early','c','complete','2026-01-01',0),
        (7,'old','user','Last','b','complete','2026-01-01',0),
        (8,'old','assistant','Half','b','interrupted','2026-01-01',0);
    INSERT INTO message_versions VALUES
        (2,0,'Only','2026-01-01'),
        (4,0,'First','2026-01-01'),(4,1,'Second','2026-01-01'),(4,2,'Third','2026-01-01'),
        (6,0,'Early','2026-01-01'),(6,1,'Late','2026-01-01');
"""


class Versions(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.state = app.StudioState(self.folder)

    def answered(self, model="a", text="From A", status="complete", **more):
        chat = self.state.create_chat(model)["id"]
        self.state.prepare_turn(chat, model, "Question")
        self.state.finish_turn(chat, model, text, status, **more)
        return chat, self.last(chat)["id"]

    def last(self, chat):
        return self.state.get_chat(chat)["messages"][-1]

    def shown(self, message, version):
        row = self.state.select_message_version(message, version)["messages"][-1]
        return row["content"], row["model_id"], row["status"], row["cut"]

    def test_each_version_comes_back_with_its_author(self):
        chat, message = self.answered()
        self.state.finish_turn(chat, "b", "From B", "complete", replace_message_id=message)
        for _ in range(2):
            self.assertEqual(self.shown(message, 0), ("From A", "a", "complete", False))
            self.assertEqual(self.shown(message, 1), ("From B", "b", "complete", False))
        self.assertEqual([(v["model_id"], v["status"], v["cut"]) for v in self.last(chat)["versions"]],
                         [("a", "complete", False), ("b", "complete", False)])

    def test_an_unfinished_answer_keeps_its_state(self):
        for status in ("error", "interrupted"):
            with self.subTest(status):
                chat, message = self.answered(text="Half", status=status)
                self.state.finish_turn(chat, "b", "Whole", "complete", replace_message_id=message)
                self.assertEqual(self.shown(message, 0), ("Half", "a", status, False))
                self.assertEqual(self.shown(message, 1), ("Whole", "b", "complete", False))

    def test_a_cut_answer_stays_cut_when_another_one_follows(self):
        chat, message = self.answered(cut=True)
        self.assertIs(self.last(chat)["cut"], True)
        self.state.finish_turn(chat, "b", "From B", "complete", replace_message_id=message)
        self.assertEqual(self.shown(message, 0), ("From A", "a", "complete", True))
        self.assertEqual(self.shown(message, 1), ("From B", "b", "complete", False))

    def test_a_branch_keeps_the_author_and_state_of_every_version(self):
        chat, message = self.answered(cut=True)
        self.state.finish_turn(chat, "b", "From B", "complete", replace_message_id=message)
        self.state.select_message_version(message, 0)
        self.state.prepare_turn(chat, "b", "Next", True)
        branch = self.state.branch_before_user(chat, self.last(chat)["id"], "b")
        copied = branch["messages"][-1]
        self.assertEqual((copied["content"], copied["model_id"], copied["cut"]), ("From A", "a", True))
        self.assertEqual([(v["content"], v["model_id"], v["status"], v["cut"]) for v in copied["versions"]],
                         [("From A", "a", "complete", True), ("From B", "b", "complete", False)])

    def test_a_desktop_action_still_asks_whatever_the_version_shown(self):
        opened = {"action": "vi_open_application", "application": "Spotify"}
        chat, message = self.answered(tool_actions=[opened], side_effects_possible=True)
        self.state.finish_turn(chat, "b", "From B", "complete", replace_message_id=message)
        for version in (0, 1):
            self.state.select_message_version(message, version)
            row = self.last(chat)
            self.assertEqual((row["tool_actions"], row["side_effects_possible"]), ([opened], True))
            with self.assertRaises(app.AppError) as refused:
                self.state.regenerate_context(chat, "b", message, False, True)
            self.assertEqual(refused.exception.code, "side_effect_confirmation")

    def test_an_imported_answer_keeps_its_author(self):
        self.state.import_legacy({"x": {"model": "a", "messages": [{"role": "user", "content": "Q"}, {"role": "assistant", "content": "R"}]}})
        row = self.last("legacy-x")
        self.assertEqual((row["model_id"], row["versions"][0]["model_id"]), ("a", "a"))

    def old(self):
        folder = Path(self.state.data_dir) / "old"
        folder.mkdir()
        self.state = app.StudioState(folder)
        path = self.state.db_path
        path.unlink()
        with closing(sqlite3.connect(path)) as db:
            db.executescript(BEFORE)
        return folder, path

    def test_conversations_written_before_the_update_open(self):
        folder, path = self.old()
        opened = app.StudioState(folder).get_chat("old")["messages"]
        self.assertEqual([m["content"] for m in opened], ["Question", "Only", "Again", "Third", "More", "Early", "Last", "Half"])
        known = {m["id"]: [(v["content"], v["model_id"], v["status"], v["cut"]) for v in m["versions"]] for m in opened if m["role"] == "assistant"}
        self.assertEqual(known, {
            2: [("Only", "a", "complete", False)],
            4: [("First", "", "complete", False), ("Second", "", "complete", False), ("Third", "c", "complete", False)],
            6: [("Early", "", "complete", False), ("Late", "c", "complete", False)],
            8: [("Half", "b", "interrupted", False)]})
        # An earlier version was on screen: the last model did not write it.
        self.assertEqual([(m["model_id"], m["status"]) for m in opened if m["role"] == "assistant"],
                         [("a", "complete"), ("c", "complete"), ("", "complete"), ("b", "interrupted")])
        with closing(sqlite3.connect(path)) as db:
            first = list(db.iterdump())
        app.StudioState(folder)
        with closing(sqlite3.connect(path)) as db:
            self.assertEqual(list(db.iterdump()), first)

    def test_opening_again_never_guesses_an_author(self):
        folder, _ = self.old()
        state = app.StudioState(folder)
        state.select_message_version(4, 0)
        row = next(m for m in app.StudioState(folder).get_chat("old")["messages"] if m["id"] == 4)
        self.assertEqual((row["content"], row["model_id"]), ("First", ""))
        self.assertEqual([v["model_id"] for v in row["versions"]], ["", "", "c"])


def lines(*choices, end=True):
    """An Open WebUI stream."""
    return ("".join("data: " + json.dumps({"choices": [c]}) + "\n\n" for c in choices) + ("data: [DONE]\n\n" if end else "")).encode()


def text(words, finish=None):
    return {"delta": {"content": words}, "finish_reason": finish}


class Unfinished(RouteCase):
    def setUp(self):
        keys = Keys()
        keys.saved["anthropic"] = "sk-ant-dummy"
        self.serve(keys)
        self.state.is_local_model = lambda name: name == "vi"
        self.state.available_tools = lambda: {}
        self.state.model_tool_ids = lambda name: []
        self.state.http_open = lambda request, timeout=10: io.BytesIO(self.reply)

    def send(self, reply, model="vi", **more):
        self.reply = reply
        chat = self.state.create_chat(model)["id"]
        status, out = self.call("/api/chat/stream", {"chat_id": chat, "model_id": model, "message": "Tell me about tides", "direct_bridge": True, **more})
        self.assertEqual(status, 200, out)
        packets = [json.loads(part[6:]) for part in out.split("\n\n") if part.startswith("data: ")]
        return packets, self.state.get_chat(chat)["messages"]

    def test_an_answer_cut_by_the_limit_says_so(self):
        for name, model, cut, reply in (
                ("Open WebUI, length", "vi", True, lines(text("Half"), text("", "length"))),
                ("Open WebUI, stop", "vi", False, lines(text("Whole"), text("", "stop"))),
                ("Open WebUI, one block", "vi", True, lines({"message": {"content": "Half"}, "finish_reason": "length"})),
                ("Claude, max_tokens", HAIKU, True, said("Half", stop="max_tokens")),
                ("Claude, end_turn", HAIKU, False, said("Whole"))):
            with self.subTest(name):
                packets, messages = self.send(reply, model)
                self.assertEqual(packets[-1], {"type": "done", "status": "complete", "model": model, "cut": cut})
                self.assertEqual((messages[-1]["status"], messages[-1]["cut"]), ("complete", cut))
                self.assertIs(messages[-1]["versions"][0]["cut"], cut)

    def test_a_tool_call_cut_by_the_limit_is_not_run(self):
        self.state.is_local_model = lambda name: True
        self.state.available_tools = lambda: {"applications": [{"id": "spotify", "name": "Spotify", "permission": "full_control"}]}
        call = {"index": 0, "function": {"name": "vi_open_application", "arguments": '{"app_id":"spotify"}'}}
        for model in ("vi", HAIKU):
            self.state.save_settings({"model_tool_permissions": {model: {"system_monitor": False, "application_control": True}}})
            for finish, runs in (("length", 0), ("tool_calls", 1)):
                with self.subTest(model + " " + finish), \
                        patch.object(app, "execute_desktop_tool", return_value={"status": "accepted", "message": "Accepted."}) as run:
                    reply = lines(text("I opened it."), {"delta": {"tool_calls": [call]}, "finish_reason": finish}) if model == "vi" else events(
                        {"type": "content_block_start", "index": 0, "content_block": {"type": "tool_use", "name": "vi_open_application"}},
                        {"type": "content_block_delta", "index": 0, "delta": {"type": "input_json_delta", "partial_json": '{"app_id":"spotify"}'}},
                        {"type": "message_delta", "delta": {"stop_reason": {"length": "max_tokens", "tool_calls": "tool_use"}[finish]}})
                    packets, messages = self.send(reply, model)
                    self.assertEqual(run.call_count, runs)
                    self.assertIs(packets[-1]["cut"], not runs)
                    self.assertNotIn("I opened it.", messages[-1]["content"])
                    self.assertIs(messages[-1]["cut"], not runs)

    def test_an_answer_whose_stream_stops_is_kept_as_interrupted(self):
        packets, messages = self.send(lines(text("Half an ans"), end=False))
        self.assertEqual(packets[-1]["type"], "error")
        self.assertEqual((messages[-1]["content"], messages[-1]["status"], messages[-1]["cut"]), ("Half an ans", "interrupted", False))

    def test_an_answer_without_any_text_is_an_error(self):
        packets, messages = self.send(lines(text("", "length")))
        self.assertEqual((messages[-1]["status"], messages[-1]["cut"], packets[-1]["cut"]), ("error", False, False))

    def test_a_regeneration_that_stops_keeps_the_answer(self):
        _, messages = self.send(lines(text("Whole", "stop")))
        with self.state.db_session() as db:
            chat = db.execute("SELECT chat_id FROM messages WHERE id=?", (messages[-1]["id"],)).fetchone()[0]
        self.reply = lines(text("Half"), end=False)
        self.call("/api/chat/stream", {"chat_id": chat, "model_id": "vi", "operation": "regenerate", "message_id": messages[-1]["id"]})
        row = self.state.get_chat(chat)["messages"][-1]
        self.assertEqual((row["content"], row["status"], len(row["versions"])), ("Whole", "complete", 1))

    def test_a_direct_answer_says_its_model_and_that_it_is_whole(self):
        with patch.object(app, "local_answer", return_value=("CPU 4%", [])):
            packets, _ = self.send(b"", message="cpu usage")
        self.assertEqual(packets[-1], {"type": "done", "status": "complete", "model": "vi", "cut": False})

    def test_a_cut_answer_of_the_widget_stays_cut_in_the_assistant(self):
        self.reply = said("Half", stop="max_tokens")
        out = self.call("/api/widget/stream", {"turns": [], "model_id": HAIKU, "message": "Tides"})[1]
        self.assertIn('"cut": true', out)
        turns = [{"role": "user", "content": "Tides"}, {"role": "assistant", "content": "Half"}]
        for meta, cut in (({"model": "vi", "cut": True}, True), ({"model": "vi"}, False), ({"model": "vi", "cut": "yes"}, False)):
            saved = self.call("/api/widget/save", {"turns": turns, "metadata": [{}, meta], "model_id": "vi"})[1]["chat"]["messages"]
            self.assertEqual([m["cut"] for m in saved], [False, cut])


class Search(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = app.StudioState(temp.name)

    def titled(self, *titles):
        for title in titles:
            self.state.rename_chat(self.state.create_chat("a")["id"], title)

    def found(self, search, **more):
        return sorted(chat["title"] for chat in self.state.list_chats(search=search, **more))

    def test_special_signs_are_plain_signs(self):
        titles = {"C:\\Notes": "Open C:\\Notes now", "100%": "Up 100% today", "a_b": "The a_b file", "\\%_": "Signs \\%_ here"}
        self.titled(*titles.values(), "Open C:Notes", "Up 100 today", "The axb file", "Signs here")
        for search, title in titles.items():
            with self.subTest(search):
                self.assertEqual(self.found(search), [title])

    def test_accents_and_capitals(self):
        apart = unicodedata.normalize("NFD", "École du soir")
        self.titled("École", apart, "Notes de cours")
        for search in ("école", "ÉCOLE", unicodedata.normalize("NFD", "école")):
            with self.subTest(search):
                self.assertEqual(len(self.found(search)), 2)
        self.assertEqual(self.found("ecole"), [])
        self.assertEqual(self.found(" notes "), ["Notes de cours"])
        self.assertEqual(len(self.found("")), 3)

    def test_the_limit_applies_after_the_search(self):
        self.titled("École", "Two", "Three")
        self.assertEqual(self.found("école", limit=1), ["École"])


class Sharing(RouteCase):
    """A project asks once before a cloud model receives it."""
    setUp = base.Core.setUp
    WORDS = ("ambergris", "quillwort", "zeppelin")

    def project(self, cloud=None, instructions="Say ambergris.", memory="The quillwort is blue.",
                files=({"name": "notes.txt", "text": "The harbour has a zeppelin."},)):
        ident = self.state.create_project("Made up")["id"]
        self.state.project_settings(ident, {"name": "Made up", "instructions": instructions, "memory": memory,
                                            "files": list(files), "revision": 0})
        if cloud:
            self.assertEqual(self.choose(ident, cloud)[0], 200)
        return ident

    def choose(self, project, cloud):
        return self.call(f"/api/projects/{project}/cloud", {"cloud": cloud})

    def ask(self, chat, model="gemini", message="Describe the harbour", path="/api/chat/stream", **more):
        return self.call(path, {"chat_id": chat, "model_id": model, "message": message, "direct_bridge": True,
                                "confirm_model_switch": True, **more})

    def words(self):
        sent = json.dumps(self.sent[-1])
        return [word for word in self.WORDS if word in sent]

    def assertAsked(self, reply):
        self.assertEqual((reply[0], reply[1]["error"]["code"]), (409, "project_share_needed"))
        self.assertEqual(self.sent, [])

    def test_a_cloud_model_waits_for_the_choice(self):
        # "missing" is a model whose place nobody can prove.
        for model in ("gemini", "big-cloud", "missing"):
            with self.subTest(model):
                chat = self.state.create_chat("vi", self.project())["id"]
                before = self.state.get_chat(chat)
                self.assertAsked(self.ask(chat, model))
                self.assertEqual(self.state.get_chat(chat), before)

    def test_the_choice_decides_what_is_sent(self):
        for cloud, words in (("no", []), ("yes", list(self.WORDS))):
            with self.subTest(cloud):
                project = self.project()
                chat = self.state.create_chat("gemini", project)["id"]
                self.sent.clear()
                self.assertAsked(self.ask(chat))
                self.assertEqual(self.choose(project, cloud), (200, {"id": project, "cloud": cloud}))
                self.assertEqual(self.ask(chat)[0], 200)
                self.assertEqual(self.words(), words)
                self.assertIn("Describe the harbour", json.dumps(self.sent[-1]))
                self.assertEqual([m["role"] for m in self.state.get_chat(chat)["messages"]], ["user", "assistant"])
                # Another conversation of the project does not ask again.
                self.assertEqual(self.ask(self.state.create_chat("gemini", project)["id"])[0], 200)
                self.assertEqual(self.words(), words)

    def test_a_model_that_runs_here_always_receives_the_project(self):
        for cloud in (None, "no", "yes"):
            with self.subTest(cloud):
                self.assertEqual(self.ask(self.state.create_chat("vi", self.project(cloud))["id"], "vi")[0], 200)
                self.assertEqual(self.words(), list(self.WORDS))

    def test_a_model_whose_place_becomes_unknown_receives_nothing(self):
        chat = self.state.create_chat("vi", self.project())["id"]
        self.tags = {"models": []}
        self.assertAsked(self.ask(chat, "vi"))

    def test_an_empty_project_never_asks(self):
        plain = self.state.create_project("Plain")["id"]
        for project in ("personal", plain, self.project(instructions="", memory="", files=())):
            with self.subTest(project):
                self.assertEqual(self.ask(self.state.create_chat("gemini", project)["id"])[0], 200)
                self.assertEqual(self.call(f"/api/projects/{project}/cloud?model_id=gemini"), (200, {"ask": False}))

    def test_a_file_that_does_not_match_is_not_sent_and_does_not_ask(self):
        project = self.project(instructions="", memory="")
        chat = self.state.create_chat("gemini", project)["id"]
        self.assertEqual(self.ask(chat, message="Good morning")[0], 200)
        self.assertEqual(self.words(), [])
        self.sent.clear()
        self.assertAsked(self.ask(chat))

    def test_regenerating_follows_the_same_rule(self):
        for cloud, words in (("no", []), ("yes", list(self.WORDS))):
            with self.subTest(cloud):
                project = self.project()
                chat = self.state.create_chat("vi", project)["id"]
                self.ask(chat, "vi")
                before, self.sent[:] = self.state.get_chat(chat), []
                again = {"operation": "regenerate", "message_id": before["messages"][-1]["id"], "message": ""}
                self.assertAsked(self.ask(chat, **again))
                self.assertEqual(self.state.get_chat(chat), before)
                self.choose(project, cloud)
                self.assertEqual(self.ask(chat, **again)[0], 200)
                self.assertEqual(self.words(), words)

    def test_web_search_follows_the_same_rule(self):
        found = [{"id": 1, "url": "https://example.org/a", "title": "Harbour", "snippet": "Boats."}]
        with patch.object(app, "vi_web_search", return_value=found) as search, \
                patch.object(app, "enrich_sources", side_effect=lambda query, sources: sources):
            for cloud, words in (("no", []), ("yes", list(self.WORDS))):
                with self.subTest(cloud):
                    project = self.project()
                    chat = self.state.create_chat("gemini", project)["id"]
                    self.sent.clear()
                    search.reset_mock()
                    self.assertAsked(self.ask(chat, path="/api/chat/web-stream"))
                    search.assert_not_called()
                    self.choose(project, cloud)
                    self.assertEqual(self.ask(chat, path="/api/chat/web-stream")[0], 200)
                    self.assertEqual(self.words(), words)

    def test_a_branch_follows_the_choice_of_its_project(self):
        project = self.project()
        chat = self.state.create_chat("vi", project)["id"]
        self.ask(chat, "vi")
        self.sent.clear()
        first = self.state.get_chat(chat)["messages"][0]["id"]
        branch = self.call(f"/api/chats/{chat}/messages/{first}/branch", {"model_id": "gemini"})[1]["chat"]["id"]
        self.assertAsked(self.ask(branch))
        self.choose(project, "no")
        self.assertEqual(self.ask(branch)[0], 200)
        self.assertEqual(self.words(), [])

    def test_the_general_box_changes_nothing(self):
        for shared in (True, False):
            self.call("/api/settings", {"personal_info": {"cloud": shared}, "vi_core": {"enabled": True, "sources": base.ALL}})
            with self.subTest(shared):
                self.sent.clear()
                self.assertAsked(self.ask(self.state.create_chat("gemini", self.project())["id"]))
                for cloud, words in (("no", []), ("yes", list(self.WORDS))):
                    self.ask(self.state.create_chat("gemini", self.project(cloud))["id"])
                    self.assertEqual(self.words(), words)

    def test_a_question_answered_here_does_not_ask(self):
        project = self.project()
        with patch.object(app, "local_answer", return_value=("CPU 4%", [])):
            self.assertEqual(self.ask(self.state.create_chat("gemini", project)["id"], message="cpu usage")[0], 200)
        # Private data sends the turn to the Local model, which may read the project.
        self.call("/api/settings", {"vi_core": {"enabled": True, "sources": base.ALL}, "vi_local_model": "vi"})
        self.assertEqual(self.ask(self.state.create_chat("gemini", project)["id"], message="What are my tasks?")[0], 200)
        self.assertEqual(self.sent[-1]["model"], "vi")

    def test_a_voice_chat_can_ask_first(self):
        project = self.project(instructions="", memory="")
        for model, ask in (("gemini", True), ("missing", True), ("vi", False)):
            self.assertEqual(self.call(f"/api/projects/{project}/cloud?model_id={model}"), (200, {"ask": ask}))
        for cloud in ("no", "yes"):
            self.choose(project, cloud)
            self.assertEqual(self.call(f"/api/projects/{project}/cloud?model_id=gemini"), (200, {"ask": False}))
        self.assertEqual(self.call("/api/projects/absent/cloud?model_id=gemini")[0], 404)

    def test_the_settings_of_a_project_hold_the_choice(self):
        project = self.project()
        saved = self.state.project_settings(project)
        self.assertEqual(saved["cloud"], "")
        fields = {key: saved[key] for key in ("name", "instructions", "memory", "files", "revision")}
        self.state.project_settings(project, fields)
        self.assertEqual(self.state.project_settings(project)["cloud"], "")
        self.state.project_settings(project, {**fields, "revision": 2, "cloud": "yes"})
        self.assertEqual(self.state.project_settings(project)["cloud"], "yes")
        # A settings window opened before the choice cannot undo it.
        self.choose(project, "no")
        self.assertEqual(self.call(f"/api/projects/{project}/settings", {**fields, "revision": 3, "cloud": "yes"})[0], 409)
        for bad in ("", "maybe", None, True, 1):
            with self.subTest(bad):
                self.assertEqual(self.choose(project, bad)[0], 400)
        self.assertEqual(self.choose("absent", "yes")[0], 404)
        self.assertEqual(self.state.project_settings(project)["cloud"], "no")

    def test_projects_written_before_the_update_have_not_been_asked(self):
        folder, path = Versions.old(self)
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("INSERT INTO assistant_project_settings VALUES('personal',4,'Kept','Also kept','[]')")
        saved = app.StudioState(folder).project_settings("personal")
        self.assertEqual((saved["cloud"], saved["instructions"], saved["memory"], saved["revision"]), ("", "Kept", "Also kept", 4))


if __name__ == "__main__":
    unittest.main()
