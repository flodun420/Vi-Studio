"""The catalog of spoken and typed Studio commands, in English and French.

The backend matches the words. A match only names a UI action that the page
already knows how to perform; nothing here runs on the system.
"""
import json
import re
import sqlite3
import unicodedata

OPEN_EN = ("open", "show", "go to", "display")
OPEN_FR = ("ouvre", "ouvrir", "affiche", "montre", "va dans", "aller dans", "va à")
CLOSE_EN = ("close", "hide")
CLOSE_FR = ("ferme", "masque", "cache")
GO_VERBS = ("go to", "va dans", "vas dans", "va a", "va sur", "aller dans", "aller a")
ARTICLES = {"the", "le", "la", "les", "l", "mon", "ma", "mes", "my", "un", "une", "widget", "page"}
QUALIFIERS = {"project": ("folder", "Project"), "projet": ("folder", "Project"), "folder": ("folder",),
              "dossier": ("folder",), "document": ("Document",), "campaign": ("Campaign",),
              "campagne": ("Campaign",)}
KIND_ORDER = ("folder", "Project", "Document", "Campaign")
STOCK_GAMES = {"dnd": "Dungeons & Dragons", "starwars": "Star Wars", "middle": "Middle-Earth", "cyberpunk": "Cyberpunk"}
GAME_ALIASES = {"dnd": ("dnd", "d and d"), "middle": ("middle earth", "terre du milieu")}


def fold(text):
    text = unicodedata.normalize("NFD", str(text)).casefold().replace("&", " and ")
    text = "".join(c for c in text if not unicodedata.combining(c))
    return " ".join(re.sub(r"[^a-z0-9/]+", " ", text).split())


def clean(text):
    """Drop the courtesy around a request."""
    text = fold(text)
    text = re.sub(r"^(?:(?:hey )?vi |(?:can|could|would) you |please |peux tu |tu peux |pourrais tu )+", "", text)
    return re.sub(r"(?: please| stp| s il te plait| s il vous plait)+$", "", text)


def key(text):
    return " ".join(w for w in clean(text).split() if w not in ARTICLES)


def _row(group, label, ui, arg, en, fr):
    return {"group": group, "label": label, "ui": ui, "arg": arg, "en": list(en), "fr": list(fr)}


def _opening(group, label, ui, arg, en, fr, verbs_en=OPEN_EN, verbs_fr=OPEN_FR):
    return _row(group, label, ui, arg, [f"{v} {n}" for n in en for v in verbs_en],
                [f"{v} {n}" for n in fr for v in verbs_fr])


def _closing(group, label, ui, en, fr):
    return _opening(group, label, ui, "close", en, fr, CLOSE_EN, CLOSE_FR)


