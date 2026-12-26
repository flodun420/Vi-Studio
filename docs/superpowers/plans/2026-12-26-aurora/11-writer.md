# Step 11: Writer

**Model: Sonnet.** Read `00-overview.md` and the spec first (`Writer`).

**Counts:** words come from `countWords()` of the audit fixes, never from a new count.

**Goal:** a home that brings Flo back to the text, compact lists, a centered editor.

**Files:**
- Modify: `web/writer.js` (`hub`, `treeRender`, `browse`, `editor`), `web/shell.css` (`#notes` rules), `web/app.css`, `tests-frontend/writer33.spec.js`, `tests-frontend/writer34.spec.js`
- Create: `tests-frontend/writer-look.spec.js`

**Keep:** every `data-wact`, the saved data, the undo history, autosave, `vi.writer.tree`, the width of the sidebar, the Focus mode and its key (`vi.writer.focusKey`). Writer has **no filled button at all**: quiet icons with a tooltip and an accessible name. The colors Flo gave to projects, notes and folders do not change.

### Task 1: the counters, then the home

- [ ] **Failing tests** in `writer-look.spec.js`: the sidebar shows, beside `Quick Notes`, `Projects`, `World & Files`, `Archive` and `Trash`, the same numbers `hub()` computes today (0 included), in the accessible name too (`Projects, 3 projects`); they follow a creation, an archiving and a deletion without a reload; with the sidebar folded, each entry can still be reached by unfolding it.
- [ ] Then: the `Library` list is gone from the home, and only then. Its five entries get `movedTo` in `inventory.json`.
- [ ] **Failing tests** for the home: `Continue writing` shows the last document with its title, place, words and an extract of its last 300 characters of text at most, as plain text (a document with `<b>`, a Markdown table or only spaces does not break it); then recent projects (at most 4, by latest change of any of their documents, paused ones excluded) with their color; then the last changes. An empty Writer invites to create a note.
- [ ] The extract comes from what the page already has. If the list does not hold the text, read that one document with the existing `/api/writer` read, and show the card first, without waiting.
- [ ] Implement, pass, commit `Open Writer on the last text`.

### Task 2: lists

- [ ] **Failing tests**: projects are a compact list, folders apart above them; name, format, words, date and color fit on one line at 1366 px and on two at 700 px; sorting, filters, search, colors, drag to reorder, `Check project`, export and the manuscript export work as before (existing specs); with 200 rows, scrolling, searching and opening one still work, and the page keeps its place on the way back.
- [ ] Implement, pass, commit `Make the Writer lists compact`.

### Task 3: editor

- [ ] **Failing tests**: the text is centered, 760 px wide at most; the scene details are at the right, fold and stay folded after a reload; Back, title, files, references, Focus, history, export, story check and formatting are all there; the document's last line is reachable above the floating buttons (Review Focus 2); typing, undo, autosave, a conflict message and leaving with unsaved text behave as before; Focus shows only title, text and counter (existing test), whatever the window width.
- [ ] Implement, pass, commit `Center the Writer editor`.
- [ ] Contrast of at least 4.5 on home, lists, editor and dialogs, on colored rows too. No filled button anywhere in `#notes`: test it.
- [ ] Whole suite, backend, inventory, lint. Screenshots `artifacts/aurora-step-11-*.png`: home empty and full, a project, the editor with details open and folded, Focus, 700 px. Look at each one.
- [ ] Tick step 11, commit `Restyle Writer`.

**Done when:** on the development server, with a made-up novel of twenty scenes, Flo's usual path works: home, last text, write, details, Focus, export.
