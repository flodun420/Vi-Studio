"""GM 14.3. Transient scene cues and narrator checks. Never change a roll or campaign."""
import re

if __package__:
    from .gm_intent import read, wanted
    from .gm_start import plain
else:
    from gm_intent import read, wanted
    from gm_start import plain

TRADE = r"\b(?:merchant|trader|vendor|marchand[e]?|vendeur|vendeuse)\b"
WEAPON = r"\b(?:shoot|fire|attack|strike|blast|tire|tirer|attaque|abats|frappe|shooting|firing|attacking|attaquer|frapper|ouvre le feu|ouvrir le feu)\b"
# What the narrator may make the player do, read without accents. Things pulled, fired up or given as a blow are something else.
SHOT = (r"(?:shoots?(?! (?:\w+ ){1,3}(?:look|glance|smile)\b)|shot|attack(?:s|ed)?|open(?:s|ed)? fire|"
        r"fire[sd]?(?! (?:up|off a (?:message|reply|question))\b| (?:the |your |its )?(?:\w+ )?(?:engines?|thrusters?)\b)|"
        r"attaque[sz]?|ouvre[sz]? le feu|tire[sz]?(?! (?:\w+ment )?(?:(?:profit|parti|avantage|fierte)\b|a (?:toi|vous|l'ecart)\b|les? |la |l'|une? (?!coup|rafale|salve|balle)|des (?!coups|rafales|salves|balles)|[tsmv]on |[tsm]a |[tsm]es |vo[st]\w* |"
        r"(?:sur|vers) (?:toi|vous|l\w+ (?:corde|levier|manche|manette|poignee|porte|sangle|rideau|couverture|cable|chaine|fil))\b)))\b")
AGREE = (r"(?:accept(?:s|es|ez)?(?! (?:the consequences|les consequences|(?:his|her|their|son|sa|leur|ton|votre) refus\w*|nothing|that (?:he|she|they|it|you|the)|que)\b)|agrees?(?! to nothing\b)|"
         r"signe[sz]?|signs?(?! off\b| (?:to|for|at) (?:him|her|them|the)\b)|shakes? on|donne[sz] (?:ton|votre) accord|conclu(?:s|ez) (?:le|un|ce|l'))\b")
PAY = (r"(?:pays?|paie[sz]?|paye[sz]?|hands? over|donne[sz](?! (?:ton|votre) accord| (?:une? |des |de |quelques )?(?:\w+ )?coups?\b|"
       r" (?:l'|une? |des |ta |votre |ton )?(?:\w+ )?(?:alerte|alarme|ordres?|impression|assaut|air|raison|reponse|explications?|avis|nom)\b))"
       r"(?! (?:\w+ ){0,2}(?:attention|heed|nothing|rien)\b| for your (?:refusal|defiance|insolence)\b)\b")
# Words that show a refusal, or a wish, is about a deal.
DEAL = re.compile(r"\b(?:accept\w*|agree\w*|sign(?:e|er|s|ing)?|pay\w*|paie|donne\w*|give|giving|hand over|buy\w*|achet\w*|deals?|offers?|offres?|contra\w+t|contrat|"
                  r"(?:le|la|ce|cet|de|du|un|aucun|ton|son|votre) marche|proposals?|propositions?|interess\w*|interested|conclu\w*|shake)\b")
SAYS_NO = re.compile(r"\b(?:refus\w+|declin\w+|reject\w*|rejet\w+|non merci|no thank\w*|(?:pas|plus|hors de) question|no way)\b|^\W*(?:no|non|nope)\W*$")
# "I refuse to wait" is about waiting; only agreeing to it would undo it.
TO_DO = re.compile(r"\b(?:refus|declin|question)\w* (?:to \w+|(?:de |d')(?:(?:l'|m'|s'|y |le |la |les |lui |me |se )?\w+(?:er|ir|re)\b))")
YES_TO = (re.compile(r"\b(?:accept\w*|agree|sign(?:e|er)?|d'accord|conclu\w*|shake)\b"),
          re.compile(r"\b(?:pay\w*|paie|donne\w*|give|hand|offer|offre|buy|achet\w*|propose|tends)\b"))
