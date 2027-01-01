# Vi Studio development guide

Speak with Flo in French. All product UI text, accessibility labels, errors, and in-app help must be in English. Make source changes and run tests yourself. Back up files before edits and preserve existing behavior, data, and local infrastructure.

## Architecture

- `backend/app.py`: loopback HTTP routes, SQLite state and chat streaming.
- `backend/common.py`: service addresses, `AppError` and the local Ollama call, shared by the modules below. Tests patch a name in the module that uses it.
- `backend/writer.py`, `backend/game_master.py`, `backend/credentials.py`, `backend/web_search.py`: Writer, Game Master narration, encrypted vault and keyring, web search.
- `backend/gm_dossiers.py`, `backend/dossiers/`: Old Republic period content. It holds secret cards and is never served to the page.
- `backend/gm_period.py`: one period turn, using `gm_time.py` (clock, major events), `gm_lore.py` (cards, forbidden words), `gm_intent.py` (what the player refuses, read by the clock and by the scene check in `gm_scene.py`), `gm_start.py` and `gm_names.py` (the draw behind "Your start").
- `backend/gm_plot.py`, `backend/gm_exam.py`: hidden story and chapter summaries, narrator exam. `backend/gm_claude.py`: direct Claude API over standard-library HTTP, with the vault entry `anthropic`. It serves the Game Master, and Claude in the Assistant, Vi widget, Writer edits and capture (`StudioState.assistant_models` lists it after Open WebUI).
- `backend/vi_behaviour.py`: who Vi is told it is in the Assistant and Vi Widget (identity, editable style texts, capabilities and date). A new ability of Vi belongs in `capabilities`.
- `backend/vi_context.py`: what Vi reads in Vi Studio (overview on every message, details on demand) and the one share box for cloud models. A new area of Vi Studio needs a reader and an overview there; hidden Game Master fields are never read.
- Projects and cloud models (`backend/app.py`): the instructions, memory and file excerpts of a project reach a cloud model only when `assistant_project_settings.cloud` is `yes`. While it is empty, `ask_about_project` refuses the turn (409 `project_share_needed`) before anything is saved or sent, and the page asks. The general share box has no effect on it.
- Room for an answer (`leave_room` in `backend/app.py`): a local model shares `CONTEXT` tokens between what it reads and what it writes, so the Assistant and the Vi widget ask Ollama for that context and send only the latest part of a long conversation, keeping `ANSWER_ROOM` free. Without it Ollama uses 4096, stops answers early and silently drops older messages. Other models are sent the whole conversation, without `options`.
- Answers (`message_versions`): each version keeps its `model_id` (empty when unknown), `status` and `cut` (the model stopped at its length limit). `get_chat` shows the ones of the version on screen.
- `backend/games.py`, `backend/game_covers.py`: Quest Log (ids, routes and file names still say `games`). `games.py` reads and writes the user's `GAMES.xlsx` in place (a copy in `<data_dir>/games-backups/` before each write) and keeps the categories, the queue of next games, the last rated ones and the order in which games were finished; `game_covers.py` searches, stores and serves covers (vault entry `igdb`). The games folder is shared with the separate "Mes Jeux" app. Tests use made-up workbooks in temporary folders only, never the real spreadsheet.
- `backend/gm_pictures.py`, `web/gm-pictures.js` (loaded before `game-master.js`): Flo's own Game Master pictures, one per game, era and period (28 places, `SLOTS` and `GM_SLOTS`, same order), kept in `<data_dir>/gm-pictures/` with a 640 px copy, not in the daily backup, never in the repository. The `Pictures` page (Game settings) manages and imports them by file name. `gmPictures.html({world,era,period},{large,cover})` shows the period's picture, else its era's, the game's, the setting's old cover, then a gradient; it reads nothing else of a campaign. With `data-gm-pictures="off"` none is shown or asked for, except on the `Pictures` page.
- `web/games.html`, `web/games.css`, `web/games.js`: the games page, shown by the Dashboard window in a same-origin frame (only this page and `culture.html` allow it; the main page keeps `X-Frame-Options: DENY`). The tile is the `games` record in `web/dashboard-widgets.js`. Design: `docs/superpowers/specs/2026-12-26-games-widget-design.md`.
- `backend/culture.py`, `backend/culture_sources.py`, `backend/culture_pictures.py`: Culture Corn (films, series, books, comics, music albums). `culture.py` holds the rules of a work, its storage in Vi Studio's SQLite database (so in the daily backup), the queue, the CSV export and the one route `/api/culture`; the whole card is saved at once, and only with its latest `rev`. `culture_sources.py` is the only one that reaches the sites (OMDb, TVmaze, Open Library, AniList, Comic Vine, MusicBrainz), never while the database is held: it sends a title, a year and a type, nothing else of the collection. MusicBrainz (albums, no key; each typed word may be in the title or the artist, most pressings first, and a second request for studio albums when more than 100 match) is asked at most once every 1.1 s, and again up to five times over about 12 s when it answers 503 (its own overload, not a limit on this computer); without its releases an album card opens with a warning; covers come from the Cover Art Archive and redirect to `archive.org`. Its year filter takes the bare year, never `1991*`. `culture_pictures.py` keeps posters and covers in `<data_dir>/culture-covers/` (not in the daily backup), only from the hosts of `PICTURE_HOSTS`. Vault entries `omdb` and `comicvine`: both sites want the key in the address, so an address is never logged, returned or quoted in an error. An older Vi Studio cannot open a vault that holds these entries. Tests use made-up works, dummy keys and temporary folders, and never reach a site: they replace `culture_sources.request` or the network under it.
- `web/culture.html`, `web/culture.css`, `web/culture-card.js`, `web/culture-bulk.js`, `web/culture-views.js`, `web/culture.js`: the Culture Corn page, in a same-origin frame like Quest Log, whose stylesheet it loads first. `culture.js` comes last: it holds the helpers and the data; the card and search, the pasted list and the tracking views are in the other three, which only define things. Text goes through `esc()`, and the page's Content-Security-Policy refuses inline scripts. Before its window closes, the Dashboard asks the page (`culture:leave`), which answers `culture:close` or asks about unsaved typing (`culture:asking`); see `framedPages` in `web/dashboard.js`. The tile is the `culture` record in `web/dashboard-widgets.js`. Never change Quest Log for Culture Corn. Design: `docs/superpowers/specs/2026-12-26-culture-corn-design.md`.
- `backend/integrations.py`: fixed-route adapters for Vi Bridge, Open WebUI audio, Kokoro, and local service health. Keep arbitrary process execution out of this module.
- Weather (`fetch_weather` in `backend/vi_context.py`): Open-Meteo counts requests against a daily limit, so the last forecast is kept 10 minutes. The interface tests' server asks it nothing (`VI_STUDIO_WEATHER=off` in `scripts/dev-test-server.sh`); a spec that needs a forecast answers `/api/weather` itself.
- `web/design-system.css`, `web/appearance.js`: the shared look (Aurora). The colors, radii and durations are the `--vi-*` values; the page shown sets `data-space` on `<html>`, which sets `--vi-accent`, and a window sets its own on its root. What covers other content uses `--vi-float`, never `--vi-surface`, which is see-through. Scripts ask `viAppearance.reduced()`, not `matchMedia`, before moving something. Plans: `docs/superpowers/plans/2026-12-26-aurora/`.
- `tests-frontend/inventory.js`, `tests-frontend/inventory.json`: every control of every page. A control that disappears fails `inventory.spec.js`; one that moves gets `movedTo`.
- `tests-frontend/old-styles.spec.js`: a class or id that a stylesheet names and no page draws fails it, as does a color outside the `--vi-*` values. A color kept on purpose goes in its `KEPT` list, with the reason.
- `web/index.html`, `web/app.css`, `web/app.js`: application shell, visual system, and interaction logic.
- `web/writer.js`, `web/notes-widget.js` (loaded before `app.js`) and `web/game-master.js` (after it): Writer, the Quick Note and Vi widget, Game Master. `web/colors.js` (before `writer.js`) holds the colors given to conversations, projects, notes and folders. They share the page's global scope; a new script must be added to `index.html`, to the served files in `backend/app.py`, and to `eslint.config.js`.
- `web/voice-focus.js`, `web/voice-focus.css`: Focus mode of the Assistant's voice chat, laid over the page. It never calls `render()`, which ends the chat, and never starts or stops sound by opening or closing. What the chat is doing (`talkState`), mute and interrupt (`muteTalk`, `unmuteTalk`, `interruptTalk`) are in `web/app.js`; `endTalk(message)` shows an error in Focus.
- `web/shell-autohide.js`: on every page, with a mouse and 701 px or more, the top and bottom bars are hidden until the pointer nears their edge or they are in use (keyboard focus, an open menu or the Watcher; a window opened from the bottom bar does not count). It sets `data-bars`, `data-top-bar` and `data-bottom-bar` on `#app`; `web/shell.css` hides with `transform` and `opacity` only, so Tab still reaches the bars. Away from the Dashboard, `web/shell.css` keeps the page 40 px from both edges, so a bar never covers what is being clicked. A test that clicks a bar uses `tests-frontend/bars.js`. No page draws a scrollbar (`web/design-system.css`, `web/games.css`); scrolling still works.
- `web/timer.js`, `web/timer.css`: the countdown opened by the time of the clock (the date opens the Planner on the month). State in `vi.timer.v1` `{endsAt,left,ringing}` (milliseconds); the time left is always `endsAt - Date.now()`. It is a `popover="manual"` element that moves inside the top modal `dialog` (everything outside one is unclickable) and back to `body`. Code that looks for `:popover-open` leaves `#vi-timer` out. It is moved by dragging the time left or with the arrow keys; `vi.timer.place.v1` `{x,y}` keeps its place as shares (0 to 1) of the free width and height, so it stays inside a window of any size. Tests replace the beep with `window.viTimerBeep`.
- `web/dashboard.js`, `web/dashboard.css`: the Dashboard (tiles, `…` menu, gallery, full views). `web/dashboard-layout.js` computes the places and keeps the layout. `window.viGrid` is the free grid in use: a tile is saved in `vi.dashboard.layout.v3` as `{anchor,x,y}` (steps of 116 × 72 px from the left edge, the right edge or the centre), a place that is taken or outside is shown at the nearest free one without rewriting it, a 220 × 204 px box at the top centre belongs to Vi, and under 700 px the tiles are stacked in the order of their places. `window.viLayout` (sides, `v2`) only gives the default places and the first `v3`; `v1` and `v2` are never written again. Every change of a tile goes through `withPlace` in `web/dashboard.js`. Specs seed a layout with `seedLayout` and read it with `storedLayout` (`tests-frontend/dashboard-settings.js`); a seed written in `v2` counts only while `v3` is absent. `web/widget-blocks.js` draws the closed list of content blocks. `web/dashboard-widgets.js` holds one record per widget and `viDashboard.register`, which checks any record. A widget is data: never HTML or code from a record, and only listed actions. All five load before `app.js`. Design: `docs/superpowers/specs/2026-12-25-dashboard-widgets-design.md`; free grid: `docs/superpowers/specs/2027-01-01-vi-studio-notes-design.md`.
- `tests/test_app.py`: isolated Python regression tests; use temporary directories and dummy credentials.
- `.agents/skills/`: project-specific Codex skills. Read the relevant skill before work in that domain.
- `reference/Vi-Studio.html`: visual and interaction baseline; it is a static mock, not a live implementation.

