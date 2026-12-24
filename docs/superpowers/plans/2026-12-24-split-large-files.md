# Split Large Files Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Move the large independent blocks of `web/app.js` and `backend/app.py` into their own files without changing behaviour.

**Architecture:** Classic deferred scripts sharing the page's global scope; plain Python modules with the existing `if __package__` import pattern. Shared backend names live in `backend/common.py`.

**Tech Stack:** Python 3 standard library, plain JavaScript, unittest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-split-large-files-design.md`

## Global Constraints

- Moved code is unchanged. UI text stays English. Commit only the files of the step, by path.
- Every step: failing test, move, backend suite, lint, full Playwright suite, commit.

## Review Focus

- A script listed in `index.html` that the server does not serve: every local script must answer 200 as JavaScript.
- A script loaded after the code that needs it: `writer.js` and `notes-widget.js` before `app.js`.
- `python3 backend/app.py` (top-level imports) and `import backend.app` (package imports) must both start.
- A test patch that no longer reaches the moved code would let a real call through.
- A name used by a moved block but no longer imported there: lint for JavaScript, an undefined-name check for Python.

### Task 1: Frontend files

**Files:** create `web/game-master.js`, `web/writer.js`, `web/notes-widget.js`; modify `web/app.js`, `web/index.html`, `backend/app.py` (served files), `eslint.config.js`, `package.json`; test `tests/test_split_files.py`, `tests/gm_live.cjs`.

- [x] Test: every local `<script src>` of `index.html` answers 200 with a JavaScript type; each moved function is defined in its new file only; load order as in the spec.
- [x] Move Game Master, check, commit.
- [x] Move Writer, check, commit.
- [x] Move the notes widget, check, commit.

### Task 2: Backend files

**Files:** create `backend/common.py`, `backend/writer.py`, `backend/game_master.py`, `backend/credentials.py`, `backend/web_search.py`; modify `backend/app.py`; tests that patch moved names.

- [x] Test: each moved name is defined in its new module and is the same object in `app`; `backend/app.py` also imports as a top-level module.
- [x] Move Writer and Game Master with `common.py`, check, commit.
- [x] Move credentials and web search, check, commit.

### Task 3: Final check

- [x] Start the development server, open every page in the test browser, look at the screenshots, check console and network errors.
- [x] Update `AGENTS.md`, `GM-14.md` and the Game Master skill, which name the old locations.
