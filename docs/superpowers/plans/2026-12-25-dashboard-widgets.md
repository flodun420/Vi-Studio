# Widgets du Dashboard : étapes de réalisation

Design : `docs/superpowers/specs/2026-12-25-dashboard-widgets-design.md`. En cas de doute, le design l'emporte sur ce plan.

Une conversation par étape, dans l'ordre, une seule à la fois : les étapes modifient les mêmes fichiers. Après chaque étape, Vi Studio fonctionne et tous les tests passent.

## Règles communes

À lire au début de chaque étape.

1. **Lire** : `AGENTS.md`, le design, cette section, puis seulement l'étape demandée. Ne pas relire tout `web/app.js` : chercher les noms donnés ici.
2. **Le design est validé.** Pas de nouveau brainstorming, pas de nouveau plan, pas de sous-agent. S'il manque une décision qui change ce que Flo verra, poser une seule question.
3. **Vérifier le départ** : `git branch --show-current` donne `feat/dashboard-widgets`, `git status --short` est vide, et les étapes précédentes sont cochées dans « Suivi ». Sinon, s'arrêter et le dire. L'étape 1 a son propre départ.
4. **Sauvegarde** : copier chaque fichier existant dans `backups/dashboard-etape-N/` avant de le modifier.
5. **Test d'abord** : écrire le test, le voir échouer pour la bonne raison, puis coder. Un déplacement de code sans changement s'appuie sur les tests existants.
6. **Tests d'écran** : port neuf à chaque lancement, et vérifier avant que `.dev-data/test-<port>` n'existe pas. Ne jamais arrêter le programme qui occupe le port 8777. `npm run test:frontend` lance toujours toute la suite ; pour un seul fichier :

   ```bash
   VI_TEST_PORT=9901 PATH="$PWD/.tools/node/bin:$PATH" PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/ms-playwright" node_modules/.bin/playwright test tests-frontend/weather.spec.js
   ```
7. **Tests Python et lint** : `bash scripts/test-backend.sh` et `bash scripts/npm.sh run lint`.
8. **Anciens tests** : adapter ceux qui décrivent l'ancienne interface, sans retirer ce qu'ils protègent.
9. **Vraies données** : ne jamais toucher au serveur 8776 ni à `~/.local/share/vi-studio`. Essais à l'écran sur le serveur de développement (`bash scripts/npm.sh run dev:restart`, port 8778).
10. **Interface en anglais**, réponses à Flo en français. Textes affichés avec `textContent`, jamais de donnée dans `innerHTML`.
11. **Nouveau fichier web** : l'ajouter à `web/index.html` (avant `app.js` s'il ne l'utilise qu'à l'appel), aux fichiers servis dans `backend/app.py`, à `eslint.config.js` et à la commande `lint` de `package.json`.
12. **Voir le résultat** : capture à 1440 × 1000 dans `artifacts/dashboard-etape-N.png`, la regarder, et contrôler les erreurs de console.
13. **Finir** : cocher l'étape dans « Suivi », écrire en deux lignes ce que la suivante doit savoir, puis faire un commit local des seuls fichiers de l'étape. Pas de push ni de pull request.
14. **Rapport honnête** : dire ce qui est vérifié, ce qui ne l'est pas, et citer les tests en échec.

## Fichiers et noms communs

| Fichier | Rôle | Créé à l'étape |
|---|---|---|
| `web/dashboard.js` | Montage, actualisation, menu, déplacement | 1 |
| `web/dashboard.css` | Style du Dashboard et des nouvelles fenêtres | 1 |
| `web/dashboard-layout.js` | Calcul des places, réglages enregistrés | 2 |
| `web/widget-blocks.js` | Dessin des blocs | 5 |
| `web/dashboard-widgets.js` | Fiches des huit widgets | 5 |

**`window.viLayout`** (étape 2), fonctions pures, sans lecture de la page :

- `pack({width, height, tiles})` : `tiles` est une liste ordonnée de `{id, size, side}`. Renvoie `{tiles: [{id, x, y, width, height}], vi: {x, y, width, height}, fits, contentHeight}`.
- `load(definitions)` et `save(rows)` : réglages sous `vi.dashboard.layout.v2`, avec reprise de `v1`. Une ligne : `{id, size, side, hidden, interval}`, dans l'ordre d'affichage.
- `size` vaut `small`, `medium` ou `large` ; `side` vaut `left`, `right` ou `below`.