def _build():
    rows = [_opening("Pages", "Go to " + label, "page", route, en, fr) for label, route, en, fr in (
        ("Dashboard", "dashboard", ("dashboard", "home"), ("tableau de bord", "accueil")),
        ("Assistant", "assistant", ("assistant",), ("assistant",)),
        ("Writer", "writer", ("writer",), ("writer",)),
        ("Game Master", "game-master", ("game master",), ("game master", "maître du jeu")),
        ("Library", "library", ("library", "builder"), ("bibliothèque",)),
        ("Settings", "settings", ("settings",), ("réglages", "paramètres")))]
    note_en, note_fr = ("quick note", "note"), ("note rapide", "note", "nouvelle note")
    notes_en, notes_fr = ("quick note", "quick notes", "notes"), ("notes", "note rapide", "notes rapides")
    music_en, music_fr = ("music", "music library"), ("musique", "bibliothèque musicale", "lecteur de musique")
    rows += [
        _opening("Widgets", "Open Quick Note", "quicknote", "open", note_en, note_fr),
        _closing("Widgets", "Close Quick Note", "quicknote", notes_en, notes_fr),
        _opening("Widgets", "Open Vi widget", "shortcut", "/ask", ("vi",), ("vi",)),
        _opening("Widgets", "Open Planner", "planner", "calendar", ("planner", "calendar"), ("agenda", "calendrier", "planificateur")),
        _opening("Widgets", "Open Tasks", "planner", "tasks", ("tasks", "to do list"), ("tâches",)),
        _opening("Widgets", "Open LouLou Tracker", "loulou", "open", ("loulou", "loulou tracker"), ("loulou", "suivi de loulou")),
        _opening("Widgets", "Open Watcher", "shortcut", "/watcher", ("watcher", "vi watcher"), ("surveillance", "watcher", "vi watcher")),
        _opening("Widgets", "Open activity log", "shortcut", "/log all", ("activity log", "logs"), ("journal", "logs")),
        _opening("Widgets", "Open global search", "search", "", ("search", "global search"), ("recherche", "recherche globale")),
        _opening("Music", "Open music library", "music", "open", music_en, music_fr),
        _closing("Music", "Close music library", "music", music_en, music_fr),
        _row("Music", "Play music", "music", "play", ("play music", "resume music"), ("lance la musique", "mets de la musique", "joue la musique")),
        _row("Music", "Pause music", "music", "pause", ("pause music", "stop music", "pause the music"), ("mets la musique en pause", "arrête la musique", "pause musique")),
        _row("Music", "Next track", "music", "next", ("next track", "next song"), ("chanson suivante", "piste suivante", "morceau suivant")),
        _row("Music", "Previous track", "music", "previous", ("previous track", "previous song"), ("chanson précédente", "piste précédente", "morceau précédent")),
        _row("LouLou", "Start LouLou's walk", "loulou", "start", ("start walk", "start loulou walk"), ("commence la promenade", "démarre la promenade")),
        _row("LouLou", "End LouLou's walk", "loulou", "end", ("end walk", "stop walk"), ("termine la promenade", "fin de la promenade")),
        _row("Actions", "New conversation", "shortcut", "/new", ("new conversation", "new chat"), ("nouvelle conversation", "nouveau chat")),
        _row("Actions", "Save the Writer document", "shortcut", "/save", ("save document", "save"), ("sauvegarde le document", "enregistre le document")),
        _row("Actions", "Search in Writer", "shortcut", "/search", ("search writer", "search in writer"), ("cherche dans writer", "recherche dans writer")),
        _row("Actions", "Show log errors", "shortcut", "/log errors", ("show errors", "log errors"), ("affiche les erreurs", "montre les erreurs")),
        _row("Actions", "Read the Daily Briefing", "briefing", "", ("read briefing", "read the daily briefing"), ("lis le briefing", "lis le résumé du jour")),
        _row("Actions", "Unload the model", "shortcut", "/unload", ("unload model", "unload the model"), ("décharge le modèle", "libère le modèle")),
        _row("Actions", "Start a voice chat", "chat", "", ("voice chat", "let's talk"), ("parlons", "discutons", "chat vocal")),
        _row("Actions", "Show the commands", "settings", 4, ("help", "show commands"), ("aide", "montre les commandes")),
    ]
    rows += [_opening("Writer", "Open Writer " + label, "writer", section, en, fr) for label, section, en, fr in (
        ("Quick Notes", "notes", ("quick notes", "notes", "writer quick notes", "writer notes"),
         ("notes", "notes rapides", "writer quick notes", "notes de writer")),
        ("Projects", "projects", ("projects", "writer projects"), ("projets", "projets de writer")),
        ("World & Files", "resources", ("world and files", "writer world and files"),
         ("monde et fichiers", "univers et fichiers", "world and files")),
        ("Trash", "trash", ("trash", "writer trash"), ("corbeille", "corbeille de writer")))]
    rows += [
        _opening("Game Master", "Open game settings", "game", {"op": "settings"}, ("game settings",),
                 ("réglages du jeu", "paramètres du jeu")),
        _opening("Game Master", "Show saved campaigns", "game", {"op": "campaigns"}, ("saved campaigns", "campaigns"),
                 ("campagnes", "campagnes sauvegardées", "parties", "parties sauvegardées")),
        _row("Game Master", "New campaign", "game", {"op": "new"},
             ("new campaign", "new game", "start a new campaign", "start a new game"),
             ("nouvelle partie", "nouvelle campagne", "commence une nouvelle partie", "lance une nouvelle partie",
              "démarre une nouvelle partie")),
        _row("Game Master", "Continue the last campaign", "game", {"op": "last"},
             ("continue my last campaign", "resume my last campaign", "continue last game", "resume last game"),
             ("reprends ma dernière partie", "reprends la dernière partie", "continue ma dernière campagne",
              "reprends ma dernière campagne")),
        _row("Music", "Volume up", "music", "volume up",
             ("volume up", "turn up the volume", "turn the volume up", "increase the volume", "louder"),
             ("monte le son", "monte le volume", "augmente le son", "augmente le volume", "plus fort")),
        _row("Music", "Volume down", "music", "volume down",
             ("volume down", "turn down the volume", "turn the volume down", "decrease the volume", "lower the volume", "quieter"),
             ("baisse le son", "baisse le volume", "diminue le son", "diminue le volume", "moins fort")),
        _row("Music", "Mute music", "music", "mute", ("mute", "mute the music", "mute the sound"),
             ("coupe le son", "coupe le volume", "sourdine")),
        _row("Music", "Unmute music", "music", "unmute", ("unmute", "unmute the music", "sound on"),
             ("remets le son", "réactive le son")),
    ]
    extras = {"page:library": ((), ("ouvre la bibliothèque de vi",)), "quicknote:open": (("new note",), ("nouvelle note",)), "shortcut:/save": ((), ("sauvegarde",)), "shortcut:/unload": (("free memory",), ("décharge les modèles", "libère la mémoire")),
              "settings:4": (("commands",), ("commandes", "ouvre les commandes")), "search:": (("search",), ("recherche",))}
    for row in rows:
        more_en, more_fr = extras.get(f"{row['ui']}:{row['arg']}", ((), ()))
        row["en"] += more_en
        row["fr"] += more_fr
    for index, en, fr in ((0, "appearance", "apparence"), (1, "assistant", "assistant"), (2, "connections", "connexions"),
                          (3, "workplace", "données"), (4, "vi core", "vi core")):
        rows.append(_row("Settings", f"Open {en.title()} settings", "settings", index,
                         (f"open {en} settings", f"go to {en} settings"),
                         (f"ouvre les réglages {fr}", f"ouvre les paramètres {fr}")))
    return rows


