"""Culture Corn: films, series, books, comics and albums kept in Vi Studio's database.

The network is only reached through culture_sources, and never while the database is held.
"""
import base64
import csv
import io
import json
import math
import re
import sqlite3
import time
import uuid
from datetime import date

# These two modules import this one back, so each uses the others inside functions only.
if __package__:
    from . import culture_pictures, culture_sources
else:
    import culture_pictures
    import culture_sources

KINDS = ("film", "series", "book", "comic", "music")
STATUSES = ("todo", "doing", "done", "dropped")
SCREEN_FORMATS = ("DVD", "Blu-ray", "Blu-ray 4K", "VHS", "Digital file", "Digital purchase")
FORMATS = {
    "film": SCREEN_FORMATS,
    "series": SCREEN_FORMATS,
    "book": ("Hardcover", "Paperback", "Pocket book", "EPUB", "PDF", "Audiobook"),
    "comic": ("Single issues", "Paperback", "Hardcover", "Omnibus", "Digital file"),
    "music": ("CD", "Vinyl", "Cassette", "Digital file"),
}

SCREEN_GENRES = ("Action", "Adventure", "Animation", "Comedy", "Crime", "Documentary", "Drama", "Family",
                 "Fantasy", "History", "Horror", "Musical", "Mystery", "Romance", "Science fiction",
                 "Thriller", "War", "Western")
CHOICES = {
    "statuses": {"todo": "To discover", "doing": "In progress", "done": "Finished", "dropped": "Dropped"},
    "formats": FORMATS,
    # Suggestions only: another genre is accepted.
    "genres": {
        "film": SCREEN_GENRES,
        "series": SCREEN_GENRES,
        "book": ("Adventure", "Biography", "Classics", "Crime", "Essay", "Fantasy", "Historical fiction",
                 "History", "Horror", "Humor", "Mystery", "Philosophy", "Poetry", "Romance",
                 "Science fiction", "Thriller", "Young adult"),
        "comic": ("Action", "Adventure", "Comedy", "Crime", "Drama", "Fantasy", "Historical", "Horror",
                  "Humor", "Mystery", "Romance", "Science fiction", "Slice of life", "Superhero", "Thriller"),
        "music": ("Classical", "Electronic", "Folk", "Hip-hop", "Jazz", "Metal", "Pop", "Rock", "Soul", "Soundtrack",
                  "World"),
    },
    "types": ("Comic", "Franco-Belgian", "Manga"),
    "units": ("Volume", "Issue"),
    "airing": ("Running", "Ended"),
    "seen": ("Cinema", "Home"),
}

# The fields of each kind, as (name, rule, label). "word": text; "size": a number or nothing;
# "place": how far Flo is, 0 when not started; a key of CHOICES: one of its words or nothing.
FIELDS = {
    "film": (("director", "word", "Director"), ("cast", "word", "Cast"), ("runtime", "size", "Runtime"),
             ("saga", "word", "Saga"), ("seen", "seen", "Seen")),
    "series": (("creator", "word", "Creator"), ("network", "word", "Network"),
               ("runtime", "size", "Episode length"), ("airing", "airing", "Airing"),
               ("season", "place", "Season"), ("episode", "place", "Episode")),
    "book": (("author", "word", "Author"), ("publisher", "word", "Publisher"), ("pages", "size", "Pages"),
             ("page", "place", "Page"), ("cycle", "word", "Cycle"), ("cycle_number", "order", "Number in the cycle")),
    "comic": (("type", "types", "Type"), ("writer", "word", "Writer"), ("artist", "word", "Artist"),
              ("publisher", "word", "Publisher"), ("unit", "units", "Counted in"), ("total", "size", "Total"),
              ("reached", "place", "Reached"), ("airing", "airing", "Airing")),
    "music": (("artist", "word", "Artist"), ("label", "word", "Label"), ("tracks", "size", "Tracks")),
}
KEYS = ("omdb", "comicvine")     # optional entries of the vault
BIGGEST = 100000
UNKNOWN_KIND = "Choose a film, a series, a book, a comic or an album."
STALE = "This card changed since it was opened. Reload it and try again."
WORD = 300
TEXT = 4000


