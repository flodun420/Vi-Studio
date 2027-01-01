# Step 8 — The Dashboard on the free grid, then the final check

**Goal:** drag a tile anywhere; menu, gallery and Settings follow.
**Spec:** `../../specs/2027-01-01-vi-studio-notes-design.md` (Free grid). **Rules:** `00-overview.md`.

**Files:** modify `web/dashboard.js`, `web/dashboard.css`, `tests-frontend/dashboard*.spec.js`, `tests-frontend/dashboard-settings.js`, `tests-frontend/inventory.json`, `AGENTS.md`.

**Interfaces — consumes:** `window.viGrid` from step 7.

### Task 1: places instead of sides

- [ ] Tests (`dashboard.spec.js`): a tile dragged to an empty spot in the middle of the left half stays there after a reload, with a gap above it; dragged onto another tile or onto Vi, it goes to the nearest free place shown by the drop marker; resizing the window to 900 px then back to 1440 restores every place. Fail.
- [ ] `place`, `mark`, `target`, `ondrop` use `viGrid` (`snap` from the pointer minus the grab offset in the card). `rows` come from `viGrid.load`. No drag when `width<700`.
- [ ] Pass. Commit "Place widgets anywhere".

### Task 2: menu, gallery, Settings

- [ ] Tests: menu entries `Move up`, `Move down`, `Move left`, `Move right` move one step, disabled when not possible, focus back on `More actions`; `Left side` / `Right side` / `Under Vi` send to the first free place there; at 600 px `Earlier` / `Later` as before; Large → refused with `Not enough room. Make another widget smaller or hide it.` only when no free place exists, else it grows in place or nearby; `Add`, `Restore defaults` (same places as today's default), a new widget of an old layout, and Settings → Widget library `Position` (`Left`, `Right`, `Under Vi`) still work. Fail.
- [ ] Replace `changedRows`, `refused`, `addWidget`, `placeNewcomer`, `isPlaced` (key `v3`), `addSpot`, `restoreDefaults` with `viGrid` calls; defaults come from `viLayout` converted as in `load`.
- [ ] `inventory.json`: `Earlier`/`Later` → `movedTo` `Move up`/`Move down`.
- [ ] Pass. Commit "Move widgets from their menu and Settings".

### Task 3: final check

- [ ] Both whole suites; screenshots at 1920×1080, 1440×1000, 900×800, 600×900; console errors.
- [ ] Every line of the spec's Goals and Decisions tried in the running app; list what was not tried live (timer sound, real MusicBrainz search, bars with Flo's mouse).
- [ ] `AGENTS.md`: the grid, `v3`, the new scripts. Commit "Document the free Dashboard". Tick step 8. Ask Flo for the live try.