COMMANDS = _build()
# Commands that carry a name or a number; listed in Settings, matched by the patterns below.
PATTERNS = [{**_row(group, label, None, None, en, fr), "pattern": True} for group, label, en, fr in (
    ("Game Master", "New game in a setting", ("new game in <game>",), ("nouvelle partie dans <jeu>",)),
    ("Game Master", "Show a game setting", ("open <game> setting",), ("ouvre le jeu <jeu>",)),
    ("Game Master", "Continue a campaign", ("continue <campaign>", "resume <campaign>"), ("reprends la campagne <nom>",)),
    ("Music", "Set the volume", ("set volume to <0-100>",), ("mets le volume à <0-100>",)),
    ("Music", "Play a title", ("play <title>", "play the song <title> by <artist>"), ("joue <titre>", "mets la chanson <titre>")),
    ("Music", "Play an album", ("play album <name>",), ("mets l'album <nom>",)),
    ("Music", "Play an artist", ("play artist <name>", "play <artist>"), ("joue l'artiste <nom>",)),
    ("Music", "Play a playlist", ("play playlist <name>", "play my <name> playlist"), ("lance la playlist <nom>",)),
    ("Capture", "Keep a reminder", ("remind me to <what> tomorrow at <time>",), ("rappelle-moi de <quoi> demain à <heure>",)),
    ("Capture", "Add a task", ("add task <what> friday",), ("ajoute une tâche <quoi> vendredi",)),
    ("Capture", "Keep a quick note", ("note that <text>",), ("note que <texte>",)),
    ("Capture", "Log LouLou's meal", ("LouLou ate <grams> g",), ("LouLou a mangé <grammes> g",)),
    ("Applications", "Close without confirmation", ("stop asking before closing <app>", "always close <app> without asking"),
     ("ne me demande plus pour fermer <app>", "ferme toujours <app> sans demander")),
    ("Applications", "Ask before closing again", ("ask before closing <app>",), ("demande confirmation pour fermer <app>",)),
)]

