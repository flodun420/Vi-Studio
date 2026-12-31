# Vi Studio design system: Aurora

One night background, rounded panels, a quiet light, and one color per space. The shared values live in `web/design-system.css` and are named `--vi-*`. All text on screen, accessible names included, is in English. No downloaded font, no extra package.

## Shared values

| Name | Use |
|---|---|
| `--vi-bg`, `--vi-text`, `--vi-muted` | page background, text, secondary text |
| `--vi-surface` | a panel laid on the page; see-through |
| `--vi-float` | whatever covers other content (window, menu, dialog); opaque |
| `--vi-surface-raised` | a control, or a row under the pointer; opaque |
| `--vi-border` | every border |
| `--vi-accent`, `--vi-on-accent` | the color of the space, and the text on a surface filled with it |
| `--vi-violet` | the lavender of the V |
| `--vi-error`, `--vi-success` | the same in every space |
| `--vi-radius-panel`, `-control`, `-tile`, `-tile-small` | 20, 14, 24 and 20 px |
| `--vi-fast`, `--vi-page` | 200 ms for an interaction, 300 ms for a page |
| `--vi-glow` | the fixed light behind a page |

Never write a new literal color. `tests-frontend/old-styles.spec.js` refuses one, and lists the ones kept with their reason: shadows, masks, Vi's portrait and states, warnings, the monitor scale, the startup error, the map pin, the gradient of each game, charts, the own color of a tile, and the blue of Projects in the Assistant. It also refuses a selector whose class no page draws.

- The accent marks the selection, the main action, the keyboard focus and the glow. Nothing else.
- Text keeps a contrast of at least 4.5, measured with `contrasts()` from `tests-frontend/contrast.js`. Text on a filled accent is always `--vi-on-accent`.
- At most one filled button per view, for its main action. None in Writer, none in a tile.
- No frame inside a frame. Icon buttons carry a tooltip and an accessible name.
- No `backdrop-filter` on what is always on screen. Only Vi's orbits move without end.

## Spaces

`render()` sets `data-space` on `<html>` to the page shown, which sets the accent: `dashboard`, `assistant`, `writer`, `game-master`, `library` (Builder), `settings`. A window sets its own on its root and keeps it over any page: Quick Note `writer`, Vi `assistant`, Planner and Tasks `planner`, LouLou `loulou`.

## Preferences

`web/appearance.js` runs before the first paint and saves `vi.appearance`. Settings, Appearance holds its three switches:

- `Reduce animations`: `data-motion="reduced"` on `<html>`, also set when the system asks for it. Scripts ask `viAppearance.reduced()`, never `matchMedia`.
- `Solid panels`: `data-panels="solid"`, which makes `--vi-surface` opaque.
- `Show Game Master pictures`: `data-gm-pictures="off"` when unchecked.

## Navigation and floating buttons

There is no bar at the top or the bottom. The six pages are icons in a centered pill, `#primary-nav`; the top left corner stays empty, and a page's own button (`New chat`) is at the top right.

The bottom holds separate buttons, each with its own background, in `#vi-dock`, which draws nothing itself:

- left: `Quit` and the system monitor with its display mode;
- center: the music player;
- right: clock, memory, Quick Note, Vi and Logs, then Search. The first five are moved by drag or `Alt+Left/Right`; their order is saved in `vi-status-order`. Search does not move.

`--dock-space` (`web/shell.css`) is the height they take: 50 px, or 90 px under 520 px wide. A page or a window ends above it. Scripts read it with `dockSpace()`. In a narrow window the date goes first, then the music keeps play and library (the rest is in the open library), then the monitor becomes one icon.

## Windows

The block at the end of `web/app.css` gives every window and dialog the same float surface, radius and close button. A window over a page is opaque, whatever is behind it. My Games and Culture Corn are frames: `games.css` writes the shared values again, and `web/dashboard.js` copies `data-motion` and `data-panels` into them. Place, size and note groups are behavior, not style: `windows-behaviour.spec.js` pins them.

## Dashboard widgets

- A tile is a multiple of a 220 by 60 px cell with a 12 px gap: Small 220 by 60, Medium 220 by 204, Large 452 by 420.
- At rest a tile is neutral, with its icon in `--widget-color`; the border and the background take a tint under the pointer or the focus. Its main action is colored text. Weather keeps a light tint of the sky, Game Master a light amber one.
- Content is built from the blocks of `web/widget-blocks.js`. Add a block type there rather than drawing inside a widget.
- A ring or a progress bar needs a real goal. A missing value shows as a dash, never as a made-up one.
- The message bar (`composerParts`) is the same on the Dashboard and in the Assistant. `Add` holds the files and the emoji.

## Voice focus

`web/voice-focus.js` lays Focus over the page, and makes the rest inert except dialogs and messages. It never calls `render()` and never starts or stops sound by opening or closing. The wave is cyan for the microphone and lavender for Vi's voice; with fewer animations one level bar replaces it.

## Game Master pictures

`gmPictures.html({world,era,period},{large,cover})` shows the picture of the period, else of the era, of the game, the setting's own cover, then a gradient. A picture depends on these three choices only: never on a card, a goal or anything hidden. Cards use the small copy; the resume card and the session banner use the large one.

## Inventory of the controls

`tests-frontend/inventory.json` holds every control of every page and window: role, accessible name, shortcut. `inventory.spec.js` opens each place and looks for them.

- A new control: run `UPDATE_INVENTORY=1` with `inventory.spec.js`. It only adds what is new.
- A control moved or renamed on purpose: give its entry `movedTo`, with the new `place`, `role` or `name`. Never delete the entry to make the test pass.
- `INVENTORY_SHOTS=artifacts/<folder>` also photographs each place at 2560, 1920, 1366 and 700 px wide.
