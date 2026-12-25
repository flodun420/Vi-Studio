# Widgets du Dashboard

Statut : design écrit et réalisé le 25 décembre 2026, essais dans la vraie application à faire par Flo. Étapes de réalisation : `docs/superpowers/plans/2026-12-25-dashboard-widgets.md`.

## Intention

Le Dashboard affiche aujourd'hui huit petites cartes d'une phrase, avec des liens. Flo veut des widgets comme sur un téléphone ou une tablette : trois tailles, lisibles d'un coup d'œil, utilisables sur place, avec une grande vue pour chacun. Plus tard, le Builder de Vi Studio pourra créer des widgets qui se rangent au même endroit.

## Buts

- Trois tailles par widget, avec un contenu propre à chaque taille.
- Une vue agrandie pour chaque widget.
- Vi au centre, dont la taille suit la place laissée par les widgets.
- Une même fiche pour tous les widgets, que le Builder pourra remplir sans écrire de code.

## Hors périmètre

- Le Builder lui-même. On prépare seulement sa place.
- De nouveaux widgets (minuteur, habitudes, musique).
- La dictée vocale dans Quick Note et la recherche de ville par nom.
- Le style des autres pages : elles gardent leur apparence.

## Ce qui serait un échec

- Un Dashboard chargé, où Vi est écrasée.
- Un widget qui affiche des données inventées ou périmées comme si elles étaient réelles.
- La perte des réglages actuels (widgets masqués, ordre, lieu météo, sources du briefing).
- Un secret de Game Master visible dans une tuile.

## Tailles

L'unité est une case de 220 × 60 px, avec 12 px d'écart.

| Taille | Cases (largeur × hauteur) | Pixels | Contenu |
|---|---|---|---|
| Small | 1 × 1 | 220 × 60 | Icône, titre, une info clé |
| Medium | 1 × 3 | 220 × 204 | Infos principales, une action |
| Large | 2 × 6 | 452 × 420 | Tout, utilisable sur place |

Trois Small font la hauteur d'une Medium, et quatre Medium font une Large.

« Small » est la taille que Flo a nommée « Déplié » dans sa demande : une barre avec le titre et l'info principale.

## Contenu des huit widgets

| Widget | Small | Medium | Large | Vue agrandie |
|---|---|---|---|---|
| Weather | Température et ciel | Température, ciel, maximum, minimum, pluie | Maintenant, 6 prochaines heures, 5 jours | Nouvelle fenêtre : 24 heures, 7 jours, lieu |
| Daily Briefing | Prochain événement | 3 lignes, `Read briefing` | Toutes les sources choisies, `Read briefing`, `Open Assistant` | Nouvelle fenêtre : les sources et leur choix |
| Writer | Dernier document et nombre de mots | Dernier document, avancée si un objectif existe, reprendre | 4 documents récents, nouveau document | Page Writer |
| Game Master | Campagne et tour | Campagne, lieu, extrait de la dernière scène, reprendre | Scène, personnage, lieu, autres campagnes | Page Game Master |
| LouLou Tracker | Promenades et minutes du jour | Minutes du jour, prochain rappel, `Start walk` | Jour, semaine en barres, rappel, ajouts rapides | Fenêtre LouLou actuelle |
| Planner | Prochain événement | 3 prochains événements | Mois et événements du jour choisi, ajouter | Fenêtre Planner actuelle |
| Tasks | Ouvertes et dues | 3 tâches à cocher | Filtres, 5 tâches à cocher, ajouter | Fenêtre Planner, onglet Tasks |
| Quick Note | `Capture an idea` | Champ et `Save note` | Champ et 3 dernières notes | Nouvelle fenêtre : champ et 20 dernières notes |

- Chaque widget a trois autres états : chargement, vide avec une invitation à agir, erreur avec `Retry`. Une donnée absente s'affiche `—`.
- Un anneau ou une barre n'apparaît que si un vrai objectif existe : l'objectif de mots d'un document, par exemple. LouLou n'a pas d'objectif de promenade : la tuile affiche les minutes, sans anneau.
- Game Master n'affiche que les champs publics déjà lus par `read_game` dans `backend/vi_context.py`. Aucun champ caché, graine d'histoire ou carte `gm_only`.
- Le texte commencé dans Quick Note n'est jamais effacé par une actualisation, un changement de taille ou une erreur d'enregistrement.

## Vue agrandie

- Une grande fenêtre comme le calendrier actuel : largeur 1140 px au plus, 94 % de l'écran, 90 % de la hauteur. `Échap`, `Close` ou un retour au Dashboard la ferment, et le focus revient sur la tuile.
- Planner, Tasks et LouLou gardent leur fenêtre actuelle, inchangée.
- Writer et Game Master ouvrent leur page.
- Cliquer sur une zone vide de la tuile, ou sur son titre au clavier, ouvre la vue agrandie. Les boutons de la tuile gardent leur propre action.

## Vi au centre

- Les widgets sont rangés à gauche, à droite ou sous Vi. Vi occupe la place restante et s'y recentre, en largeur comme en hauteur.
- Largeur maximale : 810 px, sa taille actuelle. Proportions inchangées (480 × 260).
- Minimum : une zone de 220 × 204 px. Un ajout, un agrandissement ou un déplacement qui la réduirait davantage est refusé, avec un message : `Not enough room. Make another widget smaller or hide it.`
- Si c'est la fenêtre qui rétrécit, rien n'est refusé ni masqué : les colonnes continuent vers le bas et le Dashboard défile.
- Elle change de taille en 350 ms, ou d'un coup avec les animations réduites.
- Le message d'accueil reste sous elle et suit sa taille, sans annuler le réglage de taille de Settings. Sa place est toujours réservée : Vi ne change donc pas de taille quand il disparaît.
- Sous 760 px de large : Vi en haut, puis les widgets sur deux colonnes.

