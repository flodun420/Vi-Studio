# Game Master

The rules of play are in `.agents/skills/vi-rpg-engine/SKILL.md`.

- `backend/gm_dossiers.py`, `backend/dossiers/`: Old Republic period content. It holds secret cards and is never served to the page.
- `backend/gm_period.py`: one period turn, using `gm_time.py` (clock, major events), `gm_lore.py` (cards, forbidden words), `gm_intent.py` (what the player refuses, read by the clock and by the scene check in `gm_scene.py`), `gm_start.py` and `gm_names.py` (the draw behind "Your start").
- `backend/gm_plot.py`, `backend/gm_exam.py`: hidden story and chapter summaries, narrator exam. `backend/gm_claude.py`: direct Claude API over standard-library HTTP, with the vault entry `anthropic`. It serves the Game Master, and Claude in the Assistant, Vi widget, Writer edits and capture (`StudioState.assistant_models` lists it after Open WebUI).
- `backend/gm_pictures.py`, `web/gm-pictures.js` (loaded before `game-master.js`): Flo's own Game Master pictures, one per game, era and period (28 places, `SLOTS` and `GM_SLOTS`, same order), kept in `<data_dir>/gm-pictures/` with a 640 px copy, not in the daily backup, never in the repository. The `Pictures` page (Game settings) manages and imports them by file name. `gmPictures.html({world,era,period},{large,cover})` shows the period's picture, else its era's, the game's, the setting's old cover, then a gradient; it reads nothing else of a campaign. With `data-gm-pictures="off"` none is shown or asked for, except on the `Pictures` page.
