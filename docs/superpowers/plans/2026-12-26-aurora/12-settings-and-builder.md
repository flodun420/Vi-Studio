# Step 12: Settings and the Builder page

**Model: Sonnet.** Read `00-overview.md` and the spec first (`Settings`).

**Goal:** categories at the left with a search, folded cards that show their value, three appearance settings. The Builder page takes the shared look and stays provisional.

**Files:**
- Modify: `web/app.js` (`organizeSettingsTabs`, `foldPanel`, `foldCard`, `featurePage`), `web/shell.css`, `web/app.css`, `tests-frontend/settings-folds.spec.js`, `tests-frontend/startup-settings.spec.js`
- Create: `tests-frontend/settings-look.spec.js`

**Interfaces consumed:** `viAppearance` of step 1.

**Keep:** the five categories and their names (`Appearance`, `Assistant`, `Connections`, `Workplace and data`, `Vi Core`), every card, field and button, `vi-settings-tab`, what `openGamesSettings()` and `openCultureSettings()` open, the passwords and keys never shown again once saved.

### Task 1: layout and values

- [ ] **Failing tests** in `settings-look.spec.js`:
  - categories at the left as a vertical tab list (`aria-orientation="vertical"`, up and down arrows, Home, End), above the cards at 700 px;
  - cards folded, on two columns at 1920 and 1366 px, one at 700 px; opening a card does not move the ones of the other column;
  - a folded card shows its value in a few words when it has one: `12 models shown`, `DuckDuckGo`, `Last backup: 2026-12-26`; read from the same state as the field, updated after a change, and never a key, a password, an address with a key, or personal text;
  - every card opens and saves as before (existing specs).
- [ ] Implement, pass, commit `Lay out Settings by category`.

### Task 2: search

- [ ] **Failing tests**: the field `Search settings` looks in the titles, labels and help texts of the five categories, ignoring case and accents; matching cards of all categories are shown under their category's name, and the first match inside a folded card is marked; `No setting matches.` with `Clear search`; Escape clears the search and gives back the category and the folds as they were; nothing typed in a card is lost by searching; the content of fields is never searched (keys, personal information).
- [ ] Implement, pass, commit `Search the settings`.

### Task 3: Appearance

The placeholder text goes. `Widget library` stays.

| Setting | Help | Effect |
|---|---|---|
| `Reduce animations` | `Stops movement, Vi's orbits included.` | `viAppearance.set({motion})` |
| `Solid panels` | `Panels without transparency.` | `viAppearance.set({solid})` |
| `Show Game Master pictures` | `Shows your pictures in Game Master.` | `viAppearance.set({pictures})` |

- [ ] **Failing tests**: each switch works at once, without a reload, and is found again after one; the first, off, never overrides a system that asks for less motion, and says so (`Your system already reduces animations.`); with the third off, no picture is asked of the server; the open frames of My Games and Culture Corn follow the first two.
- [ ] Implement, pass, commit `Add the appearance settings`.

### Task 4: Builder

- [ ] **Failing test**: the Builder page has the blue accent, the shared panels and its present text and controls, and still says that it is not finished.
- [ ] Implement. Contrast of at least 4.5 in the five categories, cards open, and on Builder.
- [ ] Whole suite, backend, inventory, lint. Screenshots `artifacts/aurora-step-12-*.png`: the five categories, a search, Builder, 700 px. Look at each one: no real key or personal text on them.
- [ ] Tick step 12, commit `Restyle Settings and Builder`.

**Done when:** on the development server, each of the three settings can be switched on each of the six pages.
