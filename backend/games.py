"""Quest Log: the person's GAMES.xlsx, read and written in place.

Only edited cells are rewritten: styles, column widths and the rest of the workbook stay as they are.
Ported from the separate "Mes Jeux" app. The spreadsheet is the only source of the games; the cover
images (game_covers.py) and categories.json stay in that app's folder, which both apps share.
"""
import base64
import collections
import json
import os
import re
import shutil
import tempfile
import threading
import unicodedata
import zipfile
from datetime import date, datetime
from http.client import HTTPException
from pathlib import Path
from xml.dom import minidom
from xml.parsers.expat import ExpatError

if __package__:
    from . import game_covers
else:
    import game_covers

SHEET = "xl/worksheets/sheet1.xml"
COLS = "ABCDEFGHIJKLM"
FIELDS = ["title", "progression", "year", "note", "completion", "difficulty", "genre",
          "lore", "studio", "platform", "story", "gameplay", "ambiance"]
NUMERIC = {"year", "note", "completion", "lore"}
FOOTER_TITLES = {"Game", "Title"}
KEEP_BACKUPS = 30
KEEP_RATED = 20
KEEP_FINISHED = 20
LOCK = threading.Lock()
COVER_OPS = ("cover_search", "cover_auto", "cover_set", "cover_upload")
key = game_covers.key

# "first" wins when a game has several genres. "rest" receives the games no other category takes.
DEFAULT_CATEGORIES = [
    {"id": "aventure", "name": "Action and adventure", "color": "#3f8cf3", "first": False, "rest": False,
     "genres": ["Adventure", "Aventure", "Action", "Platform"]},
    {"id": "tir", "name": "Shooter", "color": "#d98a12", "first": False, "rest": False,
     "genres": ["FPS", "Shooter", "Immersive Sim", "Boomer Shooter", "Tactical Shooter"]},
    {"id": "arcade", "name": "Arcade and other", "color": "#18a0ad", "first": False, "rest": True,
     "genres": ["Racing", "Fight", "Arcade", "Indie", "Platformer"]},
    {"id": "horreur", "name": "Horror", "color": "#e5484d", "first": True, "rest": False,
     "genres": ["Horror", "Zombi", "Survival", "Survival Horror"]},
    {"id": "rpg", "name": "RPG", "color": "#9a6bf2", "first": True, "rest": False,
     "genres": ["RPG", "Action RPG", "JRPG"]},
    {"id": "strategie", "name": "Strategy and management", "color": "#a99a14", "first": True, "rest": False,
     "genres": ["Strategy", "Tactical", "Simulator", "Simulation", "Social simulation", "City Building"]},
    {"id": "recit", "name": "Story and investigation", "color": "#e263a6", "first": True, "rest": False,
     "genres": ["Point and click", "Narrative", "Detective", "Polar", "Thriller"]},
    {"id": "monde", "name": "Open world", "color": "#35a45c", "first": True, "rest": False,
     "genres": ["Open World"]},
]


class GamesError(Exception):
    def __init__(self, message, status=409):
        super().__init__(message)
        self.status = status


def status(game):
    if re.fullmatch("[0-9]{4}", game["completion"]):
        return "done"
    if "NO STORY" in (game["completion"], game["progression"]):
        return "free"
    return "todo"


def _text(node):
    return "".join(c.data for c in node.childNodes if c.nodeType in (c.TEXT_NODE, c.CDATA_SECTION_NODE))


