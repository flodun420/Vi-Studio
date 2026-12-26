# Step 4: the window and the cards

**Model: Opus.** Read `00-overview.md` and the spec first.

**Goal:** the page `/culture.html`: the collection, a card for each type, adding by search or by hand.

**Files:**
- Create: `web/culture.html`, `web/culture.css`, `web/culture.js` (data, collection, routing), `web/culture-card.js` (card and lookup), `tests-frontend/culture-page.spec.js`, `tests-frontend/culture-data.js` (made-up library shared by the next steps)
- Modify: `backend/app.py`, `eslint.config.js`, `package.json`

**Interfaces consumed:** all of `/api/culture` from steps 1 and 2.

**Interfaces produced:**
- `/culture.html` served with `X-Frame-Options: SAMEORIGIN`; the main page keeps `DENY`.
- It loads `/games.css`, then `/culture.css`; scripts in the order `culture-card.js`, then `culture.js` last. Later steps add their scripts before `culture.js`.
- Addresses: `#collection`, `#add`, `#work/<id>`. After opening, `#add` and `#work/…` become `#collection`, as in `web/games.js`.
- Messages to the parent, same origin: `{type: 'culture:changed'}` after every save, `{type: 'culture:close'}` for `Escape` with no open card, `{type: 'culture:settings'}`.
- `localStorage['vi.culture.pref']`: view, grouping, type.
- Globals of `culture.js` for later steps: `works`, `queue`, `today`, `choices`, `send(body)` (posts, updates the page, tells the parent, gives `{error}` on failure), `openWork(id)`, `inKind()` (works of the chosen type), `render()`, and `VIEWS`, a record `{name: drawFunction}` to which a view is added.

**How to work:** read `web/games.html`, `web/games.css` and `web/games.js` first and keep their structure, class names and behaviour: roving focus, tooltips, `Escape`, the question before losing changes, `morph`, calm mode. Copy the small helpers you need; do not import from `games.js`.

**The page:**

```text
Culture Corn   [Collection]                                   [Add]
(All) (Films) (Series) (Books) (Comics)
[Search a title, a person…]  [Status v] [Genre v] [Owned v] [Group v]  (Covers|Shelf|List)
42 works                                                    Show all

A card:
+--------+  Severance                       Series · 2022
|        |  (To discover)(In progress)(Finished)(Dropped)
| poster |  S2 E4                [+1 episode]  [Update from TVmaze]
|        |  Rating  o o o o o o o o o o   9
+--------+  Owned   [DVD] [Blu-ray] [Blu-ray 4K*] [VHS] [Digital file] …
Seasons   1 · 9 episodes · 9/10 · [x] Owned
          2 · 10 episodes · —   · [ ] Owned
Started, Finished, Times · Recommended by · Review
Genres, Creator, Network, Summary …
From TVmaze (link)                     [Delete]  [Cancel] [Save]
```

### Task 1: collection

- [ ] Write `culture-data.js`: `library(extra)` with at least two works per kind, one title with quotes, `#`, `%` and `<b>`, two series named *The Office*, a film and a book both named *Dune*, a work in progress per kind, and one without picture.
- [ ] **Failing tests**: frame headers; the type filter changes the list and stays after a reload; search finds a title, a person and a genre, ignoring accents; each filter, including `Owned` = `Any`, `Owned`, `Not owned` and one format (a series counts as owned when a format is chosen or one season is ticked); each grouping; the three displays; the two *The Office* show their year (Review Focus 4); 428 shows `Unlock your Vi Studio vault first.`; an empty library shows `Your collection is empty.` with `Add your first work`; no result shows `No work matches.` with `Show all`; markup in a title is shown as text.
- [ ] Implement, pass, commit `Show the Culture Corn collection`.

### Task 2: the card

- [ ] **Failing tests**, one work of each kind:
  - the fields of the spec for that type, each with a visible label, and no field of another type;
  - `Save` sends `op: 'save'` with `id`, `rev` and exactly the fields of the work shape, without `progress`, `step`, `updated`;
  - several owned formats can be chosen and removed; none means `Not owned`;
  - choosing `Finished` proposes today in `Finished`; the date can be replaced by `2012` or emptied, and is sent as shown (Review Focus 1);
  - `+1 episode` sends `op: 'step'`; `Update from TVmaze` sends `op: 'refresh'` and is absent on a hand-written card;
  - seasons and volumes can be added, rated, ticked `Owned` and removed;
  - `Delete` asks first; leaving with changes asks first; `Escape` closes the card, then sends `culture:close`;
  - a 409 keeps the card open with everything typed, shows the message and a `Reload` button (Review Focus 5);
  - `Previous` and `Next` follow the list on screen; the focus comes back to the work.
- [ ] Implement, pass, commit `Add the Culture Corn cards`.

### Task 3: adding and pictures

`Add` asks for the type first (the current filter, or the last one used), then shows one search field. Results show picture, title, year, `by` and site; `Write it myself` is always there.

- [ ] **Failing tests**: a search sends `kind`, `query` and `year` (`Dune 2021` or `Dune (2021)` gives year 2021); choosing a result opens a filled, unsaved card and nothing is saved before `Save`; `warning` is shown; the missing OMDb key shows its message with `Open Settings` (`culture:settings`) and `Write it myself`; a failing site keeps the typed text (Review Focus 3); a late answer to an earlier search is ignored; a title already in the collection for that type is marked `Already in your collection`; `Change picture` offers the pictures found and `Choose an image`, up to 8 MB; remote images carry `referrerpolicy="no-referrer"`.
- [ ] Implement, pass.

### Task 4: look and access

- [ ] **Failing tests**: contrast of at least 4.5 on text, buttons and kind colors with `tests-frontend/contrast.js`; no transition with reduced motion; no sideways scroll at 700 px wide; a full add, edit and close with the keyboard only; no French word on screen (`Ajouter`, `Titre`, `Livre`, `Note :`).
- [ ] Implement. Screenshots `artifacts/culture-step-4-*.png`: collection in the three displays, one card per type, adding. Look at each one.
- [ ] Check that `/games.html` looks and behaves as before: `tests-frontend/games-page.spec.js` passes.
- [ ] Whole Playwright suite and lint, tick step 4, commit `Add works by search or by hand`.

**Done when:** on the development server, a real series, book and manga can be found, saved, moved forward and finished on `http://127.0.0.1:8778/culture.html`.
