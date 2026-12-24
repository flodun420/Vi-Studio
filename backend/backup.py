"""One private copy a day of the database and the encrypted vault. The last seven are kept."""
from contextlib import closing
from datetime import date
import os
import re
import shutil
import sqlite3
import sys
import threading

KEEP = 7
INTERVAL = 3600
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")


def folder(state):
    return state.backup_dir / "daily"


def days(state):
    """The dated copies only: nothing else in the folder is ever listed or removed."""
    try:
        return sorted(p for p in folder(state).iterdir() if p.is_dir() and DAY.fullmatch(p.name))
    except FileNotFoundError:
        return []


def latest(state):
    found = days(state)
    return found[-1].name if found else None


def run(state, today):
    """Copy today's data unless it is already done. Returns the new folder."""
    target = folder(state) / today.isoformat()
    if target.exists():
        return None
    draft = folder(state) / f".draft-{today.isoformat()}"
    shutil.rmtree(draft, ignore_errors=True)
    draft.mkdir(parents=True, mode=0o700)
    try:
        os.chmod(draft, 0o700)
        database = draft / "vi-studio.sqlite3"
        with state.db_session() as source, closing(sqlite3.connect(database)) as copy:
            source.backup(copy)
        os.chmod(database, 0o600)
        vault = state.data_dir / "credentials.vault"
        if vault.exists():
            shutil.copyfile(vault, draft / vault.name)
            os.chmod(draft / vault.name, 0o600)
        draft.rename(target)        # only a complete copy gets a date
    except BaseException:
        shutil.rmtree(draft, ignore_errors=True)
        raise
    for old in days(state)[:-KEEP]:
        shutil.rmtree(old)
    return target


def start(state):
    """Make today's copy, then look again every hour until the returned event is set."""
    stop = threading.Event()

    def loop():
        while not stop.is_set():
            try:
                run(state, date.today())
            except Exception as exc:
                print("Daily backup failed:", type(exc).__name__, file=sys.stderr)
            stop.wait(INTERVAL)

    threading.Thread(target=loop, daemon=True).start()
    return stop