class Book:
    def __init__(self, path):
        self.path = Path(path)
        self.version = str(self.path.stat().st_mtime_ns)
        with zipfile.ZipFile(self.path) as z:
            self.dom = minidom.parseString(z.read(SHEET))
            self.shared = []
            if "xl/sharedStrings.xml" in z.namelist():
                for si in minidom.parseString(z.read("xl/sharedStrings.xml")).getElementsByTagName("si"):
                    self.shared.append("".join(_text(t) for t in si.getElementsByTagName("t")))
        self.data = self.dom.getElementsByTagName("sheetData")[0]

    def rows(self):
        return [r for r in self.data.childNodes if r.nodeType == r.ELEMENT_NODE and r.tagName == "row"]

    def cells(self, row):
        return {re.sub(r"\d", "", c.getAttribute("r")): c for c in row.getElementsByTagName("c")}

    def value(self, cell):
        if cell is None:
            return ""
        kind = cell.getAttribute("t")
        if kind == "inlineStr":
            return "".join(_text(t) for t in cell.getElementsByTagName("t"))
        v = cell.getElementsByTagName("v")
        if not v:
            return ""
        raw = _text(v[0])
        if kind == "s":
            return self.shared[int(raw)]
        if kind in ("", "n") and raw.endswith(".0"):
            return raw[:-2]
        return raw

    def game_rows(self):
        out = []
        for row in self.rows()[1:]:
            title = self.value(self.cells(row).get("A")).strip()
            if title and title not in FOOTER_TITLES:
                out.append(row)
        return out

    def games(self):
        out = []
        for row in self.game_rows():
            cells = self.cells(row)
            game = {f: self.value(cells.get(col)).strip() for col, f in zip(COLS, FIELDS)}
            game["row"] = int(row.getAttribute("r"))
            out.append(game)
        return out

    def style_for(self, col, value):
        """The colour the sheet already uses for this value in this column."""
        same = collections.Counter()
        parity = collections.Counter()
        empty = collections.Counter()
        for row in self.game_rows():
            cell = self.cells(row).get(col)
            if cell is None:
                continue
            current = self.value(cell).strip()
            style = cell.getAttribute("s")
            if current == value:
                same[style] += 1
            if not current:
                empty[style] += 1
            # The Completion column alternates two colours from one year to the next.
            if col == "E" and current.isdigit() and value.isdigit() and int(current) % 2 == int(value) % 2:
                parity[style] += 1
        for counter in (same, parity, empty):
            if counter:
                return counter.most_common(1)[0][0]
        return None

    def set_cell(self, row, col, field, value):
        cells = self.cells(row)
        cell = cells.get(col)
        if cell is None:
            cell = self.dom.createElement("c")
            cell.setAttribute("r", col + row.getAttribute("r"))
            after = next((c for k, c in sorted(cells.items()) if k > col), None)
            row.insertBefore(cell, after)
        style = None if field in ("title", "genre", "studio", "platform", "lore", "year") else self.style_for(col, value)
        while cell.firstChild:
            cell.removeChild(cell.firstChild)
        if cell.hasAttribute("t"):
            cell.removeAttribute("t")
        if style:
            cell.setAttribute("s", style)
        if value == "":
            return
        number = value.replace(",", ".") if field in NUMERIC else value
        if field in NUMERIC and re.fullmatch(r"\d+(\.\d+)?", number):
            cell.setAttribute("t", "n")
            v = self.dom.createElement("v")
            v.appendChild(self.dom.createTextNode(number))
            cell.appendChild(v)
        else:
            cell.setAttribute("t", "inlineStr")
            si = self.dom.createElement("is")
            t = self.dom.createElement("t")
            t.setAttribute("xml:space", "preserve")
            t.appendChild(self.dom.createTextNode(value))
            si.appendChild(t)
            cell.appendChild(si)

    def renumber(self):
        rows = self.rows()
        for number, row in enumerate(rows, 1):
            row.setAttribute("r", str(number))
            for cell in row.getElementsByTagName("c"):
                cell.setAttribute("r", re.sub(r"\d+", str(number), cell.getAttribute("r")))
        for dim in self.dom.getElementsByTagName("dimension"):
            dim.setAttribute("ref", "A1:%s%d" % (COLS[-1], len(rows)))

    def find(self, number):
        for row in self.game_rows():
            if row.getAttribute("r") == str(number):
                return row
        raise GamesError("Game not found. Reload the list and try again.")

    def update(self, number, game):
        row = self.find(number)
        cells = self.cells(row)
        for col, field in zip(COLS, FIELDS):
            if game[field] != self.value(cells.get(col)).strip():
                self.set_cell(row, col, field, game[field])

    def add(self, game):
        existing = self.game_rows()
        if not existing:
            raise GamesError("The spreadsheet has no game to copy the layout from.")
        title = game["title"].casefold()
        # Alphabetical place, otherwise after the last game.
        before = next((r for r in existing if self.value(self.cells(r)["A"]).strip().casefold() > title), None)
        if before is None:
            before = existing[-1].nextSibling
        row = existing[-1].cloneNode(True)
        self.data.insertBefore(row, before)
        self.renumber()
        for col, field in zip(COLS, FIELDS):
            self.set_cell(row, col, field, game[field])
        return int(row.getAttribute("r"))

    def delete(self, number):
        self.data.removeChild(self.find(number))
        self.renumber()

    def save(self, backups):
        folder = self.path.parent
        for lock in (folder / (".~lock.%s#" % self.path.name), folder / ("~$" + self.path.name)):
            if lock.exists():
                raise GamesError("The file is open in a spreadsheet app. Close it, then try again.")
        if str(self.path.stat().st_mtime_ns) != self.version:
            raise GamesError("The games file changed while saving. Reload the list and try again.")
        backups.mkdir(parents=True, exist_ok=True, mode=0o700)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        shutil.copy2(self.path, backups / ("%s-%s%s" % (self.path.stem, stamp, self.path.suffix)))
        # Oldest first by the time stamp at the end of the name, whatever the file was called.
        for old in sorted(backups.iterdir(), key=lambda p: p.name[-27:])[:-KEEP_BACKUPS]:
            old.unlink()
        xml = self.dom.toxml(encoding="UTF-8", standalone=True)
        handle, tmp = tempfile.mkstemp(suffix=".xlsx", dir=folder)
        os.close(handle)
        try:
            with zipfile.ZipFile(self.path) as src, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as dst:
                for info in src.infolist():
                    dst.writestr(info, xml if info.filename == SHEET else src.read(info.filename))
            try:
                shutil.copymode(self.path, tmp)
            except OSError:
                pass  # a disk that does not take Unix permissions
            os.replace(tmp, self.path)
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)


