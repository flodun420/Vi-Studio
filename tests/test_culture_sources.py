"""Culture Corn lookups. Made-up answers and keys only: no test reaches an outside site."""
import base64
import contextlib
import hashlib
import io
import json
import os
import ssl
import subprocess
import sys
import tempfile
import time
import traceback
import unittest
import urllib.request
import urllib.response
from email.message import Message
from http.client import IncompleteRead, InvalidURL, RemoteDisconnected
from pathlib import Path
from unittest.mock import patch
from urllib.error import URLError
from urllib.parse import parse_qsl, urlsplit
from urllib.request import Request, urlopen

from backend import culture, culture_pictures, culture_sources
from backend.app import StudioState
from tests.test_routes20 import Keys, RouteCase

JPEG = b"\xff\xd8\xff" + b"made-up poster"
PNG = b"\x89PNG\r\n\x1a\n" + b"made-up poster"
WEBP = b"RIFF\0\0\0\0WEBP" + b"made-up poster"
OMDB = "dummy0Key1"
COMICVINE = "dummyComicVineKey0123456789abcdef"
FILM = "https://www.omdbapi.com/?apikey=" + OMDB + "&s=Dune"
SHOW = "https://api.tvmaze.com/search/shows?q=Dune"
POSTER = "https://static.tvmaze.com/uploads/a.jpg"


def name_of(data, suffix=".jpg"):
    return hashlib.sha256(data).hexdigest()[:20] + suffix


class Wire:
    """Stands for the network, under the real openers: their redirect rules are the ones tested."""

    def __init__(self, case, *answers):
        self.answers, self.asked = list(answers), []
        for target, name, value in ((urllib.request.HTTPSHandler, "https_open", lambda _, request: self.open(request)),
                                    (culture_sources.time, "sleep", lambda seconds: None)):
            patcher = patch.object(target, name, value)
            patcher.start()
            case.addCleanup(patcher.stop)

    def open(self, request):
        self.asked.append(request)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        code, body, headers = (*answer, {})[:3] if isinstance(answer, tuple) else (200, answer, {})
        message = Message()
        for key, value in headers.items():
            message[key] = value
        reply = urllib.response.addinfourl(io.BytesIO(body), message, request.full_url, code)
        reply.msg = "Made up"
        return reply

    def urls(self):
        return [request.full_url for request in self.asked]


def moved(address, code=302):
    return code, b"", {"Location": address}


class Modules(unittest.TestCase):
    def test_each_module_can_be_loaded_first(self):
        root = Path(__file__).resolve().parents[1]
        for folder, prefix in ((root, "backend."), (root / "backend", "")):     # as a package, and as app.py runs
            for name in ("culture", "culture_sources", "culture_pictures"):
                with self.subTest(prefix + name):
                    done = subprocess.run([sys.executable, "-c", f"import {prefix}{name}"], cwd=folder,
                                          capture_output=True, text=True)
                    self.assertEqual((done.returncode, done.stderr), (0, ""))


class Network(unittest.TestCase):
    def failure(self, *args, **options):
        with self.assertRaises(culture_sources.SourceError) as caught:
            culture_sources.request(*args, **options)
        return caught.exception

    def test_a_request_says_nothing_about_the_person(self):
        wire = Wire(self, b"{}", b"{}")
        self.assertEqual(culture_sources.request(SHOW), b"{}")
        culture_sources.request("https://graphql.anilist.co", body={"query": "made up"})
        self.assertEqual(wire.asked[0].headers, {"User-agent": "ViStudio-Culture/1.0 (personal library)"})
        self.assertEqual((wire.asked[0].get_method(), wire.asked[1].get_method()), ("GET", "POST"))
        self.assertEqual(json.loads(wire.asked[1].data), {"query": "made up"})
        self.assertEqual(wire.asked[1].get_header("Content-type"), "application/json")

    def test_only_the_known_sites_are_asked(self):
        wire = Wire(self)
        for url in ("http://api.tvmaze.com/shows/1", "https://evil.test/", "https://api.tvmaze.com.evil.test/",
                    "file:///etc/hostname", "https://user@evil.test/", "https://api.tvmaze.com:8443/", "https://["):
            with self.subTest(url):
                self.failure(url)
        self.assertEqual(wire.asked, [])

    def test_keyed_requests_follow_no_redirect(self):
        for target in ("https://www.omdbapi.com/other", "https://evil.test/", "http://www.omdbapi.com/"):
            with self.subTest(target):
                wire = Wire(self, moved(target), b"{}")
                self.assertEqual(str(self.failure(FILM, secret=True)), "OMDb did not answer. Try again in a moment.")
                self.assertEqual(wire.urls(), [FILM])

    def test_a_site_may_only_redirect_to_itself(self):
        wire = Wire(self, moved("https://api.tvmaze.com/shows/1"), b"{}")
        self.assertEqual(culture_sources.request(SHOW), b"{}")
        self.assertEqual(wire.urls(), [SHOW, "https://api.tvmaze.com/shows/1"])
        for target in ("https://evil.test/", "http://api.tvmaze.com/shows/1", "https://static.tvmaze.com/a",
                       "https://api.tvmaze.com:8443/"):
            with self.subTest(target):
                wire = Wire(self, moved(target), b"{}")
                self.failure(SHOW)
                self.assertEqual(wire.urls(), [SHOW])

    def test_errors_never_carry_the_address(self):
        failures = [
            (500, b"broken " + FILM.encode()), (404, b""), (403, b"no"), (401, b"Invalid API key!"), (429, b""),
            moved("https://evil.test/?apikey=" + OMDB), URLError("cannot open " + FILM), TimeoutError(FILM),
            ConnectionResetError(FILM), RemoteDisconnected(FILM), InvalidURL("bad address " + FILM),
            IncompleteRead(FILM.encode()), ssl.SSLError(FILM), ValueError(FILM), b"x" * 4_000_001,
        ]
        for failure in failures:
            with self.subTest(str(failure)[:40]):
                Wire(self, failure)
                errors = io.StringIO()
                with contextlib.redirect_stderr(errors):
                    error = self.failure(FILM, secret=True)
                told = str(error) + repr(error) + "".join(traceback.format_exception(error)) + errors.getvalue()
                self.assertNotIn(OMDB, told)
                self.assertNotIn("apikey", told)
                # Nothing that a later log could walk back to.
                self.assertIsNone(error.__context__)
                self.assertIsNone(error.__cause__)

    def test_limit_messages(self):
        limit = json.dumps({"Response": "False", "Error": "Request limit reached!"}).encode()
        refused = json.dumps({"Response": "False", "Error": "Invalid API key!"}).encode()
        vine = "https://comicvine.gamespot.com/api/search/?api_key=" + COMICVINE
        for url, answer, message in (
                (FILM, (401, limit), "OMDb's daily limit is reached. Try again tomorrow."),
                (FILM, (401, refused), "OMDb refused the key. Check it in Settings, Culture Corn."),
                (vine, (401, b"{}"), "Comic Vine refused the key. Check it in Settings, Culture Corn."),
                (vine, (420, b""), "Comic Vine is asking to slow down. Try again in a minute."),
                (SHOW, (429, b""), "TVmaze is asking to slow down. Try again in a minute."),
                (SHOW, (503, b""), "TVmaze did not answer. Try again in a moment."),
                (SHOW, URLError("no network"), "TVmaze did not answer. Try again in a moment."),
                (SHOW, (404, b""), "TVmaze no longer has this work.")):
            with self.subTest(message):
                Wire(self, answer)
                self.assertEqual(str(self.failure(url, secret="ey=" in url)), message)

    def test_a_site_is_not_asked_too_fast(self):
        Wire(self, b"{}", b"{}", b"{}")
        waits = []
        with patch.object(culture_sources.time, "sleep", waits.append), \
                patch.object(culture_sources.time, "monotonic", return_value=1000.0), \
                patch.dict(culture_sources.NEXT, clear=True):
            culture_sources.request(SHOW)
            culture_sources.request(SHOW)
            culture_sources.request("https://openlibrary.org/search.json?q=Dune")
        self.assertEqual(waits, [0.5])


