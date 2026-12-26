# Culture Corn Implementation Plan: overview

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans on **one step file per conversation**, without subagents. Steps use checkbox (`- [ ]`) syntax. Read this file, the spec, then only the step you were given.

**Goal:** a Dashboard widget and a large window that keep Flo's films, series, books and comics, as My Games does for games.

**Architecture:** works live in Vi Studio's SQLite database, behind one route `/api/culture`. Lookups on outside sites are in their own module. A page of its own, shown in a same-origin frame, reuses the stylesheet of My Games. The widget is one more data record on the Dashboard.

**Tech Stack:** Python standard library, SQLite, plain JavaScript, `unittest`, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-26-culture-corn-design.md`. The spec wins over the plans.

## Steps and models

One step at a time, in this order. Vi Studio works after each one.

| # | File | Builds | Model | Why this model |
|---|---|---|---|---|
| 1 | `01-library.md` | Works, rules, storage, route | **Sonnet** | Rules are fully written; ordinary Python with tests |
| 2 | `02-online-sources.md` | Lookups, pictures, keys in the vault | **Opus** | Touches the vault, secret keys and five outside sites |
| 3 | `03-settings-and-export.md` | Settings card, CSV export | **Haiku** | Short; copies two patterns that already exist |
| 4 | `04-window-and-cards.md` | The page: Collection and cards | **Opus** | Largest screen; everything after it builds on it |
| 5 | `05-add-a-list.md` | Paste a list of titles | **Sonnet** | One contained screen, many small cases |
| 6 | `06-tracking-views.md` | In progress, Up next, Timeline, Stats, What's next? | **Sonnet** | Adapts views that My Games already has |
| 7 | `07-dashboard-widget.md` | The tile in three sizes | **Sonnet** | Follows the My Games tile closely |
| 8 | `08-vi-reads.md` | Vi reads the collection | **Sonnet** | Small, but decides what a cloud model may see |
| 9 | `09-final-check.md` | Whole-branch review, live try with Flo | **Opus** | Judgement over all the steps |

If Haiku or Sonnet fails the same test three times for the same reason, stop and tell Flo to reopen the step one model higher.

## Global Constraints

1. **English everywhere on screen**: interface, errors, accessible names, looked-up data. Answers to Flo are in French.
2. No new dependency. No personal path, name or email in the repository or in a request to a site.
3. **My Games does not change**: `backend/games.py`, `backend/game_covers.py`, `web/games.html`, `web/games.css` and `web/games.js` are read, imported or loaded, never edited.
4. The spec is approved: no new brainstorming or plan. If a missing decision changes what Flo will see, ask one question.
5. **Start check**: `git branch --show-current` gives `feat/culture-corn`, `git status --short` is empty, the earlier steps are ticked below. Otherwise stop and say so. Step 1 has its own start.
6. **Backup** each existing file into `backups/culture-step-N/` before editing it.
7. **Test first**: write the test, see it fail for the right reason, then code.
8. **No real request to an outside site in a test**, and only made-up works and keys in temporary folders.
9. Never touch the server on port 8776 or `~/.local/share/vi-studio`. Screen trials use the development server: `bash scripts/npm.sh run dev:restart` (port 8778).
10. Text reaches the page through `esc()` in `culture*.js`, and through `textContent` elsewhere.
11. A new web file goes into the served files of `backend/app.py`, `eslint.config.js` and the `lint` command of `package.json`.
12. Commands:

    ```bash
    bash scripts/test-backend.sh
    bash scripts/npm.sh run lint
    VI_TEST_PORT=9941 PATH="$PWD/.tools/node/bin:$PATH" PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/ms-playwright" node_modules/.bin/playwright test tests-frontend/culture-page.spec.js
    ```

    Take a new port for each run: `.dev-data/test-<port>` must not exist yet. Never stop the program on port 8777.
13. **End of a step**: all tests pass, screenshots looked at, console without errors, the step ticked below with two lines for the next one, and one local commit of the step's files only. No push, no pull request. Say what was not verified.

## Names shared by all steps

A **work**, as `/api/culture` gives it:

```json
{"id": "32 hex", "rev": 1, "kind": "series", "title": "Severance", "year": 2022,
 "genres": ["Drama"], "summary": "", "cover": "", "status": "doing", "rating": 9,
 "review": "", "recommended_by": "", "added": "2026-12-26", "started": "2026-12-26", "finished": "",
 "times": 0, "owned": ["Blu-ray 4K"], "source": "TVmaze", "source_id": "44933", "link": "https://www.tvmaze.com/shows/44933/severance",
 "fields": {"creator": "", "network": "Apple TV", "runtime": 49, "airing": "Running", "season": 2, "episode": 4},
 "parts": [{"number": 1, "title": "", "episodes": 9, "rating": null, "owned": true}],
 "updated": 1798300000.0, "progress": "S2 E4", "step": "+1 episode"}