QUIET = (
    (True, r"(?:stop asking|don ?t ask|do not ask|never ask)(?: me)? (?:before closing|to close) (.+)"),
    (True, r"always close (.+) without (?:asking|confirmation|confirming)"),
    (True, r"close (.+) without (?:asking|confirmation|confirming) from now on"),
    (True, r"no confirmation (?:to close|for closing|before closing) (.+)"),
    (True, r"ne (?:me )?demande (?:plus|pas|jamais)(?: de confirmation)? (?:pour|avant de) (?:fermer|quitter) (.+)"),
    (True, r"(?:toujours fermer|ferme toujours|toujours quitter) (.+) sans (?:confirmation|demander)"),
    (True, r"plus de confirmation pour (?:fermer|quitter) (.+)"),
    (False, r"ask(?: me)? before closing (.+)"),
    (False, r"require confirmation (?:to close|before closing) (.+)"),
    (False, r"(?:demande|redemande)(?: moi)?(?: confirmation)? (?:pour|avant de) (?:fermer|quitter) (.+)"),
)
PHRASES = {}
for _command in COMMANDS:
    for _phrase in (*_command["en"], *_command["fr"]):
        PHRASES.setdefault(key(_phrase), _command)


# The same page requests the keyboard has always understood (web/vi-core.js pageCommand).
PAGE_NAMES = {"dashboard": "dashboard|home|accueil|tableau de bord", "assistant": "assistant", "writer": "writer",
              "game-master": "game ?master", "library": "builder|library|bibliotheque",
              "settings": "settings|parametres|reglages"}
PAGE_REQUEST = re.compile(
    r"(?:go(?: back)?(?: to)?|open|show(?: me)?|(?:take|bring) me(?: back)? to|switch to|ouvre|ouvrir|vas?|aller|"
    r"retourne|reviens|affiche|montre(?: moi)?|(?:em|ra|a)mene moi|m (?:em|a)mener)"
    r"(?: (?:to|a|au|aux|dans|sur|vers))?(?: (?:the|le|la|les|l))?(?: page(?: d[eu])?)?(?: (?:the|le|la|l))? "
    r"(" + "|".join(PAGE_NAMES.values()) + r")(?: (?:page|tab))?")


def _page(said):
    hit = PAGE_REQUEST.fullmatch(said)
    if not hit:
        return None
    route = next(route for route, names in PAGE_NAMES.items() if re.fullmatch(names, hit[1]))
    return _found(f"Go to {route}", "page", route)


def commands():
    return [dict(row) for row in (*COMMANDS, *PATTERNS)]


def expand(text, shortcuts):
    """A custom phrase stands for the command it was given."""
    said = clean(text)
    return next((command for phrase, command in shortcuts.items() if clean(phrase) == said), text)


def names(state):
    """Everything that can be opened by its name."""
    found = []
    with state.connect() as db:
        def rows(sql):
            try:
                return db.execute(sql).fetchall()
            except sqlite3.OperationalError:      # that part of Studio was never opened
                return []

        nodes = {r[0]: (r[1], r[2]) for r in rows("SELECT id,parent,name FROM writer_nodes")}
        binned = {r[0] for r in rows("SELECT root FROM writer_bin")}

        def hidden(node):
            seen = set()
            while node in nodes and node not in seen:
                if node in binned:
                    return True
                seen.add(node)
                node = nodes[node][0]
            return False

        for ident, (parent, name) in nodes.items():
            if not hidden(ident):
                found.append({"kind": "folder", "id": ident, "name": name,
                              "parent": nodes.get(parent, ("", ""))[1], "top": not parent})
        for ident, title, node in rows("SELECT n.id,n.title,l.node FROM writer_notes n LEFT JOIN writer_location l "
                                       "ON l.note=n.id WHERE n.id NOT IN (SELECT id FROM writer_trash)"):
            if title and not hidden(node):
                found.append({"kind": "Document", "id": ident, "name": title,
                              "parent": nodes.get(node, ("", ""))[1], "top": False})
        for ident, name in rows("SELECT id,name FROM projects"):
            found.append({"kind": "Project", "id": ident, "name": name, "parent": "", "top": True})
        library = {}
        for ident, data in rows("SELECT id,data FROM gm_campaigns WHERE deleted=0"):
            try:
                campaign = json.loads(data)
                if ident == "@library":
                    library = campaign
                    continue
                name = campaign.get("name") or campaign.get("title")
                if name and not campaign.get("archivedAt"):
                    found.append({"kind": "Campaign", "id": ident, "name": str(name), "parent": "", "top": True})
            except (ValueError, AttributeError):
                continue
    catalog = library.get("catalog") or {}
    games = [(ident, (catalog.get(ident) or {}).get("name") or name, True) for ident, name in STOCK_GAMES.items()
             if not (catalog.get(ident) or {}).get("hidden")]
    games += [(s.get("id"), s.get("name"), False) for s in library.get("settings") or [] if isinstance(s, dict)]
    found += [{"kind": "Game", "id": str(ident), "name": str(name), "parent": "", "top": True, "stock": stock}
              for ident, name, stock in games if ident and name]
    return found


