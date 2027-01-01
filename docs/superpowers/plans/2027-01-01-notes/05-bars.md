# Step 5 — Hidden bars on the Dashboard

**Goal:** the top and bottom bars appear only when wanted.
**Spec:** `../../specs/2027-01-01-vi-studio-notes-design.md` (Bars). **Rules:** `00-overview.md`.

**Files:** create `web/shell-autohide.js`, `tests-frontend/bars.spec.js`; modify `web/shell.css`, `web/index.html`, `backend/app.py` (served files), `eslint.config.js`, `web/dashboard.js` (`area()` if needed).

**Interfaces — produces:** on `#app`, attributes `data-bars="auto"` (Dashboard, `(hover:hover) and (pointer:fine) and (min-width:701px)`), `data-top-bar="shown"`, `data-bottom-bar="shown"`. Constants `NEAR=38`, `LEAVE=400`.

- [x] Tests, at 1440×1000:
  - on the Dashboard, with the pointer at the centre, the nav button `Writer` and the button `Toggle system monitor` are out of the viewport; `main` is as tall as the window;
  - moving to `y=30` shows the top bar only; to `y=970` the bottom one only; `y=60` shows neither;
  - moving away hides it after 400 ms, and not before 200 ms;
  - Tab to `Writer` shows the top bar; focus leaving hides it;
  - with the Watcher open, and with a menu opened from the bottom bar, that bar stays when the pointer leaves;
  - the message field stays fully visible and clickable while the bottom bar shows;
  - on Assistant, and at 600 px wide, both bars are visible without moving;
  - with `data-ear="listening"` set on the dock's Vi, a dot is visible while the bar is hidden (purple when `standby`, green when `listening` or `busy`).
- [x] See them fail.
- [x] Put the two bars out of the grid flow under `[data-bars=auto]`, hidden with `transform`, `opacity:0` and `pointer-events:none` (transition `--vi-fast`; none under reduced motion, through the appearance attribute in CSS). Never `display:none` or `visibility:hidden`: they would stop Tab from reaching the bar.
- [x] The script: `pointermove` for nearness, `focusin`/`focusout`, and "held" while the bar holds `[aria-expanded=true]`, `:popover-open` or an open Watcher. A route change is seen through `data-space` on `<html>` (MutationObserver).
- [x] Bottom bar shown: the message bar moves up by the bar's height (a CSS variable set by the script).
- [x] Tests pass; `shell.spec.js`, `navigation20.spec.js` and the Dashboard specs still pass (a spec that clicks the nav from the Dashboard may need to move the pointer first: prefer a shared helper, not a change of behaviour). Screenshots hidden and shown. Whole suites. Update `AGENTS.md`. Commit "Hide the bars on the Dashboard". Tick step 5.
