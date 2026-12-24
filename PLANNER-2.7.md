# Planner & Tasks (2.7)

The Dashboard has two independent collapsible widgets. Open Planner or Open
Tasks to access their shared dialog. Customize and Settings > Appearance
retain the existing widget controls. Daily Briefing can read the visible
widgets' summaries via the existing Kokoro narration.

## Calendar

Choose Day, Week or Month, move by period, or pick a date. Click a date to
open its day view. **+ Event** and **+ Task** create either one from here; a new task
is due on the selected date. Tasks with a due date show on that day, marked
**Task** (completed ones struck through). Add an event with a title, start/end, optional all-day
dates, category, linked project, notes and reminder. Daily, weekly and
monthly recurrences can end on a specified date. Monthly events on dates
absent from a month are skipped. Editing or archiving a recurring event
affects the whole series. All-day end dates in the editor are inclusive.
Time is local wall-clock time.

Reminders appear in the Planner widget/Calendar, and the Vi Studio server
sends them as desktop notifications (also for due tasks at 09:00 and LouLou
vet visits one hour before) while it runs. Switches: Settings, Workplace and
data, Reminders. Nothing starts at login. Events with a reminder stay in the reminder list until their
occurrence ends. Tasks due today or earlier count as due until completed.

## Tasks

Create tasks with priority, optional due date, category, project and notes.
Expand a task to create, edit, complete or remove subtasks. Completion of a
parent task is independent of its subtasks. Open, Completed, All tasks and
Archive views support pagination; tasks may be filtered by category.
Archive preserves both events and tasks for restoration. Delete removes an
item for good, with its subtasks and history, after a confirmation; a
recurring event goes as a whole series. History shows
dated creation, editing, archival, restoration and completion actions.
Links reference the actual local Assistant or Writer project ID; if a
project is later removed, its task remains and displays an unavailable
project label.

## ICS

Export includes non-archived calendar events, all-day dates, local
wall-clock times, simple recurrence and supported reminder offsets.
Import accepts a local ICS file up to 1 MB / 1,000 events. Existing UIDs
are skipped, including archived entries. Simple daily, weekly and monthly
rules are accepted. Unsupported recurrence exceptions, counts, complex
rules, or DURATION cause the entire import to be rejected. UTC and known
IANA TZID timestamps are converted to system local time. Recurrence then
uses local wall-clock time, so cross-timezone DST schedules may differ.
Other advanced ICS properties, custom alarms, tasks and calendar sync
are outside this subset. The imported calendar text is escaped on display;
no data is sent to services or a model during import.

## Storage and security

The additive SQLite tables are planner_items, planner_steps and
planner_history. The same Studio database and session/Origin/vault checks
are used. No new dependencies, model, credentials or background service.
Each item may contain up to 100 subtasks. The limit is 10,000 stored items
and 2,000 expanded occurrences per requested period (up to 42 days).
Task and activity history pages contain at most 100 records.
