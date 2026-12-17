---
name: vi-studio-architecture
description: "Use when changing Vi Studio backend modules, HTTP routes, persistence, or project boundaries."
---

# Vi Studio Architecture

## Project facts

Vi Studio is a local Python HTTP application with static HTML/CSS/JavaScript in `web/`, a SQLite store, and adapters in `backend/`. It binds to loopback port 8776 and is started manually; never add boot autostart. Keep the original widget at the parent project root intact.

## Guidance

- Keep service-specific HTTP and validation in backend adapters instead of growing `backend/app.py` further.
- Keep secrets out of SQLite settings, browser storage, logs, URLs, and test fixtures; use dummy-only credential tests.
- Preserve the user's encrypted vault, chat history, model IDs, and English interface.
- Inspect `AGENTS.md` and `README.md` before architectural changes. Update tests and document real-service limits.
