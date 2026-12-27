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
        folder = self.folder / "old"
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


if __name__ == "__main__":
    unittest.main()
