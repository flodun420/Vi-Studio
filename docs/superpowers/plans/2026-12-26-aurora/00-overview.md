# Aurora Implementation Plan: overview

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans on **one step file per conversation**, without subagents. Steps use checkbox (`- [ ]`) syntax. Read this file, the spec, then only the step you were given.

**Goal:** give every page of Vi Studio the same finished look, one color per space, without losing a single function.

**Architecture:** the shared values (colors, radii, motion) live in `web/design-system.css`; the space shown sets `data-space` on `<html>`, which sets the accent. Each step restyles one area in the stylesheet that already owns it and removes the old rules it replaces. An inventory of every control, recorded before the first style change, is checked after each step.

**Tech Stack:** plain HTML, CSS and JavaScript, Python standard library, `unittest`, Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-26-aurora-design.md`, approved by Flo on 2026-12-26. The spec wins over the plans and over the mockups.

## Before step 1

The audit fixes (`docs/superpowers/plans/2026-12-27-audit-fixes/`) come first and are merged into `master`. They change behavior; Aurora changes the look only.

## Steps and models

One step at a time, in this order. Vi Studio works after each one.

| # | File | Builds | Model | Why this model |
|---|---|---|---|---|
| 1 | `01-baseline-and-foundation.md` | Inventory, first measures, shared values | **Opus** | Everything after it leans on it |
| 2 | `02-navigation-and-floating-buttons.md` | Floating pages pill, floating bottom buttons | **Opus** | Watcher, music, saved order and small windows meet here |
| 3 | `03-dashboard.md` | Tiles, message bar with the model | **Sonnet** | Tiles are data; well covered by tests |
| 4 | `04-vault.md` | Sign-in screen and its transition | **Sonnet** | One contained screen |
| 5 | `05-windows.md` | Every floating window and dialog | **Sonnet** | Long but repetitive |
| 6 | `06-assistant.md` | Reading column, history, message bar | **Sonnet** | One page; the logic does not change |
| 7 | `07-voice-focus.md` | Focus mode of the voice chat | **Opus** | Microphone, playback and keys at the same time |
| 8 | `08-gm-pictures.md` | Flo's pictures: storage, page, import | **Sonnet** | Rules are fully written; copies the Culture Corn pictures |
| 9 | `09-gm-home-and-creation.md` | Home, creation steps | **Sonnet** | Mostly layout |
| 10 | `10-gm-session.md` | Session, picture banner | **Opus** | Movable panels and hidden information |
| 11 | `11-writer.md` | Writer home, lists, editor | **Sonnet** | Layout; the tests on Writer are many |
| 12 | `12-settings-and-builder.md` | Settings, three preferences, Builder page | **Sonnet** | Layout and one search |
| 13 | `13-final-check.md` | Old styles removed, guide, review, live try | **Opus** | Judgement over all the steps |

Steps 1 and 2 come first. 7 needs 6; 9 and 10 need 8; 13 needs all. The others may change order, never run at the same time.

If Sonnet fails the same test three times for the same reason, stop and tell Flo to reopen the step with Opus.

## Global Constraints

1. **English everywhere on screen**: interface, errors, tooltips, accessible names. Answers to Flo are in French.
2. No new dependency, no downloaded font, no personal path, name or picture in the repository.
3. The spec is approved: no new brainstorming or plan. If a missing decision changes what Flo will see, ask one question.
4. **Start check**: `git branch --show-current` gives `feat/aurora`, `git status --short` is empty, the earlier steps are ticked below. Otherwise stop and say so. Step 1 has its own start.
5. **Backup** each existing file into `backups/aurora-step-N/` before editing it.
6. **Test first**: write the test, see it fail for the right reason, then change the code. A test of an old color may change; a test of a function may not.
7. **No control is lost.** `tests-frontend/inventory.spec.js` passes at the end of each step. A control renamed or moved on purpose gets its new place in the inventory, and is listed in the report to Flo.
8. Never change: `vi.dashboard.layout.v2`, `vi-status-order`, the routes, the ids and `data-act`, `data-wact`, `data-route` names, the saved data of any page. For My Games and Culture Corn, only `web/games.css` and `web/culture.css` change.
9. **Colors**: use the shared values below, never a new literal color, except the eight item colors, Vi's portrait and a picture's gradient. The accent is for the selection, the main action, the keyboard focus and the background glow only. Text on a filled accent is `var(--vi-on-accent)`.
10. Text contrast of at least 4.5, measured with `contrasts()` from `tests-frontend/contrast.js`.
11. Interactions last 150 to 250 ms, a page change 300 ms at most. No `backdrop-filter` on anything always on screen. Only Vi's orbits run without end.
12. Sizes to check: 2560, 1920, 1366 and 700 px wide, and 125% zoom (test it as the width divided by 1.25: 2048, 1536, 1093, 560).
13. Never touch the server on port 8776, any port Flo uses, or `~/.local/share/vi-studio`. Screen trials use the development server: `bash scripts/npm.sh run dev:restart` (port 8778).
14. A new web file goes into `web/index.html`, the served files of `backend/app.py`, `eslint.config.js` and the `lint` command of `package.json`.
15. Commands:

    ```bash
    bash scripts/test-backend.sh
    bash scripts/npm.sh run lint
    VI_TEST_PORT=9951 PATH="$PWD/.tools/node/bin:$PATH" PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/ms-playwright" node_modules/.bin/playwright test tests-frontend/shell.spec.js
    ```

    Take a new port for each run: `.dev-data/test-<port>` must not exist yet. Without `PLAYWRIGHT_BROWSERS_PATH` every test fails in 2 ms: that is the missing browser, not the code. The whole suite takes about 12 minutes: split the spec files into three groups, each on its own port, at the same time.
16. **End of a step**: all tests pass, screenshots looked at, console without errors, the step ticked below with two lines for the next one, and local commits of the step's files only. No push, no pull request. The report to Flo gives: what changed, controls moved, tests passed, failed or not run, screenshots, what was not verified.

## Names shared by all steps

Made in step 1, in `web/design-system.css`:

| Name | Value |
|---|---|
| `--vi-bg` | `#090A14` |
| `--vi-text`, `--vi-muted` | `#E9EBF5`, `#9DA4B9` |
| `--vi-surface` | `rgb(255 255 255 / 5%)`: a panel laid on the page |
| `--vi-float` | `#151620`, opaque: whatever covers other content (window, menu, dialog) |
| `--vi-surface-raised` | `#1A1B24`, opaque: a control or a row under the pointer |
| `--vi-border` | `rgb(255 255 255 / 8%)` |
| `--vi-accent`, `--vi-on-accent` | the space's color, `#090A14` |
| `--vi-error`, `--vi-success` | `#FF98A4`, `#7FE0A8`, the same in every space |
| `--vi-radius-panel`, `--vi-radius-control`, `--vi-radius-tile`, `--vi-radius-tile-small` | `20px`, `14px`, `24px`, `20px` |
| `--vi-fast`, `--vi-page` | `200ms`, `300ms` |
| `--vi-glow` | a fixed radial gradient of the accent at 14% |

