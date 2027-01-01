"""Flo's own Game Master pictures: one per game, era and period, in <data_dir>/gm-pictures.

A file is named after its place, never after the file it came from. Not in the daily backup.
"""
import base64
import hashlib
import os
import shutil
import threading
import uuid
from pathlib import Path

if __package__:
    from .game_covers import KINDS, MAX_IMAGE, NOT_AN_IMAGE
else:
    from game_covers import KINDS, MAX_IMAGE, NOT_AN_IMAGE

SLOTS = (
    "starwars", "starwars-old-republic", "starwars-mandalorian-wars", "starwars-revans-empire",
    "starwars-galactic-cold-war", "starwars-galactic-republic", "starwars-high-republic",
    "starwars-galactic-crisis", "starwars-clone-wars", "starwars-galactic-empire",
    "starwars-imperial-consolidation", "starwars-age-of-rebellion", "starwars-galactic-civil-war",
    "starwars-new-republic", "starwars-imperial-remnant", "starwars-outer-rim-frontier", "starwars-first-order",
    "dnd", "dnd-adnd-2e", "dnd-3-5", "dnd-5e",
    "middle-earth", "middle-earth-fall-of-arthedain", "middle-earth-long-twilight", "middle-earth-war-of-the-ring",
    "cyberpunk", "cyberpunk-blade-runner", "cyberpunk-night-city",
)
MAX_PICTURE = 8_000_000
MAX_THUMB = 300 * 1024
TOO_LARGE = "The picture is larger than 8 MB."
BAD_THUMB = "The small copy of the picture is not valid."
NOT_SAVED = "The picture could not be saved."
_LOCK = threading.Lock()
_REVS = {}      # path -> (size, time, digest): a picture is read again only when its file changed


class PictureError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def _folder(state):
    return Path(state.data_dir) / "gm-pictures"


def _find(state, slot):
    """The picture file of one place and its kind, or None."""
    for kind in KINDS:
        path = _folder(state) / (slot + kind[1])
        if path.is_file():
            return path, kind
    return None


def _rev(path):
    stat = path.stat()
    seen = _REVS.get(path)
    if not seen or seen[:2] != (stat.st_size, stat.st_mtime_ns):
        seen = _REVS[path] = (stat.st_size, stat.st_mtime_ns, hashlib.sha256(path.read_bytes()).hexdigest()[:12])
    return seen[2]


def read(state):
    pictures = {}
    for slot in SLOTS:
        found = _find(state, slot)
        if found:
            try:
                pictures[slot] = _rev(found[0])
            except OSError:
                pass        # removed while being read
    return {"pictures": pictures}


def _decode(text, limit, message):
    if not isinstance(text, str) or len(text) > (limit + 2) // 3 * 4:
        raise PictureError(message)
    try:
        return base64.b64decode(text, validate=True)
    except ValueError:
        return b""      # refused as not being a picture


def _kind(data):
    kind = next((k for k in KINDS if data.startswith(k[0])), None)
    return None if not kind or (kind[1] == ".webp" and data[8:12] != b"WEBP") else kind


def _set(state, slot, data):
    picture = _decode(data.get("data"), MAX_IMAGE, TOO_LARGE)
    kind = _kind(picture)
    if not kind:
        raise PictureError(NOT_AN_IMAGE)
    if len(picture) > MAX_PICTURE:
        raise PictureError(TOO_LARGE)
    thumb = _decode(data.get("thumb"), MAX_THUMB, BAD_THUMB)
    if not thumb.startswith(b"\xff\xd8\xff") or len(thumb) > MAX_THUMB:
        raise PictureError(BAD_THUMB)
    folder = _folder(state)
    files = [(folder / f"{uuid.uuid4().hex}.part", folder / name, content)
             for name, content in ((slot + kind[1], picture), (slot + ".thumb.jpg", thumb))]
    shown, kept = files[0][1], folder / f"{uuid.uuid4().hex}.part"
    try:
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        try:
            for part, _, content in files:      # both are written before either old file is touched
                with os.fdopen(os.open(part, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as out:
                    out.write(content)
            if shown.exists():
                shutil.copyfile(shown, kept)
            os.replace(files[0][0], shown)
            try:
                os.replace(files[1][0], files[1][1])
            except OSError:     # the old picture comes back: it goes with the old small copy
                if kept.exists():
                    os.replace(kept, shown)
                else:
                    shown.unlink(missing_ok=True)
                raise
        finally:
            for part in (files[0][0], files[1][0], kept):
                part.unlink(missing_ok=True)
        for other in KINDS:
            if other[1] != kind[1]:
                (folder / (slot + other[1])).unlink(missing_ok=True)
    except OSError:
        raise PictureError(NOT_SAVED, 500) from None


def change(state, data):
    data = data if isinstance(data, dict) else {}
    op, slot = data.get("op"), data.get("slot")
    if slot not in SLOTS:
        raise PictureError("Unknown picture place.")
    with _LOCK:
        if op == "set":
            _set(state, slot, data)
        elif op == "remove":
            try:
                for suffix in (*(kind[1] for kind in KINDS), ".thumb.jpg"):
                    (_folder(state) / (slot + suffix)).unlink(missing_ok=True)
            except OSError:
                raise PictureError("The picture could not be removed.", 500) from None
        else:
            raise PictureError("Unknown picture action.")
    return read(state)


def image(state, slot, thumb):
    """(bytes, content type) of one picture or of its small copy, or None."""
    found = _find(state, slot) if slot in SLOTS else None
    if not found:
        return None
    path, kind = found
    try:
        if thumb:
            return (path.parent / (slot + ".thumb.jpg")).read_bytes(), "image/jpeg"
        return path.read_bytes(), kind[2]
    except OSError:
        return None
