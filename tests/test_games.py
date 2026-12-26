"""My Games: the spreadsheet is read and written on made-up workbooks in temporary folders only."""
import json
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from xml.etree import ElementTree
from xml.sax.saxutils import escape

from backend import games
from backend.app import StudioState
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

    def edit(self, title, **fields):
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


if __name__ == "__main__":
    unittest.main()