**`window.viBlocks.render(blocks, context)`** (étape 5) renvoie un élément. Types, liste fermée : `value`, `text`, `ring`, `progress`, `list`, `stats`, `bars`, `month`, `forecast`, `tabs`, `field`, `buttons`. Un bloc est un objet JSON. Un bouton porte un nom d'action, jamais une fonction.

**`window.viDashboard.register(definition)`** (étape 5) vérifie une fiche et l'ajoute. Champs : ceux du tableau « La fiche d'un widget » du design. Pour les widgets d'origine, `content.small`, `content.medium` et `content.large` sont des fonctions `data → blocs`.

---

## Étape 1 : Séparer le code du Dashboard

**But** : sortir le Dashboard de `web/app.js` et `web/shell.css`, sans rien changer à l'écran.

- **Départ** : `git status --short` ne montre que ce plan et son design. S'il montre autre chose, un travail d'une autre conversation n'est pas enregistré : s'arrêter et le dire à Flo, sans rien enregistrer ni annuler. Sinon, créer `feat/dashboard-widgets` depuis la branche actuelle et y enregistrer les deux documents.
- Déplacer vers `web/dashboard.js` : `dashboardModules`, `briefingSources` et ses fonctions, `mountDashboardWidgets`, `showGreeting`, `sizeGreeting`, `dashboard`, `refreshDashboardWidgets`, `bindDashboard`, `bindWidgetLibrary`. Laisser `louOpen` et les fonctions `lou…`, ainsi que `composerParts`, utilisé par l'Assistant.
- Déplacer vers `web/dashboard.css` les règles `.daily-*`, `.dw-*`, `.dashboard-*` et `#dashboard-options`, dans le même ordre, chargées juste après `shell.css`. Vérifier qu'aucune règle de `shell.css` placée plus bas ne les remplaçait.
- Les scripts partagent les noms globaux de la page. Vérifier l'ordre de chargement et les `const` lues trop tôt.

**Fini quand** : la capture est identique à celle d'avant, et la suite complète passe.

## Étape 2 : Calcul des places

**But** : `web/dashboard-layout.js`, testé seul. Rien ne change encore à l'écran.

- Cases de 220 × 60, écart 12. Small 1 × 1, Medium 1 × 3, Large 2 × 6.
- Un côté prend le plus petit nombre de colonnes où toutes ses tuiles tiennent en hauteur (deux au moins avec une Large). Les tuiles prennent dans l'ordre la première place libre, de haut en bas puis de gauche à droite. La gauche est collée au bord gauche, la droite au bord droit.
- Les tuiles `below` se rangent en bas, dans les colonnes libres du centre.
- Vi : plus grand rectangle 480 × 260 dans la zone libre, 810 px de large au plus, centré, en gardant la hauteur du message d'accueil.
- `fits` est faux si la zone de Vi passe sous 220 × 204. Les tuiles sont alors quand même placées, en continuant vers le bas, sans jamais se chevaucher.
- Reprise de `v1` comme décrit dans « Réglages existants » du design. `v1` n'est jamais modifiée. Des réglages illisibles donnent la disposition par défaut.

**Tests** (`tests-frontend/dashboard-layout.spec.js`, avec `page.evaluate`) : disposition par défaut à 1380 × 780 avec Vi à 810 ; aucun chevauchement sur des mélanges de tailles ; côté vide ; aucun widget ; trop de widgets ; reprise de `v1` avec masqué, replié, `roomy` ; `v1` inchangée.

**Fini quand** : ces tests passent et le Dashboard est inchangé.

## Étape 3 : Nouvelles tuiles et Vi adaptative

**But** : afficher les tuiles aux trois tailles avec le style Violet night, et Vi qui s'adapte. Le contenu reste la phrase et les boutons actuels.

