---
name: vi-document-editor
description: "Use when building the Vi Studio Writer or document import/export workflows."
---

# Vi Document Editor

## Current state

Writer is implemented in web/writer.js and backend/writer.py: folders and projects, documents with revision history and a trash, Quick Notes, file import, an optional model assistant, and export to DOCX, ODT, HTML or PDF (through the print preview). Documents are stored in the Studio SQLite database.

## Guidance

- Keep document content local unless the user selects text and explicitly sends it to a chosen model.
- Save files through user-selected paths; do not index unrelated directories.
- For DOCX/ODT/PDF output, preserve Unicode/French accents, headings, pagination, and recoverable versions; round-trip test real output files.
- Do not describe planned Writer behavior as implemented.
