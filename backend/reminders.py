"""Desktop reminders for planner events, due tasks and LouLou vet visits.

The server watches the clock, so a reminder does not depend on the page Studio shows.
"""
from datetime import datetime, time, timedelta
import shutil
import subprocess
import sys
import threading
from xml.sax.saxutils import escape

if __package__:
    from . import loulou, planner
    from .ear_process import play
else:
    import loulou, planner
    from ear_process import play

LATE = timedelta(hours=24)          # older than this, a missed reminder is dropped
TASK_TIME = time(9)
VET_AHEAD = timedelta(hours=1)
LONGEST_AHEAD = timedelta(days=1)   # the largest reminder Planner offers
INTERVAL = 30


def due(db, now):
    """(key, line) for every reminder that came up in the last 24 hours."""
    planner.schema(db)
    loulou.schema(db)
    found = []

    def add(key, fire, line):
        if timedelta(0) <= now - fire < LATE:
            found.append((key, line))

    def clock(moment):
        return f"{moment:%H:%M}" if moment.date() == now.date() else f"{moment:%Y-%m-%d %H:%M}"

    for event in planner.calendar_rows(db, now - LATE, now + LONGEST_AHEAD + timedelta(minutes=1)):
        if event["reminder"] >= 0:
            start = datetime.fromisoformat(event["occurrence_start"])
            add(f"event:{event['id']}:{event['occurrence_start']}", start - timedelta(minutes=event["reminder"]),
                f"{clock(start)} · {event['title']}")
    for task in db.execute("SELECT id,title,due FROM planner_items WHERE kind='task' AND done=0 AND deleted=0 AND due!=''"):
        add(f"task:{task['id']}:{task['due']}", datetime.combine(datetime.fromisoformat(task["due"]).date(), TASK_TIME),
            f"Task due · {task['title']}")
    for visit in db.execute("SELECT id,moment,note FROM loulou_entries WHERE kind='vet' AND done=0"):
        start = datetime.fromisoformat(visit["moment"])
        add(f"vet:{visit['id']}:{visit['moment']}", start - VET_AHEAD,
            f"{clock(start)} · LouLou vet" + (f": {visit['note'][:200]}" if visit["note"] else ""))
    return found


def tick(state, now, notify, speak):
    """Send what is due and not yet sent, as one notification. Returns how many were sent."""
    preferences = state.settings()["desktop_reminders"]
    if not preferences["enabled"]:
        return 0
    with state.db_session() as db:
        db.execute("CREATE TABLE IF NOT EXISTS reminders_sent(key TEXT PRIMARY KEY, sent TEXT NOT NULL)")
        done = {row[0] for row in db.execute("SELECT key FROM reminders_sent")}
        fresh = [(key, line) for key, line in due(db, now) if key not in done]
    if not fresh:
        return 0
    body = "\n".join(line for _, line in fresh)
    if not notify("Vi Studio reminder", body):
        return 0                    # not recorded, so the next pass tries again
    with state.db_session() as db:
        db.executemany("INSERT OR IGNORE INTO reminders_sent VALUES(?,?)",
                       [(key, now.isoformat(timespec="seconds")) for key, _ in fresh])
    if preferences["speak"]:
        speak(body)
    return len(fresh)


def available():
    return shutil.which("notify-send") is not None


def send(title, body):
    try:
        return subprocess.run(["notify-send", "--app-name=Vi Studio", "--", title, escape(body)],
                              timeout=10, check=False, stdout=subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def speaker(state):
    """Read a reminder with Kokoro. The notification stays if speech fails."""
    def speak(text):
        preferences = state.settings()["voice_preferences"].get("voices", {})
        voice = preferences.get(state.settings()["selected_model"]) or "af_heart"
        try:
            audio, _ = state.services.kokoro_speech({"input": text[:600], "voice": voice})
            play(audio)
        except Exception as exc:   # speech is an extra: never lose the reminder loop over it
            print("Reminder speech failed:", type(exc).__name__, file=sys.stderr)
    return speak


def start(state):
    """Check the clock until the returned event is set."""
    stop = threading.Event()
    speak = speaker(state)

    def loop():
        while not stop.is_set():
            try:
                tick(state, datetime.now(), send, speak)
            except Exception as exc:
                print("Reminder check failed:", type(exc).__name__, file=sys.stderr)
            stop.wait(INTERVAL)

    threading.Thread(target=loop, daemon=True).start()
    return stop
