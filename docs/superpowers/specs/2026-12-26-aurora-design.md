# Aurora : la refonte visuelle de Vi Studio

Statut : design écrit le 26 décembre 2026, revu le même jour après le rapport de relecture de ChatGPT, vérifié dans le code. Validé par Flo le 26 décembre 2026. Rien n'est codé.

Point de départ : la roadmap « Aurora » v1.3 et ses 28 maquettes, faites par Flo avec ChatGPT. Les maquettes donnent la direction. Quand elles contredisent ce document ou une fonction existante, ce document l'emporte.

## Intention

Aujourd'hui, seul le Dashboard a un style abouti. Les autres pages gardent l'ancien habillage bleu-vert. Flo veut que tout Vi Studio ait la même qualité, avec une couleur par espace, sans perdre une seule fonction.

## Buts

- Une base visuelle commune : fond de nuit, panneaux arrondis, lumière discrète, une couleur par espace.
- Plus de bandes pleine largeur en haut et en bas : des éléments flottants.
- Les widgets actuels, redessinés dans cette direction.
- Des images dans Game Master, qui changent avec le jeu, l'ère et la période.
- Un mode Focus pour la conversation vocale.

## Hors périmètre

- Le moteur du Builder (sa roadmap est à part). Sa page reste provisoire et reçoit seulement la base commune.
- La génération d'images par Vi Studio.
- De nouveaux widgets, et tout changement des données de Writer, Planner, LouLou, My Games ou Culture Corn.

## Ce qui serait un échec

- Un bouton, un réglage ou un raccourci actuel devenu introuvable.
- La disposition des widgets de Flo réinitialisée.
- Une donnée inventée affichée comme réelle.
- Un secret de Game Master visible.
- Une interface plus lente pendant qu'un modèle local répond.

## Décisions de Flo

- Pas de « Vi Studio » en haut à gauche, sur aucune page. Le coin reste vide.
- Garder les widgets, adapter leur design.
- Supprimer la barre du bas, garder des boutons flottants.
- Des images dans Game Master qui suivent le jeu et l'ère choisis. Ce sont ses images personnelles, à ajouter depuis Vi Studio.
- Avancer page par page, une conversation par étape.
- Un test avant chaque code.

## Base commune

### Couleurs

Fond `#090A14`, texte `#E9EBF5`, texte secondaire `#9DA4B9`. Panneaux : blanc à 4–7 %. Bordures : blanc à 6–10 %.

| Espace | Accent |
|---|---|
| Dashboard | Indigo `#9385F8` |
| Assistant | Cyan glacier `#65DED4` |
| Writer | Lavande `#BE9AF7` |
| Game Master | Ambre `#EBA66B` |
| Builder | Bleu `#709EFF` |
| Settings | Argent bleuté `#A7B5CA` |
| Planner et Tasks | Sauge `#83CBA7` |
| LouLou | Menthe `#77E6CD` |

- L'accent sert à la sélection, à l'action principale, au focus clavier et à la lueur du fond. Rien d'autre.
- Le V garde cyan et lavande partout. Il garde aussi ses états : gris hors ligne, écoute, réflexion, parole, erreur.
- Les huit couleurs que Flo donne à ses conversations, projets et notes ne changent pas.
- Erreur et réussite gardent les mêmes couleurs dans tous les espaces.
- Texte courant : contraste d'au moins 4,5 pour 1.
- Bouton plein : texte de nuit `#090A14`, jamais le texte clair. Sur les huit accents, le texte clair ne dépasse pas 2,54 pour 1 ; le texte de nuit fait au moins 6,53.

### Formes et mouvement

- Panneaux : coins de 18 à 22 px. Commandes : 12 à 16 px. Tuiles : 24 px, 20 px en Small, comme aujourd'hui.
- Pas de cadre dans un cadre.
- Police : Inter si elle est installée, sinon celle du système. Aucune police téléchargée.
- Boutons d'action discrets, en icônes, avec info-bulle et nom accessible. Un seul bouton plein par écran, au plus, pour l'action principale de la page. Dans une tuile, l'action principale teinte seulement son texte ou son icône. Dans Writer, aucun bouton plein : c'est le choix de Flo.
- Interactions : 150 à 250 ms. Changement de page : 300 ms au plus. Seules les orbites de Vi tournent en continu.
- La lueur du fond est un dégradé fixe. Pas de flou d'arrière-plan sur un élément affiché en permanence.

### Navigation du haut

Les six icônes actuelles, dans une pastille flottante centrée. La bande pleine largeur disparaît. Les boutons propres à une page, comme `New chat`, restent en haut à droite.

