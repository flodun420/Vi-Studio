"""Culture Corn: made-up works in temporary folders only."""
import csv
import io
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from backend import culture
from backend.app import StudioState
from backend.credentials import CredentialStore
from tests.test_routes20 import Keys, RouteCase

FILM_FIELDS = {"director": "", "cast": "", "runtime": None, "saga": "", "seen": ""}


class Clean(unittest.TestCase):
    def test_a_title_is_enough(self):
        work = culture.clean({"title": " Dune "}, "film")
        self.assertEqual((work["kind"], work["title"], work["status"], work["rating"], work["year"]),
                         ("film", "Dune", "todo", None, None))
        self.assertEqual((work["owned"], work["parts"], work["fields"]), ([], [], FILM_FIELDS))
        for key in ("id", "rev", "updated"):
            self.assertNotIn(key, work)

    def test_refusals(self):
        film = {"title": "Made up"}
        cases = [
            ("empty title", {"title": "  "}, "film"),
            ("long title", {"title": "x" * 301}, "film"),
            ("unknown kind", film, "game"),
            ("status seen", {**film, "status": "seen"}, "film"),
            ("rating too high", {**film, "rating": 10.5}, "film"),
            ("rating not a half", {**film, "rating": 8.3}, "film"),
            ("rating true", {**film, "rating": True}, "film"),
            ("rating NaN", {**film, "rating": float("nan")}, "film"),
            ("year", {**film, "year": 999}, "film"),
            ("format of another kind", {**film, "owned": ["EPUB"]}, "film"),
            ("long text", {**film, "review": "x" * 4001}, "film"),
            ("genres", {**film, "genres": [f"Genre {n}" for n in range(13)]}, "film"),
            ("negative page", {**film, "fields": {"page": -1}}, "book"),
            ("page past the end", {**film, "fields": {"page": 101, "pages": 100}}, "book"),
            ("parts", {**film, "parts": [{"number": n} for n in range(1, 302)]}, "series"),
            ("same number", {**film, "parts": [{"number": 1}, {"number": 1}]}, "series"),
            ("source id", {**film, "source_id": "x" * 101}, "film"),
            ("link", {**film, "link": "http://example.invalid/a"}, "film"),
            ("broken character", {"title": "Bad \ud800"}, "film"),
            ("not an object", ["Made up"], "film"),
        ]
        for name, raw, kind in cases:
            with self.subTest(name):
                with self.assertRaises(culture.CultureError) as caught:
                    culture.clean(raw, kind)
                self.assertEqual(caught.exception.status, 400)
                self.assertTrue(str(caught.exception))

    def test_dates_may_be_a_year_or_nothing(self):
        for value in ("", "2012", "2012-05-03"):
            with self.subTest(value):
                work = culture.clean({"title": "Made up", "started": value, "finished": value}, "film")
                self.assertEqual((work["started"], work["finished"]), (value, value))
        for key in ("started", "finished"):
            for value in ("2012-13-01", "May", "20120503", "2012-W18", "0999"):
                with self.subTest(key=key, value=value):
                    self.assertRaises(culture.CultureError, culture.clean, {"title": "Made up", key: value}, "film")

    def test_unknown_fields_are_dropped(self):
        work = culture.clean({"title": "Made up", "isbn": "1", "fields": {"pages": 20, "director": "A. Person"},
                              "parts": [{"number": 1}]}, "film")
        self.assertNotIn("isbn", work)
        self.assertEqual(work["fields"], {**FILM_FIELDS, "director": "A. Person"})
        self.assertEqual(work["parts"], [])

    def test_duplicates_are_kept_once(self):
        work = culture.clean({"title": "Made up", "genres": ["Drama", " Comedy ", "Drama", ""],
                              "owned": ["DVD", "Blu-ray", "DVD"]}, "film")
        self.assertEqual((work["genres"], work["owned"]), (["Drama", "Comedy"], ["DVD", "Blu-ray"]))

    def test_cover_name_is_strict(self):
        for name in ("", "0123456789abcdef0123.jpg", "0123456789abcdef0123.webp"):
            with self.subTest(name):
                self.assertEqual(culture.clean({"title": "Made up", "cover": name}, "film")["cover"], name)
        for name in ("../a.jpg", "https://example.invalid/a.jpg", "0123456789abcdef0123.gif"):
            with self.subTest(name):
                self.assertRaises(culture.CultureError, culture.clean, {"title": "Made up", "cover": name}, "film")


