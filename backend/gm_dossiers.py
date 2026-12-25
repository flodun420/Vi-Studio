"""Period dossiers for the Game Master. They stay on the server because some cards are secret."""
import json
from pathlib import Path
import re

FOLDER = Path(__file__).with_name("dossiers")


def load(name):
    """Return one dossier, or None when it is unknown or damaged. A game plays on without it."""
    if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9-]{1,60}", name):
        return None
    try:
        dossier = json.loads((FOLDER / (name + ".json")).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(dossier, dict) or dossier.get("id") != name or not isinstance(dossier.get("cards"), list):
        return None
    return dossier


def player_cards(dossier):
    """Cards that may leave the server. Secret ones only serve to write the hidden scenario."""
    return [card for card in dossier["cards"] if not card.get("gm_only")]
