"""Lore cards for the moment, and the guard against words from another period."""
import re

if __package__:
    from . import gm_dossiers, gm_time
    from .gm_start import plain
else:
    import gm_dossiers, gm_time
    from gm_start import plain


def cards(dossier, state, context, limit):
    """The cards the scene touches, best match first. Secret cards are never candidates."""
    world = context.get("worldState") if isinstance(context.get("worldState"), dict) else {}
    npcs = world.get("npcs") if isinstance(world.get("npcs"), list) else []
    previous = context.get("previous") if isinstance(context.get("previous"), list) else []
    sources = ((5, plain(context.get("action"))), (3, plain(f"{world.get('location', '')} {world.get('environment', '')} {state['world']}")),
               (1, plain(" ".join([str(n.get("name", "")) for n in npcs if isinstance(n, dict)] + [str(row) for row in previous[-1:]]))))
    phase, happened, found = gm_time.phase(dossier, state), gm_time.happened(state), []
    for card in gm_dossiers.player_cards(dossier):
        if phase not in card["phases"] or card.get("before_event") in happened or (card.get("after_event") and card["after_event"] not in happened):
            continue
        score = sum(weight for key in card["keys"] for weight, text in sources
                    if re.search(r"(?<!\w)" + re.escape(plain(key)) + r"(?!\w)", text))
        if score:
            found.append((score, card))
    return [card for _, card in sorted(found, key=lambda row: -row[0])[:limit]]


def rules(dossier, phase):
    return [rule for rule in dossier["forbidden"] if not rule.get("before_phase") or phase < rule["before_phase"]]


def search(rule, text):
    return re.search(rule["pattern"], text, 0 if rule.get("case_sensitive") else re.I)


def guard(dossier, phase, text, player):
    """Words that do not belong here, blocked and merely noted. The player's own words are free."""
    blocked, noted = [], []
    for rule in rules(dossier, phase):
        hit = search(rule, text)
        if hit and not search(rule, player):
            (blocked if rule["level"] == "block" else noted).append(hit[0])
    return blocked, noted


def strip(dossier, phase, text, player):
    """Last resort: drop the sentences that hold a blocked word."""
    return " ".join(part for part in re.split(r"(?<=[.!?…])\s+", text) if not guard(dossier, phase, part, player)[0])
