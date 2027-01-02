---
name: vi-design-system
description: "Use when editing Vi Studio visual components, interaction states, responsive layouts, or animations."
---

# Vi Design System

The look is Aurora: `DESIGN-SYSTEM.md` describes it, `web/design-system.css` holds its values (`--vi-*`) and `docs/areas/shell.md` the rules of the page. The application is in English.

- Use the `--vi-*` values, never a color written by hand: `tests-unit/old-styles.test.js` refuses one. What covers other content uses `--vi-float`, never `--vi-surface`.
- Reuse the buttons, cards and windows that exist before adding a variant.
- Ask `viAppearance.reduced()` before moving something from a script. Keep a visible keyboard focus.
- Show a service as online only after a real answer, and never style missing data as live.
- Look at the result once at 1440 and once at 700 px wide. Do not freeze the look in a browser test.
