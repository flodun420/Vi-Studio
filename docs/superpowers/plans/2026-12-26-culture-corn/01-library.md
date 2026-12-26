# Step 1: the library

**Model: Sonnet.** Read `00-overview.md` and the spec first.

**Goal:** store works, apply the rules, answer on `/api/culture`. Nothing on screen yet.

**Start:** `git status --short` shows only the Culture Corn spec and plans, or nothing. Then `git fetch origin && git switch -c feat/culture-corn origin/master`. If the spec and plans are not committed yet, they are the first commit: `Plan the Culture Corn widget`.

**Files:**
- Create: `backend/culture.py`, `tests/test_culture.py`
- Modify: `backend/app.py` (both import lines, `GET` and `POST /api/culture` beside `/api/games`)

**Interfaces produced:**

```python
KINDS = ("film", "series", "book", "comic")
STATUSES = ("todo", "doing", "done", "dropped")
FORMATS: dict[str, tuple[str, ...]]      # by kind, exact words of the spec
CHOICES: dict                            # {"statuses", "formats", "genres", "types", "units", "airing", "seen"} for the page

class CultureError(Exception):           # (message, status=400)

def schema(db) -> None
def clean(raw, kind) -> dict             # a checked work without id, rev, updated
def progress(work) -> str                # "S2 E4" | "Vol. 7" | "Issue 12" | "p. 120 of 736" | "p. 120" | ""
def step_label(work) -> str              # "+1 episode" | "+1 volume" | "+1 issue" | ""
def read(state) -> dict
def change(state, data) -> dict
```

Operations of `change`:

| `op` | Other fields |
|---|---|
| `add` | `work` |
| `save` | `id`, `rev`, `work` |
| `delete` | `id`, `rev` |
| `status` | `id`, `status` |
| `step` | `id` |
| `page` | `id`, `page` |
| `next` | `id`, and `remove: true` or `at: int` |

**Storage:** `culture_works(id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, rev INTEGER NOT NULL, updated REAL NOT NULL, queue INTEGER, body TEXT NOT NULL)`; `body` is the JSON of `clean`. Created by `schema(db)` at each use, as in `backend/loulou.py`. Changes run inside `BEGIN IMMEDIATE`.

`CHOICES["genres"]`: film and series `Action, Adventure, Animation, Comedy, Crime, Documentary, Drama, Family, Fantasy, History, Horror, Musical, Mystery, Romance, Science fiction, Thriller, War, Western`; book `Adventure, Biography, Classics, Crime, Essay, Fantasy, Historical fiction, History, Horror, Humor, Mystery, Philosophy, Poetry, Romance, Science fiction, Thriller, Young adult`; comic `Action, Adventure, Comedy, Crime, Drama, Fantasy, Historical, Horror, Humor, Mystery, Romance, Science fiction, Slice of life, Superhero, Thriller`. They are suggestions: another genre is accepted.

### Task 1: a checked work

- [ ] **Write the failing tests** in `tests/test_culture.py`, class `Clean`:
  - `test_a_title_is_enough`: `clean({"title": " Dune "}, "film")` gives title `Dune`, status `todo`, `rating` and `year` `None`, `owned == []`, `parts == []`, and every field of the film table.
  - `test_refusals`, one `subTest` each: empty title, 301 characters, unknown kind, status `seen`, rating `10.5`, `8.3`, `True` and `NaN`, year `999`, owned `["EPUB"]` on a film, a text of 4,001 characters, 13 genres, negative page, 301 parts, two parts with the same number, `source_id` longer than 100, `link` that is not `https://`.
  - `test_dates_may_be_a_year_or_nothing`: `""`, `"2012"` and `"2012-05-03"` pass for `started` and `finished`; `"2012-13-01"` and `"May"` are refused.
  - `test_unknown_fields_are_dropped`: an `isbn` key and a film's `pages` do not come back.
  - `test_cover_name_is_strict`: `""` and `<20 hex>.jpg` pass, `../a.jpg` and an address are refused.
