# Vi Studio notes of 2027-01-01 — design

Accepted by Flo on 2027-01-01, with two additions: Vi adapts to the widgets and is always visible; the "chrono" is a countdown timer that stays in front of every Vi Studio window.

## Intent

A Dashboard arranged the way Flo wants it, with less on screen, and frequent actions done without opening a window. Plus Flo's CD collection in Culture Corn.

## Goals

- Widgets can be placed anywhere on the Dashboard, gaps included.
- The top and bottom icon bars stay out of sight until wanted.
- Date opens the calendar; time opens a timer.
- Quicker LouLou, Tasks, Weather, Daily Briefing.
- "My Games" is called "Quest Log".
- Culture Corn: a zoomed-out timeline, favourites, music.

## Non-goals

- No free pixel placement and no overlapping tiles.
- (Changed the same day, Flo's request after trying: the bars hide on every page, not only on the Dashboard.)
- No timer over other applications of the PC, and none when Vi Studio is closed.
- No change to the games spreadsheet, the separate "Mes Jeux" app, widget ids, API routes or database tables of games.
- No autostart, no new dependency, no new cloud key.

## Approaches

Placement:
1. **Snapping free grid (chosen).** Any free cell, gaps allowed, Vi reserved in the middle. Predictable at every window size.
2. Free pixels. Total freedom, but tiles overlap and move when the window changes size.
3. Keep the three zones and allow gaps. Cheap, but still no tile in the middle rows or bottom corners beyond the zones.

## Decisions

### Free grid
- Step: 116 px across (half a Small tile), 72 px down. Small is 2×1 steps, Medium 2×3, Large 4×6. *(builder's call)*
- A tile is saved as `{anchor, x, y}`: anchor `left`, `center` or `right`, chosen by the third of the window it was dropped in, so a tile on the right edge stays there when the window changes.
- A tile that no longer fits (smaller window) is shown at the nearest free place. Its saved place is not rewritten.
- A box of 220×204 px at the top centre belongs to Vi: no tile may cover it.
- Vi is the largest size, up to 810 px wide, that overlaps no tile. She never disappears and never goes under 220 px.
- Under 700 px of width the Dashboard stacks as today; dragging is off there and the menu keeps Earlier / Later.
- The tile menu keeps Left side, Right side, Under Vi (send to the first free place there) and replaces Earlier / Later with Move up / down / left / right.
- New layout key `vi.dashboard.layout.v3`, built from `v2` the first time. `v2` and `v1` are never written again.

### Bars
- Every page, with a mouse, at 701 px of width or more. Away from the Dashboard the page stays 40 px clear of both edges.
- They lie over the page and take no room. A bar shows when the pointer is within 38 px (about 1 cm) of its edge, or has keyboard focus.
- It stays while the pointer is on it, while one of its menus or the Watcher is open, then leaves after 400 ms.
- The message bar moves up while the bottom bar shows, so nothing is covered.
- While Vi Ear listens or stands by, its dot stays visible at the bottom edge.
- The music player is part of the bottom bar and hides with it; the music keeps playing.

### Date and time
- The date opens the Planner on the month view.
- The time opens a timer: 5, 10, 15, 30 minutes or any number from 1 to 600, Start, Pause, Resume, Reset. One timer at a time.
- While it runs, the remaining time floats bottom right, above every page and window of Vi Studio, windows that block the page included.
- At zero it says "Time's up" and beeps every 3 s for at most a minute, until dismissed.
- It survives a reload. If it ended while Vi Studio was closed, "Time's up" shows at the next opening.

### LouLou
- Window: "+ Walk" goes; "+ 15 min walk" stays; "+ 30 min walk" is added. Walks of another length: Start / End walk, or edit an entry.
- Medium tile: "+15 min", "+30 min", "+150 g", next to Start / End walk.

### Tasks
- Medium tile: a "New task" field; Enter adds a task with no due date. "Open tasks" and "+ Task" go from the tile.
- Large tile: "Open tasks" goes.
- Clicking the Tasks widget (and its "+ Task") opens a small window titled "Tasks": no Calendar, Missed, History or ICS. Opening one item from the search still opens the full Planner.

### Weather
- The location fields move to Settings → Widget library → Weather. The weather window no longer shows them. "Set location" goes there.

### Daily Briefing
- Two new sources, off until ticked: **Quest Log** ("Next: <title> · N to play") and **Culture Corn** ("In progress: <title> · Up next: <title>").

### Quest Log
- Every visible "My Games" becomes "Quest Log". Vi understands both names.

### Culture Corn
- Timeline: the whole chart fits the window width; block height shrinks so that the tallest year stays readable.
- Favourite: a heart button on the card (saved with the card), a heart on the covers and spines of favourites, a "Favorites" filter, a `Favorite` column in the CSV export.
- Music, a fifth type: title (album), artist, label, tracks, year, genres, formats CD, Vinyl, Cassette, Digital file, the same statuses and rating as the other types.
- Music search and covers: MusicBrainz and Cover Art Archive, no key. Only what is typed as title, and the year, is sent.

## Constraints

- Interface text in English. Aurora look. Reduced motion honoured.
- A widget stays data: new actions go in the closed list with their permission.
- Every control removed or moved is accounted for in `tests-frontend/inventory.json`.
- A failing test before any code.

## Left to the builder

Exact spacing and colours inside the Aurora values, the shape of the heart and of the drawn album cover, the beep.