def seasons(*counts):
    return [{"number": number, "episodes": episodes} for number, episodes in counts]


class Case(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = temp.name
        self.state = StudioState(temp.name)
        self.today = date.today().isoformat()

    def change(self, **data):
        return culture.change(self.state, data)

    def work(self, key):
        return next(w for w in culture.read(self.state)["works"] if w["id"] == key)

    def add(self, kind, **fields):
        key = self.change(op="add", work={"kind": kind, "title": "Made up", **fields})["id"]
        return self.work(key)

    def refused(self, code, message, /, **data):
        before = culture.read(self.state)
        with self.assertRaises(culture.CultureError) as caught:
            self.change(**data)
        self.assertEqual((caught.exception.status, str(caught.exception)), (code, message))
        self.assertEqual(culture.read(self.state), before)

    def step(self, work):
        self.change(op="step", id=work["id"])
        return self.work(work["id"])


class Progress(Case):
    def test_progress_words(self):
        cases = [
            ("series", {"season": 2, "episode": 4}, "S2 E4"),
            ("comic", {"reached": 7}, "Vol. 7"),
            ("comic", {"reached": 12, "unit": "Issue"}, "Issue 12"),
            ("book", {"page": 120, "pages": 736}, "p. 120 of 736"),
            ("book", {"page": 120}, "p. 120"),
            ("film", {}, ""),
            ("series", {}, ""),
            ("comic", {}, ""),
            ("book", {"pages": 736}, ""),
        ]
        for kind, fields, words in cases:
            with self.subTest(kind=kind, fields=fields):
                self.assertEqual(culture.progress(culture.clean({"title": "Made up", "fields": fields}, kind)), words)

    def test_next_episode_crosses_a_season(self):
        work = self.add("series", status="doing", parts=seasons((1, 9), (2, 10)),
                        fields={"season": 1, "episode": 9})
        self.assertEqual(work["step"], "+1 episode")
        work = self.step(work)
        self.assertEqual((work["progress"], work["rev"]), ("S2 E1", 2))

    def test_an_unaired_season_is_not_entered(self):
        work = self.add("series", status="doing", parts=seasons((2, 10), (3, None)),
                        fields={"season": 2, "episode": 10})
        self.assertEqual(work["step"], "")
        self.refused(409, "The last known episode is already reached.", op="step", id=work["id"])

    def test_an_empty_season_is_skipped(self):
        work = self.add("series", status="doing", parts=seasons((1, 2), (2, 0), (3, 4)),
                        fields={"season": 1, "episode": 2})
        self.assertEqual(self.step(work)["progress"], "S3 E1")

    def test_without_seasons_episodes_are_counted_freely(self):
        for parts in ([], seasons((1, None))):
            with self.subTest(parts=parts):
                work = self.add("series", status="doing", parts=parts, fields={"season": 1, "episode": 40})
                self.assertEqual(self.step(work)["progress"], "S1 E41")

    def test_volumes_stop_at_the_total(self):
        full = self.add("comic", status="doing", fields={"reached": 7, "total": 7})
        self.assertEqual(full["step"], "")
        self.refused(409, "The last known volume is already reached.", op="step", id=full["id"])
        open_ended = self.add("comic", status="doing", fields={"reached": 7, "unit": "Issue"})
        self.assertEqual(open_ended["step"], "+1 issue")
        self.assertEqual(self.step(open_ended)["progress"], "Issue 8")

    def test_first_step(self):
        series = self.add("series", parts=seasons((1, 9)))
        series = self.step(series)
        self.assertEqual((series["progress"], series["status"], series["started"]), ("S1 E1", "doing", self.today))
        comic = self.step(self.add("comic", started="2012"))
        self.assertEqual((comic["progress"], comic["status"], comic["started"]), ("Vol. 1", "doing", "2012"))

    def test_no_step(self):
        for kind in ("film", "book"):
            with self.subTest(kind):
                work = self.add(kind, status="doing")
                self.assertEqual(work["step"], "")
                self.refused(409, "There is nothing to add one to.", op="step", id=work["id"])
        for status in ("done", "dropped"):
            with self.subTest(status):
                work = self.add("series", status=status)
                self.assertEqual(work["step"], "")
                self.refused(409, "This work is finished or dropped.", op="step", id=work["id"])


STALE = "This card changed since it was opened. Reload it and try again."


class Library(Case):
    def save(self, work, rev=None, **changes):
        self.change(op="save", id=work["id"], rev=work["rev"] if rev is None else rev, work={**work, **changes})
        return self.work(work["id"])

    def status(self, work, status):
        self.change(op="status", id=work["id"], status=status)
        return self.work(work["id"])

    def test_add_then_read(self):
        work = self.add("book", title="Made-up Novel", year=1999, rating=8.5, fields={"author": "A. Writer"})
        self.assertRegex(work["id"], "^[0-9a-f]{32}$")
        self.assertEqual((work["rev"], work["added"], work["title"], work["rating"], work["fields"]["author"]),
                         (1, self.today, "Made-up Novel", 8.5, "A. Writer"))
        other = culture.read(StudioState(self.folder))
        self.assertEqual(other["works"], [work])
        self.assertEqual((other["queue"], other["today"], other["choices"]), ([], self.today, culture.CHOICES))

    def test_an_old_viewing_keeps_its_date(self):
        work = self.add("film", status="done", finished="")
        self.assertEqual((work["finished"], work["started"], work["times"]), ("", "", 1))
        work = self.save(work, finished="2012")
        self.assertEqual((work["finished"], work["times"]), ("2012", 1))
        work = self.add("film", status="done", finished="2012")
        self.assertEqual((work["finished"], work["times"]), ("2012", 1))

    def test_status_button_stamps_today(self):
        work = self.status(self.add("film"), "done")
        self.assertEqual((work["finished"], work["times"], work["started"]), (self.today, 1, ""))
        work = self.status(work, "doing")
        self.assertEqual((work["finished"], work["times"], work["started"]), (self.today, 1, self.today))
        work = self.status(work, "done")
        self.assertEqual((work["finished"], work["times"]), (self.today, 2))
        again = self.status(work, "done")
        self.assertEqual((again["times"], again["rev"]), (2, work["rev"]))
        old = self.status(self.add("film", started="2012", finished="2012", times=3), "doing")
        self.assertEqual((old["started"], old["finished"]), ("2012", "2012"))
        self.assertEqual(self.status(old, "done")["finished"], self.today)
        self.refused(400, "Choose a status.", op="status", id=old["id"], status="seen")

    def test_saving_the_form_counts_a_new_time(self):
        work = self.add("series", status="doing", times=1)
        self.assertEqual(self.save(work, status="done")["times"], 2)
        work = self.add("series", status="doing", times=1)
        work = self.save(work, status="done", times=5, finished="")
        self.assertEqual((work["times"], work["finished"]), (5, ""))

    def test_save_keeps_the_day_it_was_added(self):
        work = self.save(self.add("film"), added="1999", title="Renamed")
        self.assertEqual((work["added"], work["title"], work["rev"]), (self.today, "Renamed", 2))

    def test_a_stale_card_is_refused(self):
        old = self.add("series")
        self.step(old)
        self.refused(409, STALE, op="save", id=old["id"], rev=old["rev"], work={**old, "review": "Typed"})
        self.assertEqual(self.work(old["id"])["progress"], "S1 E1")
        self.refused(409, STALE, op="delete", id=old["id"], rev=old["rev"])
        self.change(op="delete", id=old["id"], rev=2)
        self.assertEqual(culture.read(self.state)["works"], [])

    def test_page(self):
        work = self.add("book", fields={"pages": 736})
        self.change(op="page", id=work["id"], page=120)
        work = self.work(work["id"])
        self.assertEqual((work["progress"], work["status"], work["started"]), ("p. 120 of 736", "doing", self.today))
        self.refused(400, "The page reached is past the last page.", op="page", id=work["id"], page=737)
        self.refused(400, "Page must be a whole number from 0 to 100,000.", op="page", id=work["id"], page=-1)
        untouched = self.add("book")
        self.change(op="page", id=untouched["id"], page=0)
        self.assertEqual(self.work(untouched["id"])["status"], "todo")
        film = self.add("film")
        self.refused(400, "Only a book has a page to update.", op="page", id=film["id"], page=1)

    def test_kind_cannot_change(self):
        work = self.add("film")
        self.refused(400, "The type of a work cannot change.",
                     op="save", id=work["id"], rev=1, work={**work, "kind": "book"})

    def test_unknown_work(self):
        for data in ({"op": "save", "rev": 1, "work": {}}, {"op": "delete", "rev": 1},
                     {"op": "status", "status": "done"}, {"op": "step"}, {"op": "page", "page": 1}):
            with self.subTest(data["op"]):
                self.refused(404, "This work no longer exists.", id="0" * 32, **data)
        self.refused(404, "This work no longer exists.", op="step", id=["0"])

    def test_unknown_action(self):
        for operation in ("drop", None, ["add"]):
            with self.subTest(operation):
                self.refused(400, "Unknown action.", op=operation)


class Queue(Case):
    def setUp(self):
        super().setUp()
        self.a, self.b, self.c = (self.add("film", title=title) for title in ("Alpha", "Beta", "Gamma"))

    def next(self, work, **data):
        return self.change(op="next", id=work["id"], **data)

    def places(self):
        with self.state.db_session() as db:
            rows = db.execute("SELECT id, queue FROM culture_works WHERE queue IS NOT NULL ORDER BY queue").fetchall()
        self.assertEqual([row["queue"] for row in rows], list(range(len(rows))))
        queue = [row["id"] for row in rows]
        self.assertEqual(culture.read(self.state)["queue"], queue)
        return queue

    def test_add_move_and_remove(self):
        ids = [work["id"] for work in (self.a, self.b, self.c)]
        for work in (self.a, self.b, self.c):
            self.assertEqual(self.next(work)["id"], work["id"])
        self.assertEqual(self.places(), ids)
        self.next(self.a)
        self.assertEqual(self.places(), ids)
        self.next(self.c, at=0)
        self.assertEqual(self.places(), [ids[2], ids[0], ids[1]])
        self.next(self.c, at=99)
        self.assertEqual(self.places(), ids)
        self.next(self.b, remove=True)
        self.next(self.b, remove=True)
        self.assertEqual(self.places(), [ids[0], ids[2]])
        self.assertEqual(self.work(ids[0])["rev"], 1)       # an open card stays valid
        self.refused(400, "A place must be a whole number from 0 to 100,000.", op="next", id=ids[1], at="1")

    def test_only_a_work_to_discover(self):
        work = self.add("film", status="doing")
        self.refused(409, "Only a work to discover can be up next.", op="next", id=work["id"])
        self.refused(404, "This work no longer exists.", op="next", id="0" * 32)

    def test_leaving_the_queue(self):
        series = self.add("series")
        ways = (("status", lambda w: self.change(op="status", id=w["id"], status="dropped")),
                ("step", lambda w: self.change(op="step", id=w["id"])),
                ("save", lambda w: self.change(op="save", id=w["id"], rev=w["rev"], work={**w, "status": "done"})),
                ("delete", lambda w: self.change(op="delete", id=w["id"], rev=w["rev"])),
                ("page", lambda w: self.change(op="page", id=w["id"], page=1)))
        for name, leave in ways:
            with self.subTest(name):
                work = series if name == "step" else self.add("book")
                self.next(work, at=0)
                self.next(self.a)
                leave(work)
                self.assertEqual(self.places(), [self.a["id"]])

    def test_saving_a_work_still_to_discover_keeps_its_place(self):
        self.next(self.a)
        self.next(self.b)
        self.change(op="save", id=self.a["id"], rev=1, work={**self.a, "title": "Renamed"})
        self.assertEqual(self.places(), [self.a["id"], self.b["id"]])


class Routes(RouteCase):
    def test_read_and_change_over_http(self):
        self.serve(Keys())
        status, data = self.call("/api/culture")
        self.assertEqual((status, data["works"], data["queue"], data["today"]), (200, [], [], date.today().isoformat()))
        self.assertEqual(data["choices"]["formats"]["book"], list(culture.FORMATS["book"]))
        status, data = self.call("/api/culture", {"op": "add", "work": {"kind": "film", "title": "Made up"}})
        self.assertEqual((status, data["works"][0]["id"], data["works"][0]["title"]), (200, data["id"], "Made up"))
        for body, code, message in (
                ({"op": "drop"}, 400, "Unknown action."),
                (["add"], 400, "Expected an object."),
                ({"op": "step", "id": data["id"]}, 409, "There is nothing to add one to."),
                ({"op": "step", "id": "0" * 32}, 404, "This work no longer exists.")):
            with self.subTest(message):
                status, reply = self.call("/api/culture", body)
                self.assertEqual((status, reply["error"]), (code, {"code": "culture", "message": message}))
        self.assertEqual(self.call("/api/culture", cookie=False)[0], 401)
        self.assertEqual(self.call("/api/culture", {"op": "drop"}, cookie=False)[0], 401)

    def test_a_work_of_each_kind_from_start_to_finish(self):
        self.serve(Keys())

        def send(**body):
            status, data = self.call("/api/culture", body)
            self.assertEqual(status, 200, data)
            return data, next((w for w in data["works"] if w["id"] == data["id"]), None)

        for kind, move in (("film", None), ("series", {"op": "step"}), ("book", {"op": "page", "page": 10}),
                           ("comic", {"op": "step"})):
            with self.subTest(kind):
                _, work = send(op="add", work={"kind": kind, "title": "Made-up " + kind})
                data, _ = send(op="next", id=work["id"])
                self.assertEqual(data["queue"], [work["id"]])
                if move:
                    data, work = send(id=work["id"], **move)
                    self.assertEqual((work["status"], data["queue"]), ("doing", []))
                    self.assertTrue(work["progress"])
                data, work = send(op="status", id=work["id"], status="done")
                self.assertEqual((work["status"], work["times"], data["queue"]), ("done", 1, []))
                data, gone = send(op="delete", id=work["id"], rev=work["rev"])
                self.assertEqual((gone, data["works"]), (None, []))

    def test_a_locked_vault_closes_the_library(self):
        self.serve()
        password = "route-test-master-password"
        self.assertEqual(self.call("/api/vault/create", {"password": password})[0], 200)
        self.assertEqual(self.call("/api/vault/lock", {})[0], 200)
        self.assertEqual(self.call("/api/culture")[0], 428)
        self.assertEqual(self.call("/api/culture", {"op": "add", "work": {"kind": "film", "title": "Made up"}})[0], 428)
        self.assertEqual(self.call("/api/vault/unlock", {"password": password})[0], 200)
        self.assertEqual(self.call("/api/culture")[1]["works"], [])


HEADER = ["Type", "Title", "Year", "Status", "Rating", "Genres", "By", "Progress", "Owned", "Started",
          "Finished", "Times", "Recommended by", "Review", "Link"]


class Export(Case):
    def rows(self):
        raw = culture.export_csv(self.state)
        self.assertTrue(raw.startswith(b"\xef\xbb\xbf"))
        return list(csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline="")))

    def test_export_csv(self):
        self.add("book", title="Made up book", owned=["EPUB"], fields={"author": "Made up author"})
        self.add("film", title="=1+1", year=2001, rating=8.5, genres=["Drama", "Comedy"], owned=["DVD", "Blu-ray 4K"],
                 recommended_by="Made up friend", review="=Keep", link="https://example.com/made-up-film",
                 fields={"director": "Made up director"})
        rows = self.rows()
        self.assertEqual(rows[0], HEADER)
        self.assertEqual(rows[1], ["Film", "'=1+1", "2001", "To discover", "8.5", "Drama; Comedy", "Made up director",
                                   "", "DVD; Blu-ray 4K", "", "", "0", "Made up friend", "'=Keep",
                                   "https://example.com/made-up-film"])
        self.assertEqual(rows[2], ["Book", "Made up book", "", "To discover", "", "", "Made up author", "", "EPUB",
                                   "", "", "0", "", "", ""])
        self.assertEqual(len(rows), 3)

    def test_rows_are_sorted_by_type_then_title(self):
        self.add("comic", title="Zeta comic")
        self.add("series", title="Mid series")
        self.add("film", title="beta")
        self.add("film", title="Alpha")
        self.assertEqual([(row[0], row[1]) for row in self.rows()[1:]],
                         [("Film", "Alpha"), ("Film", "beta"), ("Series", "Mid series"), ("Comic", "Zeta comic")])

    def test_every_text_cell_is_protected_against_formulas(self):
        self.add("film", title="+cmd", review="@SUM(1)", recommended_by="-two")
        row = self.rows()[1]
        self.assertEqual([row[1], row[12], row[13]], ["'+cmd", "'-two", "'@SUM(1)"])


