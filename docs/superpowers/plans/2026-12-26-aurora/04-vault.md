# Step 4: the vault screen

**Model: Sonnet.** Read `00-overview.md` and the spec first (`Coffre`).

**Goal:** the sign-in screen in the new look, and Vi moving to its place on the Dashboard once the vault opens.

**Files:**
- Modify: `web/index.html` (`#vi-entry`), `web/app.js` (`welcome()`), `web/app.css` (`#vi-entry` rules), `tests-frontend/entry-screen.spec.js`
- Create: `tests-frontend/entry-transition.spec.js`

**Interfaces consumed:** `viAppearance.reduced()`, `.daily-hologram` on the Dashboard.

**Keep:** the messages and the retry logic of `welcome()`, the random editable greeting, the folded `Local services`, the password never kept, logged or copied: the field is emptied after each try, as today.

### Task 1: the screen

- [x] **Failing tests** in `entry-screen.spec.js`: the screen shows Vi, the greeting, `Vault password`, `Unlock` and `Local services`; the filled button is the accent with dark text; a button `Show password` / `Hide password` (`aria-pressed`) switches the field between `password` and `text`, keeps the text and the focus, and the field is back to `password` as soon as the form is sent; Enter unlocks; contrast of at least 4.5; nothing is cut at 700×600.
- [x] Implement, pass, commit `Restyle the vault screen`.

### Task 2: the transition

After a success only. The V flies from its place to that of `.daily-hologram` in 1.2 s, then the buttons and the tiles appear in 200 ms. Animate `transform` and `opacity` of a copy of the portrait laid over the page, removed at the end.

- [x] **Failing tests** in `entry-transition.spec.js`:
  - refused password (403): the screen stays, `Could not unlock. Check your vault password.` is shown, the field is empty and focused, no animation started;
  - backend not answering: its message and `Try again`, as today;
  - success: the page underneath is ready and usable at once in the accessibility tree; after 1.2 s (±0.3 s) the copy is gone and Vi sits exactly in its place (within 2 px);
  - a click or any key during the flight ends it at once, and that click or key does nothing else;
  - a window resized during the flight ends it at once;
  - reduced motion, by the system or by the preference: no copy, the Dashboard is there directly;
  - vault already open: no sign-in screen and no transition;
  - the session start (briefing, startup music) begins when it does today, not after the animation.
- [x] Implement, pass, whole suite, inventory, lint. Screenshots `artifacts/aurora-step-4-*.png`: at rest, refused, password shown, mid-flight, 700 px. Look at each one.
- [x] Tick step 4, commit `Fly Vi from the vault to the Dashboard`.

**Done when:** with the test vault on the development server, a wrong password, then the right one, behave as above.