## Runtime and dependencies

Vi Studio is a manual-start Python development server on `127.0.0.1:8776`; it must not configure autostart. The UI strings stay English. Keep the Aurora look (`DESIGN-SYSTEM.md`): night background, soft rounded panels, one accent per space, floating buttons, no full-width bar; preserve the global Watcher button and right-hand Assistant history, and honor reduced-motion preferences.

Expected local services are Open WebUI on port 3000, Ollama 11434, Vi Bridge 8765, and Kokoro 8880. These are environment expectations; check their real status before reporting them online. The host is Bazzite Linux with KDE Plasma 6 and Wayland. The Bridge source at `~/vi-assistant/main.py` is the authority for Bridge endpoint shapes and allowlists.

## Credentials and actions

- Keep the encrypted local vault as the default. Do not persist passwords or API keys in SQLite, browser storage, logs, URLs, source, or test output.
- System keyring is an explicitly selected alternative. Do not fall back or migrate silently.
- Whisper credentials are backend-only Bearer headers. Bridge credentials are backend-only `X-API-Key` headers.
- Monitoring and application control are separate per-model permissions and default off for new models. Never execute arbitrary shell commands from model output.
- App IDs must come from the live Bridge catalog. Only close apps Bridge marks `full_control`. A Bridge accepted response is not proof of a visible window.
- Voice recordings are memory-only by default; stop tracks, AudioContext, animation frames, and object URLs on all exit paths. Keep speech local to Open WebUI Whisper and Kokoro.