def music(state):
    """Titles, albums, artists and playlists that can be asked for by name."""
    with state.connect() as db:
        def rows(sql):
            try:
                return db.execute(sql).fetchall()
            except sqlite3.OperationalError:      # the music library was never opened
                return []

        tracks = rows("SELECT id,title,artist,album FROM music_tracks WHERE available=1")
        playlists = rows("SELECT id,name FROM music_playlists")

    def entry(kind, ident, name, parent=""):
        return {"kind": kind, "id": ident, "name": name, "parent": parent, "top": True}

    albums = dict.fromkeys((r[3], r[2]) for r in tracks if r[3] != "Unknown album")
    shared = {}
    for album, artist in albums:
        shared.setdefault(album.casefold(), (album, set()))[1].add(artist)
    artists = dict.fromkeys(r[2] for r in tracks if r[2] != "Unknown artist")
    found = [entry("Playlist", r[0], r[1]) for r in playlists]
    # A whole-album entry comes first, so "play album X" includes every artist.
    found += [entry("Album", "", album) for album, by in shared.values() if len(by) > 1]
    found += [entry("Album", "", album, artist) for album, artist in albums]
    found += [entry("Artist", "", artist) for artist in artists]
    found += [entry("Track", r[0], r[1], r[2]) for r in tracks]
    return found


def _found(label, ui, arg, after="more"):
    return {"label": label, "ui": ui, "arg": arg, "after": after}


def _unknown(name):
    return {"label": "Unknown name", "say": f"I can't find {name}."}


def _quiet(said):
    for quiet, pattern in QUIET:
        hit = re.fullmatch(pattern, said)
        if hit:
            app = key(hit[1])
            label = f"{'Stop asking' if quiet else 'Ask'} before closing {app}"
            return _found(label, "quiet_close", {"app": app, "quiet": quiet})
    return None


def _volume(said):
    hit = re.fullmatch(r"(?:(?:set|put|turn|mets|regle) )?(?:(?:the|le) )?(?:volume|son) (?:(?:to|at|a) )?(\d{1,3})"
                       r"(?: percent| pourcent| pour cent)?", said)
    return _found(f"Set volume to {min(100, int(hit[1]))}%", "music", {"volume": min(100, int(hit[1]))}) if hit else None


def _game(said, entities):
    def wanted(name):
        words = key(name).split()
        while words and words[0] in ("setting", "jeu", "univers", "game", "world"):
            words = words[1:]
        while words and words[-1] in ("setting", "game"):
            words = words[:-1]
        name = " ".join(words)
        return name, next((e for e in entities if e["kind"] == "Game"
                           and name in (key(e["name"]), *GAME_ALIASES.get(e["id"], ()))), None)

    new = re.fullmatch(r"(?:(?:start|launch|begin|create|lance|commence|demarre|cree) )?(?:a |une )?"
                       r"(?:new|nouvelle) (?:game|campaign|partie|campagne) (?:in|of|dans|sur|de) (.+)", said)
    if new:
        name, game = wanted(new[1])
        if not game:
            return _unknown(name)
        return _found(f"New game in {game['name']}", "game",
                      {"op": "new-game", "id": game["id"], "stock": bool(game.get("stock"))})
    verbs = r"(?:open|show|go to|display|ouvre|affiche|montre|va dans|aller dans)"
    shown = (re.fullmatch(verbs + r" (.+?) (?:game )?setting", said)
             or re.fullmatch(verbs + r" (?:(?:the|le|l) )?(?:game setting|setting|jeu|univers) (.+)", said))
    if shown:
        game = wanted(shown[1])[1]
        if game:
            return _found(f"Show {game['name']}", "game", {"op": "show-game", "id": game["id"]})
    again = re.fullmatch(r"(?:continue|resume|load|reprends|reprendre|charge) (?:(?:the|my|la|ma) )?"
                         r"(?:(campaign|game|campagne|partie) )?(.+)", said)
    if again:
        name = key(again[2])
        campaign = next((e for e in entities if e["kind"] == "Campaign" and key(e["name"]) == name), None)
        if campaign:
            return _found(f"Open {campaign['name']}", "result", {"kind": "Campaign", "id": campaign["id"]})
        if again[1]:
            return _unknown(name)
    return None