- Remplacer les deux colonnes et les `<details>` par des tuiles placées par `viLayout.pack`. Recalculer avec un `ResizeObserver`, sans boucle.
- Garder `data-widget`, `data-state`, `Retry`, et l'enregistrement `viCore.register('dashboard.'+id)`. Une tuile n'a plus d'état replié : seul un widget masqué est fermé.
- Le titre est un bouton nommé `Open <title>`. Un clic sur une zone vide fait la même chose. Un clic sur un bouton ou un champ de la tuile n'ouvre pas la vue agrandie.
- Vi : taille animée par une transition de 350 ms, aucune avec `prefers-reduced-motion`. Garder `data-orb`, `data-state` et le comportement actuel du message d'accueil.
- Retirer les décalages négatifs de `.daily-center` et de la barre de message, qui ne servent plus. L'enregistrement vocal prend toujours la place de la barre.
- Couleurs en variables CSS dans `web/dashboard.css`, limitées au Dashboard. Mesurer le contraste des textes.
- Provisoirement, la taille se choisit dans le panneau `Customize` actuel (`Small`, `Medium`, `Large`), comme dans Settings → Widget library.

**Tests à adapter** : `widgets22`, `dashboard21`, `loulou`, `planner`, `planner28`, `planner-delete`, `greeting-calendar`, `weather`, `briefing`, `dashboard-compose`. **Nouveau** (`dashboard-tiles.spec.js`) : dimensions des trois tailles, Vi plus petite quand un côté passe à deux colonnes puis de retour à sa taille, largeur 700 px sans débordement.

**Fini quand** : captures à 1440 × 1000, 1920 × 1080 et 700 × 900 regardées, suite complète verte.

## Étape 4 : Menu, déplacement et clavier

**But** : tout régler depuis la tuile.

- Menu `…` au survol et au focus : trois tailles avec la taille active cochée, `Move` (`Left side`, `Right side`, `Under Vi`, `Earlier`, `Later`), `Refresh now`, `Refresh` (`On open`, `Every minute`, `Every 5 minutes`), `Hide`. Utiliser l'attribut `popover`, comme `openColorDrawer` dans `web/colors.js`.
- Glisser-déposer vers gauche, droite ou sous Vi, avec un repère à la place d'arrivée. `Échap` annule.
- Avant d'agrandir, d'ajouter ou de déplacer : calculer avec `pack`. Si `fits` est faux, ne rien changer et afficher `Not enough room. Make another widget smaller or hide it.` Une disposition déjà trop serrée doit toujours pouvoir être réduite.
- Après `Hide`, un message avec `Undo`. Après un déplacement au clavier, le focus reste sur la tuile.
- Settings → Widget library lit et écrit les mêmes réglages `v2`.

**Tests** (`dashboard-menu.spec.js`) : chaque entrée du menu au clavier, réglages gardés après rechargement, refus sans changement, `Undo`, glisser d'un côté à l'autre.

**Fini quand** : le Dashboard se règle entièrement sans souris.

## Étape 5 : Blocs, Planner et Tasks

**But** : créer les blocs et la fiche de widget, puis les utiliser pour Planner et Tasks.

- `web/widget-blocks.js` : tous les types de blocs, chacun accessible. Un type inconnu ou un champ invalide est refusé.
- `web/dashboard-widgets.js` : les huit fiches. Seules Planner et Tasks reçoivent leur contenu complet ; les autres gardent leur phrase dans un bloc `text`.
- `register` refuse une fiche invalide, un `id` déjà pris ou une action inconnue, sans casser les autres widgets.
- **Planner** : `GET /api/planner?mode=calendar&day=&start=&end=` (42 jours au plus, renvoie `events` et `tasks`). Large : mois navigable, lundi en premier, événements du jour choisi.
- **Tasks** : `GET /api/planner?mode=tasks&day=&status=open|done|all&page=0`. Cocher : `POST /api/planner` avec `{op:'complete', id, done}`. Les filtres `Today` et `Upcoming` trient par date d'échéance : si la première page ne suffit pas (`more`), le dire et proposer d'ouvrir la vue agrandie.
- `+ Event` et `+ Task` ouvrent la fenêtre Planner actuelle, avec `window.viPlanner.open`.
- Une modification dans l'une actualise l'autre.

**Tests** : `widget-blocks.spec.js` (chaque bloc, texte contenant du HTML affiché tel quel, type inconnu) et `dashboard-planner.spec.js` (trois tailles, vide, erreur, cocher, changer de mois).