def clean(raw):
    """One game as sent by the page, ready to be written."""
    if not isinstance(raw, dict):
        raise GamesError("Give the game a title.")
    game = {}
    for field in FIELDS:
        value = str(raw.get(field, "")).strip()
        # Characters XML forbids would leave the workbook unreadable.
        value = re.sub("[^\t\n\r\x20-\ud7ff\ue000-\ufffd\U00010000-\U0010ffff]", "", value)
        game[field] = value[:300]
    if not game["title"] or game["title"] in FOOTER_TITLES:
        raise GamesError("Give the game a title.")
    if game["note"]:
        try:
            note = float(game["note"].replace(",", "."))
        except ValueError:
            raise GamesError("The rating must be a number.") from None
        if not 0 <= note <= 10:
            raise GamesError("The rating goes from 0 to 10.")
        game["note"] = "%g" % note
    return game


def _fold(text):
    return "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c)).lower()


def _check_categories(raw):
    if not isinstance(raw, list) or not 1 <= len(raw) <= 30 or not all(isinstance(c, dict) for c in raw):
        raise GamesError("There must be between 1 and 30 categories.")
    out, ids, names, taken = [], set(), set(), {}
    for item in raw:
        name = " ".join(str(item.get("name", "")).split())[:40]
        ident, color = str(item.get("id", "")), str(item.get("color", "")).lower()
        if not name:
            raise GamesError("Give every category a name.")
        if _fold(name) in names:
            raise GamesError("Two categories are called “%s”." % name)
        if not re.fullmatch(r"[a-z][a-z0-9]{0,23}", ident) or ident in ids or not re.fullmatch(r"#[0-9a-f]{6}", color):
            raise GamesError("The category “%s” cannot be saved." % name)
        if not isinstance(item.get("genres"), list):
            raise GamesError("The category “%s” has no list of genres." % name)
        ids.add(ident)
        names.add(_fold(name))
        genres = []
        for genre in item["genres"][:200]:
            genre = " ".join(str(genre).replace(",", " ").split())[:60]
            if not genre or taken.get(_fold(genre)) == ident:
                continue
            if _fold(genre) in taken:
                raise GamesError("The genre “%s” is in two categories." % genre)
            taken[_fold(genre)] = ident
            genres.append(genre)
        out.append({"id": ident, "name": name, "color": color, "first": bool(item.get("first")),
                    "rest": bool(item.get("rest")), "genres": genres})
    if sum(c["rest"] for c in out) != 1:
        raise GamesError("Exactly one category must receive the other games.")
    return out