# Before the player in the same clause: a condition, a wish or a doubt, not something that happens.
DOUBT = re.compile(r"\b(?:si|if|whether|unless|before|until|till|once|when|quand|do|did|would|will|could|should|can|might|may)\b|(?<!alors )(?<!tandis )(?<!pendant )\bque\b|\bavant\b|"
                   r"\b(?:the|any|every|each|no|what\w*) (?:\w+ ){0,2}$")
QUOTED = re.compile(r"\"[^\"]*\"?|“[^”]*”?|«[^»]*»?")
TECHNICAL = re.compile(
    r"\b(?:hp|pv|hit points?|health points?|points? de vie|d20|DC\s*\d+)\b|"
    r"\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|un|deux|trois|quatre|cinq) "
    r"(?:points? (?:of |de )?)?(?:damage|dégâts?)\b|"
    r"\b(?:health|vitality|vitalité|santé) (?:to |à |is |at )?(?:\d+|one|two|three|four|five)\b", re.I)
PLACEHOLDER = re.compile(r"\b(?:Opponent|Adversaire)\s*#?\d+\b", re.I)
GENERIC = "Second person (you/tu). Respect player intent and refusals. Never add player decisions, speech or attacks. Keep place, cast and threats stable. Describe physical effects, no stats or placeholder names. Finish all quotes."


def french(ctx):
    profile = ctx.get("archetypeProfile")
    language = profile.get("language") if isinstance(profile, dict) else None
    if language in ("English", "Français"):
        return language == "Français"
    return bool(re.search(r"\b(?:je|j['’]|moi|mon|ma|une|les|le|du|des)\b", str(ctx.get("action","")), re.I))


def facts(ctx):
    state = ctx.get("worldState")
    state = state if isinstance(state,dict) else {}
    previous = ctx.get("previous")
    last = previous[-1] if isinstance(previous,list) and previous else []
    recent = str(last[1]) if isinstance(last,list) and len(last)>1 else ""
    place = " ".join(str(state.get(k,"")) for k in ("location","environment"))
    action = str(ctx.get("action",""))
    setting = place+" "+recent
    bridge = re.search(r"\b(?:command deck|bridge of|ship.s bridge|starship bridge|command bridge|bridge deck|passerelle|pont de commandement)\b",setting,re.I)
    danger = re.search(r"\b(?:klaxon|alarms?|attack\w*|under fire|enemy fire|combat|alerte|attaqu\w*|tirs?)\b",setting,re.I)
    speakers = ctx.get("recentSpeakers")
    speakers = speakers if isinstance(speakers,list) else []
    # Only an established speaker or a visible NPC can anchor an interaction.
    present = setting+" "+" ".join(str(s.get("intro","")) for s in speakers[-1:] if isinstance(s,dict))
    npcs = state.get("npcs")
    if isinstance(npcs,list):
        for npc in npcs:
            if isinstance(npc,dict) and npc.get("name") and str(npc["name"]).casefold() in setting.casefold():
                present += " "+str(npc.get("name",""))+" "+str(npc.get("relationship",""))
    approach = re.search(r"\b(?:approach|walk to|go to|speak to|talk to|approche|aborde|parle à)\b",action,re.I)
    missing = (bridge and danger and approach and re.search(TRADE,action,re.I) and not re.search(TRADE,present,re.I)
               and not re.search(r"\b(?:leave|travel|comm|call|radio|quitte|appelle|contact\w*|refuse|not|pas)\b",action,re.I))
    enemies = ctx.get("enemies")
    active = isinstance(enemies,list) and any(isinstance(e,dict) and e.get("hp") != 0 for e in enemies)
    mode = "combat" if active or (bridge and danger) else "conversation" if re.search(
        r"\b(?:ask|tell|talk|say|refuse|demande|parle|dis|refuse)\b",action,re.I) else "exploration"
    return mode, bool(missing)


def guidance(ctx):
    mode, missing = facts(ctx)
    hint = GENERIC
    if not ctx.get("opening"):
        hint += " Scene: " + mode + "."
    if missing:
        hint += " No trader established on this bridge under attack. Explain the obstacle, stay here."
    if ctx.get("resolution"):
        hint += " Outcomes bind each named target. A person's injuries never affect a ship."
    return hint


