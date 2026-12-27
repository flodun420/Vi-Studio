# Step 13: final check

**Model: Opus.** Read `00-overview.md`, the spec, `baseline.md` and the progress notes of every step first.

**Goal:** no leftover of the old look, documentation up to date, proof that nothing was lost, and Flo's own try.

**Files:**
- Modify: `web/*.css` (removals), `DESIGN-SYSTEM.md`, `AGENTS.md`, `README.md` if a described screen changed, the version in `web/index.html`, `baseline.md`

### Task 1: old styles

- [ ] List the rules of `app.css`, `shell.css`, `music.css`, `planner.css`, `dashboard.css` and `vi-dice.css` that no element matches on any place of the inventory, in any of its states, with the coverage tool of Chromium through Playwright. Check each candidate with a search of its class in `web/*.js` before removing it: a class set by a script does not always appear in a run.
- [ ] Literal colors left: list them, replace those that have a shared value, keep the others with a reason in the list (item colors, Vi's portrait, pictures, weather tints). 1,312 were counted before Aurora.
- [ ] Remove by file, the whole suite after each file, one commit each: `Remove the old styles of <file>`.
- [ ] Compare the screenshots before and after the removals: identical.

### Task 2: whole review

- [ ] Read the whole diff `origin/master...feat/aurora` against the spec, section by section. For each sentence of the spec, note where it is done or the gap. Fix the gaps, test first.
- [ ] Prove the promises: the inventory passes, and the list of `movedTo` is complete and short; `vi.dashboard.layout.v2`, `vi-status-order`, `vi.dock`, `panelLayout` and window positions written by the version before Aurora are read back unchanged (write them with `origin/master` in a temporary profile, open them with `feat/aurora`).
- [ ] The secrets of Game Master: the tests of step 10, and a read of every new picture, tooltip and label.
- [ ] The whole suite once on a single port, one file after the other, as the check on GitHub does. Fonts there are about 7% wider: look at the texts that just fit.
- [ ] Review Focus of the overview: name the test that covers each line.

### Task 3: documents

- [ ] `DESIGN-SYSTEM.md`: rewrite what is out of date (it says five navigation buttons, a future music player, `Reload` and Settings at the bottom). Describe the shared values, spaces, floating buttons, windows, Focus mode, pictures and the inventory: how to add a control, how to record a move.
- [ ] `AGENTS.md`: the new files, and the look now described as Aurora instead of `navy, cyan, violet`.
- [ ] Commit `Document Aurora`.

### Task 4: measures and live try

- [ ] The same measures as in `baseline.md`: same profile, same page, same widgets, same model, same message, same window size. Write them beside the first ones and compare with the agreed limit. Above it: find the cause before going further (an endless animation, a large blur, large pictures on cards).
- [ ] The live try, with Flo, in the real window. Give the list in French, short, and wait for the answers: open the vault; find the widgets in their places; the order of the bottom buttons; Vi Watcher; music and its library; a message from the Dashboard; a voice chat, Focus, `Space`, a click on Vi, `Escape`; two pictures imported in Game Master and a session resumed; a Writer text; a setting searched; the window made narrow; one hour of normal use.
- [ ] Fix what comes back, test first.
- [ ] Tick step 13, commit `Finish Aurora`. Ask Flo before any push or pull request.

**Done when:** Flo says it is good. The report names what was not checked live.