def _read_categories(folder):
    try:
        return _check_categories(json.loads((folder / "categories.json").read_text("utf-8")))
    except (OSError, ValueError, GamesError):
        return DEFAULT_CATEGORIES


def _write_categories(folder, raw):
    checked = _check_categories(raw)
    file = folder / "categories.json"
    try:
        if file.exists():
            shutil.copy2(file, folder / "categories.ancien.json")   # the name the separate app uses
        handle, temp = tempfile.mkstemp(dir=folder, suffix=".tmp")
        try:
            with os.fdopen(handle, "w", encoding="utf-8") as out:
                json.dump(checked, out, ensure_ascii=False, indent=1)
            os.replace(temp, file)
        finally:
            if os.path.exists(temp):
                os.unlink(temp)
    except OSError:
        raise GamesError("The categories could not be saved in the covers folder.") from None


def _check_paths(file, folder):
    """A missing disk is an error: nothing is ever created at a configured path."""
    if not file.is_file():
        raise GamesError("The games file was not found. Check that its disk is connected.")
    if not folder.is_dir():
        raise GamesError("The covers folder was not found. Check that its disk is connected.")


def _open(file):
    try:
        return Book(file)
    except OSError:
        raise GamesError("The games file cannot be read. Check that its disk is connected.") from None
    except (zipfile.BadZipFile, ExpatError, KeyError, IndexError, ValueError):
        raise GamesError("This file is not a readable spreadsheet.") from None


def _paths(state):
    with state.db_session() as db:
        rows = dict(db.execute("SELECT key,value FROM settings WHERE key IN ('games_file','games_folder')").fetchall())
    if not rows.get("games_file") or not rows.get("games_folder"):
        return None
    return Path(rows["games_file"]), Path(rows["games_folder"])


def _key_of(game):
    return key(game["title"], game["year"])


def _first_by_key(games):
    """Two lines can share a title and a year: the first one is the game the key names."""
    found = {}
    for game in games:
        found.setdefault(_key_of(game), game)
    return found


def _save_settings(state, values):
    with state.db_session() as db:
        for name, value in values.items():
            db.execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                       (name, value))


def _queue(stored):
    """The next games, the first to play first. A lone key, as saved before the queue, is a queue of one."""
    try:
        keys = json.loads(stored)
    except ValueError:
        return [stored] if stored else []
    return keys if isinstance(keys, list) else []


def _memory(state):
    """(keys of the next games, keys of the last rated ones, newest first). The spreadsheet has no dates."""
    with state.db_session() as db:
        rows = dict(db.execute("SELECT key,value FROM settings WHERE key IN ('games_next','games_rated')").fetchall())
    return _queue(rows.get("games_next", "")), json.loads(rows.get("games_rated", "[]"))


def _stored(state, *names):
    """The JSON lists saved under these names, empty when never saved."""
    marks = ",".join("?" * len(names))
    with state.db_session() as db:
        rows = dict(db.execute(f"SELECT key,value FROM settings WHERE key IN ({marks})", names).fetchall())
    return [json.loads(rows.get(name, "[]")) for name in names]


