# Step 8: Game Master pictures

**Model: Sonnet.** Read `00-overview.md`, `picture-names.md` and the spec first (`Game Master`, `Images`).

**Goal:** Flo's own pictures, one per game, era and period, kept by Vi Studio and following the choice on screen.

**Files:**
- Create: `backend/gm_pictures.py`, `web/gm-pictures.js`, `tests/test_gm_pictures.py`, `tests-frontend/gm-pictures.spec.js`
- Modify: `backend/app.py`, `web/game-master.js` (`launchBar`, `render`, `onClick`, `creation`, `presets`), `web/shell.css`, `web/index.html`, `eslint.config.js`, `package.json`, `AGENTS.md`

**Pattern to follow:** `backend/culture_pictures.py` (kinds checked on the first bytes, `.part` then `os.replace`, rights `0o700` and `0o600`), `_picture` in `backend/culture.py` (base64 body), `Handler.cover` in `backend/app.py`, `readCover` in `web/game-master.js` (canvas, 640 px, JPEG).

**Interfaces produced:**
- `backend/gm_pictures.py`: `SLOTS`, the 28 names of `picture-names.md` in that order; `read(state) -> {"pictures": {slot: rev}}`; `change(state, data)`; `image(state, slot, thumb: bool) -> (bytes, type) | None`; `PictureError(message, status)`.
- Files: `<data_dir>/gm-pictures/<slot>.<jpg|png|webp>` and `<slot>.thumb.jpg`. One picture per slot: a new one removes the old one, whatever its type. `rev` is the first 12 characters of the SHA-256 of the picture.
- `GET /api/gm-pictures`; `POST /api/gm-pictures` with `{"op": "set", "slot", "data", "thumb"}` (base64) or `{"op": "remove", "slot"}`; both answer like the `GET`.
- `GET /api/gm-pictures/<slot>?rev=<rev>` and `&thumb=1`. An unknown slot or no picture gives 404.
- `web/gm-pictures.js`, loaded before `game-master.js`: `gmPictures.load()`, `gmPictures.html({world, era, period}, {large})`, `gmPictures.slotFor({world, era, period})`, `gmPictures.open()` for the page, and `GM_SLOTS`: `[{slot, label, world, era, period}]`.

**Which picture is shown**, first found: the period, its era, the game, the cover Flo already chose for that game (`S.catalog[world].cover`), then a gradient in the game's colors with its icon. A setting made by Flo keeps its own `cover`. A name that matches nothing falls to the next level: never a broken image, never a guess (Review Focus 5).

### Task 1: keeping the pictures

- [ ] **Failing tests** in `test_gm_pictures.py`: 28 slots, each once; set then read for JPEG, PNG and WebP; replacing a PNG by a JPEG leaves one picture; 8,000,000 bytes accepted, one more refused with `The picture is larger than 8 MB.`; a text file renamed `.jpg` refused with `This file is not a JPEG, PNG or WebP image.`; slots `../x`, `starwars/`, `STARWARS` and an unknown one refused; a thumb that is not a JPEG or is over 300 KB refused; removing twice is not an error; a failed write leaves the old picture; the daily backup does not hold the folder.
- [ ] Implement, pass, commit `Keep Game Master pictures on this computer`.

### Task 2: the Pictures page

Opened by `Pictures` in Game settings, a view of its own like `exam` (`ui.view = 'pictures'`), with `← Campaigns`.

```text
← Campaigns   Pictures                       [Import pictures]
Star Wars                                    3 of 17
[img] Star Wars · starwars            [Change picture] [Remove picture]
[img] Old Republic · starwars-old-republic   …
```

- [ ] **Failing tests** in `gm-pictures.spec.js`:
  - the 28 places are shown by game, each with its label, its file name without extension, its picture or `Uses Old Republic`, `Uses Star Wars` or `No picture`;
  - `Change picture` accepts JPEG, PNG and WebP; `Remove picture` asks first and exists only where there is a picture;
  - `Import pictures` with five files: two new, one onto a filled place, one unknown name, one text file. The two are saved; the third is listed under `Already has a picture` with `Replace` ticked off by default; the unknown name is listed under `Unknown name` and never placed; the last under its error. Names ignore case and accept `.jpg`, `.jpeg`, `.png`, `.webp`;
  - two files for one place in the same import (`starwars.jpg`, `starwars.png`): both are listed, Flo picks one, neither is saved before;
  - one failure does not stop the others; closing the page while importing asks first;
  - a picture whose large side is over 640 px gets a thumb of 640 px, without distortion, transparent parts on the night color;
  - no request leaves the computer.
- [ ] Implement, pass, commit `Add the Game Master pictures page`.

### Task 3: the picture follows the choice

- [ ] **Failing tests**: with pictures on `starwars`, `starwars-old-republic` and `starwars-clone-wars`: `Setting` in Game settings shows the game's picture and changes at once; the era choice shows each era's; `Story period` changes it at once; a period without a picture shows its era's, an era without one the game's; every other game shows its gradient; an old cover of the game is used until a new picture replaces it, and comes back once that one is removed; a campaign without `setup`, without `era` or with an unknown period shows the game's picture; `data-gm-pictures="off"` shows none and asks the server for none.
- [ ] Cards load the thumbs (`loading="lazy"`); only `{large: true}` loads the full picture. `alt=""`: a picture says nothing the text does not.
- [ ] **Failing test**: with made-up secrets in the campaign (hidden objective, secret cards, NPC goals), none of them is in the HTML, tooltip or address of any picture.
- [ ] Implement in Game settings, the game cards, the era choice and `adventureBrief`. Steps 9 and 10 place it in the resume card and the session.
- [ ] Add `gm_pictures.py` and `gm-pictures.js` to `AGENTS.md` (role, folder, not in the daily backup).
- [ ] Whole suite, backend, inventory, lint. Screenshots `artifacts/aurora-step-8-*.png` with made-up pictures drawn by a canvas: the page, an import with its questions, the era choice. Look at each one.
- [ ] Tick step 8, commit `Show the picture of the chosen game, era and period`.

**Done when:** on the development server, five made-up files dropped at once land in the right places, and changing the period changes the picture. Then give Flo `picture-names.md`.