### Boutons flottants du bas

La barre du bas disparaît à l'écran, avec son fond et son trait. Son conteneur `#vi-dock` reste dans la page, sans habillage : le panneau Watcher est dedans et s'ouvre depuis lui. Ses éléments deviennent des boutons indépendants :

| Place      | Éléments                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------- |
| Bas gauche | `Quit`, moniteur système (CPU, GPU, RAM, VRAM) et son choix d'affichage                       |
| Bas centre | Musique : titre, précédent, lecture, suivant, volume, bibliothèque                            |
| Bas droite | Horloge et date, libération de la mémoire, Quick Note, Vi avec son point d'état, Logs, Search |

- Chaque bouton a son propre fond arrondi et rien ne les relie. Ils gardent leur clic, leur raccourci, leur info-bulle, leur alerte de mémoire et l'ordre choisi par Flo (`vi-status-order`).
- Cet ordre concerne cinq éléments : horloge, mémoire, Quick Note, Vi, Logs. Search garde sa place, après eux, et ne se déplace pas.
- Le contenu des pages s'arrête au-dessus d'eux : ils ne couvrent jamais un texte ni un champ.
- Fenêtre étroite : la date disparaît, puis la musique se réduit à lecture et bibliothèque, puis le moniteur à une icône. Titre, précédent, suivant et volume restent alors accessibles dans la bibliothèque ouverte.

## Dashboard et widgets

- Les dix widgets, leurs trois tailles, leurs contenus, leurs actions et la disposition enregistrée (`vi.dashboard.layout.v2`) ne changent pas.
- Au repos : panneau sombre et neutre, bordure fine, icône dans la couleur du widget. La bordure et le fond se teintent au survol et au focus.
- L'action principale d'une tuile prend la couleur du widget dans son texte ou son icône, comme `Start walk` en menthe, sans fond plein. Les autres boutons restent neutres.
- Weather garde une teinte légère qui suit le ciel et reste lisible quand son libellé est long. Game Master passe du prune à une teinte ambrée légère.
- Le message d'accueil garde sa taille, ses phrases aléatoires et son reflet.
- La barre de message gagne le choix du modèle, le même que dans l'Assistant et limité aux modèles affichés. `+` regroupe les fichiers et les emoji. La recherche web, son moteur, le micro, Voice chat et l'envoi restent visibles.

## Coffre

- Même écran, au nouveau style : V, message aléatoire modifiable, mot de passe, `Unlock`, services locaux. Un œil affiche ou masque le mot de passe. Entrée valide.
- Après la réussite seulement, le V rejoint sa place sur le Dashboard en 1,2 s, puis les boutons et les widgets apparaissent. Un clic ou une touche saute l'animation.
- Mot de passe refusé : l'écran reste, avec un message clair. Animations réduites : passage direct.

## Assistant

- Colonne de lecture de 900 px au plus, historique à droite, toujours repliable.
- Conversation vide : V au centre. Dès le premier message, il va en haut à gauche de la colonne de conversation, jamais dans le coin de la fenêtre, qui reste vide.
- La barre de message est celle du Dashboard.
- Toutes les actions actuelles restent : modifier, copier, lire, régénérer, couleurs, renommage, projets, export, passage vers le widget Vi.

### Focus vocal

- `Focus mode` apparaît pendant Voice chat, dans l'Assistant. Il masque tout sauf le V et l'onde. La conversation continue sans coupure.
- Focus s'affiche par-dessus la page, sans la redessiner : `render()` termine une conversation vocale. Entrer et sortir ne relance ni l'enregistrement, ni la lecture, ni le fil.
- Voice chat s'ouvre aux mêmes conditions qu'aujourd'hui : un modèle choisi, aucun brouillon, recherche web éteinte.
- Écoute : barres cyan pilotées par le micro. Réponse : courbes violettes pilotées par la voix de Vi. Les deux niveaux sont déjà mesurés (`--vi-audio-level`). Réflexion : onde presque plate.
- `Échap` revient à Voice chat sans l'arrêter. Hors Focus, `Échap` termine la conversation, comme aujourd'hui.
- `Espace` coupe le micro : la prise en cours est jetée, jamais transcrite ni envoyée ; un second appui reprend l'écoute. Si un bouton a le focus clavier, `Espace` active ce bouton.
- Un clic sur le V pendant une réponse arrête la voix et relance l'écoute, une seule fois.
- Fenêtre masquée ou onglet changé : la conversation se termine et le micro est libéré, comme aujourd'hui.
- Le mot d'éveil n'est pas écouté pendant la conversation, micro coupé compris. Son écoute reprend à la fin, si elle était allumée, comme aujourd'hui.
- Les commandes apparaissent au mouvement de la souris ou au clavier, puis s'effacent après 3 s. Une erreur reste affichée.
- Vi ne s'interrompt pas quand Flo parle pendant sa réponse : le micro est fermé à ce moment-là, comme aujourd'hui.
- Animations réduites : une simple barre de niveau remplace l'onde.

