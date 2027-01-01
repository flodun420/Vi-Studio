"""Cover images of Quest Log: searched on Steam, IGDB, GOG and Wikipedia, kept in <folder>/jaquettes.

Only the title and the year of a game are sent to these sites; the IGDB keys go to Twitch and IGDB only.
Ported from the separate "Mes Jeux" app, which shares the folder and its index.json.
"""
import difflib
import hashlib
import json
import os
import re
import tempfile
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from http.client import HTTPException
from pathlib import Path

PERSONAL = "Image personnelle"   # the word the separate app writes in the shared index
HOSTS = ("steamstatic.com", "gog-statics.com", "upload.wikimedia.org", "images.igdb.com")
MAX_IMAGE = 8_000_000
MIN_SCORE = 0.86
LOCK = threading.RLock()
KINDS = ((b"\xff\xd8\xff", ".jpg", "image/jpeg"), (b"\x89PNG\r\n\x1a\n", ".png", "image/png"),
         (b"RIFF", ".webp", "image/webp"))
ROMAN = {"ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7", "viii": "8", "x": "10"}
NOT_AN_IMAGE = "This file is not a JPEG, PNG or WebP image."


class CoverError(ValueError):
    """A problem with a message the page can show."""


# -- network -------------------------------------------------------------------
def allowed(url):
    """Images are only downloaded over HTTPS from the sites that are searched."""
    try:
        part = urllib.parse.urlsplit(url)
        host = part.hostname or ""
    except ValueError:
        return False
    return part.scheme == "https" and any(host == h or host.endswith("." + h) for h in HOSTS)


