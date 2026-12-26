# Step 6: Assistant

**Model: Sonnet.** Read `00-overview.md` and the spec first (`Assistant`, without `Focus vocal`).

**Goal:** a calm reading page: a 900 px column, the history folding at the right, the message bar of the Dashboard.

**Files:**
- Modify: `web/app.js` (`assistant()`), `web/app.css`, `web/shell.css` (Assistant parts), `tests-frontend/shell.spec.js`, `tests-frontend/message-list.spec.js`
- Create: `tests-frontend/assistant-look.spec.js`

**Interfaces consumed:** `composerParts.start`, `composerParts.model` and `composerParts.actions` of step 3, `--dock-space`.

**Interfaces produced:** `.chat-column`, the element that holds messages and message bar, at most 900 px wide. Step 7 opens Focus from `#talk-banner`.

### Task 1: the column and Vi

- [ ] **Failing tests** in `assistant-look.spec.js`:
  - messages and message bar are at most 900 px wide and share the same left and right edges, at 2560, 1920 and 1366 px, history open and folded; at 700 px they take the available width;
  - an empty conversation shows Vi in the center of the column; after the first message, Vi is at the top left **of the column**, and the top left corner of the window stays empty;
  - a wide code block and a wide table scroll inside their own block, never the page;
  - 200 messages: opening the conversation shows the last one, and scrolling up does not jump;
  - the conversation ends above the floating buttons (Review Focus 2).
- [ ] The present test `The Vi logo sits in the left corner of the conversation` measures from `.chat-panel`: measure from `.chat-column`, keep its other checks.
- [ ] Implement, pass, commit `Center the conversation in a reading column`.

### Task 2: the message bar

- [ ] **Failing tests**: the bar is the one of the Dashboard, with the same controls in the same order; there is one model choice on the page, in the bar, still `#assistant-model` for the code that reads it; `Refresh model list` sits beside it; changing the model ends a voice chat, as today.
- [ ] Note the moved model choice in `inventory.json`. Implement, pass, commit `Share the message bar with the Assistant`.

### Task 3: history and actions

- [ ] **Failing tests**: the history folds and unfolds at the right, stays as left after a reload, and keeps its search, `Chats`, `Projects`, pins, colors and drawer; message actions (edit, copy, read aloud, regenerate, versions) are quiet icons with a tooltip and an accessible name, visible on hover, on keyboard focus and always on a touch screen; renaming, moving to a project, exporting, deleting and `Resume in Vi Widget` still work (existing specs); contrast of at least 4.5, on colored rows too.
- [ ] States to show and check: empty, waiting for an answer, answer cut by the model's limit with `Continue`, answer interrupted or in error, older version with `Unknown model`, the question before a project is shared, Open WebUI offline, vault locked (`#vi-access`).
- [ ] Implement, pass, whole suite, inventory, lint. Screenshots `artifacts/aurora-step-6-*.png`: empty, long conversation, code, history folded, offline, 700 px. Look at each one.
- [ ] Tick step 6, commit `Restyle the Assistant history and actions`.

**Done when:** on the development server, a conversation can be started, colored, moved to a project, exported and resumed in the Vi widget.
