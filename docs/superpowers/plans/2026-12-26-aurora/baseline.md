# Aurora, starting point

State before any visual change, taken on 2026-12-31 from revision `e720b11` (master, audit fixes merged).

## Tests

| Check | Result |
|---|---|
| Frontend suite (Playwright, three groups at once) | 607 passed, 1 skipped, 1 failed |
| Backend suite | 781 passed |
| Lint | clean |

The failure is `writer-styles.spec.js`, "Typing stays quick in a very long chapter", known to suffer on a busy PC. Run alone, it passed 3 times out of 3.

After step 1: frontend 648 passed, 1 skipped, 1 failed; backend 781 passed; lint clean. Two tests failed once each on a busy PC, in different runs, and pass alone:

- `dashboard-tiles.spec.js`, "Vi shrinks when a side needs two columns": the test reads the width (670) while Vi is still moving; the final width is 669.
- `writer33.spec.js`, "A folder groups projects and keeps them when deleted": cause not found.

## Inventory of the controls

`tests-frontend/inventory.json`: 128 places, checked by `tests-frontend/inventory.spec.js` (25 tests). A hidden button makes the test fail with its name: tried with `Quit Vi Studio`.

- A control that is gone, hidden or renamed fails the test. A control that moved gets `movedTo` in the JSON.
- `UPDATE_INVENTORY=1` only adds what is new; it never removes a control.
- Made-up names, dates and numbers are recorded as `*`.
- All data is made up. The answers of the models, the weather, the games and the works are replaced in the tests.

## Pictures

`artifacts/aurora-before/<width>/<place>.png`, at 2560, 1920, 1366 and 700 pixels wide (not in git). Writer's focus mode is full screen, so it has one picture, in `full-screen/`. To take a new set:

```sh
INVENTORY_SHOTS=artifacts/some-folder VI_TEST_PORT=<new port> PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/ms-playwright" PATH="$PWD/.tools/node/bin:$PATH" node_modules/.bin/playwright test tests-frontend/inventory.spec.js --timeout 400000
```

## Graphics card (RTX 2060, 6144 MB)

**Not measured yet.** Vi Studio and Ollama were not running on 2026-12-31. To do on Flo's PC before step 2, with the look of revision `e720b11`:

| Measure, 60 seconds each | Load, median | Load, max | Memory, median | Memory, max |
|---|---|---|---|---|
| Dashboard at rest, untouched for one minute | missing | missing | missing | missing |
| During one long local answer | missing | missing | missing | missing |

To record with them: address, model, message, window size, widgets shown.

Proposed accepted difference, **not agreed yet**: +2 points of load at rest, +100 MB of memory outside pictures.
