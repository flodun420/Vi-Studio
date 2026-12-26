# Step 9: final check and live try

**Model: Opus.** Read `00-overview.md`, the spec, then the whole branch.

**Goal:** make sure the steps hold together, document them, and try the real thing with Flo.

**Files:**
- Modify: `AGENTS.md` (project guide), and whatever the review corrects
- Update: `00-overview.md` (ticks)

### Task 1: review

- [ ] Read `git diff origin/master...HEAD` against the spec, section by section. List what is missing or different.
- [ ] Look especially at: the vault and the two keys (`credentials.py`, addresses, errors, logs); hosts allowed for pictures; what leaves the computer; what a cloud model can read; a `rev` that is not checked; text placed in the page without `esc`; anything that changes My Games.
- [ ] `git diff --stat origin/master...HEAD -- backend/games.py backend/game_covers.py web/games.html web/games.css web/games.js` shows nothing.
- [ ] Go through the five lines of Review Focus: name the test that covers each one, and write it if there is none.
- [ ] Correct what is found, each time with a failing test first.

### Task 2: documentation and full tests

- [ ] In `AGENTS.md`, describe in the style of the My Games entries: `backend/culture.py`, `backend/culture_sources.py`, `backend/culture_pictures.py`, the page files, the vault entries `omdb` and `comicvine`, and the rule that tests never reach the sites.
- [ ] Whole Python suite, whole Playwright suite on a new port, lint. Report the exact results.
- [ ] Commit `Document Culture Corn`.

### Task 3: on the development server, with made-up works

- [ ] Add one work of each type, by search and by hand, then a list of ten. Follow, finish, queue, draw, export. Open the CSV.
- [ ] The three tile sizes, the window at 1440 × 1000 and at 700 px, keyboard only, reduced motion. Look at the screenshots and the console.

### Task 4: with Flo, in the real application

Ask Flo before each of these; they concern the real data.

- [ ] Before the first real key: tell Flo that a vault holding the new entries cannot be opened by an older version of Vi Studio, and check that today's copy exists (`<data_dir>` daily backup, vault included).
- [ ] Flo restarts Vi Studio, asks for a free OMDb key on omdbapi.com, and enters it in Settings → Culture Corn themself. Comic Vine only if Flo wants American comics.
- [ ] Look up one film, and one comic on Comic Vine if there is a key: these two sites were never tried with a key. Compare with the fixtures and correct them if they differ.
- [ ] Flo tries: adding a list, a series with `+1`, the owned formats, the three sizes, and a question to Vi.
- [ ] Confirm the final name with Flo.
- [ ] Tick step 9. Push and open a pull request only when Flo asks.

**Done when:** Flo has used it on real works, and the report separates what was seen working from what was not tried.
