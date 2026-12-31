# Step 2: navigation and floating buttons

**Model: Opus.** Read `00-overview.md` and the spec first (`Navigation du haut`, `Boutons flottants du bas`).

**Goal:** no more bars across the window: a centered pill for the six pages, independent floating buttons at the bottom.

**Files:**
- Modify: `web/shell.css`, `web/music.css`, `web/app.css` (rules on the header, `#vx-log`, `#ask-vi-panel`, `#wt-detail`), `web/index.html`, `web/app.js` (`updateMonitorLabel`, `dockSize`), `web/music.js`, `tests-frontend/shell.spec.js`, `tests-frontend/music-dock.spec.js`
- Create: `tests-frontend/floating.spec.js`

**Interfaces consumed:** the shared values of step 1.

**Interfaces produced:** `--dock-space`, set on `#app`: the height the bottom buttons take, margins included. Every page and window ends above it. `--shell-height` stays the height reserved at the top.

**Keep:** `#vi-dock` as the container (the Watcher panel `#wt-detail` lives in it), `#shell-dock-row` with its three groups, `#vi-pocket`, `#music-slot`, `#studio-power`, every id and handler. The corner at the top left stays empty.

**The bottom:**

```text
(Quit) (CPU 12% GPU 4% RAM VRAM)(mode)    (♪ Title — Artist  ⏮ ⏯ ⏭ 🔊)    (21:40 Sat 26)(memory)(note)(Vi•)(logs)(search)
```

Each parenthesis is one rounded shape of its own, `--vi-float`, 1 px border, `--vi-radius-control`, with 6 px between them. Nothing links them. The monitor and its mode button may share a shape; so do the music controls.

### Task 1: the pages pill

- [x] **Failing tests** in `shell.spec.js`: the header has no background and no border; `#primary-nav` is a rounded shape centered within 2 px at the eight widths of the overview; the current page is shown by the accent and `aria-current`; `New chat` and the other page actions stay at the top right; nothing sits in the first 200 px at the left of the header; clicks pass through the empty parts of the header to the page.
- [x] Implement, pass, commit `Float the pages navigation`.

### Task 2: the floating buttons

- [x] **Failing tests** in `floating.spec.js`:
  - `#vi-dock` and `#shell-dock-row` have no background and no border; clicks between two buttons reach the page;
  - each control has its own background, and no two shapes overlap, at every width;
  - order: Quit, monitor, mode, music, then the five controls in the saved order, then Search, last and not draggable;
  - `vi-status-order` saved as `["vi","quick","studio-clock","vx-toggle","workspace-release"]` is restored after a reload; `Alt+ArrowLeft`, `Alt+ArrowRight` and dragging still change it;
  - the memory alert (`data-pressure` `medium`, `critical`) keeps its two colors, with 3:1 against its own background;
  - a missing reading shows `—`.
- [x] The present test on Quit expects a transparent background at rest: it now has its floating shape. Keep the rest of that test (red under the pointer and with the keyboard).
- [x] Implement, pass, commit `Turn the bottom bar into floating buttons`.

### Task 3: narrow windows

In this order as the room shrinks: the date goes; the music keeps play and library; the monitor becomes one icon that opens Vi Watcher. No button leaves the screen.

- [x] **Failing tests** (Review Focus 3): at 1920, 1366, 1093, 820, 700, 560 and 390 px, every button is inside the window, at least 28 px in size, without overlap; when the bar shows only play and library, title, previous, next and volume are usable in the open library (`#music-panel`); the icon of the reduced monitor has the accessible name `Toggle system monitor`.
- [x] Implement with container or media queries, never by measuring in JavaScript, except `--dock-space` when the row wraps on two lines (one `ResizeObserver`). Pass, commit `Fit the floating buttons in narrow windows`.

### Task 4: nothing is covered

- [x] **Failing tests** (Review Focus 2), at 1366×768 and 700×800: scroll to the end of Settings, of a long Writer document, of a long conversation and of the character sheet; the last control or line ends above the buttons (`elementFromPoint` at its center gives it back). Vi Watcher, Logs, Vi, Quick Note and the music library open above the buttons and are not cut by the top of the window; Vi Watcher can be opened, resized with the pointer and with the arrows, and closed, and keeps its height after a reload.
- [x] Implement with `--dock-space`: replace the fixed `44px`, `52px`, `58px` offsets of `#vx-log`, `#music-panel`, `#ask-vi-panel` and `#wt-detail`.
- [x] Whole suite, inventory and lint. Screenshots `artifacts/aurora-step-2-*.png` at the eight widths, on two pages. Look at each one.
- [x] Tick step 2, commit `Keep every page clear of the floating buttons`.

**Done when:** on the development server, the window can go from full width to 390 px without losing a button, with Vi Watcher and the music library open in turn.
