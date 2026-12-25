# Manuscript Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export a whole manuscript or script to one file, while every scene stays a separate document.

**Architecture:** The project page assembles paragraphs from the scenes with the same paragraph code as the single scene export, then hands them to the same writer of files. The server only learns one new paragraph kind.

**Tech Stack:** Python standard library, plain browser JavaScript, unittest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-25-manuscript-export-design.md`

## Global Constraints

- UI text in English: `Export manuscript` (Novel, Short story), `Export script` (Play, Screenplay).
- Formats: docx, pdf, odt, html, md, txt.
- The single scene export keeps its output.

## Review Focus

- Empty scenes and chapters: skipped, no lone heading.
- A manuscript with no text: a message, no file.
- Characters, locations, notes, outline, archived and trashed documents: never in the file.
- Default scene names `Scene1.txt`: printed without `.txt`.
- A long novel (over 500,000 characters): accepted.

---

### Task 1: Server paragraph kind `heading`

**Files:** Modify `backend/writer.py` (`export_writer_document`). Test `tests/test_manuscript_export.py`.

**Produces:** paragraph `{text, align, kind: 'heading', break?: bool}`; limits 3,000,000 characters and 100,000 paragraphs.

- [ ] Write the failing tests, run `python3 -m unittest tests.test_manuscript_export`, expect FAIL.
- [ ] Implement: DOCX `w:pageBreakBefore`, ODT `fo:break-before="page"` style.
- [ ] Run the tests again, expect OK.

### Task 2: Export from the project page

**Files:** Modify `web/writer.js` (`exportDocument`, `browse`), `web/shell.css`. Test `tests-frontend/manuscript-export.spec.js`.

**Produces:** `exportSettings(project)`, `sceneParagraphs(body, layout, settings)`, `saveExport(format, title, paragraphs, settings)`, `manuscriptParagraphs(project, settings)`.

- Manuscript folders: Novel `Manuscript`; Short story `Draft`; Play `Acts`; Screenplay `Script`, `Sequences`, `Scenes`.
- Folders named like these, or `Acts` inside `Script`, give no heading.

- [ ] Write the failing browser test, run it on a fresh port, expect FAIL (no `Export manuscript`).
- [ ] Implement.
- [ ] Run the new spec and `writer33`, `writer34` specs, expect PASS.
