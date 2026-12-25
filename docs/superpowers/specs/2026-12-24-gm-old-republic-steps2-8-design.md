# Game Master, Old Republic steps 2 to 8

Requested by Flo on 2026-12-24 ("build every step, then tell me every test to run"). Step 1 is described in its own note.

## Rules that never bend

1. The player's Game Master instructions, then the biography, beat the draw and the dossier.
2. Code owns dice, HP, time, events and which card is sent. The narrator only tells.
3. Dossiers stay on the server. A `gm_only` card is read once, to write the hidden story before play. It is never in a play request.
4. A play request names past events and the next one. No later event.
5. An era is never called darker or lighter. Tone is the player's choice.
6. A game without a dossier plays as before.

## Where things live

| Piece | Backend | State |
|---|---|---|
| Draw, names | `gm_start.py`, `gm_names.py` | `setup.start`; past draws in `S.startLog` |
| Clock, events | `gm_time.py` | `worldState.time` |
| Cards, period guard | `gm_lore.py` | nothing |
| Hidden story, chapters | `gm_plot.py` | `c.plot` (encoded), `c.chapters` |
| Claude provider | `gm_claude.py` | vault entry `anthropic`, `c.spend` |
| Exam | `gm_exam.py` | last report in `S.exams` |

Time and seeds sit inside `worldState` on purpose: undo, rewind, save, sync and export already carry it. They are removed from the copy sent to the narrator and replaced by a short view.

## Choices left open by the handoff

- **Start time.** 18:00 on Day 1, so an event dated day 0 has just happened.
- **Travel.** Dossiers hold no distances. Each world gets a ring (Core 0 to far Rim 4). A trip takes 1 day plus 1 day per ring crossed. Moving inside a world takes 1 hour. These numbers are invented for play.
- **Long waits.** "I wait two weeks" moves the clock, but stops at the next major event. One major event at most per turn.
- **Changing an event.** The narrator may report `prevented`, `delayed` or `changed`. Code accepts it only for the next event, within 5 days of it, on a turn with a recorded success. Everything else happens as dated. `delayed` moves all later events by 15 days. In the Galactic Cold War `prevented` also gives 10 days.
- **Threat clock at 6/6.** The wait before the next event is cut by a third, then the clock returns to 0.
- **Deadlines.** The narrator can report one the character has just learned, with hours left. Code keeps and shows it.
- **Period guard.** A blocked word retries the scene once, also in the cloud. If the second try still fails, the sentence is removed. If nothing is left, the usual conflict error is shown and the action stays pending.
- **Names.** Invented lists per species. Six unused names go with each opening.
- **Hidden rolls.** Looking for a trap or a lie rolls silently. The journal says a secret check happened, never the result.
- **0 HP.** Capture, robbery or debt, chosen by dice. The hero wakes with a quarter of their vitality.
- **Chapters.** A chapter closes on a major event or after 20 turns. If the summary request fails, code writes a plain one.
- **Claude.** Never part of Auto: it costs money and Flo must pick it. If it fails, the local model takes the turn. Plain HTTP from the standard library, like every other service here.
- **Exam.** Runs from the page. It says how many requests it will send before a cloud run. A second request grades each answer against the dossier's expected and disqualifying notes.
- **Period contexts.** Editable from Game settings. The same editor turns a period into a new custom setting.
- **Hero carry-over.** Offered once the last Mandalorian Wars event has happened.

## Approaches

- Everything decided on the server, state kept by the page (chosen): secrets stay out of the browser, and undo works unchanged.
- State on the server: cleaner secrets, but undo, rewind, export and offline editing would all need rewriting.
- Everything in the page: simplest, but anyone can read the secrets.

The hidden story does reach the browser, encoded so it is not read by accident. That is no protection against someone who wants to read it.
