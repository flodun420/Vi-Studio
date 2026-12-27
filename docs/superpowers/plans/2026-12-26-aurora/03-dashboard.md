# Step 3: Dashboard

**Model: Sonnet.** Read `00-overview.md` and the spec first (`Dashboard et widgets`).

**Goal:** the ten tiles in the new look and the model choice in the message bar.

**Files:**
- Modify: `web/dashboard.css`, `web/dashboard.js` (`dashboard()`, `bindDashboard`), `web/app.js` (`composerParts`, `updateModelSelects`, `persistModel`), `tests-frontend/dashboard-tight.spec.js`, `tests-frontend/dashboard-compose.spec.js`, `tests-frontend/widget-blocks.spec.js`
- Create: `tests-frontend/dashboard-look.spec.js`

**Interfaces produced:** `composerParts.start` holds one `+` menu (`#vi-add`, accessible name `Add`) with `Attach text files` (`#vi-attach`) and `Emoji` (`#vi-emoji`); `composerParts.model` holds a `select.composer-model` with the accessible name `Model`. Step 6 uses the same parts in the Assistant.

**Never touch:** `web/dashboard-layout.js`, `vi.dashboard.layout.v2`, the records of `web/dashboard-widgets.js` (contents, actions, sizes), the greeting (size, phrases, reflection).

### Task 1: tiles

- [ ] **Failing tests** in `dashboard-look.spec.js`:
  - at rest every tile but Weather and Game Master has the same neutral background (`--vi-float`) and the border `--vi-border`, radius 24 px, 20 px in Small;
  - the icon carries the widget's color, set once as `--widget-color` on the tile from its `data-kind` or `data-color`; Planner, Tasks and LouLou use the accents of the overview;
  - on hover and on keyboard focus, border and background take a tint of `--widget-color`;
  - the main action of a tile (its first button, in `.dw-actions` or `.dw-buttons`) has the widget color as its text, on the same neutral background as the others: no filled button in any tile;
  - Weather keeps a light tint for each `data-sky`, Game Master a light amber one;
  - contrast of at least 4.5 for every text of the ten tiles, in the three sizes, at rest and on hover, in each `data-sky` and in the error state;
  - a long weather label is cut with `…` and given in full by its tooltip.
- [ ] Save a layout of ten tiles, reload, and compare `localStorage['vi.dashboard.layout.v2']` before and after: identical.
- [ ] Implement by replacing the `--dw-*` values at the top of `dashboard.css` with the shared ones, then the rules that need it. Pass, commit `Give the Dashboard tiles the Aurora look`.

### Task 2: gallery, menus and full views

- [ ] **Failing tests**: the gallery, a tile menu, the Weather and Daily Briefing windows have an opaque background and pass the contrast check; Escape, focus return and arrows work as before (existing specs).
- [ ] Implement, pass, commit `Restyle the gallery and the full views`.

### Task 3: the message bar

- [ ] **Failing tests** in `dashboard-compose.spec.js`:
  - `Model` lists exactly what `#assistant-model` lists in the Assistant (`shownModels()`), hidden models excluded, with the same one selected; choosing one saves it (`persistModel`) and the Assistant shows it;
  - with no model available, the select says `No model available` and is disabled;
  - `Add` opens a menu with the two entries; both work with the keyboard; Escape closes the menu and gives the focus back;
  - web search, its engine, the microphone, Voice chat and Send are visible without opening anything, at 1366 and at 700 px;
  - with a draft typed, Voice chat refuses with its present message and the draft stays, letter for letter.
- [ ] `updateModelSelects()` and `persistModel()` name `#assistant-model`: make them work for every `select.composer-model, #assistant-model` present, reading the model from the one that changed.
- [ ] Note in `inventory.json` that `Attach text files` and `Emoji` moved into `Add`.
- [ ] Implement, pass, whole suite, inventory, lint. Screenshots `artifacts/aurora-step-3-*.png`: the ten tiles in each size, one hovered, the gallery, the bar at 1366 and 700 px. Look at each one.
- [ ] Tick step 3, commit `Choose the model from the Dashboard`.

**Done when:** on the development server, the present layout is found unchanged, and a message sent from the Dashboard leaves with the chosen model.
