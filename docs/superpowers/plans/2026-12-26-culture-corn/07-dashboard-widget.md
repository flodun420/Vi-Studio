# Step 7: the Dashboard widget

**Model: Sonnet.** Read `00-overview.md` and "The widget" in the spec first.

**Goal:** the Culture Corn tile in three sizes, and its window.

**Files:**
- Modify: `web/dashboard-widgets.js`, `web/dashboard.js`, `web/widget-blocks.js`, `web/dashboard.css`, `eslint.config.js` (`openCultureSettings` for `dashboard.js`)
- Create: `tests-frontend/culture-widget.spec.js`
- Adapt: `tests-frontend/widget-blocks.spec.js`, `dashboard-tiles.spec.js`, `dashboard-gallery.spec.js` (nine widgets become ten), `games-widget.spec.js` only if its list of widgets needs the new one

**Interfaces consumed:** `GET /api/culture`; `op: step`, `status`, `next`; `/culture.html` with `#collection`, `#add`, `#work/<id>`, `#next`, and its three messages; `openCultureSettings()`.

**Interfaces produced:**

- Record: `{id:'culture', title:'Culture Corn', description:'Films, series, books and comics: what you are on and what comes next.', icon:'culture', color:'orange', defaultSize:'small', defaultSide:'right', source:'culture', interval:0, content:culture, full:'open-culture', actions:['open-culture','open-work','add-work','step-work','finish-work','other-work','draw-work','queue-work'], permissions:['culture']}`. Every action has the permission `culture`.
- The `covers` block accepts an optional `from`, `'games'` (default) or `'culture'`; the picture comes from `/api/culture/cover/<file>`. Any other value refuses the block.
- In `dashboard.js`, what is written for games alone becomes a small table `{games: {page:'/games.html', settings: openGamesSettings}, culture: {page:'/culture.html', settings: openCultureSettings}}`, used by the window, by the messages `<id>:changed`, `<id>:close`, `<id>:settings`, and by `placeNewcomer(id)`. My Games behaves exactly as before.

**Content by size** (`works in progress` are sorted by `updated`, latest first):

| Size | In this order, the first that applies |
|---|---|
| Small | work in progress `Severance · S2 E4` (title alone without progress); `Next · Title`; last finished `Title · 9/10` (title alone without rating); `12 to discover`; `Add your first work` with an `Add` button |
| Medium | work in progress: `covers`, title (`open-work`), progress, and one main button: `step` as label (`step-work`), or `Mark finished` for a film and for a series or comic at its end that is no longer running (`finish-work`), or `Update page` for a book (`open-work`), or the words `Up to date` for a series or comic at its end that is still running; `Other` when several are in progress (`other-work`); `Draw` when something is to discover (`draw-work`) |
| | after `Draw`, or with nothing in progress: a drawn work with `Draw again`, `Up next` (`queue-work`), and `In progress` (`other-work`) to come back when there is one |
| | nothing at all: `Nothing to discover yet.` with `Add` |
| Large | `stats` of finished works: `Films`, `Series`, `Books`, `Comics`; two shelves of two `covers`: `In progress` (else `Up next`) and `Last finished` (by `finished`, then `updated`); alone, a shelf holds four; `Add` |

The shown or drawn work is kept in `r.view`, as for My Games. A busy tile ignores a second press of `+1`.

### Task 1: shared parts, without a new tile

- [ ] **Failing tests** in `widget-blocks.spec.js`: `from: 'culture'` gives the right address; `from: 'x'` is refused; without `from`, the address of My Games is unchanged.
- [ ] Implement `from` and the table in `dashboard.js`. `games-widget.spec.js` passes unchanged. Commit `Let another page use the My Games window`.

### Task 2: Small and the window

- [ ] **Failing tests** in `culture-widget.spec.js`, on the model of `games-widget.spec.js` (`/api/culture` answered by the test with `culture-data.js`): the five contents of Small; a long title is shortened but never its progress; the name `Culture Corn` is whole in Small with DejaVu Sans; the window opens on `#collection`; `Escape` inside the frame closes it and the focus comes back to the tile; `culture:changed` refreshes the tile; `culture:settings` opens the card in Settings; a message from another source is ignored; at 1440 × 1000 Vi keeps the same width with and without the newcomer, and a saved layout that already has `games` keeps every tile where it was; the gallery has an example.
- [ ] Implement the record, the loader and Small. Pass, commit `Add the Culture Corn tile`.

### Task 3: Medium and Large

- [ ] **Failing tests**: each row of the table above; `+1 episode` sends `op: 'step'` with the id and redraws; an error shows a message and the tile keeps its content; `Other` goes round the works in progress; the drawn work changes only on `Draw again`; a click on a cover opens `#work/<id>`; `.dw-body` does not overflow (`scrollHeight <= clientHeight`) in the three sizes with the longest titles; loading, empty and error states with `Retry`; a locked vault says `Unlock your Vi Studio vault first.`
- [ ] Implement. In `dashboard.css`, widen the My Games rules with `:is([data-kind=games],[data-kind=culture])` where the layout is the same, rather than copying them. Pass.
- [ ] Contrast of the texts. Screenshots of the three sizes and of the whole Dashboard at 1440 × 1000 in `artifacts/culture-step-7-*.png`; look at them, with My Games beside it.
- [ ] Whole Playwright suite and lint, tick step 7, commit `Show what is in progress on the Dashboard`.

**Done when:** the three sizes work, My Games is unchanged, and Vi has not shrunk by herself.
