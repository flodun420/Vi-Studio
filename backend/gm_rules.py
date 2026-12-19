"""Game Master rules: pack loading, characters, checks and state changes.

The backend rolls the dice and validates every change. The model only narrates.
check_payload() results can be passed straight to ViDice.show() in the web UI.
"""
import copy
import json
import re
import secrets
from pathlib import Path


class PackError(ValueError):
    pass


def roll_die(sides):
    return secrets.randbelow(sides) + 1


def load_pack(path):
    pack = json.loads(Path(path).read_text(encoding="utf-8"))
    for key in ("id", "name", "attributes", "attribute_array", "skills", "dc", "archetypes", "items", "meters"):
        if key not in pack:
            raise PackError(f"missing key: {key}")
    attrs = {a["id"] for a in pack["attributes"]}
    if len(pack["attribute_array"]) != len(attrs):
        raise PackError("attribute_array needs one value per attribute")
    skills = {s["id"] for s in pack["skills"]}
    for s in pack["skills"]:
        if s["attr"] not in attrs:
            raise PackError(f"skill {s['id']}: unknown attribute {s['attr']}")
    items = {i["id"] for i in pack["items"]}
    for a in pack["archetypes"]:
        for sk in a.get("skill_ranks", {}):
            if sk not in skills:
                raise PackError(f"archetype {a['id']}: unknown skill {sk}")
        for it in a.get("gear", []):
            if it not in items:
                raise PackError(f"archetype {a['id']}: unknown item {it}")
    return pack


def _find(rows, ident, what):
    for r in rows:
        if r["id"] == ident:
            return r
    raise PackError(f"unknown {what}: {ident}")


def new_character(pack, archetype_id, name, attributes, species=""):
    """attributes: {attribute_id: modifier}. The values must be a permutation of the pack's array."""
    ids = [a["id"] for a in pack["attributes"]]
    if set(attributes) != set(ids) or sorted(attributes.values()) != sorted(pack["attribute_array"]):
        raise PackError("attributes must use each value of the array exactly once")
    arch = _find(pack["archetypes"], archetype_id, "archetype")
    d = pack["derived"]
    vit = d["vitality_base"] + d["vitality_per_grit"] * attributes["grit"]
    sheet = {
        "name": name, "species": species, "archetype": archetype_id,
        "attributes": dict(attributes),
        "skills": {s["id"]: arch["skill_ranks"].get(s["id"], 0) for s in pack["skills"]},
        "vitality": vit, "vitality_max": vit,
        "credits": pack.get("start_credits", 0),
        "inventory": [{"id": g, "qty": 1} for g in arch["gear"]],
        "traits": [arch["trait"]["id"]],
        "meters": {m["id"]: m["start"] for m in pack["meters"]},
    }
    if arch["trait"]["id"] == pack.get("force", {}).get("trait"):
        sheet["force"] = {"pool": pack["force"]["pool"], "max": pack["force"]["pool"]}
    sheet["guard"] = guard(pack, sheet)
    return sheet


def guard(pack, sheet):
    armor = max([_find(pack["items"], i["id"], "item").get("guard", 0)
                 for i in sheet["inventory"] if not i["id"].startswith("custom:")
                 and _find(pack["items"], i["id"], "item")["kind"] == "armor"] or [0])
    return pack["derived"]["guard_base"] + sheet["attributes"]["reflex"] + armor


def modifier(pack, sheet, skill_id):
    skill = _find(pack["skills"], skill_id, "skill")
    return sheet["attributes"][skill["attr"]] + sheet["skills"].get(skill_id, 0)


def check_payload(pack, sheet, skill_id, dc, mode=None, roller=roll_die):
    """dc: a number or a difficulty name from the pack. mode: None, 'adv' or 'dis'."""
    target = pack["dc"][dc] if isinstance(dc, str) else int(dc)
    mod = modifier(pack, sheet, skill_id)
    dice = [{"sides": 20, "value": roller(20)}]
    if mode in ("adv", "dis"):
        dice.append({"sides": 20, "value": roller(20)})
        keep = (max if mode == "adv" else min)(d["value"] for d in dice)
        done = False
        for d in dice:
            if not done and d["value"] == keep:
                done = True
            else:
                d["dropped"] = True
    kept = next(d["value"] for d in dice if not d.get("dropped"))
    total = kept + mod
    margin = total - target
    if kept == 20:
        degree = "critical"
    elif kept == 1 or margin <= -5:
        degree = "complication"
    elif margin >= 5:
        degree = "strong"
    elif margin >= 0:
        degree = "success"
    else:
        degree = "fail"
    skill = _find(pack["skills"], skill_id, "skill")
    sign = "+" if mod >= 0 else "-"
    return {
        "label": f"{skill['name']} check", "expr": f"1d20{sign}{abs(mod)}", "dice": dice,
        "modifier": mod, "total": total, "dc": target,
        "crit": "crit" if kept == 20 else "fumble" if kept == 1 else None,
        "degree": degree, "success": degree in ("critical", "strong", "success"),
    }


def apply_changes(pack, sheet, changes):
    """Returns (new_sheet, applied, rejected). Never trusts the model: unknown or invalid changes are rejected."""
    s = copy.deepcopy(sheet)
    applied, rejected = [], []
    meters = {m["id"]: m for m in pack["meters"]}
    for c in changes if isinstance(changes, list) else []:
        try:
            t = c["type"]
            if t == "hp":
                s["vitality"] = max(0, min(s["vitality_max"], s["vitality"] + int(c["delta"])))
            elif t == "credits":
                new = s["credits"] + int(c["delta"])
                if new < 0:
                    raise ValueError("not enough credits")
                s["credits"] = new
            elif t == "item_add":
                item, qty = str(c["item"]), int(c.get("qty", 1))
                if qty < 1 or not (item.startswith("custom:") or any(i["id"] == item for i in pack["items"])):
                    raise ValueError("unknown item")
                row = next((r for r in s["inventory"] if r["id"] == item), None)
                if row:
                    row["qty"] += qty
                else:
                    s["inventory"].append({"id": item, "qty": qty})
            elif t == "item_remove":
                item, qty = str(c["item"]), int(c.get("qty", 1))
                row = next((r for r in s["inventory"] if r["id"] == item), None)
                if not row or qty < 1 or row["qty"] < qty:
                    raise ValueError("item not in inventory")
                row["qty"] -= qty
                s["inventory"] = [r for r in s["inventory"] if r["qty"] > 0]
            elif t == "meter":
                m = meters[c["id"]]
                s["meters"][m["id"]] = max(m["min"], min(m["max"], s["meters"][m["id"]] + int(c["delta"])))
            elif t == "force":
                if "force" not in s:
                    raise ValueError("not force-sensitive")
                s["force"]["pool"] = max(0, min(s["force"]["max"], s["force"]["pool"] + int(c["delta"])))
            else:
                raise ValueError("unknown change type")
            applied.append(c)
        except (KeyError, ValueError, TypeError) as e:
            rejected.append({"change": c, "reason": str(e) or type(e).__name__})
    s["guard"] = guard(pack, s)
    return s, applied, rejected


def gm_prompt(pack):
    return "\n".join(pack["gm_prompt_lines"])