def anchor(ctx):
    """Prioritize the current interlocutor and living actors without importing new facts."""
    current = {}
    previous = ctx.get("previous")
    if isinstance(previous,list) and previous and isinstance(previous[-1],list) and len(previous[-1]) >= 2:
        last = str(previous[-1][1])
        speakers = ctx.get("recentSpeakers")
        if isinstance(speakers,list) and speakers and isinstance(speakers[-1],dict):
            name = speakers[-1].get("name")
            if isinstance(name,str) and name and name.casefold() in last.casefold():
                current["lastSpeaker"] = name[:60]
        state = ctx.get("worldState")
        npcs = state.get("npcs") if isinstance(state,dict) else None
        if isinstance(npcs,list):
            visible = [npc["name"][:60] for npc in npcs if isinstance(npc,dict)
                       and isinstance(npc.get("name"),str) and npc["name"]
                       and npc["name"].casefold() in last.casefold()]
            if visible:
                current["recentCast"] = visible[-4:]
    if current:
        return dict(ctx,sceneFocus=current)
    return ctx


def triples(text):
    found = re.findall(r"\w+", text.casefold())
    return {tuple(found[i:i + 3]) for i in range(len(found) - 2)}


def retold(text, scenes, share=.5):
    """True when half of the scene was already told in one of the last ones, give or take a few words."""
    new = triples(text)
    return len(new) >= 5 and any(old and len(new & old) >= share * min(len(new), len(old)) for old in map(triples, scenes))


def news(text, scenes):
    """The sentences that were not told before."""
    known = set().union(*map(triples, scenes)) if scenes else set()
    kept = [s for s in re.split(r"(?<=[.!?…])\s+", text) if (new := triples(s)) and len(new & known) < .4 * len(new)]
    return " ".join(kept)


def untold(text, scenes):
    """The same scene without the sentences copied word for word from the last ones."""
    def same(sentence):
        return " ".join(re.findall(r"\w+", sentence.casefold()))
    old = {same(s) for scene in scenes for s in re.split(r"(?<=[.!?…])\s+", scene)}
    return " ".join(s for s in re.split(r"(?<=[.!?…])\s+", text) if len(s.split()) < 5 or same(s) not in old) or text


COMMON = set("about above across after again against along also around away back because been before behind being below beside between beyond both could does down "
             "each else even ever every from have here herself himself into itself just like made make more most much near never only onto other over past same "
             "says some something still such than that their them then there these they this those through toward towards under until upon very well were what when where "
             "which while whose will with without would your yours yourself avec aussi autour avant bien cette chez comme dans derrière donc elle elles encore entre est "
             "être fait ils leur leurs mais même moins nous plus pour puis quand sans ses sont sous sur tandis toujours tous tout toute très une vers votre vous".split())


def worn(scenes, subject="", least=3, limit=6):
    """Word pairs, such as a prop and its gesture, told in several of the last scenes. Names and the subject of the scene never count."""
    def root(word):
        return re.sub(r"(?:ing|ed|es|s|e)$", "", word) if len(word) > 4 else word
    texts = [text for text in scenes if isinstance(text, str)][-8:]
    lower = {word for text in texts for word in re.findall(r"\w+", text) if word.islower()}
    asked = {root(word) for word in re.findall(r"\w+", str(subject).casefold())}
    found = {}
    for number, text in enumerate(texts):
        for sentence in re.split(r"[.!?…:;]\s+", text):
            last = None
            for place, word in enumerate(re.findall(r"\w+", sentence)):
                small = word.casefold()
                if len(small) < 4 or small in COMMON:
                    continue
                name = not word.islower() and small not in lower
                if last and not name and place - last[0] <= 3:
                    pair = frozenset((last[1], root(small)))
                    if len(pair) == 2 and not pair & asked:
                        found.setdefault(pair, (set(), f"{last[2]} {small}"))[0].add(number)
                last = None if name else (place, root(small), small)
    rows = sorted((row for row in found.values() if len(row[0]) >= least), key=lambda row: -len(row[0]))
    return [text for _, text in rows[:limit]]


