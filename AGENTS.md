# Vi Studio development guide

Speak with Flo in French. All product UI text, accessibility labels, errors, and in-app help must be in English. Make source changes and run tests yourself. Preserve existing behavior, all user data, the original widget and the local infrastructure. Git is the backup: commit before a risky edit instead of copying files.

## How to work

Choose the size first, and say which one you chose.

**Small** (a style, a text, one component, one bug): find the cause, change it, run the tests of that area, look at the result once, commit. No plan, no whole suite.

**Large** (a new feature, stored data, routes, several areas): agree on a short plan, write a failing test first, and work in commits that each leave the app working.

Always:

- Change the product early. A session that only reads and runs tests is stuck.
- Stop and tell Flo what blocks when the same test failed twice for the same reason, or after 20 minutes without a change in `web/` or `backend/`.
- A test fails that the change cannot explain: run it alone once. If it passes, name it as unstable in the report and go on.
- Report only what you checked. A mock proves the adapter, not Open WebUI, the Bridge, Whisper or Kokoro: say what still needs Flo's computer.
- Say where the result can be seen: folder, branch and port.

## Decide by yourself

Most choices do not need Flo. Take the first of these that solves the problem, say it in one line, and go on:

1. Remove something. 2. Extend what exists. 3. Move existing code to a better place. 4. Add a small new file. 5. Add a new mechanism.

Between two options, take the one that is easier to undo, and the one whose mistakes are caught by the quickest check: a type, then a unit test, then a browser test.

Ask first, with your recommendation, only for: a new dependency or service, a change of stored data, credentials or permissions, anything sent out of the computer, a feature that disappears, a limit raised in `tests-unit/limits.json`.

A choice that later work depends on goes in `docs/decisions.md`, with its reason. Read that file before proposing another tool or structure. `docs/roadmap.md` says where the code is going: when you touch a file, leave it one step closer, never further. Work from the roadmap changes neither behavior nor design: follow "the same application" there, and prove it. `tests-frontend/journeys/` is that proof: when one fails, repair the application. Only Flo agrees to change a journey.

After a mistake that could come back, add the check that would have caught it. Add a sentence here only when no check can.

## Commits and pull requests

- Work on a branch, never on `master`.
- Before each commit: `bash scripts/npm.sh run lint`, `bash scripts/npm.sh run test:unit`, and the tests of the areas touched. Never commit with a failure caused by the change.
- The whole interface suite is for GitHub, or once before the pull request of a large change, in the background.
- One subject per pull request, small enough to read.
- **Never merge before the `checks` job is green**, and never around it. Use `gh pr merge --auto --merge`: GitHub merges when everything passed. A red check is repaired in the same pull request, not after. GitHub tries a failed test once more and lists it as "flaky" when it then passes: repair that test soon, it is waiting for the wrong thing.
- `master` is red: repairing it comes before any other work.

## Tests

**A test checks what the app does, not how it is made.** It does something a person does, then checks what they get: the message is sent, the note is still there after a reload, the error says what to do. Its name says that result.

- Yes: clicking Save keeps the note. Escape closes the window and gives the focus back.
- No: the button has this class, this color, this radius, or stands 12 px from the next one.

Ask of each test: would it fail if the feature broke, and pass if only the style or the code inside changed? If not, do not write it, and delete it when you meet it. How much code the tests run is not a goal. Look at a screenshot to judge a style.

Put each check at the lowest level that can hold it:

1. **Rules and calculations**: `tests-unit/*.test.js` for page code that reads no page, `tests/test_*.py` for the backend. Milliseconds each. Most tests belong here, with all the odd values and edge cases. When a rule is tangled with the page, take it out into a function first.
2. **A route with its data**: `tests/test_*.py`, with a temporary folder and dummy credentials.
3. **The browser** (`tests-frontend/`, one to four seconds each): the main path of a feature, the errors a person really meets, and what only a browser does (focus, keyboard, dragging, sound, a reload).

Before adding a browser test:

