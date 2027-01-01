# Step 2 — Weather setting, briefing sources, Quest Log

**Goal:** the location in Settings, two briefing sources, the new name.
**Spec:** `../../specs/2027-01-01-vi-studio-notes-design.md` (Weather, Daily Briefing, Quest Log). **Rules:** `00-overview.md`.

### Task 1: the location moves to Settings

**Files:** modify `web/dashboard.js`, `web/dashboard-widgets.js`, `web/app.js`; test `tests-frontend/weather.spec.js`.

**Interfaces — produces:** `placeForm(host, onSaved)` (top level of `dashboard.js`), `openWeatherSettings()` (in `app.js`, beside `openGamesSettings`), widget action `set-location` (permission `weather`).

- [ ] Rewrite `Without a location nothing is asked, and the form saves one`: the tile's `Set location` opens Settings, the Weather card of the Widget library is open with `Location name` focused; saving there makes the tile show the forecast. Add: the weather window has no `Location name` field. See both fail.
- [ ] `bindWidgetLibrary` calls `placeForm` for `weather`; `openWindow` no longer does. `setPlace` uses `set-location`.
- [ ] Tests pass. Commit "Set the weather place in Settings".

### Task 2: Quest Log and Culture Corn in Daily Briefing

**Files:** modify `web/dashboard.js` (`briefingSources`, `briefingText`), `web/dashboard-widgets.js`, `backend/vi_context.py` (`BRIEFING`); tests `tests-frontend/briefing.spec.js`, `tests/test_vi_context.py`.

- [ ] Backend test: `dashboard_preferences` accepts `briefing_sources=["games","culture"]`; `select()` for a "briefing" question returns them when allowed in Vi Core. Fails.
- [ ] Interface tests: both boxes `Quest Log` and `Culture Corn` exist and are unticked by default; ticked, with mocked `/api/games` and `/api/culture`, the lines read `Next: Hades · 3 to play` and `In progress: Severance (S2 E4) · Up next: Akira`; no games file → `No games file chosen.`; empty collection → `Nothing in progress`. A saved list of old ids only stays as it is. With all eight sources the full view lists eight. Fail.
- [ ] Add the ids `games` and `culture` (same ids as Vi Context's sources). "To play" counts as the tile does (`toPlay`); the next game is the row `data.next`. Large tile: `slice` and `ready` use 8 if it fits without overflow, else keep 6.
- [ ] Tests pass. Commit "Brief me on games and culture".

### Task 3: Quest Log

**Files:** modify `web/dashboard-widgets.js`, `web/games.html`, `web/games.js`, `web/app.js`, `web/dashboard.js` (comments and texts), `backend/vi_context.py`, error texts in `backend/games.py`/`app.py` that a user reads; `AGENTS.md`; tests that name "My Games".

- [ ] Test `tests-frontend/games-widget.spec.js`: the tile, its window and the page say `Quest Log`; nowhere `My Games`. Backend test: Vi reads the games for "what is in my quest log" and still for "my games". Fail.
- [ ] Rename visible texts only: ids `games`, routes, keys, file names stay. Label in `vi_context.py` → `Quest Log`; add `quest ?log` to the games pattern.
- [ ] `grep -rn "My Games" web backend` shows only comments or nothing. Inventory. Whole suites. Commit "Call My Games Quest Log". Tick step 2.
