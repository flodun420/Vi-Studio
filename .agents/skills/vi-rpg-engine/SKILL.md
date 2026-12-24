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

Use web/gm-rules.js as the live rules module and web/game-master.js for campaign handlers. Run tests/test_gm_live.py with Node available. See GM-14.md.