def finish(text, *, prose=True):
    """Drop an unfinished tail only when there is a safe sentence boundary."""
    text = text.strip()
    opened = None
    ends = []
    for i, char in enumerate(text):
        if char in '"“«‘' and opened is None:
            opened = {'"':'"', '“':'”', '«':'»', '‘':'’'}[char]
        elif opened and char == opened:
            if char != '’' or not (i and text[i-1].isalnum() and text[i+1:i+2].isalnum()):
                opened = None
        if opened is None and (i+1 == len(text) or text[i+1].isspace()):
            if char in '.!?…' or (char in '"”»’*' and text[:i].rstrip().endswith(('.','!','?','…'))):
                ends.append(i+1)
    if opened and not ends:
        raise ValueError("Unfinished dialogue")
    if ends and ends[-1] != len(text):
        fragment = text[ends[-1]:].strip()
        if opened or re.search(r"(?:\b(?:do you|would you|will you|voulez-vous|veux-tu)\b|[,:;-]$|\b(?:and|the|to|but|as|et|mais|le|la|une|de|du|que)$)",fragment,re.I):
            text = text[:ends[-1]]
        elif text[-1] not in '"”»’*':
            text += "."
    elif not ends and text and text[-1] not in '"”»’*':
        if re.search(r"\b(?:and|the|to|but|as|et|mais|le|la|une|de|du|que|do you)$|[,:;-]$",text,re.I):
            raise ValueError("Incomplete sentence")
        text += "."
    # Preserve the first occurrence of consecutive repeated sentences.
    sentences = re.split(r"(?<=[.!?…])\s+", text)
    if prose and any(a.casefold()==b.casefold() for a,b in zip(sentences,sentences[1:])):
        text = " ".join(s for i,s in enumerate(sentences) if not i or s.casefold()!=sentences[i-1].casefold())
    return text


def combat_prose(rows, fr):
    """Use only the resolved Star Wars encounter when the model emits a stat block."""
    parts = []
    for i, row in enumerate(rows):
        if not isinstance(row,dict) or type(row.get("hit")) is not bool:
            return None
        if i and row.get("skill") != "Counterattack":
            return None
        if i:
            if not row["hit"]:
                line = ("La riposte te manque.", "The counterattack misses you.")
            elif row.get("hpAfter") == 0:
                line = ("La riposte te met hors de combat.", "The counterattack takes you out of the fight.")
            else:
                line = ("La riposte te blesse.", "You take a hit as the enemy strikes back.")
        elif row["skill"] == "melee":
            line = ("Ton coup atteint sa cible.", "Your blow lands.") if row["hit"] else ("Ton coup manque sa cible.", "Your blow misses.")
        else:
            line = ("Ton tir atteint sa cible.", "Your shot finds its mark.") if row["hit"] else ("Ton tir manque sa cible.", "Your shot misses its mark.")
        if not i and row.get("hpAfter") == 0 and row["hit"]:
            line = ("Ton adversaire est hors de combat.", "Your opponent falls out of the fight.")
        parts.append(line[0 if fr else 1])
    return " ".join(parts)


def does(text, deed, actor):
    """True when the narration states that the player does something: no speech, condition, question or negation."""
    text = QUOTED.sub(". ", plain(text))
    # Adverbs and French pronouns may stand between the player and the verb. "Ne", "never" and "nearly" may not.
    act = r"(?<![\w'])" + actor + r"\s+(?:(?:then|alors|now|just|also|(?!near|bare|hard)\w+ly|(?!\w*ne )\w+ment) )?(?:(?:lui|leur|les?|la|y|en) |l')*" + deed
    for hit in re.finditer(act, text):
        before = re.split(r"[.;:,!?…\n]", text[:hit.start()])[-1]
        end = re.search(r"[.!?…\n]+", text[hit.end():])
        if not DOUBT.search(before) and not (end and "?" in end[0]):
            return True
    return False


def undone(action, text, actor):
    """True when the narrator accepts, signs or pays what the player has just refused."""
    kept, refused = read(action)
    said = [part for part in refused if DEAL.search(part) or SAYS_NO.search(part)]
    if not said:
        return False
    whole = any(DEAL.search(part) or not TO_DO.search(part) for part in said)
    agree, pay = (yes.search(kept) for yes in YES_TO)
    return (not agree and does(text, AGREE, actor)) or (whole and not pay and does(text, PAY, actor))


