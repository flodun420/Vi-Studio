"""Quest Log: the spreadsheet is read and written on made-up workbooks in temporary folders only."""
import base64
import hashlib
import json
import os
import tempfile
from datetime import date
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qsl, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree
from xml.sax.saxutils import escape

from backend import game_covers, games, vi_context
from backend.app import StudioState
from backend.credentials import CredentialStore
from tests import test_vi_context as chat
from tests.test_routes20 import Keys, RouteCase

COLUMNS = "ABCDEFGHIJKLM"
HEADER = ["Game", "Progression", "Year", "Note", "Completion", "Difficulty", "Genre",
          "Lore", "Studio", "Platform", "Story", "Gameplay", "Ambiance"]
NUMBERS = {"year", "note", "completion", "lore"}
MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
SHEET = "xl/worksheets/sheet1.xml"

ROWS = [
    dict(title="Alan Wake", year="2010", note="8", completion="2012", genre="Horror",
         studio="Remedy", platform="PC", story="Good"),
    dict(title="Celeste", year="2018", genre="Platform", platform="Switch"),
    dict(title="Hades", year="2020", note="6", completion="2021", genre="RPG", platform="PC"),
    dict(title="Tetris", year="1984", progression="NO STORY", completion="NO STORY", genre="Arcade"),
]


def style_of(field, value):
    """A colour per value for the graded columns, a fixed one for the others."""
    if field == "note":
        return {"8": 2, "6": 3, "": 0}.get(value, 4)
    if field == "completion":
        return 0 if not value else 5 if not value.isdigit() else 6 + int(value) % 2
    return 1


def make_workbook(path, rows):
    """A small .xlsx with shared strings, styles and column widths."""
    shared = []

    def cell(ref, value, style, number):
        if not value:
            return '<c r="%s" s="%d"/>' % (ref, style)
        if number and value.replace(".", "", 1).isdigit():
            return '<c r="%s" s="%d"><v>%s</v></c>' % (ref, style, value)
        if value not in shared:
            shared.append(value)
        return '<c r="%s" s="%d" t="s"><v>%d</v></c>' % (ref, style, shared.index(value))

    lines = ['<row r="1">%s</row>' % "".join(
        cell(col + "1", title, 1, False) for col, title in zip(COLUMNS, HEADER))]
    for number, row in enumerate(rows, 2):
        cells = [cell("%s%d" % (col, number), row.get(field, ""), style_of(field, row.get(field, "")), field in NUMBERS)
                 for col, field in zip(COLUMNS, games.FIELDS)]
        lines.append('<row r="%d">%s</row>' % (number, "".join(cells)))
    sheet = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="%s">'
             '<dimension ref="A1:M%d"/><cols><col min="1" max="1" width="44.5" customWidth="1"/>'
             '<col min="2" max="13" width="12" customWidth="1"/></cols><sheetData>%s</sheetData></worksheet>'
             % (MAIN, len(rows) + 1, "".join(lines)))
    strings = '<sst xmlns="%s">%s</sst>' % (MAIN, "".join("<si><t>%s</t></si>" % escape(v) for v in shared))
    styles = '<styleSheet xmlns="%s"><cellXfs count="8">%s</cellXfs></styleSheet>' % (MAIN, "<xf/>" * 8)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as book:
        book.writestr("[Content_Types].xml", "<Types/>")
        book.writestr("xl/styles.xml", styles)
        book.writestr("xl/sharedStrings.xml", strings)
        book.writestr(SHEET, sheet)


def sheet_of(path):
    with zipfile.ZipFile(path) as book:
        return ElementTree.fromstring(book.read(SHEET))


def cells(path):
    """{reference: (text, style)} as the spreadsheet would show them."""
    with zipfile.ZipFile(path) as book:
        shared = ["".join(si.itertext()) for si in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))]
    out = {}
    for cell in sheet_of(path).iter("{%s}c" % MAIN):
        text = "".join(cell.itertext())
        out[cell.get("r")] = (shared[int(text)] if cell.get("t") == "s" else text, cell.get("s"))
    return out