`data-space` and its accent:

| `data-space` | Accent | Where |
|---|---|---|
| `dashboard` | `#9385F8` | `<html>` |
| `assistant` | `#65DED4` | `<html>`, the Vi window |
| `writer` | `#BE9AF7` | `<html>`, Quick Note |
| `game-master` | `#EBA66B` | `<html>` |
| `library` (Builder) | `#709EFF` | `<html>` |
| `settings` | `#A7B5CA` | `<html>` |
| `planner` | `#83CBA7` | the Planner and Tasks window |
| `loulou` | `#77E6CD` | the LouLou window |

`render()` in `web/app.js` sets `document.documentElement.dataset.space = state.route`. A window sets its own `data-space` on its root.

`web/appearance.js` (step 1), loaded in the head before the first paint, without `defer`:

- `viAppearance.get()` gives `{motion: boolean, solid: boolean, pictures: boolean}`, by default `{motion: false, solid: false, pictures: true}`; `motion: true` means *reduce animations*.
- `viAppearance.set(patch)` saves to `localStorage['vi.appearance']`, updates `<html>` and sends the event `vi:appearance` on `document`.
- `viAppearance.reduced()` is true when the preference or the system asks for less motion. Scripts call it instead of `matchMedia`.
- On `<html>`: `data-motion="reduced"`, `data-panels="solid"`, `data-gm-pictures="off"`, each absent by default.