class CultureError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def _text(value, limit, label):
    if value is None:
        return ""
    if not isinstance(value, str):
        raise CultureError(f"{label} must be text.")
    value = value.strip()
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        raise CultureError(f"{label} has a character that cannot be saved.") from None
    if len(value) > limit:
        raise CultureError(f"{label} must be {limit:,} characters or fewer.")
    return value


def _whole(value, lower, upper, label):
    if type(value) is not int or not lower <= value <= upper:
        raise CultureError(f"{label} must be a whole number from {lower:,} to {upper:,}.")
    return value


def _optional(value, lower, upper, label):
    return None if value is None or value == "" else _whole(value, lower, upper, label)


def _rating(value):
    if value is None or value == "":
        return None
    if type(value) not in (int, float) or not 0 <= value <= 10 or not math.isfinite(value) or value * 2 % 1:
        raise CultureError("A rating goes from 0 to 10, in half points.")
    return int(value) if value == int(value) else value


def _date(value, label):
    value = _text(value, 10, label)
    if not value:
        return ""
    try:
        if re.fullmatch("[0-9]{4}", value) and 1000 <= int(value) <= 2100:
            return value
        if re.fullmatch("[0-9]{4}-[0-9]{2}-[0-9]{2}", value) and 1000 <= date.fromisoformat(value).year <= 2100:
            return value
    except ValueError:
        pass
    raise CultureError(f"{label}: enter a year, a full date or nothing.")


def _list(value, label):
    if value is None:
        return []
    if not isinstance(value, list):
        raise CultureError(f"{label} must be a list.")
    return value


def _object(value):
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise CultureError("Expected an object.")
    return value


def _fields(raw, kind):
    out = {}
    for name, rule, label in FIELDS[kind]:
        value = raw.get(name)
        if rule == "word":
            out[name] = _text(value, WORD, label)
        elif rule in ("size", "order"):
            out[name] = _optional(value, 0 if rule == "order" else 1, BIGGEST, label)
        elif rule == "place":
            out[name] = _optional(value, 0, BIGGEST, label) or 0
        else:
            out[name] = _text(value, WORD, label)
            if out[name] and out[name] not in CHOICES[rule]:
                raise CultureError(f"{label}: this choice does not exist.")
    if kind == "comic":
        out["unit"] = out["unit"] or "Volume"
    if kind == "book" and out["pages"] and out["page"] > out["pages"]:
        raise CultureError("The page reached is past the last page.")
    return out


def _parts(raw, kind):
    rows = _list(raw, "Seasons and volumes")
    if kind not in ("series", "comic"):
        return []
    if len(rows) > 300:
        raise CultureError("Keep 300 seasons or volumes or fewer.")
    parts = {}
    for row in rows:
        row = _object(row)
        number = _whole(row.get("number"), 1, BIGGEST, "The number of a season or volume")
        if number in parts:
            raise CultureError("Two seasons or volumes have the same number.")
        parts[number] = {"number": number, "title": _text(row.get("title"), WORD, "A season or volume title"),
                         "episodes": _optional(row.get("episodes"), 0, BIGGEST, "Episodes"),
                         "rating": _rating(row.get("rating")), "owned": row.get("owned") is True}
    return [parts[number] for number in sorted(parts)]