**Fini quand** : Planner et Tasks sont conformes au design aux trois tailles.

## Étape 6 : Weather et Daily Briefing

**But** : contenu complet et nouvelles vues agrandies.

- `fetch_weather` dans `backend/vi_context.py` : ajouter `weather_code` par jour, `hourly` (`temperature_2m`, `weather_code`, `precipitation_probability`) et 7 jours. La réponse reste sous la limite de lecture actuelle de 64 Ko.
- `read_weather` continue à ne donner que 3 jours à Vi : l'ajouter en test Python. Les noms du ciel suivent `CONDITIONS`.
- La page accepte une réponse sans `hourly` ni `weather_code`, avec `—`.
- Fenêtre commune `.widget-dialog`, sur le modèle de `.pl-dialog` : élément `dialog`, `Échap`, `Close`, retour du focus.
- Weather agrandi : maintenant, 24 heures, 7 jours, formulaire du lieu avec trois champs étiquetés, à la place des trois `prompt`. Garder `vi.weather.location` et `viContext.share`. Rappeler que les coordonnées sont envoyées à Open-Meteo.
- Couleur de la tuile selon le ciel : clair, nuageux, pluie ou neige.
- Briefing : une ligne par source choisie. Large et vue agrandie ont `Read briefing` et `Open Assistant` ; la vue agrandie a le choix des sources. Garder la lecture vocale, `Stop briefing` et `vi.briefing.sources.v1`. Rien ne part vers un modèle.

**Tests** : `weather.spec.js` et `briefing.spec.js` complétés, plus un test Python de la demande météo sans réseau.

**Fini quand** : les deux widgets sont conformes aux trois tailles et en vue agrandie.

## Étape 7 : Writer, Game Master, LouLou et Quick Note

**But** : contenu complet des quatre derniers.

- **Writer** : `POST /api/writer` avec `{op:'catalog'}`. Documents triés du plus récent au plus ancien, champs `title`, `words`, `goal`, `updated`, `deleted`, `attachment`. Avancée seulement si `goal` est supérieur à 0. Reprendre : `window.viOpenResult({kind:'Document', id})`.
- **Game Master** : campagnes du stockage `vi-studio-gm-v1`, sans celles qui ont `archivedAt`, dernière jouée d'abord. N'afficher que `name`, `sheet.name`, `sheet.hp`, `sheet.hpMax`, `worldState.location`, le nombre de tours, et le début de `narration` de la dernière scène, nettoyé comme le fait `readableScene` dans `web/game-master.js`. Liste fermée dans un test qui place un texte secret dans les autres champs et vérifie son absence. Vérifier où le nombre de tours et la scène se trouvent pour une partie hébergée (`hostTurns`). Reprendre : `window.viOpenResult({kind:'Campaign', id})`.
- **LouLou** : `louRead()` renvoie sept jours (`entries`), `totals`, `walks`, `weights`, `reminders`, `active`. Barres des minutes de promenade par jour. `Start walk` et `End walk` comme aujourd'hui. `Add meal` et `Add mood` ouvrent la fenêtre LouLou. Aucun anneau.
- **Quick Note** : `Save note` avec l'opération `capture` de Writer (`body`, `title`, `node`, `path`), vers la destination par défaut de la fenêtre Quick Note : relire `saveDraft` dans `web/notes-widget.js`. Pour savoir ce qui est une note rapide, suivre la règle de `backend/global_search.py`. Ouvrir une note : `window.openPocketDoc(id)`. Vue agrandie avec 20 notes.
- Le brouillon de Quick Note survit à une actualisation, à un changement de taille et à une erreur. Il est effacé seulement après un enregistrement réussi.

**Tests** : `dashboard-writer.spec.js`, `dashboard-game.spec.js`, `dashboard-note.spec.js`, et `loulou.spec.js` complété.

**Fini quand** : les huit widgets sont conformes au tableau du design.

## Étape 8 : Galerie et place du Builder

**But** : ajouter et retirer des widgets avec un aperçu, et prouver qu'un widget du Builder peut s'y ranger.