## Diagnosis and tests

Start with read-only checks and follow the request path from UI to backend to upstream. Do not infer sandbox restrictions are host outages. Preserve the original widget and all user data. Never print real API keys, master passwords, audio content, or authorization headers.

Run from this directory:

```sh
python3 -m unittest discover -s tests -v
python3 -m py_compile backend/app.py backend/integrations.py
```

Mocks prove adapter behavior only. Confirm live Open WebUI tool format/version, Bridge actions, Whisper, Kokoro, microphone permissions, and visual behavior in the actual user session before claiming end-to-end success. Record any sandbox or missing-runtime blocker accurately.

## Required development workflow

For every reported issue or implementation change, follow this sequence:

1. Inspect the existing implementation.
2. Reproduce the reported issue.
3. Identify the root cause.
4. Implement the correction.
5. Launch or restart the application.
6. Test the actual user interaction in the isolated Playwright Chromium profile.
7. Inspect sanitized browser console and network errors.
8. Run the backend regression tests.
9. Verify the visual result, including a Dashboard screenshot when relevant.
10. Report only confirmed results and name any environment blocker.

Never declare frontend functionality operational based exclusively on Python tests or mocked DOM tests. Use the `scripts/` development commands and the separate `.dev-data/` database for browser checks. Do not copy production credentials or conversations into the test profile/database.

Writer and Game Master are implemented; the Builder page (`library` route) is still a placeholder. Keep document and RPG state local and deterministic as documented in their skills.