## Game Master

### Images

Ce sont les images personnelles de Flo. Vi Studio n'en fournit aucune et n'en génère aucune.

Chaque jeu, ère et période a un emplacement d'image :

| Jeu | Emplacements |
|---|---|
| Star Wars | Le jeu, 4 ères, 12 périodes |
| Dungeons & Dragons | Le jeu, 3 éditions |
| Middle-Earth | Le jeu, 3 périodes |
| Cyberpunk | Le jeu, 2 cadres |

Soit 28 emplacements. Les cadres créés par Flo gardent leur image actuelle (`Cover image`).

- **L'image suit le choix.** Changer `Setting` dans Game settings, choisir une ère ou changer `Story period` change aussitôt l'image affichée.
- **Il y a toujours quelque chose à voir.** Sans image de période, on montre celle de l'ère, puis celle du jeu, puis un dégradé aux couleurs du jeu avec son icône.
- **Où on les voit** : la carte de reprise, les cartes des jeux, le choix de l'ère, la préparation de l'histoire, et un bandeau en session, que Flo peut replier.
- **Ajouter ou changer.** Une page `Pictures`, ouverte depuis Game settings, montre les 28 emplacements avec `Change picture` et `Remove picture`. `Import pictures` accepte plusieurs fichiers d'un coup et les range d'après leur nom, par exemple `starwars-old-republic.jpg`. Un nom inconnu est signalé, jamais deviné. Si un emplacement a déjà une image, Vi Studio demande avant de la remplacer. La page affiche le nom de fichier attendu pour chaque emplacement.
- JPEG, PNG ou WebP, 8 Mo au plus. Vi Studio les garde dans `<data_dir>/gm-pictures/`, pas dans le navigateur, dont la place est limitée, ni dans le dépôt GitHub. Elles ne sont pas dans la sauvegarde quotidienne, comme les affiches de Culture Corn : Flo garde ses originaux. Les cartes chargent des miniatures ; la grande image ne sert qu'à la reprise et au bandeau.
- Une image déjà choisie par Flo pour un jeu d'origine reste utilisée tant qu'il n'en met pas une autre.
- Les 28 noms de fichiers sont donnés avec le plan de l'étape. Flo choisit ses images librement, et peut en mettre une seule, plusieurs ou aucune.
- Une image ne dépend que du jeu, de l'ère et de la période. Aucune carte secrète ni objectif caché n'influence une image, une info-bulle ou un résumé.

### Pages

- Accueil : reprise de la dernière partie en grand, puis les jeux en cartes illustrées, les campagnes enregistrées et les archives. Import, export, réglages, ajout, ordre et masquage des jeux restent.
- Création : une barre d'étapes à la même place partout. Joueur : `Era → Role → Story → Character`. Meneur : `Era → Role → Story`. La première étape porte le nom du jeu : ère, période, édition ou cadre. Revenir en arrière garde les choix.
- Session : personnage à gauche, récit et actions au centre, lieu, état, cartes et journal à droite. Tous les panneaux et boutons actuels restent.
- `Current location` montre le lieu réel et les cartes de Flo. Pas de mini-carte en orbite : Vi Studio ne connaît pas de position.

## Writer

- Accueil : reprendre le dernier document avec un extrait, projets récents, dernières modifications. La liste `Library`, qui répète la barre latérale, disparaît ; ses compteurs passent dans cette barre.
- Projets en liste compacte, dossiers à part. Couleurs, filtres, recherche, export et `Check project` restent.
- Éditeur : texte centré, détails de la scène à droite, repliables. Le mode Focus existe déjà et garde sa touche.
- Pas d'images de projet : elles n'existent pas dans les données et Flo ne les a pas demandées.

## Settings

- Les cinq catégories actuelles à gauche, avec une recherche. À droite, toutes les cartes repliables actuelles, sur deux colonnes, avec leur valeur visible quand elle tient en quelques mots.
- Appearance, vide aujourd'hui, reçoit trois réglages : `Reduce animations`, `Solid panels` (sans transparence) et `Show Game Master pictures`.

