"""Pure check resolution from existing browser dice. No random draws or state writes."""
DICE = dict(starwars=20, ad2=20, dd35=20, dd5=20, me=12, br=6, nc=10,
            free20=20, free10=10, free6=6)


def number(n, low, high):
    if type(n) is not int or not low <= n <= high:
        raise ValueError("Invalid check number")
    return n


def resolve(data):
    system = data.get("system")
    if not isinstance(system, str) or system not in DICE:
        raise ValueError("Unknown system")
    faces = data.get("faces")
    mode = data.get("mode", "")
    npc = data.get("npc", False)
    skill = data.get("skill")
    if (type(npc) is not bool or not isinstance(skill, str) or not 1 <= len(skill) <= 64
            or mode not in ("", "adv", "dis") or not isinstance(faces, list)):
        raise ValueError("Invalid check")
    if mode and system not in ("starwars", "dd5"):
        raise ValueError("Unsupported mode")
    count = 2 if mode or system in ("br", "free6") else 1
    if len(faces) != count and not (system == "me" and not npc and len(faces) == 2):
        raise ValueError("Unexpected dice")
    face = number(faces[0], 1, DICE[system])
    if len(faces) == 2:
        other = number(faces[1], 1, 20 if mode else 6)
        face = max(face, other) if mode == "adv" else min(face, other) if mode else face + other
    bonus = number(data.get("modifier"), -10000, 10000)
    dc = number(data.get("dc"), -10000, 10000)
    total = face + bonus
    attack = system in ("ad2", "dd35", "dd5") and skill in ("melee", "archery")
    confirm = data.get("confirmation")
    if confirm is not None and not (attack and system == "dd35" and face == 20 and not npc):
        raise ValueError("Unexpected confirmation")
    if system == "starwars":
        gap = total - dc
        degree = ("critical" if face == 20 else "complication" if face == 1 or gap <= -5
                  else "strong" if gap >= 5 else "success" if gap >= 0 else "fail")
    elif attack:
        win = face == 20 or (face != 1 and total >= dc)
        critical = face == 20 and not npc and system == "dd5"
        if face == 20 and not npc and system == "dd35":
            roll = number(confirm, 1, 20)
            critical = roll == 20 or (roll != 1 and roll + bonus >= dc)
        degree = "critical" if critical else "success" if win else "fail"
    else:
        win = face <= dc if system == "ad2" else total >= dc
        degree = "success" if win else "fail"
    return dict(total=total, degree=degree)

# GM 15.2: resolve a check in one place. The browser supplies the selected
# campaign rule parameters; dice and outcome are generated here.
import secrets
import re


def execute(spec, roller=None):
    if not isinstance(spec, dict):
        raise ValueError("Invalid check")
    system = spec.get("system")
    if system not in DICE:
        raise ValueError("Unknown system")
    sides = number(spec.get("sides"), 2, 100)
    expected = {"me": 12, "br": 6, "nc": 10, "free10": 10, "free6": 6}.get(system, 20)
    if sides != expected:
        raise ValueError("Invalid die")
    extra = spec.get("extra", 0)
    if type(extra) is not int or extra not in (0, 6):
        raise ValueError("Invalid extra die")
    mode = spec.get("mode", "")
    if mode not in ("", "adv", "dis") or (mode and system not in ("starwars", "dd5")):
        raise ValueError("Invalid mode")
    if mode and extra:
        raise ValueError("Invalid dice combination")
    modifier = number(spec.get("modifier"), -10000, 10000)
    dc = number(spec.get("dc"), -10000, 10000)
    policy = spec.get("policy", "normal")
    if policy not in ("normal", "saga", "double", "confirm"):
        raise ValueError("Invalid critical policy")
    attack = spec.get("attack", False)
    npc = spec.get("npc", False)
    low = spec.get("low", False)
    if any(type(x) is not bool for x in (attack, npc, low)):
        raise ValueError("Invalid flags")
    if low and system != "ad2":
        raise ValueError("Invalid roll under")
    if roller is None:
        roller = lambda n: secrets.randbelow(n) + 1
    def draw(n):
        return number(roller(n), 1, n)
    dice = [{"sides": sides, "value": draw(sides)}]
    if mode:
        dice.append({"sides": sides, "value": draw(sides)})
        a, b = (x["value"] for x in dice)
        drop = (1 if a >= b else 0) if mode == "adv" else (1 if a <= b else 0)
        dice[drop]["dropped"] = True
    elif extra:
        dice.append({"sides": extra, "value": draw(extra)})
    face = next(x["value"] for x in dice if not x.get("dropped"))
    total = sum(x["value"] for x in dice if not x.get("dropped")) + modifier
    confirmation = None
    critical = False
    if policy == "saga":
        gap = total - dc
        degree = ("critical" if face == sides else "complication" if face == 1 or gap <= -5
                  else "strong" if gap >= 5 else "success" if gap >= 0 else "fail")
        critical = degree == "critical"
    else:
        if attack and not npc and face == sides:
            if policy == "double":
                critical = True
            elif policy == "confirm":
                confirmation = draw(sides)
                critical = confirmation == sides or (confirmation != 1 and confirmation + modifier >= dc)
        win = face <= dc if low else (face == sides or (face != 1 and total >= dc)) if attack else total >= dc
        degree = "critical" if critical else "success" if win else "fail"
    damage = []
    damage_sides = spec.get("damage_sides")
    if damage_sides is not None:
        if damage_sides not in (6, 8) or system != "starwars":
            raise ValueError("Invalid effect die")
        if degree in ("success", "strong", "critical"):
            damage = [draw(damage_sides)]
            if degree == "critical":
                damage.append(draw(damage_sides))
    return dict(damage=damage, dice=dice, modifier=modifier, total=total, dc=dc, degree=degree,
                critical=critical, confirmation=confirmation, low=low)

