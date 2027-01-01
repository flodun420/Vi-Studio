# Step 1 — Tasks and LouLou

**Goal:** add a task from the tile, a Tasks-only window, quick walks and meals.
**Spec:** `../../specs/2027-01-01-vi-studio-notes-design.md` (Tasks, LouLou). **Rules:** `00-overview.md`.

- [ ] **Step 0:** `git switch -c feat/notes-2027-01 master`; commit the spec and `docs/superpowers/plans/2027-01-01-notes/` as "Plan the notes of 2027-01-01".

### Task 1: a field that submits, and "New task" in the Medium tile

**Files:** modify `web/widget-blocks.js`, `web/dashboard-widgets.js`, `web/dashboard.js`; test `tests-frontend/dashboard-planner.spec.js`.

**Interfaces — produces:**
- Block `field` gains `submit: optional(action)`. Enter (without Shift, not while composing) in an `input` runs `context.run(submit, input.value)`; `draw.field(b,context)`.
- Widget action `add-task` (permission `tasks`).

- [ ] Test `Medium: a task is added from the tile`: type "Buy milk" in the field `New task`, press Enter twice quickly; expect the list "Open tasks" to hold one "Buy milk", the field empty, no dialog open, no button named "Open tasks" or "+ Task" in the tile.
- [ ] Test `Medium: the tile does not overflow`: with three tasks, `.dw-body` has `scrollHeight <= clientHeight`. If it fails, show two tasks.
- [ ] Run both, see them fail.
- [ ] `tasks.medium`: list of open tasks, then `{type:'field',name:'task',label:'New task',placeholder:'Add a task',maxlength:200,submit:'add-task'}`. Empty: the text `No open tasks.` then the field. `large`: drop `openTasks` from the `partial` buttons.
- [ ] `act` in `dashboard.js`: ignore an empty title; `r.busy` guard; `POST /api/planner {op:'save',kind:'task',title}`; on success clear `tileDrafts['tasks:task']` and the field, `toast('Task added')`, `refreshPlanner()`; on error `toast(e.message)` and keep the text.
- [ ] Tests pass; fix the tests and inventory entries that named the removed buttons. Commit "Add a task from its tile".

### Task 2: the small Tasks window

**Files:** modify `web/planner.js`, `web/planner.css`, `web/dashboard.js`; test `tests-frontend/planner.spec.js`.

**Interfaces — produces:** `window.viPlanner.open(api, initial, onClose, itemId, draft, options={})`, `options.only==='tasks'`.

- [ ] Test `The Tasks widget opens tasks alone`: click the tile title; a dialog named `Tasks` is open; no buttons `Calendar`, `Missed`, `History`, `Import ICS`; the filters `Open`, `Completed`, `All tasks`, `Archive` are there; its width is 560 px or less.
- [ ] Test: the Large tile's `+ Task` opens that window on the new-task editor. See both fail.
- [ ] With `only`: title `Tasks`, subtitle `Your to-do list`, no tab row, no ICS controls, class `pl-tasks-only` (`max-width:520px`). `open()` in `dashboard.js` passes it for `open-tasks` and `new-task`. Other callers unchanged.
- [ ] Tests pass. Commit "Open tasks in their own window".

### Task 3: LouLou quick entries

**Files:** modify `web/app.js` (`louOpen`), `web/dashboard-widgets.js`, `web/dashboard.js`; test `tests-frontend/loulou.spec.js`.

**Interfaces — produces:** widget actions `quick-walk` (value = minutes) and `quick-meal` (value = grams), permission `loulou`.

- [ ] Test, window: no button `+ Walk`; `+ 15 min walk` adds "Walk · 15" and `+ 30 min walk` adds "Walk · 30" (use the wording `louDuration` gives).
- [ ] Test, Medium tile: buttons labelled `+15 min`, `+30 min`, `+150 g` with accessible names `Add 15 minute walk`, `Add 30 minute walk`, `Add 150 g meal`; a double click on `+15 min` adds one walk; the walked value and the food update; the body does not overflow; `End walk` / `Start walk` still works. See them fail.
- [ ] Window: buttons carry `quickwalk:15` and `quickwalk:30`, saving `value:900` / `1800` seconds.
- [ ] Tile: `louWrite({op:'save',kind:'walk'|'meal',moment:louNow(),value})` (walk: minutes × 60), `r.busy` guard, `toast('Walk added')` / `toast('Meal added')`, refresh.
- [ ] Tests pass, whole suites, inventory. Commit "Add walks and meals in one press". Tick step 1 in `00-overview.md`.
