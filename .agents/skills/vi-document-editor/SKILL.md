---
name: vi-document-editor
description: "Use when building the Vi Studio Writer or document import/export workflows."
---

# Vi Document Editor

## Current state

Writer is still a placeholder route. The project keeps chats in SQLite and has a non-destructive legacy chat import with a database backup. No document editor or DOCX/PDF pipeline is confirmed present.

## Guidance

- Keep document content local unless the user selects text and explicitly sends it to a chosen model.
- Save files through user-selected paths; do not index unrelated directories.
- For future DOCX/PDF support, preserve Unicode/French accents, headings, pagination, and recoverable versions; round-trip test real output files.
- Do not describe planned Writer behavior as implemented.
