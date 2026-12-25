# Story Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vi reports inconsistencies in a scene or a whole project, and never rewrites anything.

**Architecture:** One engine in `backend/story_check.py` gathers the documents, asks the model for JSON and checks each quote. Writer shows the result as a panel; the Assistant shows it as a reply.

**Spec:** `docs/superpowers/specs/2026-12-25-story-check-design.md`

## Global Constraints

- UI text in English: `Check consistency` (scene), `Check project` (project page and Assistant).
- A cloud model reads nothing unless the share box is ticked.
- A text too long for the model is refused whole, never cut.
- No document is modified.

## Review Focus

- A model reply that is not JSON: shown as text, no crash.
- An invented quote: marked as not found.
- Two scenes with the same default title `Scene1.txt`: the Assistant still picks the right one.
- A cloud model without the share box: nothing sent.
- Archived, trashed and note documents: never sent.

---

### Task 1: Engine
**Files:** Create `backend/story_check.py`; modify `backend/writer.py`, `backend/app.py`. Test `tests/test_story_check.py`.
**Produces:** writer ops `check {scope, id, model}` -> `{label, issues, documents, raw?}` and `checkTargets` -> `{projects}`; `from_message(state, text)`; `markdown(report)`.

### Task 2: Writer and Assistant screens
**Files:** Modify `web/writer.js`, `web/app.js`, `web/notes-widget.js`, CSS. Test `tests-frontend/story-check.spec.js`.