def clean(raw, kind):
    """A checked work, without id, rev and updated. Unknown keys are dropped."""
    if kind not in KINDS:
        raise CultureError(UNKNOWN_KIND)
    raw = _object(raw)
    title = _text(raw.get("title"), WORD, "Title")
    if not title:
        raise CultureError("Enter a title of 1 to 300 characters.")
    status = raw.get("status") or "todo"
    if status not in STATUSES:
        raise CultureError("Choose a status.")
    genres = list(dict.fromkeys(filter(None, (_text(g, 60, "A genre") for g in _list(raw.get("genres"), "Genres")))))
    if len(genres) > 12:
        raise CultureError("Keep 12 genres or fewer.")
    owned = _list(raw.get("owned"), "Owned formats")
    if any(f not in FORMATS[kind] for f in owned):
        raise CultureError("This format does not exist for this type.")
    cover = _text(raw.get("cover"), 40, "The picture name")
    if cover and not re.fullmatch(r"[0-9a-f]{20}\.(jpg|png|webp)", cover):
        raise CultureError("The picture name is not valid.")
    link = _text(raw.get("link"), 500, "The link")
    if link and not re.fullmatch(r"https://\S+", link):
        raise CultureError("The link must be an https address.")
    favorite = raw.get("favorite", False)
    if type(favorite) is not bool:
        raise CultureError("Favorite must be true or false.")
    return {
        "kind": kind, "title": title, "year": _optional(raw.get("year"), 1000, 2100, "Year"),
        "genres": genres, "summary": _text(raw.get("summary"), TEXT, "Summary"), "cover": cover,
        "status": status, "rating": _rating(raw.get("rating")),
        "review": _text(raw.get("review"), TEXT, "Review"),
        "recommended_by": _text(raw.get("recommended_by"), 120, "Recommended by"),
        "added": _date(raw.get("added"), "Added"), "started": _date(raw.get("started"), "Started"),
        "finished": _date(raw.get("finished"), "Finished"),
        "times": _optional(raw.get("times"), 0, BIGGEST, "Times") or 0,
        "owned": list(dict.fromkeys(owned)), "source": _text(raw.get("source"), 100, "Source"),
        "source_id": _text(raw.get("source_id"), 100, "Source id"), "link": link,
        "fields": _fields(_object(raw.get("fields")), kind), "parts": _parts(raw.get("parts"), kind),
        "favorite": favorite,
    }


def _next_episode(work):
    fields = work["fields"]
    season, episode = fields["season"], fields["episode"]
    known = {p["number"]: p["episodes"] for p in work["parts"] if p["episodes"]}
    if not known:
        return season or 1, episode + 1
    season = season or min(known)
    later = [number for number in known if number > season]
    if season in known:
        if episode < known[season]:
            return season, episode + 1
        return (min(later), 1) if later else None
    # A season of unknown length: counted freely only while a later one is known.
    return (season, episode + 1) if later else None


def _volume_left(work):
    total = work["fields"]["total"]
    return total is None or work["fields"]["reached"] < total


def progress(work):
    fields, kind = work["fields"], work["kind"]
    if kind == "series" and (fields["episode"] or fields["season"] > 1):
        return f'S{fields["season"] or 1} E{fields["episode"]}'
    if kind == "comic" and fields["reached"]:
        return f'{"Issue" if fields["unit"] == "Issue" else "Vol."} {fields["reached"]}'
    if kind == "book" and fields["page"]:
        return f'p. {fields["page"]}' + (f' of {fields["pages"]}' if fields["pages"] else "")
    return ""


def step_label(work):
    if work["status"] in ("done", "dropped"):
        return ""
    if work["kind"] == "series" and _next_episode(work):
        return "+1 episode"
    if work["kind"] == "comic" and _volume_left(work):
        return f'+1 {work["fields"]["unit"].lower()}'
    return ""


def schema(db):
    db.execute("""CREATE TABLE IF NOT EXISTS culture_works (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, rev INTEGER NOT NULL,
        updated REAL NOT NULL, queue INTEGER, body TEXT NOT NULL)""")


def _view(row):
    work = json.loads(row["body"])
    # A card stored before favorites has no such field.
    return {"id": row["id"], "rev": row["rev"], "favorite": False, **work, "updated": row["updated"],
            "progress": progress(work), "step": step_label(work)}


