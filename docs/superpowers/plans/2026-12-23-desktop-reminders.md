# Desktop Reminders Implementation Plan

**Goal:** the Studio server raises KDE notifications for planner events, due tasks and LouLou vet visits.

**Spec:** `docs/superpowers/specs/2026-12-23-desktop-reminders-design.md`

**Global constraints:** TDD; English UI; no autostart; tests use temporary databases and never call `notify-send`.

**Review focus:** same reminder twice after restart; notify-send failing (retry, not marked sent); a recurring event (one reminder per occurrence); edited due date (notify again); database never opened by Planner or LouLou (no tables).

## Task 1: `backend/reminders.py` (test `tests/test_reminders.py`)

- `due(db, now) -> list[tuple[str, str]]`: `(key, line)`; fired within the last 24 h.
- `tick(state, now, notify, speak) -> int`: reads `desktop_reminders` setting, sends one notification for all unsent, records keys in `reminders_sent` only when `notify` returns true.
- `send(title, body) -> bool`, `available() -> bool`, `start(state) -> threading.Event`.
- `vi_context.reminder_settings(value, previous=None)`; settings keys `desktop_reminders` `{enabled: True, speak: False}` and `reminders_available`.
- `main()` starts the loop only when the port is 8776.

## Task 2: UI (test `tests-frontend/reminders.spec.js`)

- Settings, "Workplace and data": card "Desktop reminders" with "Desktop reminders" and "Speak reminders" boxes and the Full shutdown limit.
- `web/planner.js`: remove "Enable notifications" and the browser `Notification` calls; keep the banner.
