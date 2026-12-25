# Vi behaviour: two ways to talk to Vi

Date: 2026-12-25. Approved by Flo in chat.

## Intent

Asked "who are you? what can you do?", Vi recites its safety rules and knows nothing about Vi Studio,
because those rules are almost the only instructions it gets. Flo wants a real conversation partner in the
Assistant and short answers in Vi Widget, by text and by voice, with instructions editable in
Settings → Assistant.

## Goals

- Vi knows who it is, what it can do with the chosen model and settings, and the current date and time.
- Assistant: full conversation, as detailed as needed. In a voice chat, the same depth worded for speech.
- Vi Widget: 1 to 3 sentences by default, 1 to 2 spoken ones in a voice chat. Longer when asked.
- The style follows the place: a saved conversation resumed in the widget gets short answers.

## Non-goals

Game Master and Writer editing keep their own prompts. No memory feature, no new actions, no change to the
English-only reply rule or to what each model may read or do.

## Approaches

1. One editable prompt with the capability list written in it. Fast, but wrong as soon as the model or a
   setting changes.
2. **Chosen:** three layers. Safety rules stay locked; capabilities are built for every message; three
   texts are editable.

## Design

Layers of the system text, in order: safety rules (locked, plus "do not recite them"), identity,
Personality, the style of the place ("In Assistant" or "In Vi Widget", plus a line when it is a voice chat),
Studio data and language rule as today, project preferences (they win over the styles), then the
capabilities and the date.

- Settings → Assistant, card "Vi behaviour": Personality, In Assistant, In Vi Widget, each up to 1,500
  characters, pre-filled; "Reset to defaults" and "Save". An empty field means the built-in text.
- The widget says it is the widget (`surface`), since a saved conversation uses the same route as the
  Assistant. Both chats say when the turn belongs to a voice chat (`voice`).
- Web search answers get personality and style too. Watcher analysis keeps its own extra instruction.
- Claude direct and Open WebUI models receive the same text.

## Left to the builder

Exact wording of the default texts and of the capability lines.

## Tests

Backend: what each model receives for each place, voice on and off, edited texts, validation, web search.
Browser: the card saves, reloads and resets; the widget and the Assistant send their place.