## Review Focus

1. A window opened over a page: it must stay readable, never see-through, whatever is behind it (steps 1 and 5).
2. The last field of a long form, or the last line of a document, with the floating buttons above it (steps 2, 6, 11 and 12).
3. A narrow window: a floating button that wraps, overlaps its neighbor or leaves the screen (step 2).
4. Focus mode entered while the microphone is still starting, or left while Vi is answering (step 7).
5. An old campaign, without an era or a period, or whose names no longer exist: a picture or a gradient, never a broken image (steps 8 to 10).

## Progress

- [x] 1. Baseline and foundation
  - Graphics card measured on 2026-12-31, old look and step 1: no difference. Figures, method and the accepted difference (+2 points at rest, +100 MB) are in `baseline.md`.
  - The shared values are in `web/design-system.css`. The top and bottom bars still have their old colors (`--shell-bg` in `web/shell.css`). Run `inventory.spec.js` after each change.
- [x] 2. Navigation and floating buttons
  - `--dock-space` (`web/shell.css`, on `:root` because the music and Logs windows are outside `#app`) is 50px, 90px under 520px wide, set by media queries only. Scripts read it with `dockSpace()` (`web/app.js`). End a page or a window above it, never with a fixed number.
  - The Dashboard lost its own background, which drew the bars again: it now shows the common glow. The tiles and the message bar keep their old colors, for step 3. `tests-frontend/floating.spec.js` checks the buttons at every width.
- [x] 3. Dashboard
  - Tiles use `--widget-color` (`web/dashboard.css`), neutral at rest; no filled button in a tile. The gallery, tile menu, Weather and Briefing windows are opaque `--vi-float`. `tests-frontend/dashboard-look.spec.js` checks them.
  - `composerParts.start` is now the `Add` menu and `composerParts.model` the model select: step 6 reuses both. A tile also has a button named `Add` (Culture Corn), so scope tests to the message bar.
- [x] 4. Vault
  - `viFlight()` (`web/app.js`) flies the sign-in V to `.daily-hologram` with `#app` at opacity 0; step 5 must not give `#app` an opacity or a transform of its own. `#entry-eye` shows the password.
  - A window added in step 5 is not seen during the flight. `tests-frontend/entry-transition.spec.js` and `entry-screen.spec.js` check the screen.
- [x] 5. Windows
  - One block at the end of `web/app.css` gives every window the float surface, the 20px radius and one close button; `games.css` writes the shared values again, and `dashboard.js` copies `data-motion` and `data-panels` into the frames. `tests-frontend/windows-look.spec.js`, `windows-frames.spec.js` and `windows-behaviour.spec.js` check them.
  - Step 6: the Assistant's `.ask-`/`.vi-message` colors changed with Vi's window; Logs docked in the Assistant too. Present behaviour pinned, not changed: a note window loses its place after a reload, and the Logs window's title is hidden, so only its edges move it.
- [x] 6. Assistant
  - `.chat-column` (at most 900px) holds the head, Vi, the messages and the bar; step 7 opens Focus from `#talk-banner`, inside it. The bar is `.dashboard-compose` with `#assistant-model`; its styles are at the end of `web/app.css`, checked by `tests-frontend/assistant-look.spec.js`.
  - Left as found: tables show as lines of text; the message field has its own line, first in the bar (Flo, 2026-12-31); `dashboard-tiles` and `vicontext20` failed once under load. Every spec shares one database, as on GitHub: reset `selected_model` after a test that chooses a model, and never rerun `writer-icons` on a used port (it imports the same picture). Whole suite on one database after step 6: 746 passed, 1 skipped.