- `Customize` devient une icône avec info-bulle. Elle ouvre la galerie et affiche la tuile `+ Add` tant que la galerie est ouverte.
- Galerie : pour chaque widget, titre, description, aperçu aux trois tailles, `Add` ou `Remove`. Les aperçus utilisent les vraies données déjà chargées, sans nouvelle demande ; sinon un exemple marqué `Example`.
- `Restore defaults` demande une confirmation.
- Un widget ajouté va du côté qui a de la place. Sinon, même message de refus qu'à l'étape 4.
- `register` accepte une fiche entièrement en JSON : `content` contient directement les blocs. Le prouver avec un widget factice, dans un test seulement. Aucun faux widget dans l'application, et la page Builder reste comme elle est.

**Tests** (`dashboard-gallery.spec.js`) : ajouter, retirer, refus, défaut, widget JSON factice, fiche contenant du HTML ou une action interdite.

**Fini quand** : tout le Dashboard se compose depuis la galerie.

## Étape 9 : Vérification finale

**But** : contrôler l'ensemble et corriger, sans nouvelle fonction.

- Comparer chaque point du design au résultat, et lister les écarts.
- Suite complète d'écran sur un seul port neuf, tests Python, lint.
- Parcours au clavier, contraste, animations réduites, largeurs 700, 1024, 1440 et 1920.
- Widgets sans donnée et services éteints : aucune erreur de console, aucune fausse valeur.
- Retirer le code et le CSS de l'ancien Dashboard devenus inutiles.
- Mettre à jour `README.md` (en anglais), `AGENTS.md` (nouveaux fichiers), `DESIGN-SYSTEM.md` et le statut du design.
- Préparer pour Flo une courte liste d'essais dans la vraie application.

**Fini quand** : tout est vert et Flo a sa liste. Demander avant tout push ou pull request.

---

## Suivi

- [x] Étape 1 : Séparer le code du Dashboard
- [x] Étape 2 : Calcul des places
- [x] Étape 3 : Nouvelles tuiles et Vi adaptative
- [x] Étape 4 : Menu, déplacement et clavier
- [x] Étape 5 : Blocs, Planner et Tasks
- [x] Étape 6 : Weather et Daily Briefing
- [x] Étape 7 : Writer, Game Master, LouLou et Quick Note
- [x] Étape 8 : Galerie et place du Builder
- [x] Étape 9 : Vérification finale

### Notes pour l'étape suivante

Après l'étape 1 : le Dashboard est dans `web/dashboard.js` (chargé avant `app.js`, noms partagés déclarés dans `eslint.config.js`) et `web/dashboard.css` (après `shell.css`) ; `composerParts` et `louOpen` restent dans `app.js`.
Des tests d'écran sont parfois instables, sans lien avec ce découpage (`shell.spec.js:86`, `startup-settings.spec.js`) : rejouer le fichier seul avec `--repeat-each=5` avant de chercher une cause.

Après l'étape 2 : `viLayout.load(definitions, area)` lit `defaultSize`, `defaultSide` et `interval`, et l'ordre par défaut est celui des fiches : ajouter ces champs à `dashboardModules` dans l'ordre du design, passer `area={width,height}` (sinon `Roomy` reste Medium), puis appeler `save` (`load` n'écrit rien).
`viLayout.pack` ne reçoit que les widgets visibles, avec `greeting` = hauteur mesurée du message (52 par défaut) ; sous 700 px de Dashboard il empile avec `fits` vrai. `music-ducking.spec.js:61` a échoué une fois dans la suite complète, puis 0 fois sur 5 seul.

Après l'étape 3 : les tuiles sont des `article.daily-widget` placées par `place()` dans `mountDashboardWidgets`, qui relance le calcul quand la fenêtre, la barre de message ou le message d'accueil changent ; `open(r)` sert au titre, à la zone vide et au bouton (Weather ouvre encore la saisie du lieu, Briefing l'Assistant, jusqu'à l'étape 6). Une tuile Small ne montre que `Retry` et `Stop briefing`.
Pour l'étape 4 : `move()` et le choix de taille ne refusent rien quand `fits` est faux, le glisser et `Move` ne vont qu'à gauche ou à droite, et Settings → Widget library lit et écrit déjà `v2` (avec `Under Vi`).

Après l'étape 4 : toute modification d'une tuile passe par `change(r, patch, before)` dans `mountDashboardWidgets`, et le refus par `refused` / `fitsDashboard` (`dashboardRoom` sert aussi à Settings → Widget library) : la galerie de l'étape 8 doit les réutiliser. Le menu `…` (`tileMenu`) vit dans `document.body` et est retiré au démontage ; son « Refresh » ne coche rien pour Weather, dont la fréquence par défaut (1800 s) n'est pas proposée.
`greeting-calendar.spec.js` mesurait le message pendant l'animation de Vi (échec 9 fois sur 10 dès l'étape 3) : il attend maintenant la fin.

