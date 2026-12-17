---
name: vi-design-system
description: "Use when editing Vi Studio visual components, interaction states, responsive layouts, or animations."
---

# Vi Design System

## Project facts

Styles and interaction are in `web/app.css` and `web/app.js`; the full application UI is English. The visual reference is `reference/Vi-Studio.html`. The existing palette is navy with cyan and violet accents, thin borders, restrained glow, and reduced-motion support.

## Guidance

- Reuse the current CSS tokens, spacing, button, card, and status styles before adding new variants.
- Keep the Watcher entry in the global header and the assistant history in the right column.
- Represent connection state only after a real health check; never style unavailable data as live.
- Keep animations lightweight and honor `prefers-reduced-motion` and keyboard focus.
