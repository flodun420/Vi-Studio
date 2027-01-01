"""The sites that fill in the cards of Culture Corn: OMDb, TVmaze, Open Library, AniList, Comic Vine
and MusicBrainz.

Only a title, a year and a type leave the computer. OMDb and Comic Vine want their key in the address,
so an address is never put in an answer, an error or a log, and such a request follows no redirect.
"""
import html
import json
import re
import threading
import time
import urllib.error
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException
from urllib.parse import urlencode, urlsplit

if __package__:
    from . import culture
    from .game_covers import MAX_IMAGE, NoRedirect, similarity
else:
    import culture
    from game_covers import MAX_IMAGE, NoRedirect, similarity

# Host of each site: (name, seconds between two requests).
SITES = {
    "www.omdbapi.com": ("OMDb", .2),
    "api.tvmaze.com": ("TVmaze", .5),
    "openlibrary.org": ("Open Library", 1),
    "graphql.anilist.co": ("AniList", 2),
    "comicvine.gamespot.com": ("Comic Vine", 2),
    "musicbrainz.org": ("MusicBrainz", 1.1),      # it allows one request a second
}
# Hosts of the pictures, each with its subdomains.
PICTURE_HOSTS = ("media-amazon.com", "static.tvmaze.com", "covers.openlibrary.org", "archive.org", "anilist.co",
                 "comicvine.gamespot.com", "coverartarchive.org")
MAX_REPLY = 4_000_000
PROBLEMS = {
    "silent": "{} did not answer. Try again in a moment.",
    "slow": "{} is asking to slow down. Try again in a minute.",
    "key": "{} refused the key. Check it in Settings, Culture Corn.",
    "day": "{}'s daily limit is reached. Try again tomorrow.",
    "gone": "{} no longer has this work.",
    "size": "{} sent too much data.",
    "busy": "{} is busy. Try again in a moment.",
}
NEXT, LOCK = {}, threading.Lock()     # when each site may be asked again


class SourceError(Exception):
    """A problem with a message the page can show. It never holds an address."""

    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def _problem(site, reason):
    return SourceError(PROBLEMS[reason].format(site))


# -- network -------------------------------------------------------------------
def _host(url):
    """The host of a plain https address, or "" for anything else: another port, a user name, a space…"""
    if not isinstance(url, str) or not re.fullmatch("https://[!-~]+", url):
        return ""
    try:
        part = urlsplit(url)
        host = part.hostname or ""
    except ValueError:
        return ""
    return host if part.netloc.lower() == host else ""


def allowed(url):
    """Pictures only come from these hosts."""
    host = _host(url)
    return any(host == known or host.endswith("." + known) for known in PICTURE_HOSTS)