def collection(state):
    """The works and the queue. The credential store is not touched: Vi reads this with every message."""
    with state.db_session() as db:
        schema(db)
        works = [_view(row) for row in db.execute("SELECT * FROM culture_works ORDER BY title COLLATE NOCASE, rowid")]
        queue = [row["id"] for row in _queued(db)]
    return {"works": works, "queue": queue, "today": date.today().isoformat()}


def read(state):
    """What the page gets: the collection, its choices and which of the two keys exist."""
    return {**collection(state), "choices": CHOICES,
            "keys": {name: bool(key) for name, key in _keys(state).items()}}     # never the keys themselves


def covers(state):
    """The names of the pictures in use."""
    with state.db_session() as db:
        schema(db)
        return {json.loads(row["body"])["cover"] for row in db.execute("SELECT body FROM culture_works")}


EXPORT_HEADER = ("Type", "Title", "Year", "Status", "Rating", "Genres", "By", "Progress", "Owned", "Started",
                 "Finished", "Times", "Recommended by", "Review", "Link", "Favorite")
EXPORT_TYPES = {"film": "Film", "series": "Series", "book": "Book", "comic": "Comic", "music": "Music"}
EXPORT_BY = {"film": "director", "series": "creator", "book": "author", "comic": "writer", "music": "artist"}


def _export_cell(value):
    """A text cell that a spreadsheet would read as a formula is written as text."""
    if isinstance(value, str) and (value.lstrip().startswith(("=", "+", "-", "@")) or value.startswith(("\t", "\r", "\n"))):
        return "'" + value
    return value


def _export_row(work):
    fields = work["fields"]
    return [EXPORT_TYPES[work["kind"]], work["title"], work["year"] or "", CHOICES["statuses"][work["status"]],
            "" if work["rating"] is None else work["rating"], "; ".join(work["genres"]),
            fields.get(EXPORT_BY[work["kind"]], ""), work["progress"], "; ".join(work["owned"]), work["started"],
            work["finished"], work["times"], work["recommended_by"], work["review"], work["link"],
            "Yes" if work["favorite"] else ""]


def export_csv(state):
    """The whole collection, sorted by type then title, as UTF-8 CSV with a byte order mark for spreadsheets."""
    with state.db_session() as db:
        schema(db)
        works = [_view(row) for row in db.execute("SELECT * FROM culture_works")]
    works.sort(key=lambda work: (KINDS.index(work["kind"]), work["title"].casefold(), work["id"]))
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(EXPORT_HEADER)
    for work in works:
        writer.writerow([_export_cell(value) for value in _export_row(work)])
    return output.getvalue().encode("utf-8-sig")


def _load(db, key):
    row = db.execute("SELECT * FROM culture_works WHERE id=?", (key,)).fetchone() if isinstance(key, str) else None
    if not row:
        raise CultureError("This work no longer exists.", 404)
    return row, json.loads(row["body"])


def _write(db, key, work):
    """Saves a changed work. The card gets a new rev, so an older form cannot overwrite it."""
    db.execute("UPDATE culture_works SET title=?, rev=rev+1, updated=?, body=? WHERE id=?",
               (work["title"], time.time(), json.dumps(work), key))


def _begin(work):
    """A work to discover becomes in progress."""
    if work["status"] == "todo":
        work["status"] = "doing"
        work["started"] = work["started"] or date.today().isoformat()


def _add(db, data):
    raw = _object(data.get("work"))
    work = clean(raw, raw.get("kind"))
    work["added"] = date.today().isoformat()
    if work["status"] == "done":
        work["times"] = max(work["times"], 1)
    key = uuid.uuid4().hex
    db.execute("INSERT INTO culture_works(id,kind,title,rev,updated,body) VALUES(?,?,?,1,?,?)",
               (key, work["kind"], work["title"], time.time(), json.dumps(work)))
    return key


