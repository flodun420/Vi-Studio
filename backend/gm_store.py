"""Game Master campaigns in SQLite. The browser keeps the working copy; revisions prevent silent overwrites."""
import hashlib
import json
import os
import re
from datetime import date, datetime, timezone

SAVED_ID = re.compile(r"@library|[A-Za-z0-9_-]{1,128}")


class StoreError(ValueError):
    def __init__(self, message, status=400, code="campaign"):
        super().__init__(message)
        self.status, self.code = status, code


def schema(db):
    db.execute("""CREATE TABLE IF NOT EXISTS gm_campaigns(
        id TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL)""")


def document(text):
    """Validate without reformatting: the browser compares the exact text."""
    try:
        if isinstance(text, str) and isinstance(json.loads(text), dict):
            text.encode("utf-8")
            return text
    except (ValueError, RecursionError):
        pass
    raise StoreError("Invalid campaign data.")


def read(state):
    with state.db_session() as db:
        schema(db)
        rows = db.execute("SELECT id,rev,deleted,data FROM gm_campaigns ORDER BY rowid").fetchall()
    return {"items": [{**dict(row), "deleted": bool(row["deleted"])} for row in rows]}


def backup(state, text):
    """Keep one private copy of the browser data before its first import."""
    raw = document(text).encode("utf-8")
    digest = hashlib.sha256(raw).hexdigest()[:16]
    state.backup_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not any(state.backup_dir.glob(f"game-master-*-{digest}.json")):
        target = state.backup_dir / f"game-master-{date.today():%Y%m%d}-{digest}.json"
        partial = target.with_suffix(".tmp")
        with open(os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as file:
            file.write(raw)
            file.flush()
            os.fsync(file.fileno())
        partial.replace(target)
    return {"saved": True}


def change(state, data):
    if not isinstance(data, dict):
        raise StoreError("Expected an object.")
    op = data.get("op")
    if op == "backup":
        return backup(state, data.get("data"))
    key, rev = data.get("id"), data.get("rev")
    if op not in ("save", "delete") or not isinstance(key, str) or not SAVED_ID.fullmatch(key) or type(rev) is not int or rev < 0:
        raise StoreError("Invalid campaign request.")
    text = document(data.get("data")) if op == "save" else ""
    with state.db_session() as db:
        schema(db)
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT rev,data,deleted FROM gm_campaigns WHERE id=?", (key,)).fetchone()
        if op == "delete" and not row:
            return {"rev": 0}
        if row and row["data"] == text and bool(row["deleted"]) == (op == "delete"):
            return {"rev": row["rev"]}
        if row and row["rev"] != rev:
            raise StoreError("This campaign changed in another window.", 409, "campaign_conflict")
        saved = (row["rev"] if row else 0) + 1
        db.execute("""INSERT INTO gm_campaigns(id,rev,data,deleted,updated) VALUES(?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET rev=excluded.rev,data=excluded.data,deleted=excluded.deleted,updated=excluded.updated""",
            (key, saved, text, int(op == "delete"), datetime.now(timezone.utc).isoformat(timespec="seconds")))
    return {"rev": saved}
