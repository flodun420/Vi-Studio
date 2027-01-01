# Vi Studio notes — overview

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. One step per conversation, in order. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Flo's notes of 2027-01-01.

**Architecture:** changes inside the existing pages and widgets; two new scripts (`web/shell-autohide.js`, `web/timer.js`); the free grid is a new `window.viGrid` beside `window.viLayout`, which stays for the default places and the migration.

**Tech Stack:** plain JavaScript and CSS, Python standard library, SQLite, Playwright.

**Spec:** `docs/superpowers/specs/2027-01-01-vi-studio-notes-design.md` — read it before your step.

## Steps and models

| Step | File | Model | Done |
|---|---|---|---|
| 1 | `01-tasks-loulou.md` | Sonnet 5.6 · Medium | [x] |
| 2 | `02-weather-briefing-quest-log.md` | Sonnet 5.6 · Medium | [x] |
| 3 | `03-culture-timeline-favorites.md` | Sonnet 5.6 · Medium | [x] |
| 4 | `04-culture-music.md` | Sonnet 5.6 · Medium | [x] |
| 5 | `05-bars.md` | Sonnet 5.6 · Medium | [ ] |
| 6 | `06-calendar-timer.md` | Sonnet 5.6 · Medium | [ ] |
| 7 | `07-grid-engine.md` | Opus 5.6 · Medium | [ ] |
| 8 | `08-grid-dashboard.md` | Opus 5.6 · Medium | [ ] |

Message to paste in a new conversation (change the number):

> Do step 1 of `docs/superpowers/plans/2027-01-01-notes/`. Read `00-overview.md`, the spec and the step file. No subagents. Tick the step when done.

## Global constraints

- Speak French with Flo; every interface text, label and error in English.
- Branch `feat/notes-2027-01`, created by step 1 from `master`; step 1 first commits the spec and these plans. Local commits only; push or PR only when Flo asks.
- A failing test first, seen failing. Back up a touched project file before editing it (scratchpad is enough once it is committed).
- Never touch `vi.html`, `serve.py`, `Launch-Vi.sh`, the real `GAMES.xlsx`, the "Mes Jeux" app or production data. Tests use made-up data and never reach a site.
- Interface tests: `VI_TEST_PORT=<a fresh port> scripts/test-frontend.sh tests-frontend/<file>`. Backend: `python3 -m unittest tests.<module> -v`. Before the last commit of a step: both whole suites, then look at the screen (screenshot) and at console errors.
- A control removed or moved: update `tests-frontend/inventory.json` (`movedTo` for a move). A new script: `index.html`, the served files in `backend/app.py`, `eslint.config.js`.
- Restart Vi Studio after a backend change (`scripts/dev-restart.sh` for the test instance).

## Review focus

1. Enter pressed twice in "New task", or "+15 min" double clicked → one entry (step 1).
2. A card saved before this work (no `favorite`), a briefing list with only the old sources → load unchanged (steps 2, 3).
3. The pointer going from a bar into one of its menus, or keyboard focus on a bar → the bar stays (step 5).
4. A timer running through a reload or the computer sleeping → the time left comes from the end time; it rings once (step 6).
5. A saved place outside a smaller window → shown elsewhere, the saved place unchanged (step 7).