def _step(db, data):
    row, work = _load(db, data.get("id"))
    if work["status"] in ("done", "dropped"):
        raise CultureError("This work is finished or dropped.", 409)
    if work["kind"] == "series":
        found = _next_episode(work)
        if not found:
            raise CultureError("The last known episode is already reached.", 409)
        work["fields"]["season"], work["fields"]["episode"] = found
    elif work["kind"] == "comic":
        if not _volume_left(work):
            raise CultureError(f'The last known {work["fields"]["unit"].lower()} is already reached.', 409)
        work["fields"]["reached"] += 1
    else:
        raise CultureError("There is nothing to add one to.", 409)
    _begin(work)
    _write(db, row["id"], work)
    return row["id"]


def _card(db, data):
    """The stored work, only if the card sent back is the latest one."""
    row, work = _load(db, data.get("id"))
    if type(data.get("rev")) is not int or data["rev"] != row["rev"]:
        raise CultureError(STALE, 409)
    return row, work


def _save(db, data):
    row, old = _card(db, data)
    raw = _object(data.get("work"))
    if raw.get("kind", old["kind"]) != old["kind"]:
        raise CultureError("The type of a work cannot change.")
    work = clean(raw, old["kind"])
    work["added"] = old["added"]
    # The form keeps its own dates. Only the count moves, unless Flo typed another one.
    if work["status"] == "done" and old["status"] != "done" and work["times"] == old["times"]:
        work["times"] += 1
    _write(db, row["id"], work)
    return row["id"]


def _delete(db, data):
    row, _ = _card(db, data)
    db.execute("DELETE FROM culture_works WHERE id=?", (row["id"],))
    return row["id"]


def _status(db, data):
    row, work = _load(db, data.get("id"))
    status = data.get("status")
    if status not in STATUSES:
        raise CultureError("Choose a status.")
    if status == work["status"]:
        return row["id"]
    if status == "doing":
        work["started"] = work["started"] or date.today().isoformat()
    elif status == "done":
        work["finished"] = date.today().isoformat()
        work["times"] += 1
    work["status"] = status
    _write(db, row["id"], work)
    return row["id"]


def _page(db, data):
    row, work = _load(db, data.get("id"))
    if work["kind"] != "book":
        raise CultureError("Only a book has a page to update.")
    page = _whole(data.get("page"), 0, BIGGEST, "Page")
    work["fields"]["page"] = page
    _fields(work["fields"], "book")     # refuses a page past the last one
    if page:
        _begin(work)
    _write(db, row["id"], work)
    return row["id"]


def _queued(db):
    """The works up next, first to come first."""
    return db.execute("SELECT id, body FROM culture_works WHERE queue IS NOT NULL ORDER BY queue").fetchall()


def _order(db, ids):
    db.execute("UPDATE culture_works SET queue=NULL")
    db.executemany("UPDATE culture_works SET queue=? WHERE id=?", list(enumerate(ids)))


def _next(db, data):
    row, work = _load(db, data.get("id"))
    ids = [other["id"] for other in _queued(db)]
    if data.get("remove") is True:
        ids = [key for key in ids if key != row["id"]]
    else:
        if work["status"] != "todo":
            raise CultureError("Only a work to discover can be up next.", 409)
        at = _optional(data.get("at"), 0, BIGGEST, "A place")
        if at is not None:
            ids = [key for key in ids if key != row["id"]]
            ids.insert(at, row["id"])
        elif row["id"] not in ids:
            ids.append(row["id"])
    _order(db, ids)
    return row["id"]


