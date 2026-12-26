# Step 6: tracking views

**Model: Sonnet.** Read `00-overview.md` and "The large window" in the spec first.

**Goal:** five more views in the window: In progress, Up next, Timeline, Stats, What's next?

**Files:**
- Create: `web/culture-views.js`, `tests-frontend/culture-views.spec.js`
- Modify: `web/culture.html` (navigation and sections), `web/culture.js` (addresses), `web/culture.css`, `backend/app.py`, `eslint.config.js`, `package.json`

**Interfaces consumed:** `VIEWS`, `inKind`, `queue`, `today`, `choices`, `send`, `openWork` from `web/culture.js`; `op: step`, `page`, `status`, `next`.

**Interfaces produced:** addresses `#progress`, `#next`, `#timeline`, `#stats`, `#draw`. `#next` is opened by the tile in step 7.

**How to work:** in `web/games.js`, the views `timeline`, `stats`, `playView` and `pull`, and `moveTo` with its dragging for the queue, do the same work for games. Read them and adapt; do not import them. The type filter at the top applies to every view.

### Task 1: In progress and Up next

- [ ] **Failing tests**:
  - In progress lists works `doing`, the one touched last first (`updated`), with picture, `progress` and a bar when the end is known: episodes watched out of all known episodes, volumes out of `total`, page out of `pages`;
  - `+1` sends `op: 'step'` and the line updates; a work without `step` shows `Up to date` when `airing` is `Running`, otherwise `Mark finished`;
  - a book has a page field with `Save page`, which refuses more than its pages before sending anything;
  - Up next shows `queue` in order; `Earlier`, `Later` and dragging send `op: 'next'` with the right `at`; `Remove` sends `remove: true`; with a type filter on, `at` is still the place in the whole queue;
  - empty: `Nothing in progress.` and `Nothing up next. Add works from their card.`
- [ ] Implement; the card of a work to discover gains `Add to up next` and `Remove from up next`. Pass, commit `Follow what is in progress and what comes next`.

### Task 2: Timeline and Stats

- [ ] **Failing tests**:
  - Timeline by year finished uses the first four characters of `finished`, so `2012` and `2012-05-03` are together; finished works without a date are in `No date`, never in this year; the other axis is the release year; clicking a block opens the card;
  - Stats, with the type filter on `All`: finished by type; finished per year; average rating without the unrated ones; hours of film (`runtime` × `times`, films without runtime are left out and the count says so: `Based on 12 of 14 films.`); pages of finished books, with the same sentence; formats owned, most common first, and `Owned 31 of 80`;
  - a section without data is left out instead of showing zeros.
- [ ] Implement, pass, commit `Add the timeline and stats of Culture Corn`.

### Task 3: What's next?

- [ ] **Failing tests**: the draw takes only `todo` works; filters for type, genre, `Owned` (`Any`, `Owned`, `Not owned`) and `Longest runtime` (`Any`, `90 min`, `2 h`, `2 h 30`, for films only, where a film without runtime is left out); the same work is not drawn twice in a row when there are others; the result offers `Open`, `Start now` (`op: 'status'`, `doing`) and `Add to up next`; an empty choice says `Nothing to discover with these filters.`; with reduced motion the result shows at once.
- [ ] Implement, pass.
- [ ] Contrast, 700 px width and keyboard on the five views, as in step 4. Screenshots `artifacts/culture-step-6-*.png`; look at them.
- [ ] Whole Playwright suite and lint, tick step 6, commit `Draw what to discover next`.

**Done when:** the five views follow the type filter and update after every change without a reload.
