# Step 6 — Calendar from the date, timer from the time

**Goal:** two shortcuts on the clock of the bottom bar.
**Spec:** `../../specs/2027-01-01-vi-studio-notes-design.md` (Date and time). **Rules:** `00-overview.md`.

### Task 1: the date opens the month

**Files:** modify `web/app.js` (the clock, "Workspace resource control"), `web/planner.js`, `web/shell.css`; test `tests-frontend/shell.spec.js`.

**Interfaces — produces:** `viPlanner.open(..., options)` with `options.view==='month'`; `.studio-date` and `.studio-time` become buttons named `Open calendar` and `Timer` inside `time#studio-clock`.

- [ ] Test: click `Open calendar` → the Planner dialog is open with `Month` pressed. The clock still reorders with Alt+arrows. Fails, implement, pass. Commit "Open the calendar from the date".

### Task 2: the timer

**Files:** create `web/timer.js`, `web/timer.css`, `tests-frontend/timer.spec.js`; modify `web/index.html`, `backend/app.py` (served files), `eslint.config.js`.

**Interfaces — produces:** `window.viTimer={open(anchor)}`; storage `vi.timer.v1` = `{endsAt:number|null,left:number,ringing:boolean}` (milliseconds).

- [ ] Tests with `page.clock`:
  - `Timer` opens a panel with `5 min`, `10 min`, `15 min`, `30 min`, a `Minutes` field (1–600, `Enter a number from 1 to 600.` otherwise), `Start`;
  - running: a floating button shows `4:59` after one second, over every page;
  - `Pause` keeps the time, `Resume` continues, `Reset` removes the floating button;
  - with the Planner open, then with Quest Log open, the floating button is visible and clickable;
  - at zero: `Time's up`, a button `Dismiss`; the beep stops after 60 s or on Dismiss (count calls through an injectable `window.viTimerBeep`);
  - reload while running → same end; clock moved past the end before reload → `Time's up` once;
  - an unreadable `vi.timer.v1` → no timer, no error.
- [ ] See them fail.
- [ ] Time left is always `endsAt - Date.now()`, never a count of ticks. The floating element is `popover="manual"`; a MutationObserver on `open` attributes moves it inside the topmost open `dialog` (a modal dialog makes everything outside it unclickable), calls `showPopover()` again, and moves it back on close. Before a dialog is removed from the page the element must already be back on `body`.
- [ ] Beep: three short WebAudio tones, no audio file; close the `AudioContext` when ringing stops. Respect reduced motion for the flashing.
- [ ] Tests pass, whole suites, screenshot over the Dashboard and over a window. Update `AGENTS.md`. Commit "Add a timer". Tick step 6.
