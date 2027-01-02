---
name: vi-rpg-engine
description: "Use when implementing the Vi Studio Game Master, campaign state, or tabletop rules."
---

# Vi Rpg Engine

## Current state

Game Master is implemented in web/game-master.js with campaigns, character creation, dice checks, journals and player/GM modes.

## Guidance

- Keep dice, DCs, modifiers, HP, inventory, and effects deterministic and local; AI text narrates validated outcomes.
- Validate model-produced structured data before applying it, and persist rolls and state transactionally.
- Reloading a saved campaign must never reroll or duplicate effects.
- Keep campaign model selection and context separate from Assistant chats; label any sample content as sample data.

## Game Master 14.0

Campaigns persist through web/gm-store.js (browser working copy) and backend/gm_store.py (SQLite, revisions). Keep save() synchronous. Run tests-frontend/gmstore20.spec.js after any change to either.

backend/gm_checks.py decides checks, dice and damage, with no fallback in the page; web/gm-rules.js only helps the interface and the comparison tests. web/game-master.js holds the campaign handlers. Run tests/test_gm_live.py with Node available. See GM-14.md.

## Old Republic dossiers

- `backend/dossiers/` holds one file per period, read by `backend/gm_dossiers.py`. Never serve these files or copy their cards into the page.
- Cards with `gm_only` are secrets kept for the hidden scenario. They must not reach the player or a narrator request during play. Flo plays these campaigns: name a card id, never quote its content.
- Species, the period name of the `agent` class and the picker text live in `periods` in `web/game-master.js`. `tests/gm_live.cjs` compares them with the dossiers.
- In player games, NPC goals show only in the Cheats drawer and NPC secrets show nowhere. A human Game Master sees both.
- The server owns the clock and the major events. The page keeps `worldState.time` and sends it back, so undo and rewind restore it. A play request names past events and the next one only.
- The hidden story (`c.plot`) is encoded and shows only in the closed drawer of the Cheats panel. Never log or quote it.
- `gm_period.Turn.freshness` keeps period games moving: one item of `NEWS` after two quiet turns (count kept in `worldState.calm`), word pairs worn out in the last eight scenes (`gm_scene.worn`, cloud only), and the whole player action (`left` in a cloud reply asks for one rewrite). An incomplete Open WebUI reply is asked again once.
- Claude is billed to Flo. Haiku is the default Claude model and the only one Auto may pick (Flo, 2026-12-25). Keep the confirmation in `cloudConsent`. Exams on a cloud model ask first.
- Time is short by default: 1 minute for speech, a gesture or a fight, 15 for a search or a walk, 45 across a city, 2 to 10 hours between worlds. "Hyperspace" is a place. "Let time pass" sends a normal action between two scenes.
- `start` carries a mood (danger is one of ten) and `avoid`, the themes of the last three games (`gm_start.MOTIFS`). `gm_period.calmer` replaces the prompt lines that push every scene towards danger; games without a dossier keep them.
- An attack needs a person: a blow at a machine opens no fight, and a warning shot is a plain check. `settleEnemies` ends a fight when the story leaves the enemy behind.
- A scene that repeats half of a recent one is asked again once, then its repeated sentences are cut.
- Local narrators get less than cloud ones: no `time.next` (a small model announces it), two new names at most, only real skills and difficulties in the schema, and no roll for a pause, a trip or a plain question (`Turn.easy`).
- "Your adventure" holds what stays true all game, "Your start" only the first scene. In dossier player games `setting` and `pace` are not asked and `launchCampaign` drops them; the player's wish (`motivation`) is written on the character page.
- The draw reads `focus`, `ties` and `company` from `startHero`. Rows may list exact answer labels (`gm_start.ANSWERS`): `company` and `ties` exclude, `focus` only prefers, after "not in recent games". Tag `company` or `ties` only when the text presupposes it. Tags never leave the server.
- `S.contexts` holds the player's edits to starting situations. The dossier files never change.
- The local model reads 4,096 tokens. After any addition to a play request, run `tests/test_gm_period.py`, which checks the size.
- Run `tests/test_gm_dossiers.py`, `test_gm_start.py`, `test_gm_period.py`, `test_gm_story.py`, `node tests/gm_live.cjs` and the `gm-*` specs in `tests-frontend/` after a change here.
