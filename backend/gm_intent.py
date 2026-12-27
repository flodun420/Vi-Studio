"""What the player refuses in an action, in English and in French. Reads words only, decides nothing."""
import re

if __package__:
    from .gm_start import plain
else:
    from gm_start import plain

NOT = r"(?:do not|don't|won't|will not|never|can't|cannot|can not)"
# An action is read part by part: a refusal only reaches the end of its own.
CUT = re.compile(r"[.;,:!?…\n—–]+|\s-\s|\b(?:but|mais|then|puis|alors)\b|"
                 r"\b(?:and|et)\s+(?=(?:i|we|je|nous|on|ne|refuse|" + NOT + r")\b|[jn]')|"
                 # "Je refuse l'offre et pars": a conjugated verb is a new wish, an infinitive is still refused.
                 r"\bet\s+(?!\w+(?:er|ir|re)\b)")
# The same in English, where only "refuse to stay and fly" is unclear.
NO_TO_A_THING = re.compile(r"(\b(?:refuse|decline|reject)\b(?! to\b)[^.;,:!?\n]*?) and ")
NEGATION = (r"\b(?:ne |n')(?:(?!\bqu(?:e\b|')).)*?\b(?:pas|plus|jamais|rien|aucune?|ni)\b|"
            r"\b(?:je |j'|on |nous )(?:(?:me |m'|y |en |le |la |les |lui )*)\w+ (?:pas(?! a pas\b)|jamais)\b|"
            r"\b" + NOT + r"\b|\b(?:not going to|rather not|not interested)\b")
REFUSAL = re.compile(r"\bil (?:n'est (?:pas|plus) |est hors de )question\b|" + NEGATION + r"|\b(?:refus(?:e|es|er|ons|ez)|declin(?:e|es|er|ons)|rejects?|rejett?e[rs]?)\b|"
                     r"\bhold my fire\b|\bretiens mon tir\b|\bnon merci\b|\bno thank(?:s| you)\b|\bpas question\b|"
                     r"\bhors de question\b|\bno way\b(?! (?:out|in|through|back|around|to|of)\b)")
# Negations that say yes: the player does it, and at once.
YES = re.compile(r"\bn'hesit\w+ (?:pas|plus)(?: a)?\b|\bne perd\w* (?:pas|plus) (?:de|une) \w+|\bn'arrete (?:pas|plus) de\b|"
                 r"\bne (?:refuse|decline|rejette) pas\b|\b(?:can't|cannot|can not) (?:wait to|help)\b|\bnever mind\b|"
                 r"\b(?:do not|don't|won't|will not|never) (?:hesitate(?: to)?|mind|refuse|decline|waste (?:any |more )?time|lose (?:any )?time|stop(?= \w+ing\b))\b|"
                 r"\b(?:do not|don't|won't|will not) (?=(?:move|leave|get up)\b.*\buntil\b)|\bne (?=(?:bouge|sors|me leve) pas\b.*\bjusqu')")
WITHOUT = re.compile(r"\bsans (?:(?!\w+(?:er|ir|re)\b)\w+ |m'|s'|l')?\w+(?:er|ir|re)\b(?: pour \w+(?:er|ir|re)\b)?|"
                     r"\bwithout (?:(?!\w+ing\b)\w+ )?\w+ing\b(?: to \w+)?")
# A clause about someone else, or a condition.
ASIDE = re.compile(r"\b(?:qui|who|which|that|because|parce qu\w*|unless|if|si|s'ils?|when|quand)\b.*")
OTHERS = re.compile(r"^\W*(?:(?:il|elle|ils|elles|he|she|they|it)\b|(?:le|la|les|ce|cet|cette|son|sa|ses|the|this|that|his|her|their) \w+(?: \w+)? $|l'\w+ $)")


def read(action):
    """The parts the player wants, and those they refuse."""
    text = plain(action).strip()
    if re.fullmatch(r"(?:no|non|nope)\W*", text):
        return "", [text]
    kept, refused, changed = [], [], False
    for part in CUT.split(NO_TO_A_THING.sub(r"\1, ", YES.sub(" ", text))):
        part = " ".join(part.split())
        for words in WITHOUT.findall(part):
            refused.append(words)
        bare = " ".join(WITHOUT.sub(" ", part).split())
        changed = changed or bare != part
        aside = ASIDE.search(bare)
        if aside and REFUSAL.search(aside[0]):
            bare, changed = bare[:aside.start()].strip(), True
        no = REFUSAL.search(bare)
        if no:
            changed = True
            if not OTHERS.search(bare[:no.start()]):
                refused.append(bare)
        elif bare:
            kept.append(bare)
    return ", ".join(kept) if changed else YES.sub(" ", text), refused


def wanted(action):
    """The action without what the player refuses. Empty when all of it is refused."""
    return read(action)[0]


def refuses(action):
    """True when the player refuses some part of it."""
    return bool(read(action)[1])
