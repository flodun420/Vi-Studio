# Step 8: Vi reads the collection

**Model: Sonnet.** Read `00-overview.md` and "Vi" in the spec first.

**Goal:** Vi knows what Flo watches and reads, without being able to change it.

**Files:**
- Modify: `backend/vi_context.py`, `backend/app.py` (one-time migration), `web/vi-context.js`, `tests/test_culture.py`, `tests/test_vi_behaviour.py` (`EVERY`)

**Pattern to follow:** everything named `games` in `backend/vi_context.py`, and the migration `vi_read_games` in `backend/app.py`.

**Interfaces consumed:** `culture.read`; the helpers `mentions`, `fitting`, `clip`, `names`.

**Interfaces produced:** `SOURCES["culture"] = "Culture Corn"`, `read_culture`, `overview_culture`, `QUESTIONS["culture"]`; `['culture','Culture Corn']` in `web/vi-context.js`; the setting `vi_read_culture`.

**What Vi gets:**

- Overview, with every message: `80 works: 31 films, 20 series, 22 books, 7 comics. In progress: Severance (S2 E4); Dune (p. 120 of 736). Up next: Arrival.` Nothing at all when the library is empty.
- Details, when the question asks. One line per work:
  `Severance (series, 2022): in progress, S2 E4, rated 9/10, owned: Blu-ray 4K. By Dan Erickson. Review: …`
  The kind and the year are always there, so that a film and a book of the same name are told apart (Review Focus 4). The review is cut to 300 characters.
- Which works: those named in the question; otherwise those of the kinds, status and ownership it asks for; otherwise all of them. A list cut for lack of room ends with `N more work(s) not listed for lack of room.`

### Task 1: when Vi reads

- [ ] **Failing tests** on `requested`:
  - gives `culture`: `what should I watch tonight`, `what should I read next`, `my films`, `my movies`, `my series`, `my TV shows`, `my books`, `my comics`, `my manga`, `my watchlist`, `which films do I own on Blu-ray`, and what Flo may say aloud in French: `mes films`, `mes séries`, `mes livres`, `mes BD`, `mes mangas`, `quoi regarder`, `quoi lire`;
  - does not give it: `my book` (still Writer), `my next chapter`, `what should I play`, `write a series of tests`, `read this text`, `watch out`.
- [ ] Write the pattern, pass. Check that no existing question test changes its answer.

### Task 2: what Vi reads

- [ ] **Failing tests**: the exact overview above; details by name, by kind (`my unread books`), by status (`which series am I watching`), by ownership (`which films do I own on Blu-ray`: only that format, and `Blu-ray 4K` is not `Blu-ray`); `Dune` gives the film and the book; the cut list; an empty library gives no overview and `The Culture Corn collection is empty.`
- [ ] **Failing tests on sharing**, as in `tests/test_games.py`: nothing when the source is off; a cloud model gets neither overview nor details without the share box, and gets them with it; a local model gets them; an exchange that read the collection is removed from the history sent to a cloud model.
- [ ] **Failing test on the migration**: a Vi Core that is on gains `culture` once; a source switched off later stays off after a restart; a Vi Core that is off is unchanged.
- [ ] Implement, pass.
- [ ] Update `EVERY` in `tests/test_vi_behaviour.py` and any front test that counts the sources, by the new one only.
- [ ] Whole Python suite, `tests-frontend/vicontext20.spec.js`, lint. Tick step 8, commit `Let Vi read the Culture Corn collection`.

**Done when:** the sharing tests pass; they matter most in this step. Vi has no way to write: no new action, tool or route.