- Look for an existing one on the same path and extend it. Opening the app is what costs.
- Do not repeat a test for several sizes, themes or values. Take the extreme one, or go to level 1.
- Check a size or a position only when it decides whether a person can act: a button covered, out of the window, or a tile dropped in the wrong place. Readable text is already checked on every page by `appearance.spec.js`.
- Wait for a condition, never for a time. Clear what the test creates.
- A new feature usually needs one to five browser tests, not thirty.

```sh
bash scripts/npm.sh run lint
bash scripts/npm.sh run test:unit                        # about 2 seconds
python3 -m unittest tests.test_games -v                  # one backend file
bash scripts/npm.sh run test:backend                     # about 30 seconds
bash scripts/npm.sh run test:frontend -- writer timer    # the spec files whose name holds a word
bash scripts/npm.sh run test:frontend                    # everything, in the background
```

A control that disappears fails `inventory.spec.js`; one that moves gets `movedTo` in `inventory.json`. A class that no page draws, or a color outside `--vi-*`, fails `tests-unit/old-styles.test.js`; one kept on purpose goes in its `KEPT` list, with the reason. Tests use `.dev-data/`, made-up data and dummy keys. They never use the real files, credentials or conversations of Flo, and never reach a site.

## Code

- One file, one subject: aim for under 500 lines, and split before 1,000. A file that is already larger does not grow: new code goes in a new file.
- Functions of about 50 lines at most, lines under 130 characters. `npx prettier --write` on a file you create, never on a whole old file inside another change.
- Search before writing a helper: `web/core.js` and `backend/common.py` hold the shared ones. Extend one instead of copying it.
- Delete what a change makes useless, in the same change.
- `tests-unit/limits.test.js` keeps the size of files and the number of browser tests, fixed waits and `innerHTML` writes from growing. When it fails, do what its message says.
- Comments say why, not what.
- No new dependency without asking.

## Where things are

Read the note of an area before changing it, and only that one. Keep it true in the same commit.

| Area | Code | Note | Words for the tests |
|---|---|---|---|
| Assistant, voice, what Vi reads | `web/chat.js`, `messages.js`, `composer.js`, `projects.js`, `voice-chat.js`, `backend/vi_*.py` | `docs/areas/assistant.md` | `assistant voice ear vi-` |
| Dashboard and tiles | `web/dashboard*.js`, `widget-blocks.js` | `docs/areas/dashboard.md` | `dashboard weather briefing` |
| Writer and notes | `web/writer.js`, `notes-widget.js`, `backend/writer.py` | `docs/areas/writer.md` | `writer note- manuscript story-check` |
| Game Master | `web/game-master.js`, `gm-*.js`, `backend/gm_*.py`, `game_master.py` | `docs/areas/game-master.md` | `gm` |
| Quest Log | `web/games.*`, `backend/games.py`, `game_covers.py` | `docs/areas/games.md` | `games` |
| Culture Corn | `web/culture*`, `backend/culture*.py` | `docs/areas/culture.md` | `culture` |
| Shell, windows, timer, look | `web/app.js`, `watcher.js`, `shell*`, `timer.*`, `design-system.css` | `docs/areas/shell.md` | `shell bars floating windows timer appearance` |
| Settings and sign-in | `web/settings.js`, `settings-cards.js`, `sign-in.js`, `backend/credentials.py` | | `settings entry startup` |

`backend/app.py` holds the HTTP routes, the SQLite state and the chat stream; `backend/common.py` the service addresses, `AppError` and the local Ollama call. Tests patch a name in the module that uses it. The scripts of `web/index.html` share one global scope and load in its order; a new one is added there and to the served files in `backend/app.py`.

`.agents/skills/` holds longer notes on some domains, linked in `.claude/skills/`.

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

## Diagnosis

Start with read-only checks and follow the request from the page to the backend to the service behind it. Do not take a limit of the sandbox for an outage of the host. Never print real API keys, master passwords, audio content, or authorization headers.

Documents and game state stay local; the server rolls the dice and keeps the rules, a model only tells what happened. The Builder page (`library` route) is still a placeholder.
