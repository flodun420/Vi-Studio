# Step 5: the windows

**Model: Sonnet.** Read `00-overview.md` and the spec first (`Fenêtres`).

**Goal:** every floating window and dialog in the shared look, without changing how any of them behaves.

**Files:**
- Modify: `web/app.css` (Vi Watcher, Logs, Quick Note, Vi, note windows, LouLou, shared dialogs), `web/shell.css` (`.lou-*`, `#ask-vi-panel`), `web/planner.css`, `web/music.css`, `web/vi-dice.css`, `web/global-search.js` (its inline style only), `web/games.css`, `web/culture.css`, `web/planner.js` and `web/app.js` (`louOpen`) for `data-space` only, `web/dashboard.js` (frame attributes)
- Create: `tests-frontend/windows-look.spec.js`

**Interfaces consumed:** `data-space`, `--vi-float`, `--dock-space`.

**Keep:** positions, sizes, dragging, note groups, layers (`z-index` order), the question before losing unsaved typing.

### Task 1: a safety net

- [ ] Before any style: tests, passing on the present code, for what the existing specs do not cover. For Quick Note, Vi, Logs, Vi Watcher and a note window: move or resize it, reload, find the same place and size; move two grouped notes together. For Planner, LouLou, Quick Note and Culture Corn: type, try to close, and find the present behavior (question or draft kept). Look first in `note-windows`, `planner*`, `loulou`, `vi-widget`, `culture-page` specs. Commit `Pin how the windows behave`.

### Task 2: Vi Studio's own windows

- [ ] **Failing tests** in `windows-look.spec.js`, for each window and dialog of the inventory: opaque `--vi-float` background, `--vi-border`, radius 20 px, no `backdrop-filter`; header, close button and focus outline look the same everywhere; contrast of at least 4.5 for every text, empty, filled and in error; Planner and Tasks take the sage accent, LouLou the mint one, Vi the cyan one, Quick Note the lavender one, whatever page is behind.
- [ ] Vi's own colors do not change: its portrait, its states and the three colors of its status dot (existing tests in `vi-widget.spec.js` stay as they are).
- [ ] The colors Flo gave to notes, folders and projects stay the same (`colors.spec.js` stays as it is).
- [ ] Implement window by window, one commit each or by small groups: `Restyle <window>`.

### Task 3: My Games and Culture Corn

Only `games.css` and `culture.css` change.

- [ ] In `web/dashboard.js`, when a frame has loaded, copy `data-motion` and `data-panels` from the main page onto the frame's `<html>`, and again on `vi:appearance`.
- [ ] **Failing tests**: both pages use the night background, the text colors and the radii of the overview (values written again at the top of `games.css`: a frame does not load `design-system.css`); the four type colors of Culture Corn and the platform colors stay; `data-motion="reduced"` stops their animations; contrast of at least 4.5 in the three displays, a card and a dialog. The two color checks in `games-page.spec.js` (`rgb(74, 63, 143)`, `rgb(9, 11, 24)`) take the new values.
- [ ] `git diff --stat` shows no change in `games.html`, `games.js`, `culture.html` or `culture*.js`.
- [ ] Implement, pass, whole suite, inventory, lint. Screenshots `artifacts/aurora-step-5-*.png`, one per window. Look at each one.
- [ ] Tick step 5, commit `Restyle My Games and Culture Corn`.

**Done when:** on the development server, each window opens over each page and stays readable (Review Focus 1).