class SameHosts(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        new = urllib.parse.urlsplit(newurl)
        same = new.scheme == "https" and new.hostname == urllib.parse.urlsplit(req.full_url).hostname
        if not same and not allowed(newurl):
            raise urllib.error.URLError("redirect refused")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(SameHosts)
KEYED = urllib.request.build_opener(NoRedirect)   # requests that carry the IGDB keys


def get(url, limit=4_000_000):
    request = urllib.request.Request(url, headers={"User-Agent": "MesJeux/1.0 (personal game library)"})
    for attempt in range(2):
        try:
            with OPENER.open(request, timeout=20) as reply:
                data = reply.read(limit + 1)
            if len(data) > limit:
                raise CoverError("The cover site sent too much data.")
            return data
        except urllib.error.HTTPError as error:
            if error.code not in (429, 503) or attempt:
                raise
            wait = error.headers.get("Retry-After", "")
            time.sleep(min(int(wait) if wait.isdigit() else 5, 25))


def post(url, body, headers):
    with KEYED.open(urllib.request.Request(url, data=body.encode(), headers=headers), timeout=20) as reply:
        return reply.read(4_000_000)


def get_json(base, **params):
    return json.loads(get(base + "?" + urllib.parse.urlencode(params)))


# -- comparing titles ----------------------------------------------------------
def plain(title):
    """The title without the notes of the spreadsheet: (+ Remaster), (Remake)…"""
    return re.sub(r"\s+", " ", re.sub(r"\([^)]*\)", " ", title)).strip()


def norm(title):
    text = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode().lower()
    words = re.sub(r"[^a-z0-9]+", " ", text.replace("'", "").replace("&", " and ")).split()
    return " ".join(ROMAN.get(w, w) for w in words if w not in ("the", "tm", "a", "of", "and"))


def similarity(wanted, found):
    a, b = norm(plain(wanted)), norm(plain(found))
    if not a or not b:
        return 0
    score = difflib.SequenceMatcher(None, a, b).ratio()
    if re.findall(r"\d+", a) != re.findall(r"\d+", b):
        score -= .35  # "Metro 2" is not "Metro 3"
    base = re.sub(r"\b(remastered|definitive edition|enhanced edition|anniversary edition|directors cut|goty|"
                  r"game year edition|gold|complete|classic|\d{4})\b", " ", b)
    if " ".join(base.split()) == a:
        score = max(score, .95)
    return score


# -- sources -------------------------------------------------------------------
def steam(title):
    found = get_json("https://store.steampowered.com/api/storesearch/", term=title, l="english", cc="US").get("items", [])
    ids = [i["id"] for i in found if i.get("type") == "app"][:8]
    if not ids:
        return []
    query = {"ids": [{"appid": i} for i in ids], "context": {"language": "english", "country_code": "US"},
             "data_request": {"include_assets": True, "include_release": True}}
    items = get_json("https://api.steampowered.com/IStoreBrowseService/GetItems/v1/", input_json=json.dumps(query))
    out = []
    for item in items.get("response", {}).get("store_items", []):
        assets = item.get("assets") or {}
        capsule, pattern = assets.get("library_capsule"), assets.get("asset_url_format")
        if item.get("type", 0) != 0 or not capsule or not pattern:
            continue
        release = item.get("release") or {}
        stamp = release.get("original_release_date") or release.get("steam_release_date")
        base = "https://shared.akamai.steamstatic.com/store_item_assets/"
        out.append({"source": "Steam", "name": item.get("name", ""), "year": time.gmtime(stamp).tm_year if stamp else None,
                    "url": base + pattern.replace("${FILENAME}", assets.get("library_capsule_2x") or capsule),
                    "small": base + pattern.replace("${FILENAME}", capsule)})
    return out


class Igdb:
    """The IGDB API, with a Twitch token kept in memory while the keys stay the same."""

    def __init__(self):
        self.lock, self.token, self.used, self.last = threading.Lock(), None, None, 0

    def post(self, url, body, headers):
        time.sleep(max(0, self.last + .27 - time.monotonic()))   # 4 requests a second at most
        self.last = time.monotonic()
        return json.loads(post(url, body, headers))

    def query(self, keys, text):
        with self.lock:
            for attempt in range(2):
                if not self.token or self.used != keys:
                    form = urllib.parse.urlencode({"client_id": keys[0], "client_secret": keys[1],
                                                   "grant_type": "client_credentials"})
                    self.token = self.post("https://id.twitch.tv/oauth2/token", form,
                                           {"Content-Type": "application/x-www-form-urlencoded"})["access_token"]
                    self.used = keys
                try:
                    return self.post("https://api.igdb.com/v4/games", text,
                                     {"Client-ID": keys[0], "Authorization": "Bearer " + self.token,
                                      "Accept": "application/json"})
                except urllib.error.HTTPError as error:
                    if attempt or error.code not in (401, 429):
                        raise
                    if error.code == 401:
                        self.token = None  # expired
                    else:
                        time.sleep(2)

    def __call__(self, keys, title):
        term = re.sub(r'["\\;\r\n]', " ", title)
        out = []
        fields = "fields name,first_release_date,cover.image_id,platforms; "
        # The search sometimes misses the exact title, so it is asked for directly too.
        games = self.query(keys, '%swhere name ~ "%s" | alternative_names.name ~ "%s"; limit 10;' % (fields, term, term))
        games += self.query(keys, 'search "%s"; %slimit 15;' % (term, fields))
        # For the same title, the PC version (6) comes before mobile or handheld editions.
        for game in sorted({g["id"]: g for g in games}.values(),
                           key=lambda g: (6 not in g.get("platforms", []), -len(g.get("platforms", [])))):
            image, stamp = (game.get("cover") or {}).get("image_id", ""), game.get("first_release_date")
            if re.fullmatch(r"\w+", image):
                out.append({"source": "IGDB", "name": game.get("name", ""),
                            "year": time.gmtime(stamp).tm_year if stamp else None,
                            "url": "https://images.igdb.com/igdb/image/upload/t_1080p/%s.jpg" % image})
        return out


igdb = Igdb()


def gog(title):
    data = get_json("https://catalog.gog.com/v1/catalog", limit=8, query="like:" + title, productType="in:game,pack",
                    countryCode="US", currencyCode="USD", locale="en-US")
    return [{"source": "GOG", "name": p["title"], "year": int(p["releaseDate"][:4]) if p.get("releaseDate") else None,
             "url": p["coverVertical"]}
            for p in data.get("products", []) if p.get("coverVertical")]


def wikipedia(title, year=""):
    data = get_json("https://en.wikipedia.org/w/api.php", action="query", format="json", generator="search",
                    gsrsearch="%s %s video game" % (title, year), gsrlimit=6, prop="pageimages|description",
                    piprop="thumbnail", pithumbsize=600, pilicense="any")
    out = []
    for page in sorted(data.get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 99)):
        text = page.get("description", "")
        if page.get("thumbnail") and re.search(r"video game|expansion|remake", text) and "series" not in text \
                and "franchise" not in text:
            found = re.search(r"\b(19|20)\d\d\b", text)
            out.append({"source": "Wikipedia", "name": page["title"], "year": int(found[0]) if found else None,
                        "url": page["thumbnail"]["source"].split("?")[0]})
    return out


def search(folder, title, year, query="", keys=None, wiki=True):
    """Proposals, the most likely first. A source that fails is left out."""
    term, found = query or plain(title), []
    sources = [steam]
    if keys:
        sources.append(lambda t: igdb(keys, t))
    sources.append(gog)
    if wiki:
        sources.append(lambda t: wikipedia(t, year))
    for source in sources:
        try:
            found += source(term)
        except (OSError, HTTPException, ValueError, KeyError, TypeError, AttributeError):
            continue
    return ranked(found, query or title, year)