# The versioned profile file is the authority for skill, difficulty and die
# selection. Character state stays in the campaign so old saves remain usable.
import json
from pathlib import Path

PROFILES = json.loads(Path(__file__).with_name("gm_profiles.json").read_text())
D20_SYSTEMS = ("ad2", "dd35", "dd5")


def star_bonus(skill, attr, trained):
    """What the page shows as well: a save adds 2 where a skill adds its training."""
    return attr + (2 if skill.get("save") else trained)


def prepare_check(data):
    if not isinstance(data, dict):
        raise ValueError("Invalid check")
    system, skill_id, difficulty = data.get("system"), data.get("skill"), data.get("difficulty")
    if data.get("action") is True and system == "starwars":
        p = PROFILES[system]
        sh = data.get("sheet", {})
        counter = data.get("counter") is True
        skill = next((s for s in p["skills"] if s["id"] == skill_id), None)
        if not counter and not skill:
            raise ValueError("Unknown skill")
        bonus = 3 if counter else star_bonus(
            skill, number(sh["attrs"][skill["attr"]], -100, 100), number(sh.get("skills", {}).get(skill_id, 0), -100, 100))
        return dict(system=system, sides=20, extra=0, mode="", modifier=bonus,
                    dc=number(data.get("target"), -10000, 10000), low=False,
                    attack=bool(data.get("hasTarget")), npc=False, policy="saga",
                    **({"damage_sides": 6 if counter else 8} if data.get("hasTarget") else {}))
    if system not in PROFILES:
        raise ValueError("Unknown system")
    p = PROFILES[system]
    skill = next((s for s in p["skills"] if s["id"] == skill_id), None)
    if not skill or difficulty not in p["dc"]:
        raise ValueError("Unknown skill or difficulty")
    sh = data.get("sheet")
    if not isinstance(sh, dict):
        raise ValueError("Invalid sheet")
    npc, mode = data.get("npc", False), data.get("mode", "")
    if type(npc) is not bool or mode not in ("", "adv", "dis"):
        raise ValueError("Invalid options")
    def stat(mapping, key, default=None):
        return number(mapping.get(key, default), -100, 100)
    attrs, skills = sh.get("attrs", {}), sh.get("skills", {})
    if not isinstance(attrs, dict) or not isinstance(skills, dict):
        raise ValueError("Invalid attributes")
    attr = skill["attr"]
    attack = system in D20_SYSTEMS and skill_id in ("melee", "archery")
    low = system == "ad2" and not attack
    extra, policy = 0, "normal"
    idx = list(p["dc"]).index(difficulty)
    if system in D20_SYSTEMS:
        if system == "ad2":
            scores = sh.get("scores", {})
            if not isinstance(scores, dict):
                raise ValueError("Invalid scores")
            bonus = (max(0, stat(scores, attr) - (15 if skill_id == "archery" else 16))
                     if attack else stat(scores, attr) + stat(skills, skill_id))
        else:
            bonus = stat(attrs, attr) + (number(sh.get("bab"), -100, 100) if attack else stat(skills, skill_id))
        if attack:
            ac = ([10, 9, 7, 5, 3, 0] if system == "ad2" else [10, 12, 13, 15, 18, 21])[idx]
            dc = 20-ac if system == "ad2" else ac
        elif low:
            dc = max(1, min(19, (10 if npc else bonus) + [4, 2, 0, -2, -4, -6][idx]))
        else:
            dc = p["dc"][difficulty]
        modifier = 0 if low else 3 if npc else bonus
        policy = p["critical"]
    else:
        dc = p["dc"][difficulty]
        if system == "starwars":
            modifier = 0 if npc else star_bonus(skill, stat(attrs, attr), stat(skills, skill_id, 0))
            policy = "saga"
        else:
            pressure = sh.get("meters", {}).get("pressure", 0)
            modifier = 3 if npc else stat(attrs, attr) + stat(skills, skill_id, 0) - (1 if pressure >= 3 else 0)
            if system in ("br", "free6") or (system == "me" and not npc and skills.get(skill_id, 0) > 0):
                extra = 6
    chosen = mode if system in ("starwars", "dd5") and not (system == "starwars" and data.get("pending")) else ""
    return dict(system=system, sides=p["die"], extra=extra, mode=chosen, modifier=modifier,
                dc=dc, low=low, attack=attack, npc=npc, policy=policy)