class Case(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = StudioState(temp.name, Keys())
        self.covers = Path(temp.name) / "culture-covers"

    def change(self, **data):
        return culture.change(self.state, data)

    def refused(self, message, code=400, /, **data):
        with self.assertRaises(culture.CultureError) as caught:
            self.change(**data)
        self.assertEqual((str(caught.exception), caught.exception.status), (message, code))


class Pictures(Case):
    def files(self):
        return sorted(p.name for p in self.covers.iterdir()) if self.covers.exists() else []

    def test_only_listed_hosts(self):
        for url in (POSTER, "https://m.media-amazon.com/images/a.jpg", "https://covers.openlibrary.org/b/id/1-L.jpg",
                    "https://ia800100.us.archive.org/a.jpg", "https://archive.org/a", "https://s4.anilist.co/a.png",
                    "https://comicvine.gamespot.com/a/uploads/a.jpg"):
            with self.subTest(url):
                self.assertTrue(culture_pictures.allowed(url))
        wire = Wire(self)
        for url in ("http://static.tvmaze.com/a.jpg", "https://evil.test/a.jpg", "https://media-amazon.com.evil.test/",
                    "https://evilarchive.org/a.jpg", "https://static.tvmaze.com@evil.test/a.jpg", "file:///etc/hostname",
                    "https://static.tvmaze.com:8443/a.jpg", "https://api.tvmaze.com/a.jpg", "https://[", "", 7, None, ["a"]):
            with self.subTest(url):
                self.assertFalse(culture_pictures.allowed(url))
                self.refused("This picture address is not allowed.", op="picture", url=url)
        self.assertEqual((wire.asked, self.files()), ([], []))

    def test_a_picture_may_only_be_redirected_to_a_listed_host(self):
        first, last = "https://covers.openlibrary.org/b/id/1-L.jpg", "https://ia800100.us.archive.org/a.jpg"
        wire = Wire(self, moved("https://archive.org/download/a.jpg"), moved(last), JPEG)
        self.assertEqual(self.change(op="picture", url=first), {"cover": name_of(JPEG)})
        self.assertEqual(wire.urls(), [first, "https://archive.org/download/a.jpg", last])
        for target in ("https://evil.test/a.jpg", "http://archive.org/a.jpg", "https://archive.org:8443/a.jpg"):
            with self.subTest(target):
                wire = Wire(self, moved(target), PNG)
                self.refused("The picture could not be downloaded.", 502, op="picture", url=first)
                self.assertEqual(wire.urls(), [first])
        self.assertEqual(self.files(), [name_of(JPEG)])

    def test_not_an_image(self):
        wrong = "This file is not a JPEG, PNG or WebP image."
        for data in (b"<svg onload=alert(1)>", b"RIFF\0\0\0\0WAVEfmt ", b"GIF89a", b""):
            with self.subTest(data):
                self.refused(wrong, op="picture", data=base64.b64encode(data).decode())
                Wire(self, data)
                self.refused(wrong, op="picture", url=POSTER)
        for data in ("not base64!", "é", 7, ["a"]):
            with self.subTest(data):
                self.refused(wrong, op="picture", data=data)
        self.assertEqual(self.files(), [])

    def test_too_large(self):
        big = JPEG + bytes(8_000_000)
        self.refused("The picture is larger than 8 MB.", op="picture", data=base64.b64encode(big).decode())
        Wire(self, big)
        self.refused("The picture is larger than 8 MB.", 502, op="picture", url=POSTER)
        self.assertEqual(self.files(), [])

    def test_each_format_is_kept_as_it_is(self):
        for data, suffix in ((JPEG, ".jpg"), (PNG, ".png"), (WEBP, ".webp")):
            name = self.change(op="picture", data=base64.b64encode(data).decode())["cover"]
            self.assertEqual((name, (self.covers / name).read_bytes()), (name_of(data, suffix), data))
        self.assertEqual(self.covers.stat().st_mode & 0o777, 0o700)
        self.assertEqual((self.covers / name).stat().st_mode & 0o777, 0o600)

    def test_same_picture_stored_once(self):
        Wire(self, JPEG)
        first = self.change(op="picture", url=POSTER)
        self.assertEqual(self.change(op="picture", data=base64.b64encode(JPEG).decode()), first)
        self.assertEqual(self.files(), [name_of(JPEG)])

    def test_a_full_disk_is_reported(self):
        with patch.object(culture_pictures.os, "replace", side_effect=OSError("disk full /secret/path")):
            self.refused("The picture could not be saved.", 500, op="picture", data=base64.b64encode(JPEG).decode())
        self.assertEqual(self.files(), [])

    def age(self, name, days):
        stamp = time.time() - days * 86400
        os.utime(self.covers / name, (stamp, stamp))

    def test_sweep_keeps_used_and_recent_files(self):
        used, recent, old, again = (culture_pictures.store(self.state, JPEG + bytes([n])) for n in range(4))
        self.change(op="add", work={"kind": "film", "title": "Made up", "cover": used})
        (self.covers / "notes.txt").write_text("not a picture of ours")
        for name in (used, old, again, "notes.txt"):
            self.age(name, 2)
        # The same picture again: it is about to be used, so its day starts over.
        self.assertEqual(culture_pictures.store(self.state, JPEG + bytes([3])), again)
        self.assertEqual(self.files(), sorted([used, recent, again, "notes.txt"]))

    def test_a_sweep_that_fails_does_not_lose_the_new_picture(self):
        old = culture_pictures.store(self.state, PNG)
        self.age(old, 2)
        with patch.object(culture, "covers", side_effect=culture.sqlite3.OperationalError("database is locked")):
            name = culture_pictures.store(self.state, JPEG)
        self.assertEqual(self.files(), sorted([old, name]))


class CoverRoute(RouteCase):
    def test_cover_route(self):
        self.serve(Keys())
        name = culture_pictures.store(self.state, JPEG)
        request = Request(self.url + "/api/culture/cover/" + name, headers={"Cookie": self.cookie})
        with urlopen(request, timeout=5) as reply:
            self.assertEqual(reply.read(), JPEG)
            self.assertEqual([reply.headers[key] for key in ("Content-Type", "Cache-Control", "X-Content-Type-Options",
                                                             "Cross-Origin-Resource-Policy")],
                             ["image/jpeg", "private, max-age=31536000, immutable", "nosniff", "same-origin"])
        for wrong in ("../culture-covers/" + name, "..%2Fculture-covers%2F" + name, "../vi-studio.sqlite3", "",
                      name.replace(".jpg", ".gif"), name.replace(".jpg", ".png"), name.upper(), name + "?x=1"):
            with self.subTest(wrong):
                self.assertEqual(self.call("/api/culture/cover/" + wrong)[0], 404)
        self.assertEqual(self.call("/api/culture/cover/" + name, cookie=False)[0], 401)


# One small answer per site, in the shapes seen on 26 December 2026. Those of OMDb and Comic Vine follow
# their documentation only: they were not tried with a key.
OMDB_SEARCH = {"Search": [
    {"Title": "The Lantern Keeper Returns", "Year": "2023", "imdbID": "tt0000002", "Type": "movie", "Poster": "N/A"},
    {"Title": "The Lantern Keeper", "Year": "2021", "imdbID": "tt0000001", "Type": "movie",
     "Poster": "https://m.media-amazon.com/images/M/lantern._V1_SX300.jpg"}], "totalResults": "2", "Response": "True"}
OMDB_FILM = {"Title": "The Lantern Keeper", "Year": "2021", "Rated": "N/A", "Runtime": "155 min",
             "Genre": "Action, Sci-Fi", "Director": "Ann Example", "Actors": "Bo Sample, Cy Specimen",
             "Plot": "A keeper guards a lantern.", "Poster": "https://m.media-amazon.com/images/M/lantern._V1_SX300.jpg",
             "imdbID": "tt0000001", "Type": "movie", "Response": "True"}
OMDB_EMPTY = {"Response": "False", "Error": "Movie not found!"}


def show(number, name, premiered, network, web=None):
    return {"id": number, "url": f"https://www.tvmaze.com/shows/{number}/made-up", "name": name, "genres": [],
            "status": "Ended", "runtime": 30, "averageRuntime": 30, "premiered": premiered,
            "network": network and {"name": network}, "webChannel": web and {"name": web}, "summary": None,
            "image": {"medium": f"https://static.tvmaze.com/medium/{number}.jpg",
                      "original": f"https://static.tvmaze.com/original/{number}.jpg"}}


TVMAZE_SEARCH = [{"score": .9, "show": show(526, "The Office", "2005-03-24", "NBC")},
                 {"score": .9, "show": show(431, "The Office", "2001-07-09", "BBC Two")},
                 {"score": .5, "show": {**show(9, "The Office Party", None, None, "Webby"), "image": None}}]
TVMAZE_SHOW = {**show(44933, "Hollow Floor", "2022-02-18", None, "Made-up TV"), "status": "Running", "runtime": None,
               "averageRuntime": 49, "genres": ["Drama", "Science-Fiction"],
               "summary": "<p><b>Hollow Floor</b> is an office &amp; a maze.</p><p>Nobody leaves.</p>",
               "_embedded": {
                   "seasons": [{"number": 1, "name": "", "episodeOrder": 9},
                               {"number": 2, "name": "The Return", "episodeOrder": None},
                               {"number": 3, "name": "", "episodeOrder": None}],
                   "episodes": [{"season": 1, "number": n} for n in range(1, 10)] + [{"season": 2, "number": 1},
                                                                                    {"season": 2, "number": 2}],
                   "crew": [{"type": "Executive Producer", "person": {"name": "Di Other"}},
                            {"type": "Creator", "person": {"name": "Ed Maker"}},
                            {"type": "Creator", "person": {"name": "Flo Maker"}}]}}
LIBRARY_BOOK = {"key": "/works/OL1W", "title": "L\u2019\u00e9tranger", "author_name": ["Albert Camus"],
                "first_publish_year": 1942, "number_of_pages_median": 144, "series_name": ["Cycle of the Absurd"],
                "cover_i": 11, "editions": {"docs": [{"key": "/books/OL1M", "title": "The Stranger", "cover_i": 22,
                                                      "publisher": ["Vintage", "Other House"]}]}}
LIBRARY_SEARCH = {"numFound": 2, "docs": [
    {"key": "/works/OL2W", "title": "The Stranger in the Woods", "author_name": ["G. Writer"],
     "first_publish_year": 2017, "editions": {"docs": []}}, LIBRARY_BOOK]}
LIBRARY_WORK = {"key": "/works/OL1W", "title": "L\u2019\u00e9tranger",
                "description": {"type": "/type/text", "value": "A man on a beach.\r\nThen a trial."},
                "subjects": ["Fiction, general", "classics", "Philosophy", "French language", "philosophy"]}
ANILIST_MANGA = {"id": 105778, "title": {"english": None, "romaji": "Kusari Otoko"}, "startDate": {"year": 2018},
                 "countryOfOrigin": "JP", "status": "RELEASING", "volumes": None, "genres": ["Action", "Slice of Life"],
                 "description": "A boy and a chain.<br><br>\n<i>Made up.</i>",
                 "coverImage": {"extraLarge": "https://s4.anilist.co/file/large.jpg",
                                "medium": "https://s4.anilist.co/file/small.jpg"},
                 "staff": {"edges": [{"role": "Story & Art", "node": {"name": {"full": "Hana Drawer"}}},
                                     {"role": "Art Assistance (vol 1)", "node": {"name": {"full": "Ivo Helper"}}},
                                     {"role": "Translator (English)", "node": {"name": {"full": "Jo Words"}}}]}}
VINE_VOLUME = {"id": 47599, "name": "Star Saga", "start_year": "2012", "publisher": {"name": "Pictured Comics"},
               "count_of_issues": 54, "deck": None, "description": "<h2>Plot</h2><p>Two families &amp; a war.</p>",
               "site_detail_url": "https://comicvine.gamespot.com/star-saga/4050-47599/",
               "image": {"small_url": "https://comicvine.gamespot.com/a/uploads/small.jpg",
                         "super_url": "https://comicvine.gamespot.com/a/uploads/super.jpg"}}
LONG = "x" * 5000


class Sites:
    """Stands for request: an answer per host, and what was asked."""
    HOSTS = {"www.omdbapi.com": "OMDb", "api.tvmaze.com": "TVmaze", "openlibrary.org": "Open Library",
             "graphql.anilist.co": "AniList", "comicvine.gamespot.com": "Comic Vine", "musicbrainz.org": "MusicBrainz"}

    def __init__(self, state):
        self.state, self.asked, self.answers, self.down = state, [], {}, {}
        self.picture = JPEG

    def request(self, url, *, body=None, secret=False, picture=False):
        with contextlib.closing(culture.sqlite3.connect(self.state.db_path, timeout=2)) as db:
            db.execute("BEGIN IMMEDIATE")       # refused if the library is held while a site is asked
        self.asked.append((url, body, secret))
        if picture:
            if self.picture is None:
                raise culture_sources.SourceError("The picture could not be downloaded.")
            return self.picture
        site = self.HOSTS[urlsplit(url).hostname]
        if site in self.down:
            raise culture_sources.SourceError(self.down[site])
        answer = self.answers[site]
        answer = answer.pop(0) if isinstance(answer, list) else answer
        return answer if isinstance(answer, bytes) else json.dumps(answer).encode()

    def sent(self):
        return [(urlsplit(url).hostname + urlsplit(url).path, dict(parse_qsl(urlsplit(url).query))) for url, _, _ in self.asked]


class Lookup(Case):
    def setUp(self):
        super().setUp()
        self.sites = Sites(self.state)
        self.answers = self.sites.answers
        patcher = patch.object(culture_sources, "request", self.sites.request)
        patcher.start()
        self.addCleanup(patcher.stop)

    def keys(self, **keys):
        self.state.credentials.saved.update(keys)

    def search(self, kind, query, year=None, **more):
        return self.change(op="search", kind=kind, query=query, year=year, **more)["items"]

    def details(self, kind, source, source_id):
        """The filled card. Whatever a site sent, it can be saved as it is."""
        data = self.change(op="details", kind=kind, source=source, source_id=source_id)
        self.assertEqual(culture.clean(data["work"], kind), data["work"])
        self.assertEqual(culture.read(self.state)["works"], [])     # not saved yet
        return data

    def card(self, kind, **known):
        """An empty card with what the site is expected to fill in."""
        fields = known.pop("fields", {})
        work = culture.clean({"title": "x", **known}, kind)
        return {**work, "fields": {**work["fields"], **fields}}


class Films(Lookup):
    def setUp(self):
        super().setUp()
        self.keys(omdb=OMDB)

    def test_film_search(self):
        self.answers["OMDb"] = OMDB_SEARCH
        items = self.search("film", "The Lantern Keeper", 2021)
        self.assertEqual(items[0], {
            "source": "OMDb", "source_id": "tt0000001", "title": "The Lantern Keeper", "year": 2021, "by": "",
            "detail": "", "picture": "https://m.media-amazon.com/images/M/lantern._V1_SX300.jpg",
            "image": "https://m.media-amazon.com/images/M/lantern._V1_SX300.jpg", "score": 1.06})
        self.assertEqual((items[1]["title"], items[1]["picture"], items[1]["image"]), ("The Lantern Keeper Returns", "", ""))
        self.assertEqual([secret for _, _, secret in self.sites.asked], [True])

    def test_film_details(self):
        self.answers["OMDb"] = OMDB_FILM
        data = self.details("film", "OMDb", "tt0000001")
        self.assertEqual(data, {"warning": "", "work": self.card(
            "film", title="The Lantern Keeper", year=2021, genres=["Action", "Science fiction"],
            summary="A keeper guards a lantern.", cover=name_of(JPEG), source="OMDb", source_id="tt0000001",
            link="https://www.imdb.com/title/tt0000001/",
            fields={"director": "Ann Example", "cast": "Bo Sample, Cy Specimen", "runtime": 155})})
        self.assertEqual(self.sites.asked[0][2], True)
        self.assertEqual(culture_pictures.image(self.state, name_of(JPEG)), (JPEG, "image/jpeg"))

    def test_an_empty_value_is_not_written(self):
        self.answers["OMDb"] = {**OMDB_FILM, **{key: "N/A" for key in ("Year", "Runtime", "Genre", "Director", "Actors",
                                                                       "Plot", "Poster")}}
        data = self.details("film", "OMDb", "tt0000001")
        self.assertEqual(data, {"warning": "", "work": self.card(
            "film", title="The Lantern Keeper", source="OMDb", source_id="tt0000001",
            link="https://www.imdb.com/title/tt0000001/")})

    def test_nothing_found(self):
        self.answers["OMDb"] = OMDB_EMPTY
        self.assertEqual(self.search("film", "No such film"), [])
        self.assertEqual(len(self.sites.asked), 1)

    def test_a_year_that_is_one_off_still_finds_the_film(self):
        self.answers["OMDb"] = [OMDB_EMPTY, OMDB_SEARCH]
        self.assertEqual(self.search("film", "The Lantern Keeper", 2020)[0]["score"], 1.06)
        self.assertEqual([query.get("y") for _, query in self.sites.sent()], ["2020", None])

    def test_a_very_short_title_is_asked_exactly(self):
        # OMDb refuses to list the films for a title such as "Up".
        self.answers["OMDb"] = [{"Response": "False", "Error": "Too many results."}, {**OMDB_FILM, "Title": "Up"}]
        self.assertEqual([(i["title"], i["by"]) for i in self.search("film", "Up")], [("Up", "Ann Example")])
        self.assertEqual(self.sites.sent()[1][1], {"apikey": OMDB, "type": "movie", "t": "Up"})

    def test_film_without_key(self):
        del self.state.credentials.saved["omdb"]
        for data in ({"op": "search", "query": "Dune"}, {"op": "details", "source": "OMDb", "source_id": "tt1"}):
            self.refused("Add your free OMDb key in Settings to look up films. You can still fill in the card yourself.",
                         409, kind="film", **data)
        self.assertEqual(self.sites.asked, [])

    def test_limit_messages(self):
        for error, message in (("Request limit reached!", "OMDb's daily limit is reached. Try again tomorrow."),
                               ("Invalid API key!", "OMDb refused the key. Check it in Settings, Culture Corn."),
                               ("Something else " + OMDB, "OMDb did not answer. Try again in a moment.")):
            with self.subTest(error):
                self.answers["OMDb"] = {"Response": "False", "Error": error}
                self.refused(message, 502, op="search", kind="film", query="Dune")
        self.answers["OMDb"] = {"Response": "False", "Error": "Incorrect IMDb ID."}
        self.refused("OMDb no longer has this work.", 502, op="details", kind="film", source="OMDb", source_id="tt1")

    def test_picture_failure_keeps_the_card(self):
        self.answers["OMDb"] = OMDB_FILM
        for picture in (None, b"<html>not a picture</html>"):
            with self.subTest(picture):
                self.sites.picture = picture
                data = self.details("film", "OMDb", "tt0000001")
                self.assertEqual((data["work"]["title"], data["work"]["cover"], data["warning"]),
                                 ("The Lantern Keeper", "", "The picture could not be downloaded."))
        self.answers["OMDb"] = {**OMDB_FILM, "Poster": "https://evil.test/a.jpg"}
        self.sites.picture = JPEG
        self.assertEqual(self.details("film", "OMDb", "tt0000001")["work"]["cover"], "")
        self.assertNotIn("https://evil.test/a.jpg", [url for url, _, _ in self.sites.asked])


class Series(Lookup):
    def test_series_details(self):
        self.answers["TVmaze"] = TVMAZE_SHOW
        data = self.details("series", "TVmaze", "44933")
        self.assertEqual(data, {"warning": "", "work": self.card(
            "series", title="Hollow Floor", year=2022, genres=["Drama", "Science fiction"],
            summary="Hollow Floor is an office & a maze.\nNobody leaves.", cover=name_of(JPEG), source="TVmaze",
            source_id="44933", link="https://www.tvmaze.com/shows/44933/made-up",
            fields={"creator": "Ed Maker, Flo Maker", "network": "Made-up TV", "runtime": 49, "airing": "Running"},
            parts=[{"number": 1, "episodes": 9}, {"number": 2, "title": "The Return", "episodes": 2},
                   {"number": 3, "episodes": None}])})
        self.assertEqual(self.sites.asked[1][0], "https://static.tvmaze.com/original/44933.jpg")

    def test_same_titles_are_told_apart(self):
        self.answers["TVmaze"] = json.dumps(TVMAZE_SEARCH).encode()
        self.assertEqual([(i["title"], i["year"], i["detail"]) for i in self.search("series", "The Office")],
                         [("The Office", 2005, "NBC"), ("The Office", 2001, "BBC Two"), ("The Office Party", None, "Webby")])
        self.assertEqual(self.search("series", "The Office", 2001)[0], {
            "source": "TVmaze", "source_id": "431", "title": "The Office", "year": 2001, "by": "", "detail": "BBC Two",
            "picture": "https://static.tvmaze.com/medium/431.jpg", "image": "https://static.tvmaze.com/original/431.jpg",
            "score": 1.06})

    def test_best_match_first(self):
        self.answers["TVmaze"] = [{"show": show(n, title, day, "Any")} for n, title, day in (
            (1, "Dune Prophecy", "2021-01-01"), (2, "Dune", "1984-01-01"), (3, "Dune", "2022-01-01"),
            (4, "Dune", None), (5, "Other", "2021-01-01"))]
        self.answers["TVmaze"] = json.dumps(self.answers["TVmaze"]).encode()
        items = self.search("series", "Dune", 2021)
        self.assertEqual([(i["source_id"], i["score"]) for i in items[:3]], [("3", 1.06), ("4", 1), ("2", .92)])
        self.assertEqual([i["source_id"] for i in self.search("series", "Dune")][:3], ["2", "3", "4"])

    def test_twelve_results_at_most(self):
        self.answers["TVmaze"] = json.dumps([{"show": show(n, "Dune", None, "Any")} for n in range(1, 30)]).encode()
        self.assertEqual(len(self.search("series", "Dune")), 12)

    def test_odd_seasons(self):
        seasons = [{"number": n, "name": LONG, "episodeOrder": None} for n in (0, 2, 2, None, -1)]
        seasons += [{"number": n, "episodeOrder": 0} for n in range(3, 400)]
        self.answers["TVmaze"] = {**TVMAZE_SHOW, "_embedded": {"seasons": seasons}}
        parts = self.details("series", "TVmaze", "44933")["work"]["parts"]
        self.assertEqual((len(parts), parts[0]["number"], len(parts[0]["title"]), parts[0]["episodes"], parts[1]["episodes"]),
                         (300, 2, 300, None, None))

    def test_markup_is_removed_from_summaries(self):
        for markup, text in (("<p>One<br/>two</p>", "One\ntwo"), ("a &lt;b&gt; c", "a <b> c"), ("5 < 6 > 4", "5 < 6 > 4"),
                             ("<script>x</script>", "x"), (None, ""), ("", ""), ("<p>" * 2000 + "<a" * 5000, None)):
            with self.subTest(str(markup)[:20]):
                self.answers["TVmaze"] = {**TVMAZE_SHOW, "summary": markup}
                summary = self.details("series", "TVmaze", "44933")["work"]["summary"]
                self.assertEqual(summary, summary if text is None else text)

    def test_long_or_broken_text_is_cut(self):
        self.answers["TVmaze"] = {**TVMAZE_SHOW, "name": LONG, "summary": LONG, "genres": [LONG] + [f"G{n}" for n in range(20)],
                                  "network": {"name": "Bad \ud800 " + LONG}, "averageRuntime": 10 ** 9,
                                  "premiered": "0001-01-01", "url": "javascript:alert(1)"}
        work = self.details("series", "TVmaze", "44933")["work"]
        self.assertEqual((len(work["title"]), len(work["summary"]), len(work["genres"]), len(work["genres"][0])),
                         (300, 4000, 12, 60))
        self.assertEqual((len(work["fields"]["network"]), work["fields"]["runtime"], work["year"], work["link"]),
                         (300, None, None, "https://www.tvmaze.com/shows/44933"))

    def test_an_unreadable_answer_is_a_silent_site(self):
        for answer in (b"<html>", b"\xff", b"[" * 100000, b"null", b"7", b'{"name": 7}', b"[1]", b'[{"show": 3}]'):
            for data in ({"op": "search", "query": "Dune"}, {"op": "details", "source": "TVmaze", "source_id": "1"}):
                with self.subTest(answer=answer[:12], op=data["op"]):
                    self.answers["TVmaze"] = answer
                    self.refused("TVmaze did not answer. Try again in a moment.", 502, kind="series", **data)


class Books(Lookup):
    def test_english_edition_title(self):
        self.answers["Open Library"] = LIBRARY_SEARCH
        self.assertEqual(self.search("book", "The Stranger")[0], {
            "source": "Open Library", "source_id": "OL1W", "title": "The Stranger", "year": 1942, "by": "Albert Camus",
            "detail": "Vintage", "picture": "https://covers.openlibrary.org/b/id/22-M.jpg",
            "image": "https://covers.openlibrary.org/b/id/22-L.jpg", "score": 1})
        # Typed in its own language, the book is found too, and still shown in English.
        self.assertEqual(self.search("book", "L\u2019\u00e9tranger")[0]["title"], "The Stranger")

    def test_book_details(self):
        self.answers["Open Library"] = [{"docs": [LIBRARY_BOOK]}, LIBRARY_WORK]
        data = self.details("book", "Open Library", "OL1W")
        self.assertEqual(data, {"warning": "", "work": self.card(
            "book", title="The Stranger", year=1942, genres=["Classics", "Philosophy"],
            summary="A man on a beach.\nThen a trial.", cover=name_of(JPEG), source="Open Library", source_id="OL1W",
            link="https://openlibrary.org/works/OL1W",
            fields={"author": "Albert Camus", "publisher": "Vintage", "pages": 144, "cycle": "Cycle of the Absurd"})})
        self.assertEqual([query for _, query in self.sites.sent()][0]["q"], 'key:"/works/OL1W"')
        self.assertEqual(self.sites.asked[1][0], "https://openlibrary.org/works/OL1W.json")
        self.assertEqual(self.sites.asked[2][0], "https://covers.openlibrary.org/b/id/22-L.jpg")

    def test_a_summary_in_another_language_is_left_out(self):
        for text, kept in (
                ("Le premier roman de cet auteur, paru en 1942 sous le titre The Lantern, raconte la vie d'un gardien.", False),
                ("Der Roman erzählt von einem Wärter, der jede Nacht eine Laterne bewacht und niemals schläft.", False),
                ("El guardián de la linterna vive solo en una isla y no habla con nadie durante años.", False),
                ("The keeper of a lantern lives alone on an island, and speaks to nobody for years.", True),
                ("Keeper meets girl. Lantern breaks.", True)):
            with self.subTest(text):
                self.answers["Open Library"] = [{"docs": [LIBRARY_BOOK]}, {**LIBRARY_WORK, "description": text}]
                self.assertEqual(self.details("book", "Open Library", "OL1W")["work"]["summary"], text if kept else "")

    def test_a_book_with_almost_nothing(self):
        self.answers["Open Library"] = [{"docs": [{"key": "/works/OL3W", "title": "Bare"}]}, {"description": "Text."}]
        work = self.details("book", "Open Library", "OL3W")["work"]
        self.assertEqual(work, self.card("book", title="Bare", summary="Text.", source="Open Library", source_id="OL3W",
                                         link="https://openlibrary.org/works/OL3W"))
        self.answers["Open Library"] = {"docs": []}
        self.refused("Open Library no longer has this work.", 502, op="details", kind="book", source="Open Library",
                     source_id="OL3W")


class Comics(Lookup):
    def setUp(self):
        super().setUp()
        self.answers.update({"AniList": {"data": {"Page": {"media": [ANILIST_MANGA]}}},
                             "Open Library": {"docs": [{"key": "/works/OL9W", "title": "Kusari", "author_name": ["K. Pen"]}]},
                             "Comic Vine": {"status_code": 1, "results": [VINE_VOLUME]}})

    def test_manga_details(self):
        self.answers["AniList"] = {"data": {"Media": ANILIST_MANGA}}
        data = self.details("comic", "AniList", "105778")
        self.assertEqual(data, {"warning": "", "work": self.card(
            "comic", title="Kusari Otoko", year=2018, genres=["Action", "Slice of life"],
            summary="A boy and a chain.\n\nMade up.", cover=name_of(JPEG), source="AniList", source_id="105778",
            link="https://anilist.co/manga/105778",
            fields={"type": "Manga", "writer": "Hana Drawer", "artist": "Hana Drawer", "unit": "Volume",
                    "airing": "Running"})})
        self.assertEqual(self.sites.asked[0][1]["variables"], {"id": 105778})
        self.answers["AniList"] = {"data": {"Media": {
            **ANILIST_MANGA, "status": "FINISHED", "volumes": 34, "countryOfOrigin": "FR",
            "title": {"english": "Chain Boy", "romaji": "Kusari Otoko"},
            "staff": {"edges": [{"role": "Story", "node": {"name": {"full": "Kim Plot"}}},
                                {"role": "Art (vols 1-3)", "node": {"name": {"full": "Lou Ink"}}}]}}}}
        work = self.details("comic", "AniList", "105778")["work"]
        self.assertEqual((work["title"], work["fields"]), ("Chain Boy", {
            "type": "", "writer": "Kim Plot", "artist": "Lou Ink", "publisher": "", "unit": "Volume", "total": 34,
            "reached": 0, "airing": "Ended"}))

    def test_american_comic_details(self):
        self.keys(comicvine=COMICVINE)
        self.answers["Comic Vine"] = {"status_code": 1, "results": VINE_VOLUME}
        data = self.details("comic", "Comic Vine", "47599")
        self.assertEqual(data, {"warning": "", "work": self.card(
            "comic", title="Star Saga", year=2012, summary="Plot\nTwo families & a war.", cover=name_of(JPEG),
            source="Comic Vine", source_id="47599", link="https://comicvine.gamespot.com/star-saga/4050-47599/",
            fields={"type": "Comic", "publisher": "Pictured Comics", "unit": "Issue", "total": 54})})
        self.assertEqual(self.sites.sent()[0][0], "comicvine.gamespot.com/api/volume/4050-47599/")
        self.assertEqual(self.sites.asked[0][2], True)

    def test_comic_from_open_library(self):
        self.answers["Open Library"] = [{"docs": [LIBRARY_BOOK]}, {"subjects": ["Humor", "Classics"]}]
        self.assertEqual(self.details("comic", "Open Library", "OL1W")["work"], self.card(
            "comic", title="The Stranger", year=1942, genres=["Humor"], cover=name_of(JPEG), source="Open Library",
            source_id="OL1W", link="https://openlibrary.org/works/OL1W",
            fields={"writer": "Albert Camus", "publisher": "Vintage"}))

    def test_each_site_is_searched(self):
        self.assertEqual([i["source"] for i in self.search("comic", "Kusari Otoko")], ["AniList", "Open Library"])
        self.keys(comicvine=COMICVINE)
        items = self.search("comic", "Star Saga")
        self.assertEqual({i["source"] for i in items}, {"AniList", "Comic Vine", "Open Library"})
        self.assertEqual(items[0], {
            "source": "Comic Vine", "source_id": "47599", "title": "Star Saga", "year": 2012, "by": "",
            "detail": "Pictured Comics, 54 issues", "picture": "https://comicvine.gamespot.com/a/uploads/small.jpg",
            "image": "https://comicvine.gamespot.com/a/uploads/super.jpg", "score": 1})

    def test_a_manga_is_found_by_either_title(self):
        manga = {**ANILIST_MANGA, "title": {"english": "Chain Boy", "romaji": "Kusari Otoko"}, "volumes": 34}
        self.answers["AniList"] = {"data": {"Page": {"media": [manga]}}}
        for typed in ("Chain Boy", "Kusari Otoko"):
            item = self.search("comic", typed)[0]
            self.assertEqual((item["title"], item["by"], item["detail"], item["score"]),
                             ("Chain Boy", "Hana Drawer", "Manga, 34 volumes", 1))

    def test_one_comic_site_down_does_not_hide_the_others(self):
        self.keys(comicvine=COMICVINE)
        self.sites.down = {"AniList": "AniList did not answer. Try again in a moment."}
        self.assertEqual({i["source"] for i in self.search("comic", "Star Saga")}, {"Comic Vine", "Open Library"})
        self.sites.down.update({"Comic Vine": "Second.", "Open Library": "Third."})
        self.refused("AniList did not answer. Try again in a moment.", 502, op="search", kind="comic", query="Star Saga")

    def test_comic_vine_messages(self):
        self.keys(comicvine=COMICVINE)
        for code, message in ((100, "Comic Vine refused the key. Check it in Settings, Culture Corn."),
                              (107, "Comic Vine is asking to slow down. Try again in a minute."),
                              (101, "Comic Vine no longer has this work."),
                              (102, "Comic Vine did not answer. Try again in a moment.")):
            with self.subTest(code):
                self.answers["Comic Vine"] = {"status_code": code, "error": COMICVINE, "results": []}
                self.refused(message, 502, op="details", kind="comic", source="Comic Vine", source_id="1")
        del self.state.credentials.saved["comicvine"]
        self.refused("Add your free Comic Vine key in Settings to look up this comic.", 409, op="details", kind="comic",
                     source="Comic Vine", source_id="1")


class Refresh(Lookup):
    def add(self, kind, source, source_id, **fields):
        data = self.change(op="add", work={"kind": kind, "title": "My own title", "source": source,
                                           "source_id": source_id, **fields})
        return self.work(data["id"])

    def work(self, key):
        return next(w for w in culture.read(self.state)["works"] if w["id"] == key)

    def refresh(self, work):
        data = self.change(op="refresh", id=work["id"])
        self.assertEqual(data["id"], work["id"])
        self.assertEqual({key: data[key] for key in data if key != "id"}, culture.read(self.state))
        return self.work(work["id"])

    def show(self, *orders, status="Running", **more):
        self.answers["TVmaze"] = {**TVMAZE_SHOW, "status": status, "_embedded": {"seasons": [
            {"number": number, "name": "Site title", "episodeOrder": episodes} for number, episodes in orders]}, **more}

    def manga(self, volumes, status="RELEASING"):
        self.answers["AniList"] = {"data": {"Media": {**ANILIST_MANGA, "volumes": volumes, "status": status}}}

    def test_a_new_season_appears_and_nothing_of_flo_changes(self):
        parts = [{"number": 1, "title": "Mine", "episodes": 9, "rating": 9.5, "owned": True},
                 {"number": 2, "title": "", "episodes": 3, "rating": 8, "owned": False}]
        old = self.add("series", "TVmaze", "44933", parts=parts, status="doing", rating=9, review="Typed", summary="Mine",
                       year=1999, genres=["Crime"], owned=["DVD"], started="2012", times=1, cover=name_of(PNG, ".png"),
                       fields={"season": 2, "episode": 3, "airing": "Running", "network": "Mine", "creator": "Me",
                               "runtime": 10})
        self.assertEqual(old["step"], "")
        self.show((1, 9), (2, 10), (3, 8), status="Ended")
        new = self.refresh(old)
        self.assertEqual(new["parts"], [parts[0], {**parts[1], "episodes": 10}, {
            "number": 3, "title": "Site title", "episodes": 8, "rating": None, "owned": False}])
        self.assertEqual((new["fields"], new["rev"], new["step"]), ({**old["fields"], "airing": "Ended"}, 2, "+1 episode"))
        for key in set(old) - {"parts", "fields", "rev", "updated", "step"}:
            self.assertEqual(new[key], old[key], key)
        # No picture is fetched: the card keeps its own.
        self.assertEqual(len(self.sites.asked), 1)

    def test_what_the_site_no_longer_tells_is_kept(self):
        old = self.add("series", "TVmaze", "44933", parts=[{"number": n, "episodes": 10} for n in (1, 2, 5)],
                       fields={"airing": "Running"})
        self.show((1, None), (2, 10))
        new = self.refresh(old)
        self.assertEqual((new["parts"], new["rev"], new["updated"]), (old["parts"], 1, old["updated"]))

    def test_a_total_grows_but_never_shrinks(self):
        work = self.add("comic", "AniList", "105778", fields={"reached": 7, "total": 7, "writer": "Me"})
        for volumes, total in ((None, 7), (12, 12), (9, 12)):
            self.manga(volumes)
            work = self.refresh(work)
            self.assertEqual((work["fields"]["total"], work["fields"]["reached"], work["fields"]["writer"]), (total, 7, "Me"))
        self.assertEqual((work["fields"]["airing"], work["title"], work["parts"]), ("Running", "My own title", []))

    def test_a_total_in_another_unit_is_not_mixed(self):
        self.keys(comicvine=COMICVINE)
        self.answers["Comic Vine"] = {"status_code": 1, "results": VINE_VOLUME}
        work = self.add("comic", "Comic Vine", "47599", fields={"unit": "Volume", "total": 9})
        self.assertEqual(self.refresh(work)["fields"]["total"], 9)

    def test_a_work_written_by_hand(self):
        message = "This card was written by hand, so there is no site to update it from."
        for source, source_id in (("", ""), ("A shop", "1"), ("TVmaze", "")):
            with self.subTest(source=source):
                work = self.add("series", source, source_id)
                self.refused(message, op="refresh", id=work["id"])
        for kind, source, source_id in (("film", "OMDb", "tt1"), ("book", "Open Library", "OL1W")):
            work = self.add(kind, source, source_id)
            self.refused("Only a series or a comic can be updated from its site.", op="refresh", id=work["id"])
        self.refused("This work no longer exists.", 404, op="refresh", id="0" * 32)
        self.assertEqual(self.sites.asked, [])

    def test_a_silent_site_changes_nothing(self):
        work = self.add("series", "TVmaze", "44933")
        self.sites.down = {"TVmaze": "TVmaze did not answer. Try again in a moment."}
        self.refused("TVmaze did not answer. Try again in a moment.", 502, op="refresh", id=work["id"])
        self.assertEqual(self.work(work["id"]), work)

    def test_a_change_made_while_the_site_answers_is_kept(self):
        work = self.add("series", "TVmaze", "44933", parts=[{"number": 1, "episodes": 9}])
        self.show((1, 9), (2, 10))
        ask = self.sites.request

        def meanwhile(does):
            def request(url, **options):
                does()
                return ask(url, **options)
            return patch.object(culture_sources, "request", request)

        with meanwhile(lambda: self.change(op="step", id=work["id"])):
            new = self.refresh(work)
        self.assertEqual((new["progress"], new["status"], len(new["parts"]), new["rev"]), ("S1 E1", "doing", 2, 3))
        with meanwhile(lambda: self.change(op="save", id=new["id"], rev=3, work={**new, "source_id": "7"})):
            self.refused("This card changed since it was opened. Reload it and try again.", 409, op="refresh", id=work["id"])
        with meanwhile(lambda: self.change(op="delete", id=new["id"], rev=4)):
            self.refused("This work no longer exists.", 404, op="refresh", id=work["id"])

    def test_what_a_page_sends_is_never_taken_for_the_site(self):
        work = self.add("series", "", "")
        self.refused("This card was written by hand, so there is no site to update it from.", op="refresh",
                     id=work["id"], found={"parts": [{"number": 1}], "source": "", "source_id": ""})


ALBUM = "11111111-2222-3333-4444-555555555555"
ALBUM_FRONT = f"https://coverartarchive.org/release-group/{ALBUM}/front-"
CREDIT = [{"name": "Made Up Band", "joinphrase": " & "}, {"name": "A Guest"}]
ALBUM_SEARCH = {"release-groups": [
    {"id": ALBUM, "title": "Made Up Album", "first-release-date": "1994-08-22", "primary-type": "Album",
     "artist-credit": CREDIT},
    {"id": "../../evil", "title": "Made Up Album", "artist-credit": []}]}
ALBUM_GROUP = {"id": ALBUM, "title": "Made Up Album", "first-release-date": "1994-08-22", "artist-credit": CREDIT,
               "secondary-types": ["Soundtrack"],
               "genres": [{"name": "made up noise", "count": 9}, {"name": "jazz", "count": 1}, {"name": "hip hop", "count": 5}]}


def pressing(date, form, tracks, label):
    return {"date": date, "media": [{"format": form, "track-count": count} for count in tracks],
            "label-info": [{"label": {"name": label}}] if label else []}


ALBUM_RELEASES = {"releases": [pressing("1994-01-01", '12" Vinyl', [9], "Vinyl label"),
                               pressing("1996-05-05", "CD", [20], "Later label"),
                               pressing("1994-08-22", "CD", [11, 3], "Made Up Label")]}


def words(*typed):
    return " AND ".join(f'(releasegroup:"{word}" OR artist:"{word}")' for word in typed)


def release(number, title, artist, count, kind="Album", more=()):
    return {"id": ALBUM[:-2] + f"{number:02}", "title": title, "primary-type": kind, "secondary-types": list(more),
            "count": count, "artist-credit": [{"name": artist}]}


class Albums(Lookup):
    def titles(self, query):
        return [(item["title"], item["by"]) for item in self.search("music", query)]

    def test_an_artist_finds_their_albums_the_best_known_first(self):
        rows = [release(1, "Rare", "Marvin Gaye", 2), release(2, "Greatest Hits", "Marvin Gaye", 90, more=["Compilation"]),
                release(3, "A Single", "Marvin Gaye", 70, "Single"), release(4, "What's Going On", "Marvin Gaye", 49)]
        self.answers["MusicBrainz"] = {"count": 4, "release-groups": rows}
        self.assertEqual([title for title, _ in self.titles("marvin gaye")],
                         ["What's Going On", "Rare", "Greatest Hits", "A Single"])
        self.assertEqual(len(self.sites.asked), 1)

    def test_a_title_puts_the_best_known_first_and_may_name_the_artist(self):
        rows = [release(1, "Kind of Blue", "TQ", 1), release(2, "Sweet Kind of Blue", "Emily Barker", 300),
                release(3, "Kind of Blue", "Miles Davis", 138)]
        self.answers["MusicBrainz"] = {"count": 3, "release-groups": rows}
        self.assertEqual(self.titles("kind of blue")[:2], [("Kind of Blue", "Miles Davis"), ("Kind of Blue", "TQ")])
        self.assertEqual(self.search("music", "kind of blue miles davis")[0]["score"], 1)

    def test_when_not_all_fit_the_studio_albums_are_asked_for_too(self):
        broad = {"count": 239, "release-groups": [release(1, "Rare", "Marvin Gaye", 2)]}
        studio = {"count": 30, "release-groups": [release(4, "What's Going On", "Marvin Gaye", 49),
                                                   release(1, "Rare", "Marvin Gaye", 2)]}
        self.answers["MusicBrainz"] = [broad, studio]
        self.assertEqual([title for title, _ in self.titles("marvin gaye")], ["What's Going On", "Rare"])
        self.assertEqual([query["query"] for _, query in self.sites.sent()], [
            words("marvin", "gaye"), words("marvin", "gaye") + " AND primarytype:album AND NOT secondarytype:*"])
        # Without them, what the first answer held is still shown.
        self.answers["MusicBrainz"] = [broad, b"not an answer"]
        self.assertEqual([title for title, _ in self.titles("marvin gaye")], ["Rare"])

    def test_search_on_release_groups(self):
        self.answers["MusicBrainz"] = ALBUM_SEARCH
        self.assertEqual(self.search("music", "Made Up Album"), [{
            "source": "MusicBrainz", "source_id": ALBUM, "title": "Made Up Album", "year": 1994,
            "by": "Made Up Band & A Guest", "detail": "Album", "picture": ALBUM_FRONT + "250",
            "image": ALBUM_FRONT + "500", "score": 1}])
        self.assertEqual(self.sites.sent(), [("musicbrainz.org/ws/2/release-group",
                                              {"query": words("Made", "Up", "Album"), "limit": "100", "fmt": "json"})])

    def test_what_is_typed_stays_text(self):
        self.answers["MusicBrainz"] = {"release-groups": []}
        self.search("music", 'Say "a" \\ OR artist:x')
        # Quoted word by word, so that no word is read as a command; a lone sign is no word.
        self.assertEqual(self.sites.sent()[0][1]["query"], words("Say", '\\"a\\"', "OR", "artist:x"))
        self.search("music", "!!!")
        self.assertEqual(self.sites.sent()[-1][1]["query"], words("!!!"))

    def test_a_year_that_finds_nothing_is_left_out(self):
        self.answers["MusicBrainz"] = [{"release-groups": []}, ALBUM_SEARCH]
        self.assertEqual(len(self.search("music", "Made Up Album", 1993)), 1)
        self.assertEqual([query["query"] for _, query in self.sites.sent()],
                         [words("Made", "Up", "Album") + " AND firstreleasedate:1993", words("Made", "Up", "Album")])

    def test_the_card_of_an_album(self):
        self.answers["MusicBrainz"] = [ALBUM_GROUP, ALBUM_RELEASES]
        data = self.details("music", "MusicBrainz", ALBUM)
        self.assertEqual(data, {"warning": "", "work": self.card(
            "music", title="Made Up Album", year=1994, genres=["Hip-hop", "Jazz", "Soundtrack"], cover=name_of(JPEG),
            source="MusicBrainz", source_id=ALBUM, link=f"https://musicbrainz.org/release-group/{ALBUM}",
            # The first CD pressing, with the tracks of both its discs.
            fields={"artist": "Made Up Band & A Guest", "label": "Made Up Label", "tracks": 14})})
        self.assertEqual(self.sites.sent()[:2], [
            (f"musicbrainz.org/ws/2/release-group/{ALBUM}", {"inc": "artists genres", "fmt": "json"}),
            ("musicbrainz.org/ws/2/release",
             {"release-group": ALBUM, "inc": "labels media", "status": "official", "limit": "25", "fmt": "json"})])
        self.assertEqual(self.sites.asked[2][0], ALBUM_FRONT + "500")

    def test_an_album_without_pressing_or_picture_is_still_filled_in(self):
        self.answers["MusicBrainz"] = [{"title": "Bare"}, {"releases": []}]
        self.sites.picture = None
        data = self.details("music", "MusicBrainz", ALBUM)
        self.assertEqual(data["warning"], "The picture could not be downloaded.")
        self.assertEqual(data["work"], self.card("music", title="Bare", source="MusicBrainz", source_id=ALBUM,
                                                 link=f"https://musicbrainz.org/release-group/{ALBUM}"))
        self.change(op="add", work=data["work"])

    def test_a_card_opens_even_when_the_pressings_cannot_be_read(self):
        self.answers["MusicBrainz"] = [ALBUM_GROUP, b"not an answer"]
        data = self.details("music", "MusicBrainz", ALBUM)
        self.assertEqual(data["warning"], "The label and the number of tracks could not be read.")
        self.assertEqual((data["work"]["title"], data["work"]["fields"]),
                         ("Made Up Album", {"artist": "Made Up Band & A Guest", "label": "", "tracks": None}))

    def test_a_label_that_stands_for_none_is_left_empty(self):
        self.answers["MusicBrainz"] = [ALBUM_GROUP, {"releases": [pressing("", "CD", [5], "[no label]")]}]
        self.assertEqual(self.details("music", "MusicBrainz", ALBUM)["work"]["fields"]["label"], "")

    def test_an_identifier_that_is_not_one_never_reaches_an_address(self):
        for source_id in ("1", ALBUM + "?inc=x", "../" + ALBUM, ALBUM.replace("1", "g"), ALBUM.upper() + "A"):
            with self.subTest(source_id):
                self.refused("This search result is not valid. Search again.", op="details", kind="music",
                             source="MusicBrainz", source_id=source_id)
        self.assertEqual(self.sites.asked, [])


class Busy(unittest.TestCase):
    """MusicBrainz turns many requests away for a moment, with a 503."""
    URL = f"https://musicbrainz.org/ws/2/release-group/{ALBUM}?fmt=json"

    def test_a_request_turned_away_is_asked_again(self):
        wire = Wire(self, *[(503, b"")] * 5, b"{}")       # refusals come in bursts
        self.assertEqual(culture_sources.request(self.URL), b"{}")
        self.assertEqual(wire.urls(), [self.URL] * 6)
        self.assertEqual(wire.asked[0].headers, {"User-agent": "ViStudio-Culture/1.0 (personal library)"})

    def test_it_gives_up_after_the_sixth_time(self):
        wire = Wire(self, *[(503, b"")] * 6)
        with self.assertRaises(culture_sources.SourceError) as caught:
            culture_sources.request(self.URL)
        self.assertEqual(str(caught.exception), "MusicBrainz is busy. Try again in a moment.")
        self.assertEqual(len(wire.asked), 6)

    def test_other_sites_are_asked_once(self):
        wire = Wire(self, (503, b""))
        self.assertRaises(culture_sources.SourceError, culture_sources.request, SHOW)
        self.assertEqual(len(wire.asked), 1)

    def test_a_cover_may_come_from_the_internet_archive_only(self):
        first, stored = ALBUM_FRONT + "500", "https://archive.org/download/mbid-x/a.jpg"
        wire = Wire(self, moved(stored, 307), JPEG)
        self.assertEqual(culture_sources.request(first, picture=True), JPEG)
        self.assertEqual(wire.urls(), [first, stored])
        wire = Wire(self, moved("https://evil.test/a.jpg", 307), JPEG)
        self.assertRaises(culture_sources.SourceError, culture_sources.request, first, picture=True)
        self.assertEqual(wire.urls(), [first])


class Privacy(Lookup):
    def test_only_title_year_and_kind_leave(self):
        self.keys(omdb=OMDB, comicvine=COMICVINE)
        self.answers.update({"OMDb": OMDB_SEARCH, "TVmaze": json.dumps(TVMAZE_SEARCH).encode(),
                             "Open Library": LIBRARY_SEARCH, "AniList": {"data": {"Page": {"media": []}}},
                             "Comic Vine": {"status_code": 1, "results": []}, "MusicBrainz": ALBUM_SEARCH})
        private = {"id": "0" * 32, "review": "private words", "rating": 9.5, "recommended_by": "A. Friend",
                   "owned": ["DVD"], "work": {"title": "private words"}}
        self.change(op="add", work={"kind": "film", "title": "private words"})
        for kind in culture.KINDS:
            self.search(kind, " Made up ", 1999, **private)
        plain = {"q": "Made up", "lang": "en", "limit": "10", "fields": culture_sources.LIBRARY_FIELDS}
        self.assertCountEqual(self.sites.sent(), [
            ("www.omdbapi.com/", {"apikey": OMDB, "type": "movie", "s": "Made up", "y": "1999"}),
            ("api.tvmaze.com/search/shows", {"q": "Made up"}),
            ("openlibrary.org/search.json", plain), ("openlibrary.org/search.json", plain),
            ("graphql.anilist.co", {}),
            ("comicvine.gamespot.com/api/search/", {
                "api_key": COMICVINE, "format": "json", "resources": "volume", "query": "Made up", "limit": "10",
                "field_list": culture_sources.VINE_FIELDS}),
            ("musicbrainz.org/ws/2/release-group",
             {"query": words("Made", "up") + " AND firstreleasedate:1999", "limit": "100", "fmt": "json"})])
        bodies = [body for _, body, _ in self.sites.asked if body]
        self.assertEqual([body["variables"] for body in bodies], [{"search": "Made up"}])
        self.assertEqual([set(body) for body in bodies], [{"query", "variables"}])
        for url, body, secret in self.sites.asked:
            self.assertEqual(secret, OMDB in url or COMICVINE in url)
            self.assertNotIn(OMDB if "omdb" not in url else COMICVINE, url)

    def test_what_cannot_be_searched(self):
        for message, data in (("Enter a title to search.", {"kind": "film", "query": "  "}),
                              ("Enter a title to search.", {"kind": "film"}),
                              ("Title must be text.", {"kind": "film", "query": ["a"]}),
                              ("Title must be 300 characters or fewer.", {"kind": "film", "query": "x" * 301}),
                              ("Year must be a whole number from 1,000 to 2,100.",
                               {"kind": "film", "query": "a", "year": "1999"}),
                              ("Choose a film, a series, a book, a comic or an album.", {"kind": "game", "query": "a"}),
                              ("Choose a film, a series, a book, a comic or an album.", {"kind": ["film"], "query": "a"})):
            with self.subTest(data=str(data)[:40]):
                self.refused(message, op="search", **data)
        self.assertEqual(self.sites.asked, [])

    def test_unknown_source_or_identifier(self):
        self.keys(omdb=OMDB, comicvine=COMICVINE)
        message = "This search result is not valid. Search again."
        for kind, source, source_id in (
                ("film", "TMDB", "1"), ("film", "TVmaze", "1"), ("series", "OMDb", "tt1"), ("film", None, "tt1"),
                ("film", ["OMDb"], "tt1"), ("film", "OMDb", "tt1&s=x"), ("film", "OMDb", ""), ("film", "OMDb", None),
                ("series", "TVmaze", 1), ("series", "TVmaze", "1/../2"), ("series", "TVmaze", "1" * 21),
                ("series", "TVmaze", "\u0661"), ("series", "TVmaze", "1\n"), ("comic", "AniList", "abc"),
                ("book", "Open Library", "OL1M"), ("comic", "Comic Vine", "4050-1")):
            with self.subTest(source=source, source_id=source_id):
                self.refused(message, op="details", kind=kind, source=source, source_id=source_id)
        self.refused("Choose a film, a series, a book, a comic or an album.", op="details", kind="game", source="OMDb", source_id="tt1")
        self.assertEqual(self.sites.asked, [])


class KeysOverHttp(RouteCase):
    """The whole path with the real server: nothing it answers or prints holds a key."""

    def test_no_key_in_an_answer_or_a_log(self):
        keys = Keys()
        keys.saved.update(omdb=OMDB, comicvine=COMICVINE)
        self.serve(keys)
        errors = io.StringIO()
        asks = [{"op": "search", "kind": "film", "query": "Dune"}, {"op": "search", "kind": "comic", "query": "Dune"},
                {"op": "details", "kind": "film", "source": "OMDb", "source_id": "tt1"},
                {"op": "details", "kind": "comic", "source": "Comic Vine", "source_id": "1"}]

        def leak(kind):
            def fail(_, request):
                address = request.full_url
                if kind == "body":
                    reply = urllib.response.addinfourl(io.BytesIO(address.encode()), Message(), address, 500)
                    reply.msg = address
                    return reply
                if kind == "redirect":
                    reply = urllib.response.addinfourl(io.BytesIO(b""), Message(), address, 302)
                    reply.headers["Location"], reply.msg = "https://evil.test/?" + address, address
                    return reply
                if kind == "json":
                    text = json.dumps({"Response": "False", "Error": address, "error": address, "status_code": 9})
                    reply = urllib.response.addinfourl(io.BytesIO(text.encode()), Message(), address, 200)
                    reply.msg = "OK"
                    return reply
                raise kind(address)
            return fail

        for kind in ("body", "redirect", "json", URLError, InvalidURL, ValueError, TimeoutError):
            with patch.object(urllib.request.HTTPSHandler, "https_open", leak(kind)), \
                    patch.object(culture_sources.time, "sleep"), contextlib.redirect_stderr(errors):
                for ask in asks:
                    with self.subTest(kind=kind, ask=ask):
                        status, reply = self.call("/api/culture", ask)
                        self.assertEqual((status, reply["error"]["code"]), (502, "culture"))
                        for secret in (OMDB, COMICVINE, "apikey", "api_key"):
                            self.assertNotIn(secret, json.dumps(reply))
        self.assertEqual(errors.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