def _note_finished(state, first):
    """Keys of the games finished while Vi Studio was watching, the last finished first.

    The spreadsheet only has years: a game counts when it was seen unfinished and is now finished,
    wherever the change was made.
    """
    stored, was_open = _stored(state, "games_finished", "games_open")
    now_open = sorted(k for k, g in first.items() if status(g) != "done")
    seen_open, still_open = set(was_open), set(now_open)
    new = [k for k in first if k in seen_open and k not in still_open and k not in stored]
    finished = [k for k in new + stored if k not in still_open][:KEEP_FINISHED]
    if (finished, now_open) != (stored, was_open):
        _save_settings(state, {"games_finished": json.dumps(finished), "games_open": json.dumps(now_open)})
    return finished


def _rating(game):
    """The rating as clean() writes it, so that "8,5" in the sheet is not a new rating."""
    note = game["note"] if game else ""
    try:
        return "%g" % float(note.replace(",", "."))
    except ValueError:
        return note


def _remember(state, old, new):
    """Carries one saved change into the memories. old is None for an add, new for a delete."""
    was, now = (_key_of(g) if g else None for g in (old, new))
    wanted, rated = _memory(state)
    wanted = [(now if new and status(new) == "todo" else "") if k == was else k for k in wanted]
    rated = [now if k == was else k for k in rated]
    if new and _rating(new) != _rating(old):
        rated = [k for k in rated if k != now]
        if new["note"]:
            rated.insert(0, now)
            wanted = [k for k in wanted if k != now]
    finished = [now if k == was else k for k in _stored(state, "games_finished")[0]]
    # Finished just now: it was not before, or it arrives already finished this year.
    if new and status(new) == "done" and (status(old) != "done" if old else new["completion"] == str(date.today().year)):
        finished = [now] + finished
    wanted = list(dict.fromkeys(k for k in wanted if k))
    rated = list(dict.fromkeys(k for k in rated if k))[:KEEP_RATED]
    finished = list(dict.fromkeys(k for k in finished if k))[:KEEP_FINISHED]
    _save_settings(state, {"games_next": json.dumps(wanted), "games_rated": json.dumps(rated),
                           "games_finished": json.dumps(finished)})


def _choose_next(state, book, row, remove, at):
    """Adds a game at the end of the queue, moves it to the place at, or takes it out."""
    book.find(row)          # refuses a row that is not a game
    games = book.games()
    game = next(g for g in games if str(g["row"]) == str(row))
    if not remove and status(game) != "todo":
        raise GamesError("Only a game you still have to play can be next.")
    chosen, first = _key_of(game), _first_by_key(games)
    # What was finished or removed elsewhere goes, so that a place is the one seen on screen.
    queue = [k for k in _memory(state)[0] if k in first and status(first[k]) == "todo"]
    if remove or type(at) is int:
        queue = [k for k in queue if k != chosen]
        if not remove:
            queue.insert(max(0, at), chosen)
    elif chosen not in queue:
        queue.append(chosen)
    _save_settings(state, {"games_next": json.dumps(queue)})


def _payload(state, file, folder):
    _check_paths(file, folder)
    book = _open(file)
    games, covers = book.games(), game_covers.read_index(folder)
    for game in games:
        game["cover"] = covers.get(_key_of(game), {}).get("file", "")
    # A game changed outside Vi Studio is simply not found, or no longer qualifies.
    first = _first_by_key(games)
    wanted, rated = _memory(state)
    queue = [first[k]["row"] for k in wanted if k in first and status(first[k]) == "todo"]
    return {"configured": True, "games": games, "version": book.version, "file": str(file),
            "categories": _read_categories(folder),
            "next": queue[0] if queue else None, "queue": queue,
            "rated": [first[k]["row"] for k in rated if k in first and first[k]["note"]],
            "finished": [first[k]["row"] for k in _note_finished(state, first) if k in first]}


def _save_paths(state, data):
    file, folder = (Path(str(data.get(name) or "").strip()).expanduser() for name in ("file", "folder"))
    if not file.is_absolute() or file.suffix.lower() != ".xlsx" or not file.is_file():
        raise GamesError("Choose an existing .xlsx file, with its full path.")
    if not folder.is_absolute() or not folder.is_dir():
        raise GamesError("Choose an existing covers folder, with its full path.")
    payload = _payload(state, file, folder)        # an unreadable workbook is not saved
    _save_settings(state, {"games_file": str(file), "games_folder": str(folder)})
    return payload


