# Step 1: Writer and tests

**Model: Sonnet.** Read `00-overview.md` first.

**Files:**
- Modify: `backend/writer.py`, `backend/gm_claude.py` (`ask`), `backend/story_check.py`, `web/writer.js` (`counts`, `trackDaily`), `web/culture-card.js` (`redraw`)
- Test: `tests/test_writer33.py`, `tests/test_story_check.py`, the test file that covers `gm_claude.ask`, `tests-frontend/writer33.spec.js`, `tests-frontend/culture-page.spec.js`, `tests-frontend/dashboard-menu.spec.js`
- Create: `tests/word_counts.json`

**Interfaces produced:** `count_words(text) -> int` in `backend/writer.py`; `countWords(text)` in `web/writer.js`; both follow `tests/word_counts.json`.

## Start

- [ ] `distrobox-host-exec git fetch origin`, then create `fix/audits` from `origin/master`. The Aurora design, its plans and these plans are not committed yet: they follow. Commit them alone: `Plan the audit fixes and the Aurora redesign`.

### Task 1: a scene keeps its place

`reorder` writes `sortOrder` into the details without a new revision. `save` and `restore` then replace all the details with an older copy.

- [ ] **Failing tests** in `test_writer33.py`, on a project with scenes A, B, C ordered C, A, B:
  - `save` of C with `meta={}` and a new body: the ranks stay C `0`, A `1`, B `2`, and the body is the new one;
  - `restore` of a revision of C older than the ordering: same ranks, old body;
  - `save` with a stale `sortOrder` of `"2"`: the rank stays `0`;
  - `save` that changes nothing after a `reorder`: the revision does not change;
  - `copy` of C: the copy has no rank.
- [ ] **Failing browser test** in `writer33.spec.js`: C open in the editor, order changed by a second page of the same test, a word typed, `Saved` shown, project reopened: C, A, B. The exported manuscript has the same order.
- [ ] Fix in the backend only: `sortOrder` belongs to `reorder`. `save`, `restore` and `move` keep the stored value, whatever the page sends.
- [ ] Commit `Keep the order of scenes when one is saved or restored`.

### Task 2: a cut rewrite is refused

- [ ] **Failing tests**: with a made-up Open WebUI answer whose `finish_reason` is `length`, `writer_assistant_edit` raises `AppError` 502 with `No complete suggestion. Try a shorter passage.`; the same with a direct Claude stream ending on `max_tokens`; with `stop`, both still return the text.
- [ ] `gm_claude.ask` raises `AppError(502, "claude_cut", "The answer was cut short. Try a shorter text.")` on `length`. Writer turns it into its own message. Look at the other callers of `ask` (capture, story check): each shows an error, and never uses a cut text.
- [ ] Commit `Refuse a rewrite cut short by the model`.

### Task 3: one way to count words

The rule: normalize to NFC; a word is a run of letters, digits and combining marks; `'`, `’` and `_` between two of them, and `.` or `,` between two digits, do not cut it. A hyphen does, as today.

- [ ] `tests/word_counts.json`, a list of `[text, count]`: `Prix — 3,14 euros` 3 · `aujourd’hui l'été` 2 · `mot_clé` 1 · `été passé` with decomposed accents 2 · `peut-être` 2 · `1.000,50 €` 1 · `— … !` 0 · empty 0 · `**gras** et *italique*` 3 · `Fin.Début` 2 · `日本語` 1.
- [ ] **Failing tests**: Python and the page (Playwright, the list read from the file) give these counts; for `Prix — 3,14 euros`, the editor and the document list both show 3 after a save.
- [ ] The daily goal and the selection counter use the same function. Characters are counted as before.
- [ ] Commit `Count words the same way everywhere in Writer`.

### Task 4: an empty quote is not found

- [ ] **Failing test**: a quote that is empty, or made only of spaces, `***`, `«»` or `""`, gives `found: False`; `L’été` against `l'été`, and `*mot*` against `mot`, stay `True`.
- [ ] A quote needs at least one letter or digit after `squeeze`. Commit `Never report an empty quote as found`.

### Task 5: the Culture Corn selection

After `Save`, `redraw()` (`web/culture-card.js:162`) puts back the caret but not the selection: `2012` selected then deleted becomes `012`. It failed on GitHub (run 51996469336).

- [ ] **Failing test**, `A selection survives the redraw after a save`: hold the answer to `POST /api/culture`, press `Save`, focus `Finished` holding `2012`, select it all, release the answer, wait for `Everything is saved`, press `Delete`, expect `''`. Second case: the last two characters selected, expect `20`.
- [ ] Keep and restore `selectionStart` and `selectionEnd`. `Finished proposes today, and the date is sent as shown` passes with `--repeat-each=20`. Commit `Keep the selection when a Culture Corn card is redrawn`.

### Task 6: the Dashboard menu tests

The menu takes the focus in its `toggle` event, which comes after it is visible. The test starts pressing arrows before that on a slow computer.

- [ ] In `choose` (`dashboard-menu.spec.js`), wait until the focus is inside the menu before the first arrow. The product does not change. Run the file with `--repeat-each=5`. Commit `Wait for the menu focus in the Dashboard tests`.
- [ ] End of step: rule 8 of the overview.

**Done when:** on port 8778, a scene moved while it is open in the editor keeps its text and its place after a reload.
