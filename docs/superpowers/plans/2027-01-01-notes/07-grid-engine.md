# Step 7 — The free grid, computation only

**Goal:** `window.viGrid` places tiles and Vi from saved places. The Dashboard does not use it yet.
**Spec:** `../../specs/2027-01-01-vi-studio-notes-design.md` (Free grid). **Rules:** `00-overview.md`.

**Files:** modify `web/dashboard-layout.js`; create `tests-frontend/dashboard-grid.spec.js` (same way as `dashboard-layout.spec.js`: `page.evaluate`).

**Interfaces — produces** (step 8 uses exactly these):
- `STEP={x:116,y:72}`; sizes in steps: small 2×1, medium 2×3, large 4×6; pixel sizes unchanged (220×60, 220×204, 452×420).
- `tile={id,size,anchor:'left'|'center'|'right',x:int,y:int}`
- `viGrid.pack({width,height,tiles,greeting}) -> {tiles:[{id,x,y,width,height}], vi:{x,y,width,height}, fits:boolean, contentHeight}` — same shape as `viLayout.pack`.
- `viGrid.snap({width,left,top,size}) -> {anchor,x,y}` — from the pixel corner of a dragged tile.
- `viGrid.free({width,height,tiles,size,near}) -> {anchor,x,y}|null` — nearest free place to `near` (`{anchor,x,y}` or `'left'|'right'|'below'`), inside `height`.
- `viGrid.load(definitions,area) -> rows` with `{id,size,anchor,x,y,hidden,interval}`; `viGrid.save(rows)`; key `vi.dashboard.layout.v3`.

Pixel x: left → `x*116`; right → `width - tileWidth - x*116`; center → `round((width-tileWidth)/2) + x*116`. Pixel y: `y*72`. Anchor from the tile's centre: left third, right third, else center.

Vi: the reserved box is 220×204 centred at the top. Her width is the largest from `min(810,width)` down to 220 whose rectangle (`width` by `width*260/480 + greeting`, centred, top `max(0,round((height-h-greeting)/8))`) overlaps no tile.

- [x] Tests:
  - each anchor gives the pixel x above; `snap` of that pixel gives the same `{anchor,x,y}`;
  - a tile saved over the reserved box, or over an earlier tile, or outside a narrower window, is shown at the nearest free place; `tiles` passed in is unchanged;
  - no tile of any result overlaps another or the reserved box (loop over widths 700–2560 step 31 with the eight default tiles);
  - with no tile, Vi is `min(810,…)`; a Large tile near the centre makes her smaller; surrounded, she is 220;
  - `width<700` → the same stacked result as `viLayout.pack`, ordered by `y` then `x`;
  - `free` returns `null` when `height` is full, and never a place under Vi's box;
  - `load` with only a `v2` key gives places equal, within one step, to `viLayout.pack` of `v2`; `v2` and `v1` are left as they were; broken JSON or unknown fields give the default places.
- [x] See them fail, implement, pass. Whole suites. Commit "Compute a free Dashboard grid". Tick step 7.
