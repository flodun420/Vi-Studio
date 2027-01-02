# Roadmap: a cleaner Vi Studio, without new features

The aim is code that Claude can change quickly and safely, alone. Each stage leaves the app working and can be the last one for a while. No stage adds a feature or changes what Flo sees.

## Where the code stands (2 January 2027)

| | Today | Goal |
|---|---|---|
| Names shared by all page scripts | 296, across 34 scripts | 0: a file imports what it uses |
| Pairs of scripts that need each other | up to 36 | 0 |
| Page code checked by a compiler | none | all |
| Python functions with a declared result | 106 of 865 | all in new code, then routes |
| Places that write HTML by hand | 224 | one helper that escapes |
| Largest files | `game-master.js` 285 KB, `app.py` 173 KB | 30 KB |
| Browser tests | 834 in about 4 minutes | about 200, in about 1 minute |

The link between these lines matters. A browser test takes about a second: a quarter to open the app, half to click and wait for the page. A unit test takes milliseconds. Part of them exist because a function in a shared scope cannot simply be imported by a quick test. Modules make the quick tests possible, and quick tests let the slow ones go.

## Stage 1 — TypeScript, on one small file

- Add `typescript` and `esbuild`. Sources go in `web/src/`, results stay in `web/`, ignored by Git.
- Build in `setup-dev.sh`, `dev-start.sh`, the test server, GitHub and the launcher Flo uses. A build that fails stops the start with a clear sentence.
- `npm run types` runs the compiler in strict mode. Add it to the `lint` job and to the check that follows each edit.
- Convert `dashboard-layout.js` first: it reads no page and has 43 unit tests. This was tried: built with esbuild, its tests and the Dashboard worked unchanged. What remains is the typing: strict mode asks for about 190 annotations in this file, 4 without it.

**Done when** a wrong name or a missing argument in that file fails within a second, and Vi Studio starts with Flo's usual launcher.

## Stage 2 — Describe what is shared

- Type `state`, `$`, `api`, `toast` and the other names of `core.js`.
- Give each server route one typed function in `web/src/api/`. Pages call it instead of writing an address. The same example answer, saved as a file, is checked by a Python test and by the compiler, so both sides agree.

**Done when** renaming a field of an answer fails a check on both sides.

## Stage 3 — From shared scope to modules

- Convert the files that need nothing first, then those that need only converted ones. One file per pull request: move it, type it, import what it uses, remove its names from the shared scope and from `eslint.config.js`.
- While both kinds exist, a small entry file puts the converted names on `window` for the old scripts.
- Split `game-master.js`, `writer.js` and `notes-widget.js` while converting them, not before.

**Done when** the page loads one script and `window` carries nothing of ours.

## Stage 4 — Separate deciding from drawing

- For each screen: one function turns data into what must be shown, another draws it. The first reads no page and is tested in milliseconds.
- One helper builds HTML and escapes every value by default. Replace the eight copies of the escape function.
- As a screen is done, remove the browser tests that only checked what is displayed. Keep its main path, its real errors, keyboard and dragging.

**Done when** the browser suite takes about a minute.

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