def _refresh(db, data):
    """Takes seasons, episode counts, total and airing from what the site just answered, and nothing else."""
    row, work = _load(db, data.get("id"))
    found, fields = data["found"], work["fields"]
    if (work["source"], work["source_id"]) != (found["source"], found["source_id"]):
        raise CultureError(STALE, 409)
    before = json.dumps(work)
    fields["airing"] = found["fields"]["airing"] or fields["airing"]
    if work["kind"] == "comic" and found["fields"]["total"] and found["fields"]["unit"] == fields["unit"]:
        fields["total"] = max(fields["total"] or 0, found["fields"]["total"])
    parts = {part["number"]: part for part in work["parts"]}
    for part in found["parts"]:
        mine = parts.setdefault(part["number"], part)
        mine["episodes"] = part["episodes"] or mine["episodes"]
    work["parts"] = [parts[number] for number in sorted(parts)][:300]
    if json.dumps(work) != before:
        _write(db, row["id"], work)
    return row["id"]


OPERATIONS = {"add": _add, "save": _save, "delete": _delete, "status": _status, "step": _step, "page": _page,
              "next": _next, "refresh": _refresh}


def _keys(state):
    return {name: state.credentials.get(name) for name in KEYS}


def _kind(data):
    if data.get("kind") not in KINDS:
        raise CultureError(UNKNOWN_KIND)
    return data["kind"]


def _search(state, data):
    kind, query = _kind(data), _text(data.get("query"), WORD, "Title")
    if not query:
        raise CultureError("Enter a title to search.")
    year = _optional(data.get("year"), 1000, 2100, "Year")
    return {"items": culture_sources.search(kind, query, year, _keys(state))}


def _details(state, data):
    """A filled card, not saved. Its picture is already kept, so that the page can show it."""
    kind = _kind(data)
    raw, address = culture_sources.details(kind, data.get("source"), data.get("source_id"), _keys(state))
    work, warning = clean(raw, kind), raw.get("warning", "")
    if address:
        try:
            work["cover"] = culture_pictures.download(state, address)
        except culture_sources.SourceError:
            warning = f"{warning} The picture could not be downloaded.".strip()
    return {"work": work, "warning": warning}


def _picture(state, data):
    if "url" in data:
        return {"cover": culture_pictures.download(state, data["url"])}
    try:
        raw = base64.b64decode(data.get("data") or "", validate=True)
    except (TypeError, ValueError):
        raw = b""       # refused as not being a picture
    return {"cover": culture_pictures.store(state, raw)}


def _found(state, data):
    """The card as its site has it now, for _refresh."""
    with state.db_session() as db:
        schema(db)
        _, work = _load(db, data.get("id"))
    kind, source = work["kind"], work["source"]
    if source not in culture_sources.FOR[kind] or not work["source_id"]:
        raise CultureError("This card was written by hand, so there is no site to update it from.")
    if kind not in ("series", "comic"):
        raise CultureError("Only a series or a comic can be updated from its site.")
    raw, _ = culture_sources.details(kind, source, work["source_id"], _keys(state))
    return clean(raw, kind)


# Answered without changing a work. They may reach a slow site, so they run outside any transaction.
LOOKUPS = {"search": _search, "details": _details, "picture": _picture}


def change(state, data):
    data = _object(data)
    operation = data.get("op")
    if not isinstance(operation, str) or operation not in {**OPERATIONS, **LOOKUPS}:
        raise CultureError("Unknown action.")
    try:
        if operation in LOOKUPS:
            return LOOKUPS[operation](state, data)
        if operation == "refresh":      # the site first, then the change on the card as it is by then
            data = {**data, "found": _found(state, data)}
    except culture_sources.SourceError as error:
        raise CultureError(str(error), error.status) from None
    with state.db_session() as db:
        schema(db)
        db.execute("BEGIN IMMEDIATE")
        key = OPERATIONS[operation](db, data)
        # Whatever changed a status or deleted a work: only works to discover stay, with no hole.
        _order(db, [row["id"] for row in _queued(db) if json.loads(row["body"])["status"] == "todo"])
    return {**read(state), "id": key}
