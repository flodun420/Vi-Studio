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

Measured on 2026-12-31 on Flo's PC, in the order old, new, new, old. Each version was read once a second for 2 × 30 seconds at rest and 2 × 30 seconds during an answer. "Old" is revision `e720b11`, "new" is step 1 (`c10d931`).

| Measure | Look | Load, median | Load, max | Memory, median | Memory, max |
|---|---|---|---|---|---|
| Dashboard at rest, untouched | old | 13 % | 19 % | 991 MB | 1101 MB |
| Dashboard at rest, untouched | new | 12 % | 29 % | 995 MB | 1008 MB |
| During one long local answer | old | 95 % | 96 % | 4742 MB | 4747 MB |
| During one long local answer | new | 95 % | 96 % | 4744 MB | 4745 MB |

The two passes of each version have the same median load. Step 1 changes nothing that can be measured: -1 point and +4 MB at rest. The highest loads at rest are single seconds (19 % once, 29 % once). The model wrote 59 to 60 tokens per second with both looks.

**Accepted difference, given by Flo on 2026-12-31:** at most +2 points of load at rest and +100 MB of memory, outside pictures. Compare medians with the "old" rows, so at most 15 % and 1091 MB at rest.

How it was measured, to be kept the same next time:

- Brave in a full-screen window of 2048 × 1152 points (scale 1.25), visible and in front, with a new empty profile.
- An empty Vi Studio on `127.0.0.1:8778`, so the default Dashboard: Weather, Writer, LouLou Tracker, Daily Briefing, Culture Corn, Planner, Tasks, Game Master, Quick Note, My Games. Flo uses `http://127.0.0.1:8776`, with other widgets.
- Open WebUI running. Without it Vi is grey and still, and the load at rest falls to 1 or 2 %: such a measure is worth nothing.
- Model `gemma3:4b`, 4096 tokens of context, fixed seed, asked directly to Ollama: the text did not scroll in the page. Message: "Write a very detailed story of at least 2000 words about a lighthouse keeper who finds a map. Do not stop early."
- Flo's usual browser stayed open; its share is in every row. No other model and no test suite was running.

The scripts are in `backups/aurora-step-1/measure/` (not in git).

Not measured: Flo's own widgets and data, and an answer appearing word by word in the page.

## Graphics card, end of Aurora

Measured on 2027-01-01 with the same scripts, in the order old, new, new, old. "Old" is still revision `e720b11`, "new" is the end of step 13 (`b2756c4`).

| Measure | Look | Load, median | Load, max | Memory, median | Memory, max |
|---|---|---|---|---|---|
| Dashboard at rest, untouched | old | 32 % | 43 % | 1795 MB | 1943 MB |
| Dashboard at rest, untouched | new | 30.5 % | 44 % | 1807 MB | 1946 MB |
| During one long local answer | old | 37 % | 44 % | 4826 MB | 4843 MB |
| During one long local answer | new | 37 % | 38 % | 4793 MB | 4797 MB |

At rest: -1.5 points and +12 MB. Within the accepted difference (+2 points, +100 MB) when both looks are compared on the same evening.

**The figures cannot be compared with the first table**, so the absolute limits (15 %, 1091 MB) were not checked. The screen was in 3840 × 2160 (window of 3072 × 1728 points, scale 1.25) instead of 2560 × 1440, and other programs held more of the card. The model wrote 20 to 24 tokens per second with both looks, against 59 to 60 the first time, so it was probably not whole on the card.

The median load of the old look moved from 32 % to 37 % between its two passes; the new look had 30.5 % twice. The page ignored clicks and keys during the measure: one or two arrived in each pass.