## Fenêtres

Vi Watcher, Quick Note, Vi, Logs, Planner, LouLou, météo, briefing, notes, My Games et Culture Corn reçoivent la base commune. Déplacement, redimensionnement, groupes de notes et positions enregistrées ne changent pas. Pour My Games et Culture Corn, seuls les fichiers de style changent.

## Approches

- **Page par page (retenu par Flo).** Une base commune, puis une page à la fois. Vi Studio marche après chaque étape.
- **Couleurs seulement.** Rapide, mais l'Assistant et Game Master changent peu.
- **Tout d'un coup, fidèle aux maquettes.** Coûteux, et trop risqué pour les fonctions existantes.

## Tests

- **Inventaire.** La toute première tâche, avant tout changement de style, enregistre les commandes de chaque page et fenêtre : rôle, nom accessible, raccourci. À chaque étape, chacune doit encore être trouvée et utilisable, à l'écran ou dans un menu. Une commande renommée ou déplacée exprès est notée dans l'inventaire, avec sa nouvelle place.
- Contraste, focus clavier, aucun élément caché par un bouton flottant, animations réduites.
- Largeurs 2560, 1920, 1366 et 700 px, et zoom à 125 %.
- Les tests actuels continuent de passer. Un test qui vérifie une ancienne couleur est modifié ; un test qui vérifie une fonction ne l'est pas.
- Usage du processeur graphique et de sa mémoire, au repos puis pendant une réponse locale : mesuré au début de l'étape 1 et à la fin, sur le PC de Flo, avec le même profil, le même modèle et le même message. Le seuil accepté est fixé après la première mesure.
- `DESIGN-SYSTEM.md` est en retard (cinq boutons de navigation, lecteur de musique « futur »). L'inventaire part de l'application réelle ; le guide est mis à jour à la dernière étape.
- État de départ : sur `master` (`f893adf`), 590 tests d'interface réussis, 1 ignoré, 1 échoué. L'échec vient d'un défaut rare de Culture Corn : après `Save`, `redraw()` dans `web/culture-card.js` ne remet que le curseur et perd le texte sélectionné. À corriger avant tout changement de style, avec les défauts confirmés par les audits du 26 décembre : voir `docs/superpowers/plans/2026-12-27-audit-fixes/`. Aurora commence après leur fusion.

## Étapes

Une conversation par étape, dans cet ordre, sur une seule branche.

| # | Étape | Modèle conseillé |
|---|---|---|
| 1 | Inventaire, captures et mesures de départ, base commune | Opus |
| 2 | Navigation et boutons flottants | Opus |
| 3 | Widgets et barre de message | Sonnet |
| 4 | Coffre et transition | Sonnet |
| 5 | Fenêtres | Sonnet |
| 6 | Assistant | Sonnet |
| 7 | Focus vocal | Opus |
| 8 | Game Master : images | Sonnet |
| 9 | Game Master : accueil et création | Sonnet |
| 10 | Game Master : session | Opus |
| 11 | Writer | Sonnet |
| 12 | Settings et page Builder | Sonnet |
| 13 | Nettoyage des anciens styles, guide, vérification finale et essai avec Flo | Opus |

Les étapes 1 puis 2 viennent en premier. L'étape 7 dépend de la 6, la 9 et la 10 de la 8, et la 13 de toutes. Les autres peuvent changer d'ordre, mais pas avancer en même temps : elles touchent les mêmes fichiers.

L'étape 1 définit aussi l'effet de `Reduce animations`, `Solid panels` et `Show Game Master pictures`. Leurs réglages arrivent à l'étape 12.

## Choix faits par Claude, à vérifier

- « Boutons widgets flottants » compris ainsi : tous les éléments de la barre du bas restent, séparés, sans barre derrière.
- Weather et Game Master perdent leur fond très coloré au profit d'une teinte légère.
- Le bandeau de session montre l'image de la période, pas de la scène.
- Les images Game Master sont gardées hors de la sauvegarde quotidienne.
- Focus vocal dans l'Assistant seulement, pas dans le widget Vi.
- Changer d'onglet pendant Focus termine la conversation, comme aujourd'hui.
- Treize étapes au lieu de onze : la première et les pages de Game Master sont coupées en deux, car trop grosses pour une conversation.

## Laissé au développeur

Noms internes, découpage des fichiers de style, forme exacte de la lueur et de l'onde, dessin des icônes manquantes, valeurs fines des couleurs dans le respect du contraste.
