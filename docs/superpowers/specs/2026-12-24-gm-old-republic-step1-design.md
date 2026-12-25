# Game Master, Old Republic step 1: dossiers and period identity

Approved by Flo in chat on 2026-12-24. All earlier campaigns were deleted by Flo, so old saves need no migration.

## Why

Flo plays alone and wants a Game Master that feels real. Step 1 prepares the three Old Republic periods. It does not enrich the story yet: the draw is step 2 and lore cards are step 4.

## What changes

- The three dossiers live in `backend/dossiers/`, read by `backend/gm_dossiers.py`. The server never serves them. Secret cards (`gm_only`) must not reach the page or a narrator request.
- A new game in one of the three periods stores `setup.dossier`.
- Each period offers exactly the 12 species of its dossier. Other eras keep the general list.
- Class `agent` is shown as Information Broker (Mandalorian Wars), Double Agent (Revan's Empire) and Imperial Agent (Galactic Cold War). Skills, gear and id stay the same. The name is stored on the sheet as `className`.
- In player games, NPC goals appear only in Cheats, in a closed "NPC goals (spoilers)" drawer. NPC secrets appear nowhere. A human Game Master still sees both. This applies to every setting.
- Period texts no longer name what people of the time cannot know, and the Jedi Council gives way later in the Mandalorian Wars.

## Approaches

- Dossiers on the server (chosen): secrets stay out of the browser.
- Dossiers in the page: simpler, but anyone can read the secrets there.

Species, class names and picker texts are already public, so they stay in the `periods` list in `web/game-master.js`. A test compares them with the dossiers.

## Also fixed

Games hosted by a human Game Master copied the setup and lost the link to the chosen period, so they ignored its classes. Periods are now matched by era name.

## Checks

`tests/test_gm_dossiers.py`, `tests/gm_live.cjs`, `tests-frontend/gm-periods.spec.js`.