Après l'étape 5 : les fiches sont dans `web/dashboard-widgets.js` (`content.<taille>(data)` → blocs, vue agrandie dans `full`), le dessin dans `web/widget-blocks.js` ; dans `dashboard.js`, `loaders[source](signal, r)` lit les données (`r.size`, `r.view`, gardé dans `tileViews`), `act` reçoit les actions des blocs et `show` ne redessine que ce qui change.
Les six autres widgets ont encore `label` et leurs boutons dans `.dw-actions` (à passer dans leurs blocs aux étapes 6 et 7) ; `register` n'accepte que des fonctions (les blocs en JSON sont pour l'étape 8). Planner et Tasks ne montrent plus les rappels ; `viPlanner.open` a un cinquième paramètre qui ouvre un nouvel événement ou une nouvelle tâche.

Après l'étape 6 : `loaders[source]` renvoie des données et `draw(r)` dessine la tuile et sa fenêtre ; une fiche avec une fenêtre a `full:'open-…'` et `content.full` (plus `content.tone` pour la couleur, `content.sentence` pour le Briefing). `openWindow(r)` ouvre `.widget-dialog` : Quick Note (étape 7) doit y brancher ses blocs, et son brouillon devra survivre au redessin du champ. Writer, Game Master, LouLou et Quick Note ont encore `label` et `.dw-actions`.
La lecture passe par `window.viReadBriefing`, sans chercher de bouton. Le Dashboard est monté deux fois à l'ouverture : un test ne doit pas compter les demandes à l'unité, et une route simulée se ferme avec `unrouteAll` en fin de test.

Après l'étape 7 : les huit fiches ont leurs blocs, le champ `label` n'existe plus et `.dw-actions` ne porte que `Retry`. Deux ajouts aux blocs : une ligne de liste peut avoir `open` (action) et un texte `clamp` (nombre de lignes). Les champs sont remplis par `keepDrafts` à partir de `tileDrafts`, jamais par le bloc. La vue agrandie de Quick Note garde un bouton `Quick Note window` (`/note`). `readableScene` est passé dans `app.js` (le banc `tests/gm_live.cjs` l'y lit), et `viOpenResult` attend maintenant que la page Game Master soit dessinée.
Les notes rapides comptent aussi parmi les documents récents de Writer, comme sur sa page : à confirmer avec Flo à l'étape 9. Sur la base de test, `/api/models` répond 428 (coffre verrouillé) : ce n'est pas une erreur du Dashboard.

Après l'étape 8 : `Customize` est une icône qui ouvre la galerie (`fillGallery` dans `web/dashboard.js`), placée entre les deux colonnes, par-dessus Vi ; l'ancien panneau n'existe plus, ses réglages sont dans le menu `…` et dans Settings → Widget library (les tests passent par `tests-frontend/dashboard-settings.js`).
`register` accepte des blocs en JSON (`content.<taille>`, `full` facultatif), sans lire de données ; les fiches d'origine ont en plus `content.ready` et `content.example` pour les aperçus (une taille dont les données ne sont pas chargées est marquée `Example`).

Après l'étape 9 : `dashboard-tight.spec.js` garde les cas extrêmes (gel, titres longs, lecture en échec en Small). Une ligne Small avec un chiffre utilise `line(label, titre, chiffre)`, qui raccourcit le titre et jamais le chiffre ; `intervalsOf(m)` propose toujours la fréquence d'origine d'un widget.
Restent à Flo : les essais dans la vraie application, et le choix de garder ou non les notes rapides parmi les documents récents de Writer. La fenêtre LouLou, laissée comme avant, a un bouton `Start walk` au contraste de 4,16.
