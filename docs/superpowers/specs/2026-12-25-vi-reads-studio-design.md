# Vi reads Vi Studio, one share box, text files

Date: 2026-12-25. Approved by Flo in chat ("Oui aux deux").

## Intent

Vi should read everything that happens in Vi Studio (Dashboard widgets, Writer, Game Master, past
conversations and so on). One "share" box decides what cloud models may know. Long instructions and personal
information can come from text files instead of the boxes.

## Decisions

- **One box** (Settings → Assistant → Personal information). Ticked: cloud models receive personal
  information, personal files and everything Vi reads. Unticked: none of it, including earlier exchanges
  where a model used it. The per-source "Cloud" boxes in Vi Core are removed.
- **Overview on every message**, names and counts only; details when the question asks for them or names an
  item. Vi only reads.
- **Sources:** Planner, weather, LouLou, Writer (projects, folders, documents, world entries, files), Game
  Master (campaigns as the player sees them), Assistant conversations, music. Stored source choices are
  widened to all once. Vi Core's switch and local source boxes stay.
- **Never read:** Game Master hidden story and secrets, API keys, the vault.
- **Files:** `.txt` and `.md`, several, under Personality and Personal information, copied into Vi Studio,
  20,000 characters per section. Personality files are sent like the personality itself, box or not.

## Build order

1. Text files. 2. The single box. 3. Wider reading and overview. Each with its failing tests first.
