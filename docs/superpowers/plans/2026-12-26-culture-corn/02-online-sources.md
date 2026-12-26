# Step 2: online sources, pictures and keys

**Model: Opus.** Read `00-overview.md` and the spec first.

**Goal:** search a title on the right site, get a filled card, keep its picture, and store the two optional keys safely.

**Files:**
- Create: `backend/culture_sources.py` (sites), `backend/culture_pictures.py` (files), `tests/test_culture_sources.py`
- Modify: `backend/culture.py`, `backend/app.py`, `backend/credentials.py` (both lists of entries), `tests/test_culture.py`

**Interfaces consumed:** `culture.clean`, `culture.CultureError`, `culture.read`; from `game_covers`, imported and unchanged: `similarity`, `KINDS`, `NoRedirect`, `MAX_IMAGE`.

**Interfaces produced:**

```python
# culture_sources.py
class SourceError(Exception): ...                       # a message the page can show
def request(url, *, body=None, secret=False) -> bytes    # the only function that reaches the network; tests replace it
def search(kind, query, year=None, keys=None) -> list[dict]    # 12 at most, best first
def details(kind, source, source_id, keys=None) -> tuple[dict, str]   # raw work for culture.clean, picture address or ""
# an item: {"source", "source_id", "title", "year", "by", "detail", "picture", "image", "score"}

# culture_pictures.py
def allowed(url) -> bool
def store(state, data: bytes) -> str                     # "<20 hex>.<jpg|png|webp>"
def download(state, url) -> str
def image(state, name) -> tuple[bytes, str] | None
def sweep(state) -> None                                 # removes files no work uses, older than one day
```

New operations of `POST /api/culture`:

| `op` | Fields | Answer |
|---|---|---|
| `search` | `kind`, `query`, `year` | `{"items": [...]}` |
| `details` | `kind`, `source`, `source_id` | `{"work": {...}, "warning": ""}`: not saved, picture already stored |
| `picture` | `url` of an item's `image`, or `data` in base64 | `{"cover": name}` |
| `refresh` | `id` | as `read`, plus `id` |

Also: `GET /api/culture/cover/<name>` with the headers of `game_cover`; `keys: {"omdb": bool, "comicvine": bool}` in `read`; `POST` and `DELETE /api/credentials/omdb` and `/api/credentials/comicvine`.

These operations reach the network, so they run outside any database transaction or lock.

## The sites

Common: HTTPS, 20 s, 4 MB, `User-Agent: ViStudio-Culture/1.0 (personal library)`, never a name or an email. A minimum wait between two requests to the same site.

| `source` | Kind | Search | Details | Wait |
|---|---|---|---|---|
| `OMDb` | film | `https://www.omdbapi.com/?s=&type=movie&y=&apikey=` → `Search[]` (`Title`, `Year`, `imdbID`, `Poster`) | `?i=<imdbID>&plot=full&apikey=` → `Runtime` "155 min", `Genre`, `Director`, `Actors`, `Plot`, `Poster` | 0.2 s |
| `TVmaze` | series | `https://api.tvmaze.com/search/shows?q=` → `[].show` | `https://api.tvmaze.com/shows/<id>?embed[]=seasons&embed[]=crew&embed[]=episodes` | 0.5 s |
| `Open Library` | book, comic | `https://openlibrary.org/search.json?q=&lang=en&limit=10&fields=…` | same address with `q=key:"/works/<id>"`, then `https://openlibrary.org/works/<id>.json` for `description` | 1 s |
| `AniList` | comic | `POST https://graphql.anilist.co`, `Page.media(search, type: MANGA, format_not: NOVEL, isAdult: false)` | `Media(id)` | 2 s |
| `Comic Vine` | comic | `https://comicvine.gamespot.com/api/search/?resources=volume&format=json&query=&api_key=` | `https://comicvine.gamespot.com/api/volume/4050-<id>/?format=json&api_key=` | 2 s |

What was seen on 26 December 2026, to build the fixtures from:

- **Open Library**: the work title can be French (`L’étranger`); with `lang=en`, `editions.docs[0].title` is the English one (`The Stranger`). Use the edition's title, `cover_i` and `publisher`, and the work's `author_name`, `first_publish_year`, `number_of_pages_median`, `series_name`. `description` is a string or `{"value": …}`. Keep only subjects that equal a genre of `CHOICES["genres"]["book"]`, ignoring case. Picture: `https://covers.openlibrary.org/b/id/<cover_i>-L.jpg` (`-M` for `picture`); it redirects to `archive.org`, then to a `*.us.archive.org` host.
- **TVmaze**: a season without date has `episodeOrder: null`; count the season's `episodes` instead, and `episodes: None` when there are none. `summary` is HTML. The creator is in `crew` with type `Creator`, often absent. `status` `Ended` gives airing `Ended`, anything else `Running`. The network is in `network` or `webChannel`.
- **AniList**: `title.english` can be null, then `title.romaji`. `description` contains `<br>`. `volumes` is null while the series runs. Staff roles start with `Story`, `Art` or `Story & Art`. `countryOfOrigin` `JP`, `KR`, `CN` or `TW` gives the type `Manga`.
- **OMDb and Comic Vine** were not tried with a key. Their shapes above come from their documentation: say so in the report, and check them with Flo's keys in step 9. OMDb writes `N/A` for an empty value, and answers `{"Response": "False", "Error": "Movie not found!"}` when nothing matches. Comic Vine gives no reliable writer or artist for a volume: leave them empty; `unit` is `Issue`, `total` is `count_of_issues`.

`link`: `https://www.imdb.com/title/<id>/` for OMDb, the page of the work on the other sites. Hosts allowed for pictures, each with its subdomains: `media-amazon.com`, `static.tvmaze.com`, `covers.openlibrary.org`, `archive.org`, `anilist.co`, `comicvine.gamespot.com`.

Messages: `Add your free OMDb key in Settings to look up films. You can still fill in the card yourself.` · `OMDb refused the key. Check it in Settings, Culture Corn.` · `OMDb's daily limit is reached. Try again tomorrow.` · `<Site> is asking to slow down. Try again in a minute.` · `<Site> did not answer. Try again in a moment.`

### Task 1: keys

- [ ] **Failing tests** (temporary vault, made-up keys): both entries are saved, survive lock and unlock, and are removed; `omdb` must match `[0-9A-Za-z]{6,64}` and `comicvine` `[0-9A-Za-z]{20,64}`, otherwise 400; `read` shows only true or false; the key appears in no answer; the existing entries of the vault are untouched.
- [ ] Add both names to the two lists in `credentials.py`, the routes and `keys`. Pass.

A vault that holds a new entry is refused by older code. Never try this on the real vault, and tell Flo at step 9 before the first real key is saved.

### Task 2: network and pictures

- [ ] **Failing tests**: `test_only_listed_hosts` (`http://`, another host, `https://media-amazon.com.evil.test/`, a redirect to another host: refused); `test_keyed_requests_follow_no_redirect`; `test_errors_never_carry_the_address` (each failure of `request`, with a key in the address: neither the message nor stderr holds the key); `test_not_an_image`, `test_too_large`; `test_same_picture_stored_once`; `test_cover_route` (bad name 404, no session 401, `immutable`); `test_sweep_keeps_used_and_recent_files`.
- [ ] Implement `request` and `culture_pictures`. `sweep` runs when a picture is stored. Pass.

### Task 3: search and details

- [ ] Write one small made-up fixture per site and answer, as Python dictionaries in the test file.
- [ ] **Failing tests**, one per site: the exact work produced, accepted by `culture.clean`. And:
  - `test_english_edition_title`: the fixture of *L’étranger* gives `The Stranger`.
  - `test_same_titles_are_told_apart`: two *The Office* come back with their year and network in `year` and `detail` (Review Focus 4).
  - `test_best_match_first`: `score` is `similarity` plus `.06` when the year is within one, minus `.08` when it is further; an exact title comes before a longer one.
  - `test_only_title_year_and_kind_leave`: the recorded addresses and bodies hold nothing else, apart from the site's own key.
  - `test_one_comic_site_down_does_not_hide_the_others`; all down gives the message of the first (Review Focus 3).
  - `test_film_without_key`, `test_limit_messages`, `test_markup_is_removed_from_summaries`, `test_unknown_source_or_identifier` (`source_id` must match `[A-Za-z0-9]{1,20}`).
  - `test_picture_failure_keeps_the_card`: `details` answers with an empty `cover` and `warning` `The picture could not be downloaded.`
- [ ] Implement `search` and `details`, then the operations. Pass.

### Task 4: refresh

- [ ] **Failing tests**: a third season appears and an episode count grows; ratings, titles and `owned` of the existing seasons, status, progress, title and summary do not change; a comic's `total` grows but never shrinks; a season the site no longer lists stays; a work without a source gives 400 `This card was written by hand, so there is no site to update it from.` (Review Focus 2)
- [ ] Implement `refresh`: network first, then the write inside a transaction on the current row. Pass.
- [ ] Try the three sites that need no key once each by hand, with an ordinary title, and compare with the fixtures.
- [ ] Whole Python suite, tick step 2, commit `Look up films, series, books and comics online`.

**Done when:** every site's answer becomes a valid work in tests, and no key can be found in an answer, a log or an error.