```

| Kind | `fields` |
|---|---|
| `film` | `director`, `cast`, `runtime`, `saga`, `seen` |
| `series` | `creator`, `network`, `runtime`, `airing`, `season`, `episode` |
| `book` | `author`, `publisher`, `pages`, `page`, `cycle`, `cycle_number` |
| `comic` | `type`, `writer`, `artist`, `publisher`, `unit`, `total`, `reached`, `airing` |

- Words are strings, `""` when empty. `runtime`, `pages`, `total`, `cycle_number` are whole numbers or `null`. `season`, `episode`, `page`, `reached` are whole numbers, 0 when nothing is read or watched.
- `progress` and `step` are computed by the server and never saved. `step` is `""` when no `+1` applies.
- `parts` is empty for films and books.
- `GET /api/culture` gives `{"works", "queue", "today", "choices", "keys"}`. `queue` is a list of ids, first to come first. `keys` arrives in step 2.
- Every change is `POST /api/culture` with `op`. Except for lookups, the answer is the same as the `GET`, plus `"id"` of the changed work.

## Review Focus

1. A work finished years ago, with only a year or no date at all: saved as is, never stamped with today (step 1).
2. A running series caught up to its last known episode: `+1` stops instead of inventing an episode, and `Update from TVmaze` brings the new season without losing ratings (steps 1 and 2).
3. A site down, slow or over its limit while a card is being written: a clear message, and what Flo typed stays (steps 2 and 4).
4. Two works with the same title, such as the two *The Office* or a book and its film: told apart in the search, the collection, the queue and Vi's answers (steps 2, 4 and 8).
5. The window left open on a card while the tile adds `+1`: saving is refused, nothing is overwritten, and the typed text can still be copied (steps 1 and 4).

## Progress

- [x] 1. Library
  - For step 2: `change` runs each entry of `OPERATIONS` inside `BEGIN IMMEDIATE`, so lookups must be handled before that transaction (a slow site must not lock the database); `keys` is still to add to `read`.
  - For step 2: `clean` refuses, never trims: cut looked-up text to 300 characters (names, titles), 60 (a genre) and 4,000 (summary), number seasons and volumes from 1 (no season 0), and give `None` for an unknown episode count.
- [x] 2. Online sources
  - For step 3: `keys` in `GET /api/culture` is only `{"omdb": bool, "comicvine": bool}`. A badly formed key gives 400 `Check the OMDb key.` or `Check the Comic Vine key.`; without a usable vault, saving gives 503 with a message to show as it is.
  - For step 3: OMDb and Comic Vine were never tried with a real key, and a vault holding one is refused by older code: tests use a temporary vault and made-up keys only.
- [x] 3. Settings and export
  - For step 4: `openCultureSettings()` is in `web/app.js` but nothing calls it yet; the window's Settings button must call it, as My Games does through its `games:settings` message.
  - For step 4: the export is `GET /api/culture/export.csv` (file `Culture-Corn.csv`), sorted by type then title, with the header written without spaces after the commas and the status words of the spec.
- [x] 4. Window and cards
  - For step 5: `send` tells the Dashboard after every change; for one message at the end of a list, call `ask(body)` for each work, then `apply(data)` and `tell('culture:changed')` once. `readQuery` (title and year), `already`, `payload` and `toggles` are in `web/culture-card.js`.
  - For step 5: load `culture-bulk.js` before `culture.js`; it only defines functions, with its events bound in one that `culture.js` calls at its end, like `bindCard()`. The page has a Content-Security-Policy: no inline script or `onclick` in the HTML.
- [x] 5. Add a list
  - For step 6: works added from a list are often `done` with `finished` empty (and `times` 1), sometimes with a title alone (no year, cover or person): Timeline and Stats must take both as they are. `.dev-data/manual` holds examples.
  - For step 6 and 7: `web/culture.js` asks `bulkDirty()` beside `dirty()` before leaving (address, reload, Escape); the window's `Close` button (step 7) must ask for both.
- [x] 6. Tracking views
  - For step 7: `#next` opens Up next; the five views are in `web/culture-views.js` and redraw through `apply()`, so a change the Dashboard makes while the window is open is not seen until the page changes something itself.
  - For step 7: the window's `Close` button must ask for `pagesDirty()` (a page typed in In progress and not saved) beside `dirty()` and `bulkDirty()`.
- [x] 7. Dashboard widget
  - For step 8: the tile (`culture` in `web/dashboard-widgets.js`) reads in progress = status `doing`, latest `updated` first; next = first of `queue`; finished = status `done` or a `finished` date. Vi's overview should say the same.
  - For step 9: the window asks before closing (`culture:leave`, `unlessUnsaved` in `web/culture.js`) for a changed card, pasted rows and typed pages; a list pasted but not yet searched is still dropped without a question, as by the page's own Close. `culture-bulk.spec.js` now presses Discard before Settings. `Save` in that question on a card not yet added adds it and leaves the window open.
- [x] 8. Vi reads
  - For step 9: Vi reads details only for the phrasings in `QUESTIONS["culture"]` (`my films`, `which series am I watching`, `what should I watch`, `quoi lire`…); a title alone (`what did I think of Dune?`) gives only the overview, as for games. `mes mangas` keeps comics typed Manga or left untyped.
  - For step 9: no real model was called; try real questions with Flo (local model, then a cloud model with the share box off and on). `vi_context` reads through `culture.collection`, which never touches the credential store.
- [x] 9. Final check
  - Flo used it on real works with a real OMDb key and said that everything works. Not confirmed one by one: Comic Vine with a key, and a question in French to a real model after the last correction. The final name is still to be chosen.