class Setup(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.folder = self.root / "mes-jeux"
        self.folder.mkdir()
        self.file = self.root / "GAMES.xlsx"
        make_workbook(self.file, ROWS)
        self.state = StudioState(self.root / "data")

    def change(self, **data):
        return games.change(self.state, data)

    def configure(self):
        return self.change(op="paths", file=str(self.file), folder=str(self.folder))

    def game(self, title):
        return next(g for g in games.read(self.state)["games"] if g["title"] == title)

    def edit(self, title, /, **fields):
        game = self.game(title)
        return self.change(op="update", version=games.read(self.state)["version"], row=game["row"],
                           game={**game, **fields})

    def refused(self, *words, **data):
        before = self.file.read_bytes()
        with self.assertRaises(games.GamesError) as caught:
            self.change(**data)
        for word in words:
            self.assertIn(word, str(caught.exception))
        self.assertEqual(self.file.read_bytes(), before)
        return caught.exception


class ReadTests(Setup):
    def test_unconfigured(self):
        self.assertEqual(games.read(self.state), {"configured": False})
        self.refused("Choose your games file", op="add", version="1", game={"title": "New"})

    def test_settings_give_back_the_paths_for_the_settings_card(self):
        read = lambda: (self.state.settings()["games_file"], self.state.settings()["games_folder"])
        self.assertEqual(read(), ("", ""))
        self.configure()
        self.file.unlink()                     # a missing disk still shows what was chosen
        self.assertEqual(read(), (str(self.file), str(self.folder)))

    def test_read_returns_every_field_row_and_cover(self):
        (self.folder / "jaquettes").mkdir()
        (self.folder / "jaquettes" / "index.json").write_text(
            json.dumps({"Alan Wake|2010": {"file": "0123456789abcdef0123.jpg"}}), "utf-8")
        data = self.configure()
        self.assertEqual((data["configured"], data["next"], data["rated"]), (True, None, []))
        self.assertEqual(data["file"], str(self.file))
        self.assertEqual(data["version"], str(self.file.stat().st_mtime_ns))
        first = data["games"][0]
        self.assertEqual(set(first), set(games.FIELDS) | {"row", "cover"})
        self.assertEqual((first["title"], first["row"], first["cover"]), ("Alan Wake", 2, "0123456789abcdef0123.jpg"))
        self.assertEqual(data["games"][1]["cover"], "")
        self.assertEqual(games.read(StudioState(self.root / "data")), data)

    def test_status_follows_the_page(self):
        self.configure()
        self.assertEqual([games.status(g) for g in games.read(self.state)["games"]], ["done", "todo", "done", "free"])
        self.assertEqual(games.status({"completion": "", "progression": "NO STORY"}), "free")
        self.assertEqual(games.status({"completion": "20x1", "progression": ""}), "todo")

    def test_missing_file_is_an_error_and_creates_nothing(self):
        self.configure()
        gone = self.root / "disk"
        os.rename(self.root / "GAMES.xlsx", self.root / "unplugged.xlsx")
        state = StudioState(self.root / "data")
        with self.assertRaisesRegex(games.GamesError, "not found"):
            games.read(state)
        with self.assertRaisesRegex(games.GamesError, "not found"):
            games.change(state, {"op": "add", "version": "1", "game": {"title": "New"}})
        self.assertFalse(self.file.exists())
        os.rename(self.root / "unplugged.xlsx", self.file)
        os.rename(self.folder, gone)
        with self.assertRaisesRegex(games.GamesError, "folder"):
            games.read(state)
        with self.assertRaisesRegex(games.GamesError, "folder"):
            games.change(state, {"op": "categories", "categories": games.DEFAULT_CATEGORIES})
        self.assertFalse(self.folder.exists())

    def test_paths_must_point_at_a_workbook_and_a_folder(self):
        text = self.root / "games.csv"
        text.write_text("Game", "utf-8")
        broken = self.root / "broken.xlsx"
        broken.write_text("not a zip", "utf-8")
        for file, folder in ((self.root / "none.xlsx", self.folder), (text, self.folder), (broken, self.folder),
                             (self.file, self.root / "nowhere"), ("", "")):
            with self.assertRaises(games.GamesError):
                self.change(op="paths", file=str(file), folder=str(folder))
        self.assertEqual(games.read(self.state), {"configured": False})
        self.assertFalse((self.root / "nowhere").exists())


class WriteTests(Setup):
    def setUp(self):
        super().setUp()
        self.configure()

    def test_update_changes_only_edited_cells(self):
        with zipfile.ZipFile(self.file) as book:
            others = {n: book.read(n) for n in book.namelist() if n != SHEET}
        before, widths = cells(self.file), ElementTree.tostring(sheet_of(self.file).find("{%s}cols" % MAIN))
        data = self.edit("Hades", note="8")
        with zipfile.ZipFile(self.file) as book:
            self.assertEqual({n: book.read(n) for n in book.namelist() if n != SHEET}, others)
        after = cells(self.file)
        self.assertEqual(after.pop("D4"), ("8", "2"))       # the colour already used for an 8
        before.pop("D4")
        self.assertEqual(after, before)
        self.assertEqual(ElementTree.tostring(sheet_of(self.file).find("{%s}cols" % MAIN)), widths)
        self.assertEqual(data["games"][2]["note"], "8")

    def test_refuses_open_spreadsheet(self):
        for name in (".~lock.GAMES.xlsx#", "~$GAMES.xlsx"):
            lock = self.root / name
            lock.write_text("", "utf-8")
            self.refused("open in a spreadsheet", op="delete", version=games.read(self.state)["version"], row=2)
            lock.unlink()

    def test_refuses_stale_version(self):
        version = games.read(self.state)["version"]
        make_workbook(self.file, ROWS + [dict(title="Zelda", year="1986")])
        os.utime(self.file, ns=(1, int(version) + 1_000_000))
        self.refused("Reload", op="delete", version=version, row=2)
        self.refused("Reload", op="add", game={"title": "New"})

    def test_backup_before_write(self):
        original = self.file.read_bytes()
        backups = self.root / "data" / "games-backups"
        self.assertFalse(backups.exists())
        self.edit("Hades", note="9")
        self.assertEqual([p.read_bytes() for p in backups.iterdir()], [original])
        for day in range(1, 33):
            (backups / ("Older-202001%02d-000000-000000.xlsx" % day)).write_text("", "utf-8")
        self.edit("Hades", note="7")
        kept = sorted(p.name for p in backups.iterdir())
        self.assertEqual(len(kept), 30)
        self.assertEqual(len([n for n in kept if n.startswith("GAMES-")]), 2)

    def test_add_is_alphabetical(self):
        data = self.change(op="add", version=games.read(self.state)["version"],
                           game={"title": "Doom", "year": "1993", "note": "8,5"})
        self.assertEqual([g["title"] for g in data["games"]], ["Alan Wake", "Celeste", "Doom", "Hades", "Tetris"])
        self.assertEqual([g["row"] for g in data["games"]], [2, 3, 4, 5, 6])
        self.assertEqual((data["games"][2]["note"], data["games"][2]["genre"]), ("8.5", ""))
        self.assertEqual(sheet_of(self.file).find("{%s}dimension" % MAIN).get("ref"), "A1:M6")
        last = self.change(op="add", version=data["version"], game={"title": "Zelda"})
        self.assertEqual(last["games"][-1]["title"], "Zelda")

    def test_delete_renumbers(self):
        data = self.change(op="delete", version=games.read(self.state)["version"], row=3)
        self.assertEqual([(g["title"], g["row"]) for g in data["games"]],
                         [("Alan Wake", 2), ("Hades", 3), ("Tetris", 4)])
        self.assertEqual(cells(self.file)["A3"][0], "Hades")
        self.assertNotIn("A5", cells(self.file))

    def test_bad_input_is_refused_in_english(self):
        version = games.read(self.state)["version"]
        for words, game in (("title", {"title": " "}), ("title", {"title": "Game"}), ("title", "Doom"),
                            ("number", {"title": "A", "note": "ten"}), ("0 to 10", {"title": "A", "note": "11"})):
            self.refused(words, op="add", version=version, game=game)
        for row in (99, None, "x"):
            self.refused("not found", op="delete", version=version, row=row)
        self.refused("Unknown", op="format", version=version)
        with self.assertRaises(games.GamesError):
            games.change(self.state, ["add"])


class MemoryTests(Setup):
    """The next game to play and the last rated ones, kept in SQLite as Title|Year keys."""

    def setUp(self):
        super().setUp()
        self.configure()

    def pick(self, title):
        row = None if title is None else self.game(title)["row"]
        return self.change(op="next", version=games.read(self.state)["version"], row=row)

    def add(self, **game):
        return self.change(op="add", version=games.read(self.state)["version"], game=game)

    def remove(self, title):
        return self.change(op="delete", version=games.read(self.state)["version"], row=self.game(title)["row"])

    def titles(self, data=None):
        """(next title, rated titles) as the tile would show them."""
        data = data or games.read(self.state)
        by_row = {g["row"]: g["title"] for g in data["games"]}
        return by_row.get(data["next"]), [by_row[row] for row in data["rated"]]

    def outside(self, *rows):
        """The spreadsheet rewritten by the phone app or a spreadsheet program."""
        make_workbook(self.file, list(rows))

    def queued(self, data=None):
        data = data or games.read(self.state)
        by_row = {g["row"]: g["title"] for g in data["games"]}
        return [by_row[row] for row in data["queue"]]

    def drop(self, title):
        return self.change(op="next", version=games.read(self.state)["version"], row=self.game(title)["row"],
                           remove=True)

    def move(self, title, at):
        return self.change(op="next", version=games.read(self.state)["version"], row=self.game(title)["row"], at=at)

    def test_play_next_adds_the_game_at_the_end_of_the_queue(self):
        before = self.file.read_bytes()
        data = self.pick("Celeste")
        self.assertEqual((data["next"], self.queued(data)), (3, ["Celeste"]))
        self.assertEqual(self.file.read_bytes(), before)       # choosing writes nothing in the spreadsheet
        self.add(title="Doom", year="1993")
        data = self.pick("Doom")
        self.assertEqual((self.titles(data)[0], self.queued(data)), ("Celeste", ["Celeste", "Doom"]))
        self.assertEqual(self.queued(self.pick("Celeste")), ["Celeste", "Doom"])     # it keeps its place
        self.assertEqual(self.queued(games.read(StudioState(self.root / "data"))), ["Celeste", "Doom"])

    def test_a_game_can_be_moved_in_the_queue(self):
        self.add(title="Doom", year="1993")
        self.add(title="Myst", year="1993")
        for title in ("Celeste", "Doom", "Myst"):
            self.pick(title)
        self.assertEqual(self.queued(self.move("Myst", 0)), ["Myst", "Celeste", "Doom"])
        self.assertEqual(self.queued(self.move("Myst", 1)), ["Celeste", "Myst", "Doom"])
        self.assertEqual(self.queued(self.move("Celeste", 99)), ["Myst", "Doom", "Celeste"])
        self.assertEqual(self.queued(self.move("Celeste", -5)), ["Celeste", "Myst", "Doom"])

    def test_a_game_finished_outside_does_not_shift_the_places(self):
        rows = [dict(title=t, year="1993") for t in ("Doom", "Myst", "Quake")]
        self.outside(*rows)
        for title in ("Doom", "Myst", "Quake"):
            self.pick(title)
        self.outside(dict(rows[0], completion="2026"), *rows[1:])
        self.assertEqual(self.queued(self.move("Quake", 0)), ["Quake", "Myst"])

    def test_a_game_can_be_taken_out_of_the_queue(self):
        self.add(title="Doom", year="1993")
        self.pick("Celeste")
        self.pick("Doom")
        self.assertEqual(self.queued(self.drop("Celeste")), ["Doom"])
        data = self.drop("Doom")
        self.assertEqual((data["next"], data["queue"]), (None, []))

    def test_a_finished_or_renamed_game_leaves_the_others_in_place(self):
        self.add(title="Doom", year="1993")
        self.add(title="Myst", year="1993")
        for title in ("Celeste", "Doom", "Myst"):
            self.pick(title)
        self.edit("Doom", completion="2026")
        self.assertEqual(self.queued(), ["Celeste", "Myst"])
        self.edit("Myst", title="Myst III")
        self.assertEqual(self.queued(), ["Celeste", "Myst III"])

    def test_the_single_next_game_saved_before_is_still_read(self):
        with self.state.db_session() as db:
            db.execute("INSERT OR REPLACE INTO settings(key,value) VALUES('games_next','Celeste|2018')")
        self.assertEqual(self.queued(), ["Celeste"])
        self.add(title="Doom", year="1993")
        self.assertEqual(self.queued(self.pick("Doom")), ["Celeste", "Doom"])

    def test_only_a_game_to_play_can_be_next(self):
        version = games.read(self.state)["version"]
        for row in (2, 5):                                      # finished, no story
            self.refused("Only a game you still have to play can be next.", op="next", version=version, row=row)
        self.refused("not found", op="next", version=version, row=99)
        self.refused("Reload", op="next", version="0", row=3)
        self.assertIsNone(games.read(self.state)["next"])

    def test_a_rating_puts_the_game_first_in_rated(self):
        self.assertEqual(self.titles()[1], [])                  # ratings already in the file are not dated
        self.edit("Celeste", note="9")
        self.add(title="Doom", note="7")
        self.add(title="Zelda")
        self.assertEqual(self.titles()[1], ["Doom", "Celeste"])
        self.edit("Celeste", note="10")
        self.assertEqual(self.titles()[1], ["Celeste", "Doom"])
        self.edit("Doom", studio="id Software")                 # the rating did not change
        self.assertEqual(self.titles()[1], ["Celeste", "Doom"])

    def test_the_same_rating_written_another_way_is_not_a_change(self):
        self.outside(dict(title="Celeste", year="2018", note="8,5"))
        self.edit("Celeste", studio="Maddy Makes Games")        # saved back as 8.5
        self.assertEqual(self.titles()[1], [])
        self.edit("Celeste", note="9")
        self.assertEqual(self.titles()[1], ["Celeste"])

    def test_an_erased_rating_leaves_rated(self):
        self.edit("Celeste", note="9")
        self.assertEqual(self.titles()[1], ["Celeste"])
        self.edit("Celeste", note="")
        self.assertEqual(self.titles()[1], [])

    def test_a_rating_erased_outside_is_not_shown(self):
        self.edit("Celeste", note="9")
        self.assertEqual(self.titles()[1], ["Celeste"])
        self.outside(dict(title="Celeste", year="2018"))
        self.assertEqual(self.titles()[1], [])

    def test_rated_keeps_twenty_games(self):
        for number in range(22):
            self.add(title="Game %02d" % number, note="5")
        self.assertEqual(self.titles()[1], ["Game %02d" % n for n in range(21, 1, -1)])

    def test_a_rated_next_game_is_forgotten(self):
        self.pick("Celeste")
        self.edit("Celeste", note="9")
        self.assertIsNone(games.read(self.state)["next"])
        self.edit("Celeste", note="")
        self.assertIsNone(games.read(self.state)["next"])       # forgotten, not just hidden

    def test_a_next_game_that_is_no_longer_to_play_is_forgotten(self):
        for field, value in (("completion", "2026"), ("progression", "NO STORY")):
            with self.subTest(field):
                self.pick("Celeste")
                self.edit("Celeste", **{field: value})
                self.edit("Celeste", **{field: ""})
                self.assertIsNone(games.read(self.state)["next"])

    def test_a_renamed_game_is_followed(self):
        self.edit("Celeste", note="9")
        self.pick("Celeste")
        data = self.edit("Celeste", title="Celeste 64", year="2024")
        self.assertEqual(self.titles(data), ("Celeste 64", ["Celeste 64"]))

    def test_a_deleted_game_is_forgotten(self):
        self.edit("Celeste", note="9")
        self.pick("Celeste")
        self.assertEqual(self.titles(self.remove("Celeste")), (None, []))
        self.add(title="Celeste", year="2018", note="")
        self.assertEqual(self.titles(), (None, []))

    def test_next_finished_outside_is_not_shown(self):
        self.pick("Celeste")
        self.outside(dict(title="Celeste", year="2018", completion="2026"))
        self.assertIsNone(games.read(self.state)["next"])
        self.outside(dict(title="Celeste (Remastered)", year="2018"))
        self.assertIsNone(games.read(self.state)["next"])       # renamed outside
        self.outside(dict(title="Alan Wake", year="2010"))
        self.assertIsNone(games.read(self.state)["next"])       # deleted outside

    def test_duplicate_title_year(self):
        twin = dict(title="Celeste", year="2018")
        self.outside(twin, twin)
        row = games.read(self.state)["games"][1]["row"]
        data = self.change(op="next", version=games.read(self.state)["version"], row=row)
        self.assertEqual(data["next"], 2)
        data = self.edit("Celeste", note="9")                   # edits the first one
        self.assertEqual((data["next"], data["rated"]), (None, [2]))
        self.outside(dict(twin, completion="2026"), twin)
        self.assertEqual(games.read(self.state)["next"], None)
        self.change(op="next", version=games.read(self.state)["version"], row=3)
        self.assertIsNone(games.read(self.state)["next"])       # the key names the first one, which is finished

    def test_changing_the_second_twin_leaves_the_first_alone(self):
        twin = dict(title="Celeste", year="2018")
        self.outside(twin, twin)
        self.pick("Celeste")
        second = games.read(self.state)["games"][1]
        data = self.change(op="update", version=games.read(self.state)["version"], row=3,
                           game={**second, "title": "Other", "note": "4"})
        self.assertEqual((data["next"], data["rated"]), (2, []))
        self.outside(twin, twin)
        data = self.change(op="delete", version=games.read(self.state)["version"], row=3)
        self.assertEqual(data["next"], 2)
        data = self.add(title="Celeste", year="2018", note="3")  # lands after the first
        self.assertEqual((data["next"], data["rated"]), (2, []))


class FinishedTests(Setup):
    """The order in which games were finished. The spreadsheet only has years, so it starts empty."""
    pick, add, remove, outside = MemoryTests.pick, MemoryTests.add, MemoryTests.remove, MemoryTests.outside
    rows = [dict(title="Portal", year="2007", completion="2020"), dict(title="Doom", year="1993"),
            dict(title="Myst", year="1993"), dict(title="Quake", year="1996")]

    def setUp(self):
        super().setUp()
        make_workbook(self.file, self.rows)
        self.configure()

    def finished(self, data=None):
        data = data or games.read(self.state)
        by_row = {g["row"]: g["title"] for g in data["games"]}
        return [by_row[row] for row in data["finished"]]

    def test_games_finished_before_have_no_order(self):
        self.assertEqual(self.finished(), [])

    def test_the_game_finished_last_comes_first(self):
        self.edit("Myst", completion="2026")
        self.assertEqual(self.finished(self.edit("Doom", completion="2026")), ["Doom", "Myst"])
        self.assertEqual(self.finished(self.edit("Myst", note="9")), ["Doom", "Myst"])      # not finished again
        self.assertEqual(self.finished(games.read(StudioState(self.root / "data"))), ["Doom", "Myst"])

    def test_a_game_finished_outside_is_noticed(self):
        self.edit("Myst", completion="2026")
        portal, doom, myst, quake = self.rows
        self.outside(portal, doom, dict(myst, completion="2026"), dict(quake, completion="2026"))
        self.assertEqual(self.finished(), ["Quake", "Myst"])

    def test_a_finished_game_is_followed_until_it_is_no_longer_finished(self):
        self.edit("Myst", completion="2026")
        self.edit("Doom", completion="2026")
        self.assertEqual(self.finished(self.edit("Doom", title="Doom II")), ["Doom II", "Myst"])
        self.assertEqual(self.finished(self.edit("Doom II", completion="")), ["Myst"])
        self.assertEqual(self.finished(self.remove("Myst")), [])

    def test_finishing_and_renaming_in_one_save(self):
        self.assertEqual(self.finished(self.edit("Doom", title="Doom II", completion="2026")), ["Doom II"])

    def test_a_game_added_as_finished_this_year_is_listed_and_an_older_one_is_not(self):
        year = str(date.today().year)
        self.add(title="Hades", year="2020", completion=year)
        data = self.add(title="Limbo", year="2010", completion="2011")
        self.assertEqual(self.finished(data), ["Hades"])


class CategoryTests(Setup):
    def test_default_categories_are_english(self):
        self.assertEqual(
            [(c["id"], c["name"], c["color"], c["first"], c["rest"], c["genres"]) for c in self.configure()["categories"]],
            [("aventure", "Action and adventure", "#3f8cf3", False, False, ["Adventure", "Aventure", "Action", "Platform"]),
             ("tir", "Shooter", "#d98a12", False, False,
              ["FPS", "Shooter", "Immersive Sim", "Boomer Shooter", "Tactical Shooter"]),
             ("arcade", "Arcade and other", "#18a0ad", False, True,
              ["Racing", "Fight", "Arcade", "Indie", "Platformer"]),
             ("horreur", "Horror", "#e5484d", True, False, ["Horror", "Zombi", "Survival", "Survival Horror"]),
             ("rpg", "RPG", "#9a6bf2", True, False, ["RPG", "Action RPG", "JRPG"]),
             ("strategie", "Strategy and management", "#a99a14", True, False,
              ["Strategy", "Tactical", "Simulator", "Simulation", "Social simulation", "City Building"]),
             ("recit", "Story and investigation", "#e263a6", True, False,
              ["Point and click", "Narrative", "Detective", "Polar", "Thriller"]),
             ("monde", "Open world", "#35a45c", True, False, ["Open World"])])

    def test_categories_are_checked_and_saved_in_the_folder(self):
        self.configure()
        saved = self.folder / "categories.json"
        only = [{"id": "all", "name": "All games", "color": "#112233", "first": False, "rest": True, "genres": []}]
        self.assertEqual(self.change(op="categories", categories=only)["categories"], only)
        self.assertEqual(json.loads(saved.read_text("utf-8")), only)
        first = saved.read_bytes()
        self.refused("Two categories", op="categories", categories=only + [dict(only[0], id="more", rest=False)])
        self.refused("between 1 and 30", op="categories", categories=[])
        self.assertEqual(saved.read_bytes(), first)
        self.change(op="categories", categories=[dict(only[0], name="Everything")])
        self.assertEqual((self.folder / "categories.ancien.json").read_bytes(), first)


class RouteTests(RouteCase):
    def test_read_and_change_over_http(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        file = Path(temp.name) / "GAMES.xlsx"
        make_workbook(file, ROWS)
        self.serve(Keys())
        self.assertEqual(self.call("/api/games"), (200, {"configured": False}))
        status, data = self.call("/api/games", {"op": "paths", "file": str(file), "folder": temp.name})
        self.assertEqual((status, len(data["games"])), (200, 4))
        status, reply = self.call("/api/games", {"op": "delete", "version": "0", "row": 2})
        self.assertEqual((status, reply["error"]["code"]), (409, "games"))
        self.assertIn("Reload", reply["error"]["message"])
        file.unlink()
        status, reply = self.call("/api/games")
        self.assertEqual((status, reply["error"]["code"]), (409, "games"))
        self.assertEqual(self.call("/api/games", cookie=False)[0], 401)


JPEG = b"\xff\xd8\xff" + b"made-up cover"
PNG = b"\x89PNG\r\n\x1a\n" + b"made-up cover"
WEBP = b"RIFF\0\0\0\0WEBP" + b"made-up cover"


def file_of(data, suffix=".jpg"):
    return hashlib.sha256(data).hexdigest()[:20] + suffix


def b64(data):
    return base64.b64encode(data).decode()


class Sites:
    """Stands for Steam, GOG, Wikipedia and IGDB: no test ever reaches the network."""

    def __init__(self, name="Alan Wake"):
        self.name, self.asked, self.posted = name, [], []

    def get(self, url, limit=0):
        assert not games.LOCK.locked(), "a slow site must not block the games"
        self.asked.append(url)
        part = urlsplit(url)
        if part.path.startswith("/api/storesearch"):
            return json.dumps({"items": [{"type": "app", "id": 7}]}).encode()
        if "GetItems" in part.path:
            return json.dumps({"response": {"store_items": [{
                "name": self.name, "type": 0, "release": {"original_release_date": 1284000000},
                "assets": {"library_capsule": "small.jpg", "library_capsule_2x": "big.jpg",
                           "asset_url_format": "apps/7/${FILENAME}"}}]}}).encode()
        if part.hostname == "catalog.gog.com":
            return json.dumps({"products": [{"title": self.name, "releaseDate": "2012.02.16",
                                             "coverVertical": "https://images.gog-statics.com/a.jpg"}]}).encode()
        if part.hostname == "en.wikipedia.org":
            return json.dumps({"query": {"pages": {"1": {
                "title": self.name, "description": "2010 video game",
                "thumbnail": {"source": "https://upload.wikimedia.org/a.jpg?x=1"}}}}}).encode()
        return JPEG

    def post(self, url, data, headers):
        self.posted.append((url, data, headers))
        if "twitch" in url:
            return json.dumps({"access_token": "dummy-token"}).encode()
        return json.dumps([{"id": 1, "name": self.name, "cover": {"image_id": "co1abc"}}]).encode()


class CoverCase(Setup):
    def setUp(self):
        super().setUp()
        self.configure()
        self.sites = Sites()
        for name, value in (("get", self.sites.get), ("post", self.sites.post), ("igdb", game_covers.Igdb())):
            patcher = patch.object(game_covers, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def cover(self, op, **data):
        return self.change(op=op, **{"title": "Alan Wake", "year": "2010", **data})

    def index(self):
        return json.loads((self.folder / "jaquettes" / "index.json").read_text("utf-8"))


class CoverSearchTests(CoverCase):
    def test_only_title_and_year_leave(self):
        items = self.cover("cover_search", studio="Remedy", note="8", platform="PC", game=ROWS[0])["items"]
        self.assertEqual(sorted(i["source"] for i in items), ["GOG", "Steam", "Wikipedia"])
        self.assertEqual({urlsplit(u).hostname for u in self.sites.asked},
                         {"store.steampowered.com", "api.steampowered.com", "catalog.gog.com", "en.wikipedia.org"})
        sent = [value for url in self.sites.asked for _, value in parse_qsl(urlsplit(url).query)]
        for private in ("Remedy", "PC", "Good", "Horror", "2012"):
            self.assertEqual([v for v in sent if v == private or private in v.split()], [], private)
        self.assertIn("Alan Wake", sent)
        self.assertIn("Alan Wake 2010 video game", sent)
        self.assertEqual(self.sites.posted, [])

    def test_igdb_is_asked_only_with_keys_from_the_vault(self):
        self.state.credentials = Keys()
        self.state.credentials.saved["igdb"] = "dummyclient1:dummysecret1"
        items = self.cover("cover_search", studio="Remedy")["items"]
        self.assertIn("IGDB", [i["source"] for i in items])
        self.assertEqual({urlsplit(url).hostname for url, _, _ in self.sites.posted}, {"id.twitch.tv", "api.igdb.com"})
        for url, body, _ in self.sites.posted:
            if "igdb" in url:
                self.assertIn("Alan Wake", body)
                self.assertNotIn("Remedy", body)
                self.assertNotIn("dummysecret1", body)

    def test_a_typed_query_replaces_the_title(self):
        self.cover("cover_search", query="Alan Wake Remastered")
        sent = [value for url in self.sites.asked for _, value in parse_qsl(urlsplit(url).query)]
        self.assertIn("Alan Wake Remastered", sent)
        self.assertNotIn("Alan Wake", sent)

    def test_redirect_to_other_host_refused(self):
        def follow(old, new):
            return game_covers.SameHosts().redirect_request(Request(old), None, 302, "Found", {}, new)

        for old, new in (("https://images.igdb.com/a.jpg", "https://evil.example/a.jpg"),
                         ("https://images.igdb.com/a.jpg", "http://images.igdb.com/a.jpg"),
                         ("https://catalog.gog.com/v1/catalog?query=x", "https://evil.example/?query=x"),
                         ("https://images.igdb.com/a.jpg", "https://images.igdb.com.evil.example/a.jpg")):
            with self.subTest(new), self.assertRaises(URLError):
                follow(old, new)
        self.assertIsNotNone(follow("https://images.igdb.com/a.jpg", "https://upload.wikimedia.org/a.jpg"))
        self.assertIsNotNone(follow("https://en.wikipedia.org/w/api.php", "https://en.wikipedia.org/w/index.php"))
        # The IGDB requests carry the keys: they follow no redirect at all.
        self.assertIsNone(game_covers.NoRedirect().redirect_request(
            Request("https://api.igdb.com/v4/games"), None, 302, "Found", {}, "https://api.igdb.com/other"))
        for url in ("https://evil.example/a.jpg", "http://images.igdb.com/a.jpg", "https://[", 7, None):
            with self.subTest(url):
                self.refused("not allowed", op="cover_set", title="Alan Wake", item={"url": url})
        self.refused("not allowed", op="cover_set", title="Alan Wake",
                     item={"url": "https://images.igdb.com/a.jpg", "small": "https://evil.example/a.jpg"})
        self.refused("not allowed", op="cover_set", title="Alan Wake", item="https://images.igdb.com/a.jpg")
        self.assertEqual(self.sites.asked, [])


class CoverStoreTests(CoverCase):
    def test_upload_rejects_non_image(self):
        for data in (b"<svg onload=alert(1)>", b"RIFF\0\0\0\0WAVEfmt ", b""):
            self.refused("JPEG, PNG or WebP", op="cover_upload", title="Alan Wake", data=b64(data))
        for data in ("not base64!", None, 7):
            self.refused("JPEG, PNG or WebP", op="cover_upload", title="Alan Wake", data=data)
        self.refused("larger than 8 MB", op="cover_upload", title="Alan Wake", data=b64(JPEG + bytes(8_000_000)))
        self.assertFalse((self.folder / "jaquettes").exists())

    def test_upload_keeps_the_image_in_the_folder(self):
        for data, suffix in ((JPEG, ".jpg"), (PNG, ".png"), (WEBP, ".webp")):
            name = file_of(data, suffix)
            self.assertEqual(self.cover("cover_upload", data=b64(data)), {"cover": name})
            self.assertEqual((self.folder / "jaquettes" / name).read_bytes(), data)
            self.assertEqual(self.game("Alan Wake")["cover"], name)
        self.assertEqual(self.index()["Alan Wake|2010"],
                         {"file": file_of(WEBP, ".webp"), "source": "Image personnelle", "name": "", "score": 1,
                          "chosen": True})

    def test_a_chosen_proposal_is_downloaded(self):
        item = {"source": "GOG", "name": "Alan Wake", "url": "https://images.gog-statics.com/a.jpg", "score": .4}
        self.assertEqual(self.cover("cover_set", item=item), {"cover": file_of(JPEG)})
        self.assertEqual(self.index()["Alan Wake|2010"],
                         {"file": file_of(JPEG), "source": "GOG", "name": "Alan Wake", "score": 1, "chosen": True})

    def test_the_small_image_replaces_a_missing_large_one(self):
        def missing(url, limit=0):
            if url.endswith("big.jpg"):
                raise HTTPError(url, 404, "Not Found", {}, None)
            return JPEG

        with patch.object(game_covers, "get", missing):
            item = {"url": "https://cdn.steamstatic.com/big.jpg", "small": "https://cdn.steamstatic.com/small.jpg"}
            self.assertEqual(self.cover("cover_set", item=item), {"cover": file_of(JPEG)})

    def test_a_silent_site_is_reported_in_english(self):
        with patch.object(game_covers, "get", side_effect=URLError("no network")):
            self.refused("did not answer", op="cover_set", title="Alan Wake",
                         item={"url": "https://images.igdb.com/a.jpg"})
            self.assertEqual(self.cover("cover_search"), {"items": []})

    def test_auto_takes_only_a_sure_match(self):
        self.assertEqual(self.cover("cover_auto"), {"cover": file_of(JPEG)})
        self.assertEqual(self.index()["Alan Wake|2010"]["source"], "Steam")
        self.sites.name = "Something Else Entirely"
        self.assertEqual(self.cover("cover_auto", title="Celeste", year="2018"), {"cover": ""})
        self.assertNotIn("Celeste|2018", self.index())

    def test_cover_needs_a_title_and_configured_paths(self):
        self.refused("title", op="cover_search", title="  ")
        self.state = StudioState(self.root / "other")
        self.refused("Choose your games file", op="cover_search", title="Alan Wake")

    def test_renaming_a_game_keeps_its_cover(self):
        self.cover("cover_upload", title="Hades", year="2020", data=b64(JPEG))
        data = self.edit("Hades", title="Hades II", year="2025")
        self.assertEqual(data["games"][2]["cover"], file_of(JPEG))
        self.assertEqual(list(self.index()), ["Hades II|2025"])

    def test_renaming_one_of_two_twin_rows_keeps_both_covers(self):
        for position, title in ((0, "Hades renamed first"), (1, "Hades renamed second")):
            with self.subTest(renamed=position):
                make_workbook(self.file, ROWS + [dict(title="Hades", year="2020")])
                self.cover("cover_upload", title="Hades", year="2020", data=b64(JPEG))
                data = games.read(self.state)
                twin = [g for g in data["games"] if g["title"] == "Hades"][position]
                data = self.change(op="update", version=data["version"], row=twin["row"],
                                   game={**twin, "title": title})
                self.assertEqual({(g["title"], g["cover"]) for g in data["games"] if g["title"].startswith("Hades")},
                                 {("Hades", file_of(JPEG)), (title, file_of(JPEG))})

    def test_a_game_is_saved_even_if_its_cover_cannot_follow(self):
        self.cover("cover_upload", title="Hades", year="2020", data=b64(JPEG))
        with patch.object(game_covers.os, "replace", side_effect=OSError("read-only")) as replace:
            with self.assertRaises(OSError):
                game_covers.move(self.folder, "Hades|2020", "Hades II|2025")
            self.assertTrue(replace.called)
        with patch.object(game_covers, "move", side_effect=OSError("read-only")):
            data = self.edit("Hades", title="Hades II")
        self.assertEqual(data["games"][2]["title"], "Hades II")

    def test_a_broken_cover_list_is_not_overwritten(self):
        (self.folder / "jaquettes").mkdir()
        index = self.folder / "jaquettes" / "index.json"
        index.write_text("{ half written", "utf-8")
        self.refused("cover list", op="cover_upload", title="Alan Wake", data=b64(JPEG))
        self.assertEqual(index.read_text("utf-8"), "{ half written")
        self.assertEqual(list((self.folder / "jaquettes").iterdir()), [index])
        self.assertEqual(self.game("Alan Wake")["cover"], "")


class CoverRouteTests(RouteCase):
    def configured(self, credentials=None):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        folder = Path(temp.name)
        make_workbook(folder / "GAMES.xlsx", ROWS)
        (folder / "jaquettes").mkdir()
        (folder / "jaquettes" / file_of(JPEG)).write_bytes(JPEG)
        (folder / "jaquettes" / "index.json").write_text("{}", "utf-8")
        self.serve(credentials or Keys())
        games.change(self.state, {"op": "paths", "file": str(folder / "GAMES.xlsx"), "folder": str(folder)})

    def test_cover_file_name_is_strict(self):
        self.configured()
        request = Request(self.url + "/api/games/cover/" + file_of(JPEG), headers={"Cookie": self.cookie})
        with urlopen(request, timeout=5) as reply:
            self.assertEqual(reply.read(), JPEG)
            self.assertEqual((reply.headers["Content-Type"], reply.headers["Cache-Control"],
                              reply.headers["X-Content-Type-Options"]),
                             ("image/jpeg", "private, max-age=31536000, immutable", "nosniff"))
        name = file_of(JPEG)
        for wrong in ("../jaquettes/" + name, "..%2Fjaquettes%2F" + name, "index.json", "../GAMES.xlsx",
                      name.replace(".jpg", ".gif"), name.replace(".jpg", ".png"), name.upper(), name + "?x=1", ""):
            with self.subTest(wrong):
                self.assertEqual(self.call("/api/games/cover/" + wrong)[0], 404)

    def test_cover_needs_session(self):
        self.configured()
        self.assertEqual(self.call("/api/games/cover/" + file_of(JPEG), cookie=False)[0], 401)
        self.assertEqual(self.call("/api/games", {"op": "cover_search", "title": "A"}, cookie=False)[0], 401)

    def delete(self, path):
        headers = {"Cookie": self.cookie, "Origin": self.url}
        with urlopen(Request(self.url + path, headers=headers, method="DELETE"), timeout=5) as reply:
            return json.loads(reply.read())

    def test_igdb_entry_saved_in_temporary_vault(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        path = Path(temp.name) / "credentials.vault"
        store = CredentialStore(vault_path=path)
        store.create_vault("dummy master password")
        self.configured(store)
        for wrong in ("", "one-part-only", "dummyclient1:", "dummy client1:dummysecret1"):
            self.assertEqual(self.call("/api/credentials/igdb", {"secret": wrong})[0], 400)
        self.assertEqual(self.call("/api/credentials/igdb", {"secret": "dummyclient1:dummysecret1"}),
                         (200, {"saved": True}))
        reopened = CredentialStore(vault_path=path)
        reopened.unlock_vault("dummy master password")
        self.assertEqual(reopened.get("igdb"), "dummyclient1:dummysecret1")
        self.assertEqual(self.delete("/api/credentials/igdb"), {"cleared": True})
        self.assertIsNone(store.get("igdb"))


class ViReadingTests(Setup):
    """What Vi reads: counts on every message, titles and ratings when the question asks."""

    def setUp(self):
        super().setUp()
        self.configure()

    def overview(self):
        return vi_context.overview(self.state, ["games"])

    def details(self, question, room=vi_context.ROOM):
        return vi_context.READERS["games"](self.state, question, room, "")

    def test_the_overview_counts_the_games_and_names_the_next(self):
        counts = "Quest Log: 4 games: 2 finished, 1 to play, 1 without story."
        self.assertIn("\n%s\n" % counts, self.overview())
        self.change(op="next", version=games.read(self.state)["version"], row=self.game("Celeste")["row"])
        self.assertIn("\n%s Next: Celeste.\n" % counts, self.overview())
        self.change(op="add", version=games.read(self.state)["version"], game={"title": "Doom"})
        self.change(op="next", version=games.read(self.state)["version"], row=self.game("Doom")["row"])
        self.assertIn("Next: Celeste; Doom.", self.overview())

    def test_every_game_has_its_year_status_and_rating(self):
        self.assertEqual(self.details("What are my games?").splitlines(), [
            "Alan Wake (2010): finished, rated 8/10", "Celeste (2018): to play",
            "Hades (2020): finished, rated 6/10", "Tetris (1984): no story"])

    def test_a_named_game_is_read_alone(self):
        self.assertEqual(self.details("What did I rate Hades, among my games?"), "Hades (2020): finished, rated 6/10")

    def test_only_the_status_asked_for_is_read(self):
        for question, titles in (("Which of my games do I still have to play?", ["Celeste"]),
                                 ("Which of my games have I not finished?", ["Celeste"]),
                                 ("Quels sont mes jeux à faire ?", ["Celeste"]),
                                 ("Which of my games have I finished?", ["Alan Wake", "Hades"]),
                                 ("Which of my games did I finish?", ["Alan Wake", "Hades"]),
                                 ("Which of my games do I still have to finish?", ["Celeste"]),
                                 ("Which of my games didn't I finish?", ["Celeste"]),
                                 ("Quels sont mes jeux terminés ?", ["Alan Wake", "Hades"])):
            with self.subTest(question):
                self.assertEqual([line.split(" (")[0] for line in self.details(question).splitlines()], titles)

    def test_a_cut_list_says_how_many_games_are_left_out(self):
        text = self.details("What are my games?", room=120)
        self.assertLessEqual(len(text), 120)
        self.assertIn("Alan Wake", text)
        self.assertNotIn("Tetris", text)
        self.assertRegex(text, r"\n\d more game\(s\) not listed for lack of room\.$")

    def test_without_a_games_file_there_is_no_line(self):
        with self.state.db_session() as db:
            db.execute("DELETE FROM settings WHERE key IN ('games_file','games_folder')")
        self.assertEqual(self.overview(), "")
        self.assertEqual(self.details("What are my games?"),
                         "No games file is chosen. It can be set in Settings, Games.")

    def test_questions_about_the_collection_are_recognised(self):
        for question in ("What are my games?", "Quels sont mes jeux ?", "How big is my game collection?",
                         "What is in my backlog of games?", "What should I play tonight?", "À quoi je joue ce soir ?",
                         "Quel est le prochain jeu ?", "Show my video games",
                         "Which games have I finished?", "Quels jeux j'ai terminés ?"):
            with self.subTest(question):
                self.assertIn("games", vi_context.requested(question))
        for question in ("Summarize my game", "Let's play a game", "Résume ma partie", "Who won the games in Paris?"):
            with self.subTest(question):
                self.assertNotIn("games", vi_context.requested(question))

    def test_an_enabled_vi_core_gets_the_games_once(self):
        def restart(**core):
            with self.state.db_session() as db:
                if core:
                    db.execute("INSERT OR REPLACE INTO settings VALUES('vi_core',?)", (json.dumps(core),))
            return StudioState(self.root / "data").settings()["vi_core"]["sources"]

        def forget():
            with self.state.db_session() as db:
                db.execute("DELETE FROM settings WHERE key='vi_read_games'")

        forget()
        self.assertEqual(restart(enabled=False, sources=["planner"]), ["planner"])
        forget()
        self.assertEqual(restart(enabled=True, sources=["planner"]), ["planner", "games"])
        self.assertEqual(restart(enabled=True, sources=["planner"]), ["planner"])


class ViChatTests(RouteCase):
    """The same reading through a real chat request, with simulated local and cloud models."""
    enable, ask, system = chat.Core.enable, chat.Core.ask, chat.Core.system

    def setUp(self):
        chat.Core.setUp(self)
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        file = Path(temp.name) / "GAMES.xlsx"
        make_workbook(file, ROWS)
        games.change(self.state, {"op": "paths", "file": str(file), "folder": temp.name})
        data = games.read(self.state)
        celeste = next(g["row"] for g in data["games"] if g["title"] == "Celeste")
        games.change(self.state, {"op": "next", "version": data["version"], "row": celeste})

    def test_games_are_read_only_with_their_source(self):
        self.enable(["planner"])
        self.ask("What are my games?")
        self.assertNotIn("Celeste", json.dumps(self.sent))
        self.enable(["games"])
        self.ask("What are my games?")
        self.assertIn("Celeste (2018): to play", self.system().split("<studio_data>")[1])

    def test_a_cloud_model_gets_the_games_only_when_shared(self):
        self.enable(["games"])
        self.ask("What are my games?", "gemini")
        self.assertNotIn("Celeste", json.dumps(self.sent))
        self.call("/api/settings", {"personal_info": {"text": "", "cloud": True}})
        self.ask("What are my games?", "gemini")
        self.assertIn("Celeste (2018): to play", self.system())


if __name__ == "__main__":
    unittest.main()