## Rangement

- Chaque widget retient son côté (`left`, `right`, `below`), son ordre et sa taille. Vi Studio calcule les cases : un côté prend le moins de colonnes possible, et les tuiles se rangent sans trou évitable.
- Glisser une tuile la change de place ; les autres se rangent autour.
- Le menu `…` de la tuile apparaît au survol et au focus : `Small`, `Medium`, `Large`, `Move`, `Refresh now`, `Refresh`, `Hide`. `Move` permet de tout faire au clavier.
- `Customize` devient une icône discrète. Elle ouvre la galerie : un aperçu des trois tailles pour chaque widget, ajouter ou retirer, et `Restore defaults`. La tuile `+ Add` n'apparaît que pendant ce mode.

### Disposition par défaut

- À gauche : Weather, Writer et LouLou en Medium, Daily Briefing en Small.
- À droite : Planner, Tasks et Game Master en Medium, Quick Note en Small.

Une seule colonne de chaque côté : à 1440 × 1000, Vi garde sa taille actuelle.

### Réglages existants

La nouvelle disposition est enregistrée sous `vi.dashboard.layout.v2`. À la première ouverture, elle reprend l'ancienne : côté, ordre, widgets masqués et fréquence. Une carte repliée devient Small, une carte `Roomy` devient Large si la place le permet, sinon Medium. Les autres prennent leur taille par défaut. L'ancienne clé `v1` n'est ni modifiée ni supprimée.

## Style : Violet night

- Formes de téléphone : coins de 24 px (20 px en Small), tuiles translucides, grands chiffres fins, peu de texte, boutons ronds.
- Fond de nuit : bleu très sombre avec une lueur violette à droite, sans image à télécharger.
- Le violet porte les actions et les sélections. Le cyan est réservé à Vi.
- Weather et Game Master ont une tuile entièrement colorée. Le bleu de Weather suit le ciel : clair, nuageux, pluie ou neige.
- Les autres widgets ont une couleur d'icône : Briefing orange, Writer violet, LouLou vert, Planner bleu, Tasks violet, Quick Note rose.
- Boutons discrets, icônes de `web/app.js`, info-bulle et nom accessible en anglais.
- Texte lisible : contraste d'au moins 4,5 pour 1. Aucune animation décorative continue. Pas de flou d'arrière-plan derrière les tuiles.
- Le style s'applique au Dashboard et aux nouvelles fenêtres. En-tête, barre de message et barre du bas restent comme aujourd'hui.

## La fiche d'un widget

Chaque widget, d'origine ou créé plus tard par le Builder, est décrit par la même fiche :

| Champ | Rôle |
|---|---|
| `id`, `title`, `description` | Identité, en anglais |
| `icon`, `color` | Apparence |
| `sizes`, `defaultSize`, `defaultSide` | Tailles proposées et place par défaut |
| `source`, `interval` | Donnée lue et fréquence |
| `content` | Contenu de Small, Medium et Large, sous forme de blocs |
| `full` | Vue agrandie : fenêtre ou page |
| `actions`, `permissions` | Actions autorisées, dans une liste fermée |

Le contenu est une liste de **blocs** : valeur, texte, anneau, avancée, liste, statistiques, barres, mois, prévisions, filtres, champ et boutons. Un bloc est une simple donnée, jamais du HTML ni du code. Une fiche invalide est refusée avec un message, sans casser les autres widgets.

Pour le Builder, il restera à décider où ses fiches sont enregistrées et quelles sources il peut lire.

## Approches

**Disposition.** Flo a choisi Vi au centre, avec une taille qui s'adapte. Un bandeau en haut donnait plus de place mais une Vi trop petite. Une tuile Vi donnait plus de liberté mais aucune place fixe.

**Contenu des tuiles.**
- **Blocs communs (retenu).** Style homogène, et le Builder n'a que des données à fournir. Demande d'écrire les blocs d'abord.
- **Une page écrite à la main par widget.** Plus rapide au début, mais le Builder devrait produire du code, et chaque tuile finirait par avoir son propre style.
- **Mini-pages isolées.** Sûr pour du code inconnu, mais lourd, lent et difficile à accorder au style.

**Rangement.** Places calculées à partir du côté et de l'ordre (retenu) plutôt que des coordonnées fixes, qui se cassent dès que la fenêtre change de taille.

## Choix faits par Claude, à vérifier

- Violet night, recommandée dans les maquettes, faute de réponse contraire.
- LouLou sans anneau, contrairement à la maquette : aucun objectif de promenade n'existe.
- `Open Assistant` remplace `Ask Vi` dans le Briefing : rien ne part vers un modèle sans geste de Flo.
- Pas de micro dans Quick Note, contrairement à la maquette.
- La tuile `+ Add` n'apparaît qu'en mode `Customize`.
- Weather garde le lieu saisi par nom, latitude et longitude, mais dans un vrai formulaire.

## Laissé au développeur

Noms internes, découpage des fonctions, valeurs exactes des couleurs dans le respect du contraste, et dessin des icônes manquantes.