- [x] 7. Voice focus
  - `web/voice-focus.js` (`viFocus`) covers the page with every other child of `<body>` inert, except dialogs and `#toast`; `talkState()`, `muteTalk()`, `unmuteTalk()` and `interruptTalk()` are in `web/app.js`. An error ends the chat and stays written in Focus until the next action. `tests-frontend/voice-focus.spec.js` checks it; whole suite: 777 passed, 1 skipped.
  - Tried live by Flo on 2026-12-31 with the real microphone: it works. Speaking over Vi does not stop it, a click on Vi does; Flo declined an interruption by voice. After a microphone error the message bar works again at once (Flo, 2026-12-31); on the Dashboard the message then stands above the bar.
- [x] 8. Game Master pictures
  - `gmPictures.html({world,era,period},{large,cover})` (`web/gm-pictures.js`) draws any picture; `gameBanner()` in `web/game-master.js` wraps it (empty when pictures are off). Steps 9 and 10 use `{large:true}` for the resume card and the session banner, with a campaign's `setup.world`, `setup.era[0]` and `setup.profile.period`.
  - Campaigns and covers are shared through the server: a test clears them first (`gm-pictures.spec.js`). The open `Game settings` menu covers the game cards, so close it before clicking `New Game`. Whole suite: 792 passed and 1 skipped, plus `assistant-answers` failing once under load and passing alone.
- [x] 9. Game Master home and creation
  - Step 10: the shared Game Master button, field and card rules (end and top of `#gm-root` in `web/shell.css`) are amber and use the shared values; only `.primary` is filled, one per view. The session still has its old panel colors. `Resume` on the home is now `Continue` (inventory, `movedTo`).
  - `gameBanner(world,era,period,cover,large)` draws the session banner; `creationSteps(f)` gives the steps. Found, not changed: in `Edit campaign` the Gender list shows single letters (`pickFor` with `genders`, plain strings).
- [x] 10. Game Master session
  - From 1121px wide and 640px high the session fills the page: each column scrolls and the action field stays in sight; narrower, one page with the story first. `sessionHead(c)` draws the banner, `c.panelFolds.Banner` folds it. A session redraw keeps the picture and the scroll of `.gm-play`. `tests-frontend/gm-session.spec.js` checks it all, secrets first.
  - Step 11: only one `.primary` a view also holds in a session (a pending check takes it from `Play action`). `tests/gm_live.cjs` runs `game-master.js` in Node with a made-up `window`: a new global read while drawing must be added there.
- [x] 11. Writer
  - The counts are in the sidebar (`libraryCounts`, `web/writer.js`), the home reads the last text after it is drawn, and Writer's colors are the shared values; the folded scene details are kept in `vi.writer.detailsFolded`. `tests-frontend/writer-look.spec.js` checks it; whole suite: 848 passed, 1 skipped.
  - Step 12: `#notes .line span` (in `web/app.css`) is gone; a selector with `:not(.danger)` is not a danger rule. The nav buttons are named `Projects, 3 projects`, so match them by `data-wact` or by the start of the name.
- [x] 12. Settings and Builder
  - A card's value is `foldValue(card,text)` (`web/app.js`), drawn by CSS from `data-value`, so a summary's text and name stay its title; give it only fixed words, counts or a date. The search reads titles, labels and help texts (`SEARCHED`, `UNSEARCHED`). `tests-frontend/settings-look.spec.js` checks it, privacy first.
  - Step 13: the tabs now move with up and down arrows. Old rules of `.settings-group`, `.settings-tablist` and `.builder-layout` are gone; `settings()` still draws the groups that `organizeSettingsTabs` takes apart.
- [x] 13. Final check
  - Measures in `baseline.md`: within the agreed limit. Live try closed by Flo on 2027-01-01, after corrections to the Game Master home and session, the width of Assistant and Writer, and the place of Vi.
  - Left aside: a longer waiting line for the server (`request_queue_size`), and the words "Choose a edition" (Dungeons & Dragons).
