---
name: vi-rpg-engine
description: "Use when implementing the Vi Studio Game Master, campaign state, or tabletop rules."
---

# Vi Rpg Engine

## Current state

Game Master is implemented in web/app.js with campaigns, character creation, dice checks, journals and player/GM modes.

## Guidance

- Keep dice, DCs, modifiers, HP, inventory, and effects deterministic and local; AI text narrates validated outcomes.
- Validate model-produced structured data before applying it, and persist rolls and state transactionally.
- Reloading a saved campaign must never reroll or duplicate effects.
- Keep campaign model selection and context separate from Assistant chats; label any sample content as sample data.
