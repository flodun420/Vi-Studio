# Step 9: Game Master home and creation

**Model: Sonnet.** Read `00-overview.md` and the spec first (`Game Master`, `Pages`).

**Goal:** a home that starts with the last game, illustrated game cards, and one bar of steps through the creation.

**Files:**
- Modify: `web/game-master.js` (`vHome`, `campaignCard`, `presets`, `creation`, `adventureBrief`, `vNew`, `startView`), `web/shell.css`, `web/app.css` (`.gm-*`, `.sw-*` rules they use), `tests-frontend/gm-start.spec.js`
- Create: `tests-frontend/gm-home.spec.js`

**Interfaces consumed:** `gmPictures.html(choice, {large})` of step 8.

**Interfaces produced:** `creationSteps(f)` in `game-master.js`, giving `[{id, label, state}]` with `state` `done`, `current` or `next`.

**Keep:** every `data-act`, the saved campaigns, the order and the hiding of games, the Game settings menu and all it holds, the two starts (`Your start →`, `Start without looking`).

### Task 1: home

Order on the page: the last game, large, with its picture; the games as cards; saved campaigns; archived campaigns. `Export`, `Import`, `Game settings` and `New campaign` stay at the top right.

- [ ] **Failing tests** in `gm-home.spec.js`:
  - the last played campaign shows its picture (large), name, character, turns, date, last lines and `Continue`; without a campaign, `No campaign played yet.` and the games come first;
  - the character's portrait still shows on the resume card and on the campaign cards;
  - game cards show their picture, name, text and all their present actions; dragging and `Alt+←/→` still change the order; hiding and restoring still work;
  - `Continue`, `Edit`, `Archive`, `Restore`, `Delete`, `Export` and `Import` work as before (existing specs);
  - 40 campaigns and a name of 100 characters do not break the layout; text on a picture keeps 4.5 of contrast on a white and on a black picture (a dark veil under the text);
  - at 1366 px, the resume card and the first game cards are visible without scrolling.
- [ ] Implement, pass, commit `Open Game Master on the last game`.

### Task 2: the steps

The bar has the same place in every view of the creation, under the title.

| Game | Player | Game Master |
|---|---|---|
| Star Wars | `Era → Role → Story → Character` | `Era → Role → Story` |
| Middle-Earth | `Period → Role → Story → Character` | `Period → Role → Story` |
| Dungeons & Dragons | `Edition → Role → Story → Character` | `Edition → Role → Story` |
| Cyberpunk, a setting made by Flo | `Setting → Role → Story → Character` | `Setting → Role → Story` |

`Your start` belongs to `Character`. Before the role is chosen, the bar shows the Player's four steps.

- [ ] **Failing tests**:
  - for each row: labels, order, `aria-current="step"` on the current one, and the bar at the same place (within 1 px) from the first to the last view;
  - a done step can be pressed to go back; a later one cannot;
  - going back from Character to Era and forward again keeps the role, every answer of Story, the name, class, species, scores, biography and portrait; changing the era keeps all that still exists there and says in one line what was reset;
  - Player, then `Change role` to Game Master, then back: nothing typed is lost;
  - the present flows of `gm-start.spec.js` and `gm-periods.spec.js` pass, with their selectors unchanged.
- [ ] Implement, pass, commit `Show the steps of a new game`.

### Task 3: look

- [ ] **Failing tests**: amber accent, one filled button per view at most, contrast of at least 4.5 in home, eras, role, story, character and `Your start`; the last field of Character is reachable above the floating buttons at 1366×768 (Review Focus 2).
- [ ] Restyle the edit views too (`stock`, `setting`, `runEdit`, `instant`, `exam`, `contexts`, `pictures`): shared panels and fields only, no change of layout.
- [ ] Implement, pass, whole suite, inventory, lint. Screenshots `artifacts/aurora-step-9-*.png`: home empty and full, each step for a Player and for a Game Master, 700 px. Look at each one.
- [ ] Tick step 9, commit `Restyle Game Master home and creation`.

**Done when:** on the development server, one game per world can be started as a Player, and one as Game Master, going back twice on the way.
