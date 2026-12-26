# Step 5: add a list

**Model: Sonnet.** Read `00-overview.md` and "Adding a list" in the spec first.

**Goal:** paste up to 100 titles, check the matches, add them at once.

**Files:**
- Create: `web/culture-bulk.js`, `tests-frontend/culture-bulk.spec.js`
- Modify: `web/culture.html`, `web/culture.js` (a `Paste a list` button beside the search in `Add`), `web/culture.css`, `backend/app.py`, `eslint.config.js`, `package.json`

**Interfaces consumed:** `op: search`, `op: details`, `op: add`; `send`, `works`, `choices` from `web/culture.js`; `library` from `tests-frontend/culture-data.js`. No server change apart from the served file.

**Interfaces produced:** `openBulk(kind)`; `parseList(text) -> [{line, title, year, rating}]`.

**The screen:**

```text
Paste a list                                  Type [Films v]
Dune (2021) 8/10                              Status [Finished v]
Arrival                                       Owned [DVD] [Blu-ray] …
                                              [Find matches]

12 of 40 …                                    [Stop]
[x] Dune (2021)         8/10   -> Dune, 2021, Denis Villeneuve   [Other matches]
[x] Arrival                    -> Arrival, 2016  Check this one   [Other matches]
[ ] Heat (1995)                -> Already in your collection
[x] My home movie              -> No match: only the title is kept
                                              [Add 38 works]
```

### Task 1: reading the lines

- [ ] **Failing tests** for `parseList` through `page.evaluate`:

| Line | Title | Year | Rating |
|---|---|---|---|
| `Dune (2021) 8/10` | Dune | 2021 | 8 |
| `Heat - 8.5/10` | Heat | none | 8.5 |
| `1984` | 1984 | none | none |
| `2001: A Space Odyssey (1968)` | 2001: A Space Odyssey | 1968 | none |
| `- Arrival` and `3. Arrival` | Arrival | none | none |
| `Fahrenheit 11/9` | Fahrenheit 11/9 | none | none |

  Empty lines are skipped, a repeated line is kept once, line 101 gives `100 titles at most. Paste the rest afterwards.` and nothing is searched.
- [ ] Implement, pass. Only a rating out of 10 between 0 and 10, by halves, at the end of the line is a rating; the year must be in brackets.

### Task 2: matches

- [ ] **Failing tests**: one search at a time, in the order of the list; the first result is proposed; under a `score` of `0.86` the row says `Check this one`; `Other matches` lists the others and `Only the title`; a title already in the collection for that type is unticked; `Stop` keeps the rows already found; a site error on one row shows its message there with `Retry` and the next rows go on; the daily limit of OMDb stops the search with its message and keeps the rows found; closing with rows found asks first.
- [ ] Implement, pass.

### Task 3: adding

- [ ] **Failing tests**: for each ticked row, `details` then `add` with the chosen status, owned formats and rating; `finished` stays empty (never today) and the page says `Finish dates are left empty. You can fill them in on each card.`; a bare title is added without `details`; a failing row stays with its message and `Retry` while the others are added; a second press does not add a work twice; the end says `38 works added.`; the parent gets `culture:changed` once at the end.
- [ ] Implement, pass.
- [ ] Try it on the development server with six real books and series. Screenshot `artifacts/culture-step-5.png`; look at it.
- [ ] Whole Playwright suite and lint, tick step 5, commit `Add works from a pasted list`.

**Done when:** a list with a wrong match, a duplicate and a failing site is added correctly without anything being saved before `Add`.