MEDIA_WORDS = {"album": "Album", "playlist": "Playlist", "song": "Track", "track": "Track", "title": "Track",
               "chanson": "Track", "titre": "Track", "morceau": "Track", "artist": "Artist", "artiste": "Artist"}
MEDIA_ORDER = ("Playlist", "Album", "Artist", "Track")


def _media(said, entities):
    hit = re.fullmatch(r"(play|listen to|put on|joue|ecoute|lance|mets) (.+)", said)
    if not hit:
        return None
    words = [w for w in hit[2].split() if w not in ARTICLES]
    kinds = MEDIA_ORDER
    if len(words) > 1 and words[0] in MEDIA_WORDS:
        kinds, words = (MEDIA_WORDS[words[0]],), words[1:]
    elif len(words) > 1 and words[-1] in ("album", "playlist"):
        kinds, words = (MEDIA_WORDS[words[-1]],), words[:-1]
    elif hit[1] in ("lance", "mets"):       # also used to open applications
        return None
    wanted = " ".join(words)

    def having(name, artist=None):
        hits = [e for e in entities if e["kind"] in kinds and key(e["name"]) == name
                and (artist is None or key(e["parent"]) == artist)]
        return min(hits, key=lambda e: MEDIA_ORDER.index(e["kind"])) if hits else None

    item = having(wanted)
    if not item:
        for split in re.finditer(r" (?:by|de|par) ", wanted):
            item = having(wanted[:split.start()], wanted[split.end():])
            if item:
                break
    if not item:
        return _unknown(wanted) if kinds != MEDIA_ORDER else None
    return _found(f"Play {item['name']}", "music",
                  {"kind": item["kind"], "id": item["id"], "name": item["name"], "artist": item["parent"]})


def _named(said, entities):
    verbs = sorted({fold(v) for v in (*OPEN_EN, *OPEN_FR, *GO_VERBS)}, key=len, reverse=True)
    match = re.match(r"^(" + "|".join(verbs) + r") (.+)$", said)
    if not match:
        return None
    verb, words = match[1], [w for w in match[2].split() if w not in ARTICLES]
    kinds = KIND_ORDER
    if len(words) > 1 and words[0] in QUALIFIERS:
        kinds, words = QUALIFIERS[words[0]], words[1:]
    wanted = " ".join(words)

    def having(name, parent=None):
        return [e for e in entities if e["kind"] in kinds and key(e["name"]) == name
                and (parent is None or key(e["parent"]) == parent)]

    hits = having(wanted)
    if not hits:
        for split in re.finditer(r" (?:in|dans|de|of) ", wanted):
            hits = having(wanted[:split.start()], wanted[split.end():])
            if hits:
                break
    if not hits:
        if verb in GO_VERBS or kinds != KIND_ORDER:
            return {"label": "Unknown name", "say": f"I can't find {wanted}."}
        return None
    kind = min((e["kind"] for e in hits), key=KIND_ORDER.index)
    hits = [e for e in hits if e["kind"] == kind]
    hits = [e for e in hits if e["top"]] or hits
    if len(hits) > 1:
        return {"label": "Unclear name",
                "say": f"Several are called {hits[0]['name']}. Add the project name, for example: in {hits[0]['parent']}."}
    hit = hits[0]
    label = f"Open {hit['name']}"
    if kind == "folder":
        return {"label": label, "ui": "folder", "arg": hit["id"], "after": "discuss"}
    return {"label": label, "ui": "result", "arg": {"kind": kind, "id": hit["id"]},
            "after": "discuss" if kind == "Project" else "more"}


def match(text, shortcuts, entities):
    """The command a phrase asks for, or None."""
    said = clean(expand(text, shortcuts))
    row = PHRASES.get(key(said))
    if row:
        return {"label": row["label"], "ui": row["ui"], "arg": row["arg"], "after": "more"}
    return _page(said) or _quiet(said) or _volume(said) or _game(said, entities) or _media(said, entities) or _named(said, entities)
