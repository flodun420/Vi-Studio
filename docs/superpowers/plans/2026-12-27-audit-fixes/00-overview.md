# Audit fixes Implementation Plan: overview

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans on **one step file per conversation**, without subagents. Steps use checkbox (`- [ ]`) syntax. Read this file, then only the step you were given.

**Goal:** fix the confirmed findings of the five audits of 2026-12-26, before the Aurora redesign starts.

**Architecture:** each fix stays in the module that owns the rule. No new page, no new dependency. The database only gains columns; nothing is rewritten or removed.

**Tech Stack:** Python standard library, SQLite, plain JavaScript, `unittest`, Playwright.

**Source:** the audits in Flo's archive `Vi-Studio-Audits-et-Tests.zip`, run on `f893adf`. Every finding below was reproduced again on the same code with separate scripts. The archive's scripts are not needed and are not part of the project.

## Findings and verdict

| # | Finding | Checked result | Step |
|---|---|---|---|
| 1 | Writer: autosave or restore loses a scene's place | Confirmed: rank `0` becomes empty | 1 |
| 2 | Writer: a rewrite cut by the model's limit is offered as complete | Confirmed for Open WebUI, **and for direct Claude**, which the audit did not see | 1 |
| 3 | Writer: two word counters disagree | Confirmed: `Prix — 3,14 euros` is 3 in the editor, 4 in the list | 1 |
| 4 | Story check: an empty quote counts as found | Confirmed | 1 |
| 5 | Dashboard: two keyboard tests are unstable | Not reproduced here (110 of 110 passed); the cause is plausible in the code. Only the test changes | 1 |
| 6 | Culture Corn: the selection is lost after a save (failed on GitHub) | Confirmed earlier; moved here from Aurora step 1 | 1 |
| 7 | Assistant: an answer cut by the limit looks finished | Confirmed. **`interrupted` and `error` are not shown either** | 2 |
| 8 | Assistant: an older version takes the model and the state of the last one | Confirmed | 2 |
| 9 | Assistant: `C:\Notes` and `école` are not found | Confirmed. Music search has the accent problem too | 2 |
| 10 | Assistant: Settings says cloud models receive nothing, but a project's context is sent | Confirmed in the code; the project panel does say it | 2 |
| 11 | Game Master: a dodge shows +4 and rolls +2 | Confirmed for the three saves | 3 |
| 12 | Game Master: `de Taris à Coruscant` travels to Taris | Confirmed | 3 |
| 13 | Game Master: a refused trip happens | Confirmed. **Refused sleep and waiting too**: `Je ne dors pas` costs 8 hours | 3 |
| 14 | Game Master: `Je suis prêt` costs 15 minutes | Confirmed | 3 |
| 15 | Game Master: the narrator may accept a deal or attack against a refusal | Confirmed | 3 |

Not taken: Thai, Chinese and Japanese word splitting (the two counters will agree, that is enough here), and the `BrokenPipeError` lines in the logs (a page that closes a request; no loss seen).

## Steps and models

| # | File | Builds | Model | Why this model |
|---|---|---|---|---|
| 1 | `01-writer-and-tests.md` | Findings 1 to 6 | **Sonnet** | Small, separate fixes with exact expected values |
| 2 | `02-assistant.md` | Findings 7 to 10 | **Opus** | Real conversations are migrated, and privacy is at stake |
| 3 | `03-game-master.md` | Findings 11 to 15 | **Opus** | Language rules: a fix that is too wide blocks good scenes |

In this order, one at a time, on one branch. Aurora starts once the branch is merged.

## Global Constraints

1. English on screen; answers to Flo in French.
2. **Start check**: branch `fix/audits`, clean `git status`, earlier steps ticked below. Otherwise stop and say so. Step 1 creates the branch.
3. Back up each existing file into `backups/audit-fixes-step-N/` before editing it.
4. Write the test, see it fail for the reason given here, then fix. A test of a function that exists today is not weakened.
5. No change of look beyond what a fix needs: Aurora does that.
6. Never touch the server on port 8776, any port Flo uses, or `~/.local/share/vi-studio`. Tests use temporary folders, made-up texts and dummy keys, and reach no outside service. Screen trials: `bash scripts/npm.sh run dev:restart` (port 8778).
7. Commands:

    ```bash
    bash scripts/test-backend.sh
    bash scripts/npm.sh run lint
    VI_TEST_PORT=9971 PATH="$PWD/.tools/node/bin:$PATH" PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/ms-playwright" node_modules/.bin/playwright test tests-frontend/writer33.spec.js
    ```

    A new port for each run: `.dev-data/test-<port>` must not exist yet. For the whole suite, split the spec files into three groups on three ports, at the same time.
8. **End of a step**: whole suite, backend and lint pass; the changed screens tried on port 8778; step ticked with two lines for the next one; local commits of the step's files only. No push, no pull request without Flo's yes. The report gives: what changed, tests passed, failed or not run, what was not verified.

## Flo's decision

Project context and cloud models (finding 10): **ask once per project**, decided by Flo on 2026-12-27. The other way, correcting the sentence in Settings only, was not chosen.

## Review Focus

1. A scene edited in one window while its folder is reordered in another: text and order are both kept (step 1).
2. Conversations written before the update, with several versions: they open, and an unknown author is said to be unknown (step 2).
3. A project opened with a cloud model during a voice chat: the question about sharing comes before anything is sent (step 2).
4. An action with a refusal and a wish: `Je refuse de rester, je pars pour Coruscant` travels (step 3).
5. A good scene that only mentions a deal or a shot: `Si tu acceptes, il te paiera`, `Le garde tire` are kept (step 3).

## Progress

- [x] 1. Writer and tests
  - Done on `fix/audits`: scene ranks kept on save, restore and move; cut rewrites refused; one word count (`tests/word_counts.json`, `countWords` in `web/writer.js`); empty quotes never found; Culture Corn selection kept; menu test waits for the focus.
  - Next (step 2): `gm_claude.ask` now raises `claude_cut` on a cut answer; a story check through Open WebUI still does not look at `finish_reason`.
- [x] 2. Assistant
  - Done on `fix/audits`: author, state and `cut` kept per answer version (unknown authors say `Unknown model`); notices and `Continue`; partial text kept when a stream stops; searches through `folded` in `backend/common.py`; one question per project before a cloud model receives it, also before a voice chat listens (Assistant and Vi widget).
  - Next (step 3): nothing here touches the Game Master. Tests: `tests/test_answer_versions.py`, `tests-frontend/assistant-answers.spec.js`. Seen in passing, not fixed: two first requests at once can fail on `planner.schema` in a new database (`duplicate column name: repeat_interval`).
- [x] 3. Game Master
  - Done on `fix/audits`: saves roll `2 + attribute` (`star_bonus` in `backend/gm_checks.py`); `backend/gm_intent.py` reads what the player refuses, for the clock (`gm_time.py`) and for the narrator check (`gm_scene.py`); trips go to the world named after `to`, `pour`, `à`; `Je suis` no longer means "I follow". Five live turns with a local 8B model behaved as planned.
  - Known limits: a deal accepted after another verb (`Tu hoches la tête et signes`) is not caught; `jump to hyperspace` is not read as a jump, only `jump into hyperspace` (older). Two test files no longer disturb the others: `assistant-answers.spec.js` left its model in the shared database, `startup-settings.spec.js` ended with a request in flight.