class ExportRoute(RouteCase):
    def download(self, path, cookie=True):
        headers = {} if not cookie else {"Cookie": self.cookie}
        try:
            with urlopen(Request(self.url + path, headers=headers), timeout=5) as reply:
                return reply.status, reply.headers, reply.read()
        except HTTPError as error:
            with error:
                return error.code, error.headers, error.read()

    def test_export_is_a_download_for_a_session_only(self):
        self.serve(Keys())
        self.call("/api/culture", {"op": "add", "work": {"kind": "film", "title": "Made up"}})
        status, headers, raw = self.download("/api/culture/export.csv")
        self.assertEqual(status, 200)
        self.assertEqual(headers["Content-Type"], "text/csv; charset=utf-8")
        self.assertEqual(headers["Content-Disposition"], "attachment; filename=Culture-Corn.csv")
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertTrue(raw.startswith(b"\xef\xbb\xbf"))
        self.assertIn("Made up", raw.decode("utf-8-sig"))
        self.assertEqual(self.download("/api/culture/export.csv", cookie=False)[0], 401)


class KeyRoutes(RouteCase):
    """The two optional keys, in a temporary vault and with made-up values only."""
    PASSWORD = "dummy master password"
    OMDB = "dummy0Key1"
    COMICVINE = "dummyComicVineKey0123456789abcdef"

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "credentials.vault"
        self.store = CredentialStore(vault_path=self.path)
        self.store.create_vault(self.PASSWORD)
        self.store.put("igdb", "dummyclient1:dummysecret1")
        self.serve(self.store)

    def delete(self, path):
        headers = {"Cookie": self.cookie, "Origin": self.url}
        with urlopen(Request(self.url + path, headers=headers, method="DELETE"), timeout=5) as reply:
            return json.loads(reply.read())

    def keys(self):
        status, data = self.call("/api/culture")
        self.assertEqual(status, 200)
        for secret in (self.OMDB, self.COMICVINE):
            self.assertNotIn(secret, json.dumps(data))
        return data["keys"]

    def test_keys_are_saved_survive_a_lock_and_are_removed(self):
        self.assertEqual(self.keys(), {"omdb": False, "comicvine": False})
        self.assertEqual(self.call("/api/credentials/omdb", {"secret": f" {self.OMDB} "}), (200, {"saved": True}))
        self.assertEqual(self.keys(), {"omdb": True, "comicvine": False})
        self.assertEqual(self.call("/api/credentials/comicvine", {"secret": self.COMICVINE}), (200, {"saved": True}))
        self.store.lock_vault()
        self.assertEqual(self.call("/api/culture")[0], 428)
        self.store.unlock_vault(self.PASSWORD)
        self.assertEqual(self.keys(), {"omdb": True, "comicvine": True})
        reopened = CredentialStore(vault_path=self.path)
        reopened.unlock_vault(self.PASSWORD)
        self.assertEqual([reopened.get(name) for name in ("omdb", "comicvine", "igdb")],
                         [self.OMDB, self.COMICVINE, "dummyclient1:dummysecret1"])
        self.assertEqual(self.delete("/api/credentials/omdb"), {"cleared": True})
        self.assertEqual(self.keys(), {"omdb": False, "comicvine": True})
        self.assertEqual(self.delete("/api/credentials/comicvine"), {"cleared": True})
        self.assertEqual(self.keys(), {"omdb": False, "comicvine": False})
        self.assertEqual(self.store.get("igdb"), "dummyclient1:dummysecret1")

    def test_wrong_keys_are_refused(self):
        long = "a" * 65
        for name, wrong in (("omdb", ("", "abc12", long, "dummy key 1", "dummy&s=1", None, 1234567)),
                            ("comicvine", ("", "a" * 19, long, "dummy-comic-vine-key-0123", None))):
            for secret in wrong:
                with self.subTest(name=name, secret=secret):
                    status, reply = self.call("/api/credentials/" + name, {"secret": secret})
                    self.assertEqual((status, reply["error"]["code"]), (400, "key_format"))
                    if secret:
                        self.assertNotIn(str(secret), json.dumps(reply))
            self.assertEqual(self.call("/api/credentials/" + name, ["secret"])[0], 400)
            self.assertEqual(self.call("/api/credentials/" + name, {"secret": self.OMDB}, cookie=False)[0], 401)
        self.assertEqual(self.keys(), {"omdb": False, "comicvine": False})

    def test_any_action_answers_with_the_keys_but_never_their_value(self):
        self.call("/api/credentials/omdb", {"secret": self.OMDB})
        status, data = self.call("/api/culture", {"op": "add", "work": {"kind": "film", "title": "Made up"}})
        self.assertEqual((status, data["keys"]), (200, {"omdb": True, "comicvine": False}))
        self.assertNotIn(self.OMDB, json.dumps(data))


if __name__ == "__main__":
    unittest.main()
