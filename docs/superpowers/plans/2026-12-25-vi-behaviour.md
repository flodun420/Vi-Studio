# Vi behaviour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Vi gets an identity, its real capabilities and the date, with a full style in the Assistant and a short
one in Vi Widget, editable in Settings → Assistant.

**Architecture:** A new `backend/vi_behaviour.py` holds the texts and builds the system text. `stream_chat`
adds it to the existing safety message. The page says `surface` and `voice`.

**Tech Stack:** Python standard library, plain JavaScript, unittest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-25-vi-behaviour-design.md`

## Global Constraints

- English for all UI and prompt text. Each editable text: 1,500 characters. Empty means the built-in text.
- No change to what a model may read or do, to the English-only rule, to Game Master or Writer.
- No commit without Flo's request.

## Review Focus

- A widget turn on a saved chat (`/api/chat/stream`) must be short.
- A cloud model must not be told it can read a source it is not allowed.
- Saving the pre-filled texts unchanged must not freeze them as edits.
- A capability line must never claim app control the request does not carry.
- Project preferences must stay after the styles.

---

### Task 1: Backend

**Files:** Create `backend/vi_behaviour.py`, `tests/test_vi_behaviour.py`; modify `backend/app.py`.

**Produces:**
- `clean(value, previous=None) -> dict` with keys `personality`, `assistant`, `widget` (stored edits only).
- `effective(stored) -> dict` (built-in text where empty).
- `style(texts, surface, voice) -> str`
- `capabilities(settings, local, payload, now) -> str`
- `GET/POST /api/settings` field `vi_behaviour`; chat fields `surface: "widget"`, `voice: true`.

- [ ] Write `tests/test_vi_behaviour.py`, run `python3 -m unittest tests.test_vi_behaviour`, expect failures.
- [ ] Implement, run again, expect all pass; then `bash scripts/test-backend.sh`.

### Task 2: Page

**Files:** Create `tests-frontend/vi-behaviour.spec.js`; modify `web/app.js`, `web/notes-widget.js`, `web/app.css` if needed.

**Consumes:** the Task 1 fields.

- [ ] Write the browser tests (card save, reload, reset; Assistant and widget payloads), expect failures.
- [ ] Add card "Vi behaviour" (tab Assistant): textareas "Personality", "In Assistant", "In Vi Widget",
      buttons "Save", "Reset to defaults". Assistant sends `voice: talkMode`; widget sends
      `surface: "widget", voice: voiceConversation`.
- [ ] Run the new spec, then the whole browser suite on a fresh `VI_TEST_PORT`; screenshot the card.