def _igdb_keys(state):
    ident, _, secret = (state.credentials.get("igdb") or "").partition(":")
    return (ident, secret) if ident and secret else None


def _cover(state, data):
    """Covers live next to the spreadsheet, which is not touched here. No LOCK: a site can be slow."""
    paths = _paths(state)
    if not paths:
        raise GamesError("Choose your games file in Settings.")
    file, folder = paths
    _check_paths(file, folder)
    title = str(data.get("title") or "").strip()[:300]
    year = str(data.get("year") or "").strip()[:20]
    if not title:
        raise GamesError("Give the game a title first.")
    op = data["op"]
    try:
        if op == "cover_search":
            query = str(data.get("query") or "").strip()[:200]
            return {"items": game_covers.search(folder, title, year, query, _igdb_keys(state))[:12]}
        if op == "cover_auto":
            game_covers.auto(folder, title, year, keys=_igdb_keys(state))
            return {"cover": game_covers.read_index(folder).get(key(title, year), {}).get("file", "")}
        if op == "cover_set":
            return {"cover": game_covers.fetch(folder, title, year, data.get("item"), chosen=True)}
        try:
            image = base64.b64decode(data.get("data"), validate=True)
        except (TypeError, ValueError):
            raise game_covers.CoverError(game_covers.NOT_AN_IMAGE) from None
        return {"cover": game_covers.store(folder, title, year, image, game_covers.PERSONAL, chosen=True)}
    except game_covers.CoverError as error:
        raise GamesError(str(error)) from None
    except (OSError, HTTPException, ValueError):
        raise GamesError("The cover site did not answer. Try again in a moment.") from None


def cover_image(state, name):
    """(bytes, content type) of one cover of the covers folder, or None."""
    paths = _paths(state)
    return game_covers.image(paths[1], name) if paths else None


def read(state):
    with LOCK:
        paths = _paths(state)
        return _payload(state, *paths) if paths else {"configured": False}


def change(state, data):
    op = data.get("op") if isinstance(data, dict) else None
    if op in COVER_OPS:
        return _cover(state, data)
    if op not in ("paths", "add", "update", "delete", "categories", "next"):
        raise GamesError("Unknown action.", 400)
    with LOCK:
        if op == "paths":
            return _save_paths(state, data)
        paths = _paths(state)
        if not paths:
            raise GamesError("Choose your games file in Settings.")
        file, folder = paths
        _check_paths(file, folder)
        if op == "categories":
            _write_categories(folder, data.get("categories"))
            return _payload(state, file, folder)
        book = _open(file)
        if data.get("version") != book.version:
            raise GamesError("The games file changed since it was loaded. Reload the list and try again.")
        if op == "next":
            _choose_next(state, book, data.get("row"), data.get("remove") is True, data.get("at"))
            return _payload(state, file, folder)
        games = book.games()
        old = next((g for g in games if str(g["row"]) == str(data.get("row"))), None)
        new = None
        if op == "add":
            new = clean(data.get("game"))
            old, row = None, book.add(new)
        elif op == "update":
            new, row = clean(data.get("game")), data.get("row")
            book.update(row, new)                  # refuses a row that is not a game
        else:
            book.delete(data.get("row"))
        # Only the first of two twins carries the memories.
        if old:
            mine = _first_by_key(games)[_key_of(old)] is old
        else:
            mine = str(_first_by_key(book.games())[_key_of(new)]["row"]) == str(row)
        try:
            book.save(state.data_dir / "games-backups")
        except OSError:
            raise GamesError("The games file could not be saved. Check that its disk is connected and writable.") from None
        if mine:
            _remember(state, old, new)
        if old and new:
            try:
                game_covers.move(folder, _key_of(old), _key_of(new), keep=_key_of(old) in _first_by_key(book.games()))
            except OSError:
                pass  # the game is saved; only its cover is not found any more
        return _payload(state, file, folder)