- [ ] Run `python3 -m unittest tests.test_culture -v`; expected: import error, then failures.
- [ ] Implement `CHOICES`, `FORMATS`, `CultureError`, `clean`. Duplicate `owned` and `genres` are kept once, in order. Run again: pass.

### Task 2: progress and `+1`

- [ ] **Failing tests**, class `Progress`:
  - `test_progress_words`: the six results listed above, and `""` when nothing is reached.
  - `test_next_episode_crosses_a_season`: parts 1 (9 episodes) and 2 (10), at S1 E9, then `step` gives S2 E1.
  - `test_an_unaired_season_is_not_entered`: parts 2 (10 episodes) and 3 (`episodes: None`), at S2 E10: `step_label` is `""` and `op: step` is refused with 409 and `The last known episode is already reached.` (Review Focus 2).
  - `test_without_seasons_episodes_are_counted_freely`: no parts, S1 E40 gives S1 E41.
  - `test_volumes_stop_at_the_total`: `reached` 7 of `total` 7 has no step; `total: None` always has one.
  - `test_first_step`: a series at 0 gives S1 E1, a comic gives `Vol. 1`; a `todo` work becomes `doing`, with today in `started`.
  - `test_no_step`: films, books, and any work `done` or `dropped`.
- [ ] See them fail, implement `progress`, `step_label` and the `step` operation, see them pass.

### Task 3: saving and the rules

- [ ] **Failing tests**, class `Library`, on `StudioState` in a temporary folder:
  - `test_add_then_read`: the work comes back whole, `rev == 1`, `added` is today, 32 hex `id`; the work is still there with a new `StudioState` on the same folder.
  - `test_an_old_viewing_keeps_its_date`: `add` with status `done` and `finished` `""`, then `"2012"`: both stay as written, `times == 1` (Review Focus 1).
  - `test_status_button_stamps_today`: `op: status` to `done` writes today and `times` 1; back to `doing` keeps the date; `done` again writes today and `times` 2. To `doing` fills an empty `started` only.
  - `test_saving_the_form_counts_a_new_time`: a `save` that goes from `doing` to `done` with unchanged `times` adds one; with a changed `times` keeps what was typed.
  - `test_a_stale_card_is_refused`: `step`, then `save` with the old `rev`: 409, `This card changed since it was opened. Reload it and try again.`, and the stored work still has the step (Review Focus 5). Same for `delete`.
  - `test_page`: `op: page` to 120 of 736 starts the book; 737 is refused.
  - `test_kind_cannot_change` on `save`.
  - `test_unknown_work`: 404, `This work no longer exists.`
- [ ] See them fail, implement `read` and `change`, see them pass.

### Task 4: the queue

- [ ] **Failing tests**, class `Queue`: `next` adds at the end; `at: 0` moves to the front; `remove` takes out; a work that is not `todo` is refused with `Only a work to discover can be up next.`; `status`, `step`, `save` to another status and `delete` all take it out of the queue; places stay 0, 1, 2 without a hole.
- [ ] Implement, pass.

### Task 5: the route

- [ ] **Failing tests**, class `Routes(RouteCase)` from `tests/test_routes20.py`: `GET` answers 200 with `works`, `queue`, `today`, `choices`; `POST` `add` answers 200; an error keeps its status and message in `error.message`; a request without the session cookie gets 401; a locked vault gets 428 (see the same test in `tests/test_games.py`); `op: "drop"` gives 400 `Unknown action.`
- [ ] Add the routes on the model of `/api/games`. Run the whole Python suite: all pass.
- [ ] Tick step 1 in `00-overview.md`, commit `Keep films, series, books and comics in the library`.

**Done when:** a work of each kind can be added, moved forward, finished, queued and deleted by requests, and the whole Python suite passes.
