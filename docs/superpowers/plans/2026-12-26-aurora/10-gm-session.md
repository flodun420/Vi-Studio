# Step 10: Game Master session

**Model: Opus.** Read `00-overview.md` and the spec first (`Game Master`, `Pages`).

**Goal:** the story at the center, the character at the left, the world at the right, under a banner with the picture of the period.

**Files:**
- Modify: `web/game-master.js` (`vPlay`, `sceneView`, `worldPanel`, `mapInfo`, `arrangePanels`), `web/shell.css`, `web/app.css`, `tests-frontend/shell.spec.js` (its two session tests)
- Create: `tests-frontend/gm-session.spec.js`

**What exists:** `vPlay()` builds the panels, then `arrangePanels(c)` sorts them into two columns by `c.panelLayout` and `c.panelFolds`, with splitters. The character is already on the left by default and the world on the right. Flo's saved arrangement wins over the default.

**Interfaces consumed:** `gmPictures.html(choice, {large: true})`.

**Interfaces produced:** `c.panelFolds.Banner`, true when the banner is folded, saved with the campaign like the other folds.

**Never:** draw a position, an orbit or a mini-map; guess a scene or a place. `Current location` shows the known location and the maps Flo added.

### Task 1: a safety net on secrets

- [x] Before any change: tests, passing on the present code. A campaign (Player) with recognizable made-up words in every hidden place: secret cards, hidden story, NPC `goal` and `secret`, future events, the hidden line of `Your start`. For each panel, each fold, the exam aside, the session's HTML, tooltips and accessible names hold none of them, except inside the two drawers named as spoilers in `Cheats`, closed by default. Read `gm-periods.spec.js` and `gm-story.spec.js` first and keep their checks. Never write a real secret of `backend/dossiers/` in a test, a screenshot or an answer to Flo.
- [x] Commit `Pin what a session never shows`.

### Task 2: the banner

- [x] **Failing tests** in `gm-session.spec.js`: the banner shows the picture of the campaign's period, by the rule of step 8, with the campaign's name, the period and the role; `Collapse banner` / `Expand banner` folds it to its title line, and the fold is found again after a reload and does not touch the other campaigns; carrying the hero into the next period changes the picture; an old campaign without era shows the game's picture or gradient (Review Focus 5); `Show Game Master pictures` off: title line only; at 1366×768 with the banner open, the last narration and the action field are visible together.
- [x] Implement, pass, commit `Add the picture banner to the session`.

### Task 3: the three columns

- [x] **Failing tests**:
  - a new campaign: character left, story center, then location, state, cards and journal right; the story column is the widest at 1920 and 1366 px;
  - a campaign with a saved `panelLayout` and folds keeps them exactly;
  - dragging a panel, folding it, moving a splitter and reloading give the same arrangement;
  - each button of the session toolbar and tabs is there and works, with its pressed state visible (existing test `A session button looks selected while its panel is shown`);
  - at 1093 and 700 px the story comes first, then the panels; nothing overlaps;
  - a waiting narrator, an error, a pending check, a fight, a character down, a long narration of 1,600 characters and four long choices all fit; the action field ends above the floating buttons (Review Focus 2);
  - as Game Master: the scene form, AI players and NPC tabs are all there;
  - contrast of at least 4.5 everywhere; the text of the story is at least 16 px with a line height of at least 1.5.
- [x] Implement, pass, commit `Center the story in the session`.
- [x] Whole suite, backend, inventory, lint. Screenshots `artifacts/aurora-step-10-*.png`: Player and Game Master, banner open and folded, fight, 1366 and 700 px. Look at each one.
- [x] Tick step 10, commit `Restyle the Game Master session`.

**Done when:** on the development server, three turns with a local model, a check, a panel moved and a reload go as before.
