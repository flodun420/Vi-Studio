# Step 1: baseline and foundation

**Model: Opus.** Read `00-overview.md` and the spec first.

**Goal:** a trustworthy starting point (tests green, inventory, screenshots, measures), then the shared values.

**Files:**
- Create: `web/appearance.js`, `tests-frontend/inventory.js`, `tests-frontend/inventory.spec.js`, `tests-frontend/inventory.json`, `tests-frontend/appearance.spec.js`, `docs/superpowers/plans/2026-12-26-aurora/baseline.md`
- Modify: `web/design-system.css`, `web/app.css`, `web/shell.css`, `web/app.js`, `web/game-master.js`, `web/vi-dice.js`, `web/index.html`, `backend/app.py`, `eslint.config.js`, `package.json`

**Interfaces produced:** the shared values, `data-space` and `viAppearance` of the overview; `checkInventory(page, place)` in `tests-frontend/inventory.js`.

## Start

- [ ] `distrobox-host-exec git fetch origin`. `origin/master` must hold the audit fixes: the three steps are ticked in `docs/superpowers/plans/2026-12-27-audit-fixes/00-overview.md` there. Otherwise stop and tell Flo. Then create `feat/aurora` from `origin/master`. The spec and these plans came with the fixes.

### Task 1: the inventory

- [ ] Write `inventory.js`: `controlsOf(page, root)` returns, for each button, link, field, menu item, tab and `summary` in the accessibility tree, `{role, name, shortcut}` (`shortcut` from `aria-keyshortcuts` or the tooltip). Dates, times, counters and the text of made-up data are replaced by `*`.
- [ ] Write `inventory.spec.js`, one test per place, each opening the place with made-up data as the existing specs do:
  - sign-in screen; the bottom buttons; the pages navigation;
  - Dashboard: the ten tiles in the three sizes, a tile menu, the gallery, the message bar;
  - Assistant: empty, with messages, conversation drawer, project, voice chat, an answer cut short with `Continue`, the question before a project is shared;
  - Writer: home, Quick Notes, a project, the editor with its details, Archive, Trash;
  - Game Master: home, each game's creation (Player and Game Master), character, `Your start`, session with each panel, edit views, exam;
  - Builder; Settings: the five categories with every card unfolded;
  - windows: Vi Watcher, Quick Note, Vi, Logs, Planner, LouLou, Weather, Daily Briefing, a note window, My Games, Culture Corn, Global search.
- [ ] With `UPDATE_INVENTORY=1` the spec writes `inventory.json`: `{place: [{role, name, shortcut, movedTo?}]}`. Without it, `checkInventory(page, place)` fails with the list of missing controls. `movedTo` names another place and, when renamed, the new name: the control is then looked for there.
- [ ] Prove that it works: hide one button with a temporary rule, see the test name it, remove the rule.
- [ ] Read `inventory.json` once: no place is empty, no real data in it. Commit `Record every control before Aurora`.

### Task 2: screenshots and measures

- [ ] Screenshots of every page and window at 2560, 1920, 1366 and 700 px into `artifacts/aurora-before/` (ignored by Git).
- [ ] Run the whole suite, backend and lint. Write the results into `baseline.md`, with the revision.
- [ ] On Flo's PC: ask which address Vi Studio is opened at (8776 is the documented port, 8782 was mentioned) and to leave it on the Dashboard, untouched, for one minute. Read only: `distrobox-host-exec nvidia-smi --query-gpu=utilization.gpu,memory.used --format=csv,noheader -l 1`, 60 seconds at rest, then 60 seconds during one long answer of the local model Flo names. Write into `baseline.md` the median and the maximum, the model, the message, the window size and the widgets shown.
- [ ] Propose to Flo the accepted difference (starting idea: +2 points at rest, +100 MB outside pictures) and write the agreed one in `baseline.md`. Commit `Record the starting point of Aurora`.

If Flo is not available for the measures, go on and say so in the report: they must be done before step 2 changes the screen.

### Task 3: shared values

- [ ] **Failing tests** in `appearance.spec.js`:
  - on each of the six pages, `data-space` and the computed `--vi-accent` are those of the overview;
  - `--vi-bg`, `--vi-text` and `--vi-muted` have the values of the overview, and the page background is `--vi-bg`;
  - `--vi-on-accent` on each of the eight accents gives at least 4.5, and the light text on a filled accent is nowhere on the six pages;
  - a dialog, a menu and a floating window have an opaque background (alpha 1) (Review Focus 1);
  - `viAppearance.set({motion:true})` stops every running animation, orbits included (`document.getAnimations()` is empty), and stays after a reload; the system preference does the same;
  - `viAppearance.set({solid:true})` makes `--vi-surface` opaque (`#151620`);
  - a broken `vi.appearance` value gives the defaults and no error;
  - the focus outline is the accent, 2 px, on a button, a field and a link.
- [ ] Implement `appearance.js` and the values. In `design-system.css`, one global rule under `html[data-motion=reduced]` stops animations and transitions. In `app.js`, `game-master.js` and `vi-dice.js`, `matchMedia('(prefers-reduced-motion…)')` becomes `viAppearance.reduced()`.
- [ ] Check each present use of `--vi-surface` and `--vi-surface-raised`: what covers other content takes `--vi-float`.
- [ ] Give the shared classes (`.vi-panel`, `.vi-button`, `.vi-input`, `.vi-menu`, `.vi-dialog`) and the older `.card`, `.button`, `.text-input` of `app.css` the new surfaces, radii and focus. `.button.primary` is filled with the accent and `--vi-on-accent`. Nothing else is restyled here.
- [ ] Whole suite, inventory and lint pass. Screenshots of the six pages, looked at: still usable, only the shared parts changed.
- [ ] Tick step 1, commit `Add the shared look of Aurora`.

**Done when:** the frontend suite is green, `baseline.md` holds the measures or says which are missing, and changing `data-space` by hand changes the accent of the whole page.