def ranked(found, title, year):
    wanted = int(year) if str(year).isdigit() else None
    rank = {"Steam": .02, "IGDB": .015, "GOG": .01, "Wikipedia": 0}
    for item in found:
        score = similarity(title, item["name"])
        if wanted and item["year"]:
            gap = abs(wanted - item["year"])
            # A game released again on Steam is often much later than the original.
            score += .06 if gap <= 1 else -.02 if item["source"] == "Steam" and item["year"] > wanted else -.08
        elif wanted and item["source"] == "IGDB":
            score -= .08  # no date: often a cancelled or unreleased game
        item["score"] = round(score + rank[item["source"]], 3)
    seen, out = set(), []
    for item in sorted(found, key=lambda i: -i["score"]):
        if item["url"] not in seen and allowed(item["url"]):
            seen.add(item["url"])
            out.append(item)
    return out


# -- storage -------------------------------------------------------------------
def key(title, year):
    """How a game is recognised outside the spreadsheet, where rows move."""
    return "%s|%s" % (title.strip(), str(year).strip())


def _images(folder):
    return Path(folder) / "jaquettes"


def _load_index(folder):
    index = json.loads((_images(folder) / "index.json").read_text("utf-8"))
    if not isinstance(index, dict):
        raise ValueError("not a cover list")
    return index


def read_index(folder):
    try:
        return _load_index(folder)
    except (OSError, ValueError):
        return {}


def _write_index(folder, index):
    handle, tmp = tempfile.mkstemp(dir=_images(folder), suffix=".tmp")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as out:
            json.dump(index, out, ensure_ascii=False, indent=1, sort_keys=True)
        os.replace(tmp, _images(folder) / "index.json")
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def store(folder, title, year, data, source, name="", score=1, chosen=False):
    kind = next((k for k in KINDS if data.startswith(k[0])), None)
    if not kind or (kind[1] == ".webp" and data[8:12] != b"WEBP"):
        raise CoverError(NOT_AN_IMAGE)
    if len(data) > MAX_IMAGE:
        raise CoverError("The image is larger than 8 MB.")
    filename = hashlib.sha256(data).hexdigest()[:20] + kind[1]
    with LOCK:
        try:
            index = _load_index(folder)
        except FileNotFoundError:
            index = {}
        except (OSError, ValueError):
            # Writing over it would lose every cover already chosen.
            raise CoverError("The cover list (jaquettes/index.json) cannot be read, so nothing was changed.") from None
        index[key(title, year)] = {"file": filename, "source": source, "name": name, "score": score}
        if chosen:
            index[key(title, year)]["chosen"] = True
        try:
            _images(folder).mkdir(exist_ok=True)
            (_images(folder) / filename).write_bytes(data)
            _write_index(folder, index)
        except OSError:
            raise CoverError("The cover could not be saved in the covers folder.") from None
    return filename


def fetch(folder, title, year, item, chosen=False):
    """Download one proposal. A choice made by hand is never scored down."""
    if not isinstance(item, dict):
        item = {}
    url = item.get("url")
    small = item.get("small") or url
    if not (isinstance(url, str) and isinstance(small, str) and allowed(url) and allowed(small)):
        raise CoverError("This image address is not allowed.")
    try:
        data = get(url, MAX_IMAGE)
    except urllib.error.HTTPError:
        if small == url:
            raise
        data = get(small, MAX_IMAGE)
    return store(folder, title, year, data, str(item.get("source", ""))[:40], str(item.get("name", ""))[:300],
                 1 if chosen else item.get("score", 1), chosen)


def auto(folder, title, year, query="", keys=None):
    """Take the first proposal that is sure enough. No cover rather than a wrong one."""
    # Wikipedia limits requests hard: only asked when the other sites are not enough.
    items = search(folder, title, year, query, keys, wiki=False)
    if not items or items[0]["score"] < MIN_SCORE:
        items = search(folder, title, year, query, keys)
    for item in items[:4]:
        if item["score"] < MIN_SCORE:
            break
        try:
            fetch(folder, title, year, item)
            return item, items
        except (OSError, HTTPException, ValueError):
            continue
    return None, items


def move(folder, old, new, keep=False):
    """Keep the cover when the title or the year changes. keep: a twin row still has the old ones."""
    with LOCK:
        index = read_index(folder)
        if old != new and old in index:
            index[new] = index[old] if keep else index.pop(old)
            _write_index(folder, index)


def image(folder, name):
    """(bytes, content type) of one cover, or None. Only the names this module gives are served."""
    match = re.fullmatch(r"[0-9a-f]{20}(\.jpg|\.png|\.webp)", name)
    if not match:
        return None
    try:
        data = (_images(folder) / name).read_bytes()
    except OSError:
        return None
    return data, next(k[2] for k in KINDS if k[1] == match[1])
