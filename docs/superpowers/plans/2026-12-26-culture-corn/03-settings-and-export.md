# Step 3: Settings card and export

**Model: Haiku.** Read `00-overview.md` first. This step copies two patterns that exist: read them, then follow them.

**Goal:** a `Culture Corn` card in Settings to save the two keys, and a CSV export.

**Files:**
- Modify: `backend/culture.py`, `backend/app.py`, `web/app.js`, `tests/test_culture.py`
- Create: `tests-frontend/culture-settings.spec.js`

**Patterns to follow:** `gamesCard()` and `openGamesSettings()` in `web/app.js`; `export_csv` in `backend/loulou.py` and its route `/api/loulou/export.csv` in `backend/app.py`.

**Interfaces consumed:** `keys` in `GET /api/culture`; `POST {"secret"}` and `DELETE` on `/api/credentials/omdb` and `/api/credentials/comicvine`.

**Interfaces produced:** `culture.export_csv(state) -> bytes`; `GET /api/culture/export.csv`; `cultureCard()` and `openCultureSettings()` in `web/app.js`.

### Task 1: export

- [ ] **Write the failing test** `test_export_csv` in `tests/test_culture.py`. Add one film titled `=1+1` with owned `DVD` and `Blu-ray 4K`, and one book. Assert:
  - the bytes start with the UTF-8 mark (`b"\xef\xbb\xbf"`);
  - the first row is exactly `Type, Title, Year, Status, Rating, Genres, By, Progress, Owned, Started, Finished, Times, Recommended by, Review, Link`;
  - the title cell is `'=1+1`, the owned cell is `DVD; Blu-ray 4K`;
  - rows are sorted by type (film, series, book, comic), then by title.
- [ ] Run `python3 -m unittest tests.test_culture -v`; expected: `export_csv` missing.
- [ ] Implement it. `Type` is `Film`, `Series`, `Book` or `Comic`. `Status` uses the words of the spec. `By` is the director, creator, author or writer. Protect **every** text cell against formulas as `loulou.export_csv` does for its notes.
- [ ] Add the route, with `filename=Culture-Corn.csv`. Test through `RouteCase` that it answers 200 with a session and 401 without. Run the tests: pass.

### Task 2: the card

- [ ] **Write the failing tests** in `tests-frontend/culture-settings.spec.js`, with `/api/culture` and `/api/credentials/*` answered by the test, as `tests-frontend/games-widget.spec.js` does for its card:
  1. the card `Culture Corn` is in the tab `Workplace and data`, after `Games`, closed like the others;
  2. with `keys: {"omdb": true, "comicvine": false}` it says `OMDb key saved. No Comic Vine key.`;
  3. typing an OMDb key and pressing `Save keys` posts `{"secret": "<key>"}` to `/api/credentials/omdb` only, empties the field and says `Saved.`;
  4. pressing `Save keys` with both fields empty sends nothing and says `Enter a key first.`;
  5. `Remove keys` asks first, then sends two `DELETE`;
  6. a server error is shown in the card;
  7. the link `Export to CSV` points to `/api/culture/export.csv`.
- [ ] See them fail.
- [ ] Write `cultureCard()` and add it after `gamesCard()` in the same `panel.append`. Content, in this order:
  - heading `Culture Corn`
  - `Films are looked up on OMDb, which needs a free key from omdbapi.com. American comics can also be looked up on Comic Vine with a free key. Series, books and manga need no key.`
  - fields `OMDb key` and `Comic Vine key`, both `type="password"`, `autocomplete="off"`, placeholder `Optional`
  - buttons `Save keys` and `Remove keys`, link `Export to CSV`, a line with `role="status"`
- [ ] Write `openCultureSettings()` like `openGamesSettings()`, for this card.
- [ ] Run the new file, `tests-frontend/settings-folds.spec.js` and lint: pass. If a test counts the Settings cards, raise its number by one and nothing else.
- [ ] Screenshot of the open card in `artifacts/culture-step-3.png`; look at it.
- [ ] Tick step 3, commit `Add the Culture Corn settings and export`.

**Do not:** show a key again after saving, keep one in the browser, or change `gamesCard()`.

**Done when:** the listed tests pass, and the keys leave the page only towards the two credential routes.
