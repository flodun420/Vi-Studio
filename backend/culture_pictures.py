"""Posters and covers of Culture Corn, kept in <data_dir>/culture-covers under a digest of their content."""
import hashlib
import os
import re
import sqlite3
import time
import uuid
from pathlib import Path

if __package__:
    from . import culture, culture_sources
    from .game_covers import KINDS, MAX_IMAGE, NOT_AN_IMAGE
else:
    import culture
    import culture_sources
    from game_covers import KINDS, MAX_IMAGE, NOT_AN_IMAGE

DAY = 86400


def allowed(url):
    return culture_sources.allowed(url)


def _folder(state):
    return Path(state.data_dir) / "culture-covers"


def store(state, data):
    """Keeps a picture and gives its name. The same picture is kept once."""
    kind = next((k for k in KINDS if data.startswith(k[0])), None)
    if not kind or (kind[1] == ".webp" and data[8:12] != b"WEBP"):
        raise culture_sources.SourceError(NOT_AN_IMAGE, 400)
    if len(data) > MAX_IMAGE:
        raise culture_sources.SourceError("The picture is larger than 8 MB.", 400)
    folder, name = _folder(state), hashlib.sha256(data).hexdigest()[:20] + kind[1]
    part = folder / f"{uuid.uuid4().hex}.part"
    try:
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        try:
            with os.fdopen(os.open(part, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as out:
                out.write(data)
            os.replace(part, folder / name)     # also makes an old file recent again, so sweep keeps it
        finally:
            part.unlink(missing_ok=True)
    except OSError:
        raise culture_sources.SourceError("The picture could not be saved.", 500) from None
    try:
        sweep(state)
    except (OSError, sqlite3.Error):
        pass        # tidying up can wait; the new picture is kept
    return name


def download(state, url):
    if not allowed(url):
        raise culture_sources.SourceError("This picture address is not allowed.", 400)
    return store(state, culture_sources.request(url, picture=True))


def image(state, name):
    """(bytes, content type) of one picture, or None. Only the names this module gives are served."""
    match = re.fullmatch(r"[0-9a-f]{20}(\.jpg|\.png|\.webp)", name)
    if not match:
        return None
    try:
        data = (_folder(state) / name).read_bytes()
    except OSError:
        return None
    return data, next(kind[2] for kind in KINDS if kind[1] == match[1])


def sweep(state):
    """Removes pictures no work uses. A day is left to save the card they were looked up for."""
    used, limit = culture.covers(state), time.time() - DAY
    for file in _folder(state).iterdir():
        if re.fullmatch(r"[0-9a-f]{20}\.(jpg|png|webp)|[0-9a-f]{32}\.part", file.name) \
                and file.name not in used and file.stat().st_mtime < limit:
            file.unlink(missing_ok=True)