def roll_pool(formula, roller=None):
    if not isinstance(formula, str):
        raise ValueError("Invalid dice formula")
    match = re.fullmatch(r"(\d{1,2})d(\d{1,3})([+-]\d{1,3})?", formula.strip(), re.I)
    if not match:
        raise ValueError("Invalid dice formula")
    count, sides, modifier = int(match[1]), int(match[2]), int(match[3] or 0)
    if not 1 <= count <= 20 or not 2 <= sides <= 100:
        raise ValueError("Invalid dice formula")
    if roller is None:
        roller = lambda n: secrets.randbelow(n) + 1
    dice = [number(roller(sides), 1, sides) for _ in range(count)]
    total = sum(dice) + modifier
    text = " + ".join(map(str, dice)) + (f"{modifier:+}" if modifier else "") + f" = {total}"
    return dict(result=text, dice=dice, total=total)


def exchange_result(data, roller=None):
    system = data.get("system")
    if system not in D20_SYSTEMS:
        raise ValueError("Unknown system")
    p = PROFILES[system]
    if roller is None:
        roller = lambda n: secrets.randbelow(n) + 1
    def draw(n):
        return number(roller(n), 1, n)
    damage_die = number(data.get("damage_die"), 2, 100)
    hit, critical = data.get("hit"), data.get("critical")
    if type(hit) is not bool or type(critical) is not bool:
        raise ValueError("Invalid exchange")
    enemy_hp = number(data.get("enemy_hp"), 0, 100000)
    hp = number(data.get("hp"), 0, 100000)
    ac = number(data.get("ac"), -10000, 10000)
    damage = (draw(damage_die) + (draw(damage_die) if critical else 0)) if hit else 0
    enemy_hp = max(0, enemy_hp - damage)
    counter = None
    if enemy_hp:
        face, bonus = draw(20), 0 if system == "ad2" else 2
        target = 20-ac if system == "ad2" else ac
        lands = face == 20 or (face != 1 and face+bonus >= target)
        extra = face == 20 and p["critical"] == "double"
        confirmation = None
        if face == 20 and p["critical"] == "confirm":
            confirmation = draw(20)
            extra = confirmation == 20 or (confirmation != 1 and confirmation+bonus >= target)
        lost = draw(6) + (draw(6) if extra else 0) if lands else 0
        hp = max(0, hp-lost)
        counter = dict(face=face, bonus=bonus, target=target, lost=lost, confirmation=confirmation)
    return dict(damage=damage, enemy_hp=enemy_hp, hp=hp, counter=counter)