def review(ctx, text, lines):
    """Return display text, dialogue, a repair code and a possible rejection reason."""
    fr = french(ctx)
    action = str(ctx.get("action",""))
    character = str(ctx.get("character","")).strip()
    source = " ".join([text]+[line["line"] for line in lines])
    resolution = ctx.get("resolution")
    rows = resolution.get("outcomes") if isinstance(resolution,dict) else None
    first = rows[0] if isinstance(rows,list) and rows and isinstance(rows[0],dict) else {}
    if (facts(ctx)[1] and not resolution and
            not re.search(r"\b(?:no|aucun|aucune|not a|pas de) (?:merchant|trader|marchand|vendeur)\b",text,re.I)):
        obstacle = ("Aucun marchand en vue sur la passerelle. Le combat fait toujours rage."
                    if fr else "There is no merchant in sight on the bridge. The battle is still raging.")
        return obstacle, [], "obstacle", ""
    if first.get("skill") in ("blasters","melee") and first.get("target"):
        vessel = re.search(r"\b(?:vessel|ship|cruiser|vaisseau|croiseur)\b",source,re.I)
        mismatch = vessel and not re.search(r"\b(?:vessel|ship|cruiser|vaisseau|croiseur)\b",str(first["target"]),re.I) and re.search(r"damage|hit|health|dégâts|touche",source,re.I)
        if TECHNICAL.search(source) or mismatch:
            clean = combat_prose(rows,fr)
            if clean:
                return clean, [], "combat", ""
    if TECHNICAL.search(source):
        return text, lines, "", "Describe physical consequences without numbers, HP, dice or stats."
    player = r"(?:you|tu|vous" + ("|"+re.escape(plain(character)) if character else "") + ")"
    if not resolution and not re.search(WEAPON,wanted(action)) and does(text,SHOT,player):
        return text, lines, "", "No player attack was requested. Respect the action."
    if first.get("hit") is True and first.get("skill") in ("blasters","melee") and re.search(
            r"\b(?:your (?:shot|bolt|strike|blow)|ton (?:tir|coup)) (?:misses|goes wide|manque|rate)\b",text,re.I):
        return text, lines, "", "The recorded attack hit. Keep that outcome."
    if character and re.search(r"(?:^|[.!?]\s+)"+re.escape(character)+r"\s+(?:stood|sprinted|approached|walked|drew|says|said|runs|fires|se tient|avance|tire|dit)\b",text,re.I):
        return text, lines, "", "Address the player in second person. Do not speak for them."
    # Do not let a direct follow-up acquire a different speaker without an entrance.
    focus = ctx.get("sceneFocus")
    if isinstance(focus,dict) and focus.get("lastSpeaker") and len(lines)==1:
        last = str(focus["lastSpeaker"])
        other = lines[0]["npc"]
        if (re.search(r"\b(?:ask (?:him|her|them)|reply to (?:him|her)|lui demande|lui réponds)\b",action,re.I)
                and last.casefold()!=other.casefold() and other.casefold() not in text.casefold()
                and other.casefold() not in action.casefold()):
            return text, lines, "", "Keep the last speaker unless the player changes addressee."
    if not ctx.get("opening") and undone(action,text,player):
        return text, lines, "", "The player refused. Do not accept the deal."
    alias = "l’adversaire" if fr else "the opponent"
    def replace(name):
        return re.sub(r"\b(?:[Tt]he )?"+PLACEHOLDER.pattern,
                      lambda m:alias.capitalize() if m.start()==0 else alias, name, flags=re.I)
    prose = finish(replace(text))
    dialogue = []
    for line in lines:
        if not line["line"].strip():
            continue
        spoken = finish(replace(line["line"]),prose=False)
        if spoken.rstrip(".!?…").casefold() not in prose.casefold():
            dialogue.append(dict(npc=replace(line["npc"]),line=spoken))
    return prose, dialogue, "cleaned" if prose!=text or dialogue!=lines else "", ""