class SameSite(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if _host(newurl) != _host(req.full_url):
            return None
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class PictureHosts(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, newurl) if allowed(newurl) else None


PLAIN = urllib.request.build_opener(SameSite)
KEYED = urllib.request.build_opener(NoRedirect)
PICTURES = urllib.request.build_opener(PictureHosts)


def _pace(host, seconds):
    """Each request takes the next free moment of the site, then waits for it without holding the lock."""
    with LOCK:
        now = time.monotonic()
        turn = max(now, NEXT.get(host, 0))
        NEXT[host] = turn + seconds
    if turn > now:
        time.sleep(turn - now)


def _reason(site, error):
    """Why a request failed, as a key of PROBLEMS. The error holds the address, so nothing of it is kept."""
    code = getattr(error, "code", None)
    if code == 401:
        try:
            body = error.read(4096)
        except (OSError, HTTPException, ValueError):
            body = b""
        # OMDb gives the same code for a wrong key and for its daily limit.
        return "day" if site == "OMDb" and b"limit" in body.lower() else "key"
    if site == "MusicBrainz" and code == 503:      # the whole site is busy, not this computer
        return "busy"
    return {404: "gone", 420: "slow", 429: "slow"}.get(code, "silent")


def request(url, *, body=None, secret=False, picture=False):
    """The only function that reaches the network. secret: the address holds a key. picture: from PICTURE_HOSTS."""
    host = _host(url)
    if not (allowed(url) if picture else host in SITES):
        raise SourceError("This address is not allowed.", 400)
    headers = {"User-Agent": "ViStudio-Culture/1.0 (personal library)"}
    if body is not None:
        body = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if picture:
        site, limit, opener = "", MAX_IMAGE, PICTURES
    else:
        site, seconds = SITES[host]
        limit, opener = MAX_REPLY, KEYED if secret else PLAIN
    # MusicBrainz often turns requests away, several in a row, when it is overloaded: it is asked again, less and
    # less often, for about 12 s.
    for wait in (1, 2, 3, 3, 3, 0) if site == "MusicBrainz" else (0,):
        if site:
            _pace(host, seconds)
        reason, code = "", None
        try:
            with opener.open(urllib.request.Request(url, data=body, headers=headers), timeout=20) as reply:
                data = reply.read(limit + 1)
            if len(data) > limit:
                reason = "size"
        except (OSError, HTTPException, ValueError) as error:
            reason, code = _reason(site, error), getattr(error, "code", None)
            if isinstance(error, urllib.error.HTTPError):
                error.close()
        if not (wait and code == 503):
            break
        time.sleep(wait)
    # Raised here, outside "except": the first error, which knows the address, would stay attached to this one.
    if reason and picture:
        raise SourceError("The picture is larger than 8 MB." if reason == "size" else "The picture could not be downloaded.")
    if reason:
        raise _problem(site, reason)
    return data


# -- what a site sent, made fit for a card ----------------------------------------
def _line(value, limit=300):
    """One line of text, cut where culture.clean would refuse it."""
    if not isinstance(value, str):
        return ""
    return " ".join(value.encode("utf-8", "ignore").decode().split())[:limit].strip()


def _names(values):
    return _line(", ".join(dict.fromkeys(filter(None, map(_line, values)))))


def _summary(value):
    """The text without its markup."""
    if not isinstance(value, str):
        return ""
    text = re.sub(r"(?i)<br\s*/?>|</(p|div|li|h[1-6])>", "\n", value[:40000])
    text = html.unescape(re.sub(r"</?[a-zA-Z][^<>]*>", "", text))
    text = "\n".join(line.strip() for line in text.encode("utf-8", "ignore").decode().splitlines())
    return re.sub(r"\n{3,}", "\n\n", text).strip()[:4000].strip()


def _size(value):
    return value if type(value) is int and 1 <= value <= culture.BIGGEST else None


def _year(value):
    found = re.match("[0-9]{4}", str(value))
    return int(found[0]) if found and 1000 <= int(found[0]) <= 2100 else None


def _genres(names, kind, known_only=False):
    """In the words of Culture Corn when it has them."""
    known = {genre.lower(): genre for genre in culture.CHOICES["genres"][kind]}
    out = []
    for name in (_line(name, 60) for name in names):
        low = "science fiction" if name.lower() in ("sci-fi", "science-fiction") else name.lower()
        if low in known or not known_only:
            out.append(known.get(low, name))
    return list(dict.fromkeys(filter(None, out)))[:12]


def _link(value, start, fallback):
    fine = isinstance(value, str) and len(value) <= 500 and value.startswith(start) and re.fullmatch("[!-~]+", value)
    return value if fine else fallback


def _count(number, word):
    return f"{number:,} {word}{'' if number == 1 else 's'}" if number else ""


def _item(source_id, title, year, by="", detail="", picture="", image="", names=()):
    """One result. names: other titles it may have been typed under."""
    return {"source_id": str(source_id), "title": _line(title), "year": _year(year), "by": by, "detail": _line(detail),
            "picture": picture if allowed(picture) else "", "image": image if allowed(image) else "",
            "names": [title, *names]}


# -- the sites ---------------------------------------------------------------------
# Each has a search, giving items, and a card, giving (raw work, picture address) or None when the work is gone.
def _omdb(keys, **query):
    """(answer, ""), or ({}, OMDb's own words) when it found nothing to give."""
    url = "https://www.omdbapi.com/?" + urlencode({"apikey": keys["omdb"], **query})
    data = json.loads(request(url, secret=True))
    if data.get("Response") != "False":
        return data, ""
    error = _line(data.get("Error")).lower()
    if "limit" in error:
        raise _problem("OMDb", "day")
    if "api key" in error:
        raise _problem("OMDb", "key")
    if not any(words in error for words in ("not found", "too many", "incorrect imdb", "getting data")):
        raise _problem("OMDb", "silent")
    return {}, error


def _written(value):
    return "" if value == "N/A" else _line(value)


def _omdb_search(kind, query, year, keys):
    when = {"y": year} if year else {}
    found, error = _omdb(keys, type="movie", s=query, **when)
    if when and "not found" in error:       # OMDb wants the exact year, which is often one off
        found, error = _omdb(keys, type="movie", s=query)
    rows = found.get("Search") or []
    if "too many" in error:                 # a very short title: only the exact one can be asked for
        found, _ = _omdb(keys, type="movie", t=query, **when)
        rows = [found] if found else []
    return [_item(row["imdbID"], row["Title"], row.get("Year"), _written(row.get("Director")),
                  picture=row.get("Poster"), image=row.get("Poster")) for row in rows]


def _omdb_card(kind, source_id, keys):
    film, error = _omdb(keys, i=source_id, plot="full")
    if error:
        return None
    minutes = re.match("([0-9,]{1,7}) min", _written(film.get("Runtime")))
    return {"title": _line(film["Title"]), "year": _year(film.get("Year")),
            "genres": _genres(_written(film.get("Genre")).split(", "), kind),
            "summary": "" if film.get("Plot") == "N/A" else _summary(film.get("Plot")),
            "link": f"https://www.imdb.com/title/{source_id}/",
            "fields": {"director": _written(film.get("Director")), "cast": _written(film.get("Actors")),
                       "runtime": _size(int(minutes[1].replace(",", "") or 0)) if minutes else None}}, film.get("Poster")


def _channel(show):
    return _line((show.get("network") or show.get("webChannel") or {}).get("name"))


def _tvmaze_search(kind, query, year, keys):
    out = []
    for row in json.loads(request("https://api.tvmaze.com/search/shows?" + urlencode({"q": query}))):
        show, image = row["show"], row["show"].get("image") or {}
        out.append(_item(show["id"], show["name"], show.get("premiered"), detail=_channel(show),
                         picture=image.get("medium"), image=image.get("original")))
    return out


def _tvmaze_card(kind, source_id, keys):
    embed = urlencode([("embed[]", "seasons"), ("embed[]", "crew"), ("embed[]", "episodes")])
    show = json.loads(request(f"https://api.tvmaze.com/shows/{source_id}?{embed}"))
    more = show.get("_embedded") or {}
    aired = Counter(episode.get("season") for episode in more.get("episodes") or [])
    parts = {}
    for season in more.get("seasons") or []:
        number = _size(season.get("number"))
        if number:
            parts.setdefault(number, {"number": number, "title": _line(season.get("name")),
                                      "episodes": _size(season.get("episodeOrder")) or _size(aired[number])})
    return {"title": _line(show["name"]), "year": _year(show.get("premiered")),
            "genres": _genres(show.get("genres") or [], kind), "summary": _summary(show.get("summary")),
            "link": _link(show.get("url"), "https://www.tvmaze.com/", f"https://www.tvmaze.com/shows/{source_id}"),
            "parts": list(parts.values())[:300],
            "fields": {"creator": _names(person["person"]["name"] for person in more.get("crew") or []
                                         if person.get("type") == "Creator"),
                       "network": _channel(show), "runtime": _size(show.get("runtime") or show.get("averageRuntime")),
                       "airing": "Ended" if show.get("status") == "Ended" else "Running"}
            }, (show.get("image") or {}).get("original")


LIBRARY_FIELDS = ("key,title,author_name,first_publish_year,number_of_pages_median,series_name,cover_i,"
                  "editions,editions.key,editions.title,editions.publisher,editions.cover_i")


def _library(query):
    url = "https://openlibrary.org/search.json?"
    return json.loads(request(url + urlencode({"q": query, "lang": "en", "limit": 10, "fields": LIBRARY_FIELDS})))["docs"]


def _edition(row):
    """The English edition of a work: its title, publisher and cover come before those of the work."""
    edition = ((row.get("editions") or {}).get("docs") or [{}])[0]
    cover = edition.get("cover_i") or row.get("cover_i")
    cover = f"https://covers.openlibrary.org/b/id/{cover}-" if type(cover) is int and cover > 0 else ""
    return edition.get("title") or row["title"], _line((edition.get("publisher") or [""])[0]), cover


def _library_search(kind, query, year, keys):
    # These signs are commands for the search of Open Library.
    query = " ".join(re.sub(r'[\\"*?:~^(){}\[\]!/+]', " ", query).split()) or query
    out = []
    for row in _library(query):
        title, publisher, cover = _edition(row)
        out.append(_item(row["key"].rpartition("/")[2], title, row.get("first_publish_year"),
                         _names(row.get("author_name") or []), publisher, cover and cover + "M.jpg",
                         cover and cover + "L.jpg", [row["title"]]))
    return out


def _english(text):
    """Open Library sometimes describes a book in another language, and Culture Corn is in English."""
    words = re.findall(r"[^\W\d_]+", text.lower())
    common = sum(word in ("the", "and", "of", "to", "is", "with", "his", "her", "that", "by", "for") for word in words)
    return text if len(words) < 10 or common / len(words) > .08 else ""


def _library_card(kind, source_id, keys):
    rows = _library(f'key:"/works/{source_id}"')
    if not rows:
        return None
    row, work = rows[0], json.loads(request(f"https://openlibrary.org/works/{source_id}.json"))
    title, publisher, cover = _edition(row)
    text = work.get("description")
    author = _names(row.get("author_name") or [])
    fields = {"writer": author} if kind == "comic" else {
        "author": author, "pages": _size(row.get("number_of_pages_median")),
        "cycle": _line((row.get("series_name") or [""])[0])}
    return {"title": _line(title), "year": _year(row.get("first_publish_year")),
            "genres": _genres(work.get("subjects") or [], kind, known_only=True),
            "summary": _english(_summary(text.get("value") if isinstance(text, dict) else text)),
            "link": f"https://openlibrary.org/works/{source_id}", "fields": {**fields, "publisher": publisher}
            }, cover and cover + "L.jpg"


MANGA = """id title{english romaji} startDate{year} countryOfOrigin status volumes genres description
coverImage{extraLarge medium} staff(perPage:10){edges{role node{name{full}}}}"""


def _anilist(query, **variables):
    return json.loads(request("https://graphql.anilist.co", body={"query": query, "variables": variables}))["data"]


def _staff(manga, job):
    """Who did the "Story" or the "Art", without the assistants."""
    return _names(edge["node"]["name"]["full"] for edge in (manga.get("staff") or {}).get("edges") or []
                  if re.match(rf"(Story & Art|{job})\b(?!.*Assist)", edge["role"]))


def _origin(manga):
    return "Manga" if manga.get("countryOfOrigin") in ("JP", "KR", "CN", "TW") else ""


def _anilist_search(kind, query, year, keys):
    found = _anilist("query($search:String){Page(perPage:10){media(search:$search,type:MANGA,format_not:NOVEL,"
                     "isAdult:false){" + MANGA + "}}}", search=query)
    out = []
    for manga in found["Page"]["media"]:
        title, image = manga["title"], manga.get("coverImage") or {}
        detail = ", ".join(filter(None, (_origin(manga), _count(_size(manga.get("volumes")), "volume"))))
        out.append(_item(manga["id"], title.get("english") or title["romaji"], (manga.get("startDate") or {}).get("year"),
                         _staff(manga, "Story"), detail, image.get("medium"), image.get("extraLarge"),
                         [title.get("romaji")]))
    return out


def _anilist_card(kind, source_id, keys):
    manga = _anilist("query($id:Int){Media(id:$id,type:MANGA){" + MANGA + "}}", id=int(source_id))["Media"]
    if not manga:
        return None
    airing = {"FINISHED": "Ended", "CANCELLED": "Ended", "RELEASING": "Running", "HIATUS": "Running"}
    return {"title": _line(manga["title"].get("english") or manga["title"]["romaji"]),
            "year": _year((manga.get("startDate") or {}).get("year")), "genres": _genres(manga.get("genres") or [], kind),
            "summary": _summary(manga.get("description")), "link": f"https://anilist.co/manga/{source_id}",
            "fields": {"type": _origin(manga), "writer": _staff(manga, "Story"), "artist": _staff(manga, "Art"),
                       "unit": "Volume", "total": _size(manga.get("volumes")), "airing": airing.get(manga.get("status"), "")}
            }, (manga.get("coverImage") or {}).get("extraLarge")


VINE_FIELDS = "id,name,start_year,publisher,count_of_issues,image,description,site_detail_url"


def _vine(keys, path, **query):
    url = f"https://comicvine.gamespot.com/api/{path}/?" + urlencode(
        {"api_key": keys["comicvine"], "format": "json", "field_list": VINE_FIELDS, **query})
    data = json.loads(request(url, secret=True))
    if data["status_code"] != 1:
        raise _problem("Comic Vine", {100: "key", 101: "gone", 107: "slow"}.get(data["status_code"], "silent"))
    return data["results"]


def _vine_search(kind, query, year, keys):
    out = []
    for volume in _vine(keys, "search", resources="volume", query=query, limit=10):
        image, issues = volume.get("image") or {}, _count(_size(volume.get("count_of_issues")), "issue")
        publisher = _line((volume.get("publisher") or {}).get("name"))
        out.append(_item(volume["id"], volume["name"], volume.get("start_year"),
                         detail=", ".join(filter(None, (publisher, issues))),
                         picture=image.get("small_url"), image=image.get("super_url")))
    return out


def _vine_card(kind, source_id, keys):
    volume = _vine(keys, f"volume/4050-{source_id}")
    site = "https://comicvine.gamespot.com/"
    return {"title": _line(volume["name"]), "year": _year(volume.get("start_year")),
            "summary": _summary(volume.get("description")),
            "link": _link(volume.get("site_detail_url"), site, f"{site}volume/4050-{source_id}/"),
            "fields": {"type": "Comic", "publisher": _line((volume.get("publisher") or {}).get("name")),
                       "unit": "Issue", "total": _size(volume.get("count_of_issues"))}
            }, (volume.get("image") or {}).get("super_url")


UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"


def _brainz(path, **query):
    return json.loads(request(f"https://musicbrainz.org/ws/2/{path}?" + urlencode({**query, "fmt": "json"})))


def _credit(group):
    """The artists as the sleeve names them."""
    return _line("".join(row["name"] + (row.get("joinphrase") or "") for row in group.get("artist-credit") or []))


def _front(source_id, size):
    return f"https://coverartarchive.org/release-group/{source_id}/front-{size}"


def _words(typed):
    """Each word may be in the title or in the name of the artist: "Kind of Blue Miles Davis" finds the album.
    Quoted one by one, none is read as a command of the search."""
    words = [word for word in typed.split() if any(c.isalnum() for c in word)][:12] or [typed]
    quoted = ('"' + word.replace("\\", "\\\\").replace('"', '\\"') + '"' for word in words)
    return " AND ".join(f"(releasegroup:{word} OR artist:{word})" for word in quoted)


def _groups(query):
    data = _brainz("release-group", query=query, limit=100)
    return data["release-groups"], data.get("count", 0)


def _brainz_search(kind, query, year, keys):
    # A release group is an album, whatever its pressings.
    words = _words(query)
    for text in [f"{words} AND firstreleasedate:{year}", words] if year else [words]:      # a year is often one off
        rows, count = _groups(text)
        if rows:
            break
    if count > len(rows):       # an artist of many releases: the albums that matter may not be among these
        try:
            rows = _groups(f"{text} AND primarytype:album AND NOT secondarytype:*")[0] + rows
        except (SourceError, KeyError, ValueError):
            pass
    rows = list({row["id"]: row for row in rows}.values())
    # Studio albums first, then the best known: the one with the most pressings.
    rows.sort(key=lambda row: (row.get("primary-type") != "Album" or bool(row.get("secondary-types")),
                               -(row.get("count") or 0)))
    out = []
    for row in rows:
        title, artist = row["title"], _credit(row)
        out.append(_item(row["id"], title, row.get("first-release-date"), artist, row.get("primary-type"),
                         _front(row["id"], 250), _front(row["id"], 500),
                         [artist, f"{title} {artist}", f"{artist} {title}"]))
    return out


def _pressing(releases):
    """The pressing that names the label and the tracks: on CD first, as the collection is, then the earliest."""
    def order(release):
        media = release.get("media") or []
        on_cd = bool(media) and all("CD" in (medium.get("format") or "") for medium in media)
        return not media, not on_cd, release.get("date") or "9999"
    return min(releases, key=order, default={})


def _brainz_card(kind, source_id, keys):
    group = _brainz(f"release-group/{source_id}", inc="artists genres")
    release, warning = {}, ""
    try:        # only the label and the tracks come from there: the card opens without them
        release = _pressing(_brainz("release", **{"release-group": source_id, "inc": "labels media",
                                                   "status": "official", "limit": 25}).get("releases") or [])
    except (SourceError, AttributeError, TypeError, ValueError):
        warning = "The label and the number of tracks could not be read."
    labels = (_line((row.get("label") or {}).get("name")) for row in release.get("label-info") or [])
    label = next((name for name in labels if name and name != "[no label]"), "")
    tracks = sum(_size(medium.get("track-count")) or 0 for medium in release.get("media") or [])
    # The genres with the most votes first. "Soundtrack" is a type of release there.
    genres = [row["name"] for row in sorted(group.get("genres") or [], key=lambda row: -row.get("count", 0))]
    genres = ["hip-hop" if name == "hip hop" else name for name in genres] + list(group.get("secondary-types") or [])
    return {"title": _line(group["title"]), "year": _year(group.get("first-release-date")),
            "genres": _genres(genres, kind, known_only=True),
            "link": f"https://musicbrainz.org/release-group/{source_id}", "warning": warning,
            "fields": {"artist": _credit(group), "label": label, "tracks": _size(tracks)}
            }, _front(source_id, 500)


# Site: (search, card, form of its identifiers, key it needs).
SOURCES = {
    "OMDb": (_omdb_search, _omdb_card, "tt[0-9]{1,18}", "omdb"),
    "TVmaze": (_tvmaze_search, _tvmaze_card, "[0-9]{1,20}", ""),
    "Open Library": (_library_search, _library_card, "OL[0-9]{1,17}W", ""),
    "AniList": (_anilist_search, _anilist_card, "[0-9]{1,20}", ""),
    "Comic Vine": (_vine_search, _vine_card, "[0-9]{1,20}", "comicvine"),
    "MusicBrainz": (_brainz_search, _brainz_card, UUID, ""),
}
FOR = {"film": ("OMDb",), "series": ("TVmaze",), "book": ("Open Library",),
       "comic": ("AniList", "Comic Vine", "Open Library"),
       "music": ("MusicBrainz",)}
NO_KEY = {
    "omdb": "Add your free OMDb key in Settings to look up films. You can still fill in the card yourself.",
    "comicvine": "Add your free Comic Vine key in Settings to look up this comic.",
}


def _ask(source, function, *args):
    """Calls a site. An answer that cannot be read counts as no answer."""
    try:
        return function(*args)
    except (AttributeError, IndexError, KeyError, RecursionError, TypeError, ValueError):
        pass
    raise _problem(source, "silent")


def _score(item, query, year):
    score = max(similarity(query, name) for name in item["names"] if isinstance(name, str))
    if year and item["year"]:
        score += .06 if abs(year - item["year"]) <= 1 else -.08
    return round(score, 3)


def search(kind, query, year=None, keys=None):
    """12 results at most, the most likely first. Only this title and this year are sent."""
    keys = keys or {}
    sources = [source for source in FOR[kind] if not SOURCES[source][3] or keys.get(SOURCES[source][3])]
    if not sources:
        raise SourceError(NO_KEY[SOURCES[FOR[kind][0]][3]], 409)

    def one(source):
        try:
            return _ask(source, lambda: [
                {"source": source, **item, "score": _score(item, query, year)}
                for item in SOURCES[source][0](kind, query, year, keys)
                if item["title"] and re.fullmatch(SOURCES[source][2], item["source_id"])])
        except SourceError as error:
            return error

    with ThreadPoolExecutor(len(sources)) as pool:
        answers = list(pool.map(one, sources))
    lists = [answer for answer in answers if not isinstance(answer, SourceError)]
    if not lists:
        raise answers[0]
    found = {}
    for item in (item for items in lists for item in items):
        found.setdefault((item["source"], item["source_id"]), item)
        del item["names"]
    return sorted(found.values(), key=lambda item: -item["score"])[:12]


def details(kind, source, source_id, keys=None):
    """(raw work for culture.clean, picture address or "")."""
    if source not in FOR[kind] or not isinstance(source_id, str) or not re.fullmatch(SOURCES[source][2], source_id):
        raise SourceError("This search result is not valid. Search again.", 400)
    _, card, _, key = SOURCES[source]
    if key and not (keys or {}).get(key):
        raise SourceError(NO_KEY[key], 409)
    found = _ask(source, card, kind, source_id, keys)
    if not found:
        raise _problem(source, "gone")
    work, picture = found
    if not work["title"]:
        raise _problem(source, "silent")
    return {**work, "source": source, "source_id": source_id}, picture if allowed(picture) else ""
