# Splitting app.js and app.py

**Why:** `web/app.js` (8,645 lines) and `backend/app.py` (4,540 lines) are heavy to modify. Flo wants to change one area without rereading or risking the rest. Approved in chat on 2026-12-24.

## Goals

- Each large, nearly independent block gets its own file, moved as it is.
- One block per commit, so each step can be reverted alone.

## Non-goals

- No behaviour, wording, route, storage or visual change. No rewrite of long functions.
- `StudioState` and `Handler` stay in `app.py`: everything else depends on them.

## Approaches

1. **Move blocks as they are (chosen).** Same classic `<script defer>` files as `music.js` and `planner.js`, same plain Python modules. Low risk.
2. JavaScript modules. Clearer dependencies, but nearly all of `app.js` changes at once.
3. Rewrite the long functions. Better once the blocks are isolated.

## Files

| File | Content | Loaded |
|---|---|---|
| `web/writer.js` | image viewer, Writer page, `setupNotes` | before `app.js` |
| `web/notes-widget.js` | `mountViPresets`, `bindNotes` | before `app.js` |
| `web/game-master.js` | dice, choices and the Game Master page | after `app.js` |
| `backend/common.py` | service addresses, `AppError`, `ModelSwitchRequired`, `now_iso`, `local_ollama` | |
| `backend/writer.py` | `writer_assistant_edit`, `writer_call` | |
| `backend/game_master.py` | `gm_*`, `game_master_call` | |
| `backend/credentials.py` | `EncryptedCredentialVault`, `CredentialStore` | |
| `backend/web_search.py` | search, news, page reading, `vi_web_search` | |

`init()` calls `bindNotes()` as soon as `app.js` runs, so the files it needs come first.

## Constraints

- Moved code is byte-for-byte the same; only imports are added.
- Tests may change where they look, never what they check.
- `app.py` keeps re-exporting the names other code and tests read from it.
- Uncommitted search and Planner work in the tree stays out of these commits.
