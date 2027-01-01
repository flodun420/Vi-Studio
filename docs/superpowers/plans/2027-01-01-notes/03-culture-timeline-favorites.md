# Step 3 — Culture Corn: timeline and favourites

**Goal:** a timeline that fits the window, and a heart on favourite works.
**Spec:** `../../specs/2027-01-01-vi-studio-notes-design.md` (Culture Corn). **Rules:** `00-overview.md`. Never change My Games files.

### Task 1: the zoomed-out timeline

**Files:** modify `web/culture-views.js` (`timelineView`), `web/culture.css`; test `tests-frontend/culture-views.spec.js`.

- [x] Screenshot both timelines first (games and Culture Corn) with the test data, and keep them to compare.
- [x] Test: 200 made-up works over 60 years, 40 of them in one year, viewport 1440×1000 → `#tl .colsbox` has `scrollWidth <= clientWidth`, its height is 460 px or less, and every work still has its block. Fails.
- [x] Columns `flex:1 1 0; min-width:10px; max-width:56px`; block height `--bh = clamp(floor(360 / tallest) - 2, 4, 15)` px on `.cols`; year labels as `’YY`; with more than 24 columns only years divisible by 5 are shown (the others stay readable to a screen reader). Empty years still take no column.
- [x] Test passes; compare the screenshot with the games one. Commit "Zoom out the Culture Corn timeline".

### Task 2: favourites

**Files:** modify `backend/culture.py`, `web/culture-card.js`, `web/culture.js`, `web/culture.html`, `web/culture.css`; tests `tests/test_culture.py`, `tests-frontend/culture-page.spec.js`.

**Interfaces — produces:** work field `favorite: bool` (default `False`); CSV column `Favorite` (`Yes` or empty), added last.

- [x] Backend tests: `clean` defaults `favorite` to `False`, keeps `True`, refuses `"yes"` with `Favorite must be true or false.`; a work stored without the field is listed with `False` and can be saved; the export has the column. Fail.
- [x] Interface tests: in the card, a button named `Favorite` with `aria-pressed`, a heart; press it, save, reopen → pressed; its cover and its spine show a heart and say ", favorite" in their name; the collection filter `Favorites` leaves only those. Typing kept on a conflict keeps the heart. Fail.
- [x] Add the field to `clean`, `blank`, the card form, `filtered()`, `label`, the export. Vi's details of a work (`read_culture` in `backend/vi_context.py`) say `favorite` — one more test in `tests/test_vi_context.py`.
- [x] Tests pass, whole suites, inventory, screenshot. Commit "Mark favourite works". Tick step 3.
