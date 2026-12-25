"""Invented names for new characters, by species. None belongs to a known character."""

NAMES = {
    "Human": "Tamsin Orrel|Joren Pask|Edda Valcourt|Corwin Hask|Mirelle Dane|Bastien Roke|Ilsa Merrow|Davin Strell|Noor Kesten|Halden Marre",
    "Twi'lek": "Shaali'ven|Orn Dessu|Keth'ira|Mulo Serrat|Vashti'lon|Taro Benn'di|Ilenna'fa|Rusk Ondari",
    "Cathar": "Sarrka Venn|Orrim Tal|Jhesska|Marr Kettun|Felisk Oran|Tessarin Rho|Urrik|Naala Korr",
    "Zabrak": "Drelk Onaso|Maiva Turr|Kerrix Dolan|Ashka Brenn|Torvo Hesk|Ilari Vonn|Brask Edda|Senni Kral",
    "Rodian": "Veedo Tarsk|Niiko Prell|Suuli Gant|Dreeta Vosh|Kaalo Neem|Beevo Ruun|Chuuna Tis|Wendoo Karr",
    "Duros": "Sel Kavrin|Bor Danid|Miru Jast|Tal Ovek|Ren Cadu|Oola Drem|Kesh Vandu|Ido Larr",
    "Ithorian": "Umbaro Teel|Moma Ondu|Tomaru Fenn|Olo Brannu|Rumi Dool|Hamo Weeth|Onora Muun|Fando Reel",
    "Arkanian": "Lysander Quoll|Ismene Drast|Corvane Ettel|Thessaly Orn|Adrec Vail|Junia Sorne|Maxim Teorr|Oriane Kell",
    "Snivvian": "Plik Dosso|Tannet Murl|Grobin Saal|Wessa Tunk|Hodder Pim|Mavi Snell|Orlo Beck|Dunna Frell",
    "Wookiee": "Rorrwarr|Grakkatta|Wullarro|Chorrukk|Lohrutik|Shyrrik|Arrkuun|Mallatrra",
    "Taung": "Vharn Tol|Kesk Orran|Threl|Maruk Dahn|Orsk Vael|Zhar Kuun|Brekka Tol|Ghaan",
    "Chiss": "Veth'ora'nual|Kres'ilo'dann|Mir'asa'tavik|Tarn'eko'losi|Ish'ven'cardas|Dov'ari'senn|Luth'ena'prosk|Ner'ivo'kall",
    "Droid": "T5-K2|Ledger-9|HX-41|Quill|B7-Marrow|R4-O8|Tally|M6-Vane",
}


def suggest(species, rng, used=(), count=6):
    """A mixed cast: mostly other species, never a name already met."""
    used = {str(name).casefold() for name in used}
    pool = {kind: [n for n in names.split("|") if n.casefold() not in used] for kind, names in NAMES.items()}
    kinds = [kind for kind in pool if pool[kind]]
    rng.shuffle(kinds)
    if species in kinds:
        kinds.remove(species)
        kinds.insert(0, species)
    kinds = (["Human"] if "Human" in kinds and species != "Human" else []) + [k for k in kinds if k != "Human" or species == "Human"]
    return [{"name": rng.choice(pool[kind]), "species": kind} for kind in kinds[:count]]
