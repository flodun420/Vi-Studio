# Roadmap: a cleaner Vi Studio, without new features

The aim is code that Claude can change quickly and safely, alone. Each stage leaves the app working and can be the last one for a while. No stage adds a feature or changes what Flo sees.

## Where the code stands (2 January 2027)

| | Today | Goal |
|---|---|---|
| Names shared by all page scripts | 296, across 34 scripts | 0: a file imports what it uses |
| Pairs of scripts that need each other | up to 36 | 0 |
| Page code checked by a compiler | none | all |
| Python functions with a declared result | 106 of 865 | all in new code, then routes |
| Places that write HTML by hand | 224 | 0 in converted screens: React draws and escapes |
| Largest files | `game-master.js` 285 KB, `app.py` 173 KB | 30 KB |
| Browser tests | 834 in about 4 minutes | about 200, in about 1 minute |

The link between these lines matters. A browser test takes about a second: a quarter to open the app, half to click and wait for the page. A unit test takes milliseconds. Part of them exist because a function in a shared scope cannot simply be imported by a quick test. Modules make the quick tests possible, and quick tests let the slow ones go.

## Stage 1 — The tools, on one small file

- Add `typescript` and `vite`. Sources go in `web/src/`, results in `web/dist/`, ignored by Git.
- Build in `setup-dev.sh`, `dev-start.sh`, the test server, GitHub and the launcher Flo uses. Today the application starts without Node: decide where the build happens, and make a failed build stop the start with a clear sentence.
- `npm run types` runs the compiler in strict mode. Add it to the `lint` job and to the check that follows each edit.
- Convert `dashboard-layout.js` first: it reads no page and has 43 unit tests. This was tried with a build step: its tests and the Dashboard worked unchanged. What remains is the typing: strict mode asks for about 190 annotations in this file, 4 without it.

**Done when** a wrong name or a missing argument in that file fails within a second, and Vi Studio starts with Flo's usual launcher.

## Stage 2 — Describe what the server answers

- Give each route one typed function in `web/src/api/`, starting with Culture Corn. The same example answer, saved as a file, is checked by a Python test and by the compiler, so both sides agree.
- Type `state`, `api`, `toast` and the other names of `core.js` that the new code needs.

**Done when** renaming a field of an answer fails a check on both sides.

## Stage 3 — The first screen in React: Culture Corn

- It already is a page of its own, in a frame, with 1,270 lines: nothing else has to change. It keeps its address, its look, its security rules and the messages it exchanges with the Dashboard (`culture:leave`, `culture:close`, `culture:asking`).
- Its rules (sorting, filters, figures) become functions that read no page, tested in milliseconds. Components only draw.
- The browser tests keep the main paths, the real errors, the keyboard and dragging. They find things by their visible name, so most should pass on the old and the new page.
- Compare before and after: lines, browser tests, time of a typical change. Write the result in `docs/decisions.md`.

**Done when** Flo sees no difference, the old files are deleted, and the comparison is written.

## Stage 4 — The other screens, one at a time

- In this order: Quest Log, which is also a page of its own, Planner, Settings, Assistant, Game Master, then the Dashboard and the voice chat, where dragging and sound are fragile.
- For each: first take the rules out into typed modules, in one pull request; then draw it in React, in another. Do not type old drawing code that is about to go.
- Text editing in Writer stays as it is, inside a component.
- A screen that works and does not change can wait. While both kinds exist, a small entry file puts the converted names on `window` for the old scripts.

**Done when** every screen that changes often is converted. The browser suite should then take about a minute.

## Stage 5 — The same for the backend

- A table of routes replaces the two long chains in `app.py`. The errors of each module inherit from `AppError`.
- One file per area: routes, rules, storage. Start the server as a package, so that imports are written once.
- Add a type checker for Python and raise it folder by folder.

**Done when** `app.py` only starts the server.

## What keeps it clean

| Check | Catches | When |
|---|---|---|
| Compiler (from stage 1) | wrong names, arguments, fields | after each edit |
| `tests-unit/limits.test.js` | files, browser tests, fixed waits and hand-written HTML that grow | before each commit |
| Unit tests | wrong rules | before each commit |
| `checks` on GitHub | everything else | before each merge |
| `docs/decisions.md` | the same debate twice | before a new tool or structure |

Once a month, or after ten pull requests: lower the limits, delete what nothing uses, and correct `AGENTS.md` where a session went wrong.
