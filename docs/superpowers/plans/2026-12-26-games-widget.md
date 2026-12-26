# My Games : étapes de réalisation

> **Pour l'agent :** utiliser `superpowers:executing-plans`, une étape par conversation, sans sous-agent.

**Goal :** intégrer l'application « Mes Jeux » à Vi Studio : widget en trois tailles et application complète en grande fenêtre, en anglais, au style du Dashboard.

**Architecture :** deux modules Python reprennent la lecture et l'écriture de l'Excel et la recherche de jaquettes. La page existante, traduite et restylée, est servie par Vi Studio et affichée dans un cadre de même origine. Le widget est une fiche de données de plus, avec un bloc `covers`.

**Tech Stack :** Python sans dépendance nouvelle, SQLite, JavaScript sans bibliothèque, `unittest`, Playwright.

**Spec :** `docs/superpowers/specs/2026-12-26-games-widget-design.md`. En cas de doute, le design l'emporte.

**Source à reprendre :** `/run/media/system/R2D2/flow-FILES/Documents/with Claude/mes-jeux/` (`app.py`, `categories.py`, `covers.py`, `index.html`). Lecture seule. Ne jamais ouvrir `igdb-cles.txt`.

## Global Constraints

- Interface et erreurs en anglais, réponses à Flo en français. Textes par `textContent` ; dans la page des jeux, tout texte du fichier passe par `esc` comme aujourd'hui.
- Aucune dépendance nouvelle. Aucun chemin personnel écrit dans le dépôt.
- **Ne jamais écrire dans le vrai `GAMES.xlsx` ni dans le dossier `mes-jeux`** pendant le développement : classeurs fabriqués par les tests, dans un dossier temporaire. Pas de requête réelle vers les sites de jaquettes dans les tests.
- L'application séparée n'est pas modifiée.
- **Test d'abord** : l'écrire, le voir échouer pour la bonne raison, puis coder.
- Sauvegarde dans `backups/games-etape-N/` de chaque fichier existant avant modification.
- Python : `bash scripts/test-backend.sh`. Lint : `bash scripts/npm.sh run lint`. Écran, port neuf à chaque fois (vérifier que `.dev-data/test-<port>` n'existe pas, ne jamais arrêter le programme du port 8777) :

  ```bash
  VI_TEST_PORT=9921 PATH="$PWD/.tools/node/bin:$PATH" PLAYWRIGHT_BROWSERS_PATH="$PWD/.tools/ms-playwright" node_modules/.bin/playwright test tests-frontend/games-widget.spec.js
  ```
- Ne jamais toucher au serveur 8776 ni à `~/.local/share/vi-studio`.
- Un nouveau fichier web va dans les fichiers servis (`backend/app.py`), `eslint.config.js` et la commande `lint` de `package.json`.
- Fin d'étape : tous les tests passent, étape cochée dans « Suivi » avec deux lignes pour la suivante, commit local des seuls fichiers de l'étape. Ni push ni pull request. Dire ce qui n'est pas vérifié.

## Review Focus

1. Jeu renommé, supprimé ou terminé hors de Vi Studio : la tuile ne montre jamais un prochain jeu périmé (test, étape 3).
2. Disque absent ou chemin faux : Vi Studio démarre, la tuile affiche l'erreur avec `Retry`, rien n'est créé à ce chemin (test, étape 1).
3. Excel modifié par le téléphone pendant que la fenêtre est ouverte : l'enregistrement est refusé avec une demande de rechargement, rien n'est écrasé (test, étape 1).
4. Deux lignes avec le même titre et la même année : `next` et `rated` désignent la première, sans erreur (test, étape 3).
5. Coffre verrouillé : la tuile et la page disent de le déverrouiller, rien n'est écrit (test, étape 4).

---

## Étape 1 : Lire et écrire l'Excel

**Départ :** `git status --short` ne montre que le design et ce plan. `git fetch origin && git switch -c feat/games-widget origin/master`, puis les enregistrer dans un premier commit.

**Files :** créer `backend/games.py`, `tests/test_games.py` ; modifier `backend/app.py` (routes).

**Interfaces produites :**

- `games.read(state) -> dict` : `{"configured": False}` sans chemins ; sinon `{"configured": True, "games": [...], "version": str, "categories": [...], "next": None, "rated": [], "file": str}`. Un jeu a les 13 champs de `FIELDS`, plus `row` et `cover`.
- `games.change(state, data) -> dict` (même forme que `read`), `data["op"]` : `paths` (`file`, `folder`), `add` (`version`, `game`), `update` (`version`, `row`, `game`), `delete` (`version`, `row`), `categories` (`categories`).
- `games.status(game) -> "done" | "todo" | "free"`, même règle que `status` dans la page.
- `games.GamesError(message, status=409)`.
- Routes `GET /api/games` et `POST /api/games`, sur le modèle de `/api/planner`.
- Réglages SQLite `games_file` (`.xlsx` existant) et `games_folder` (dossier existant : jaquettes et `categories.json`). Copies avant écriture dans `<data_dir>/games-backups/`, 30 gardées.

- [ ] Écrire `make_workbook(path, rows)` dans `tests/test_games.py` (zip `.xlsx` minimal avec styles et largeurs de colonnes) et les tests :
  - `test_update_changes_only_edited_cells` : après changement de `note`, les autres entrées du zip sont identiques à l'octet près et les autres cellules gardent valeur et style ;
  - `test_refuses_open_spreadsheet` (`.~lock.<nom>#` et `~$<nom>`), `test_refuses_stale_version`, `test_backup_before_write`, `test_add_is_alphabetical`, `test_delete_renumbers` ;
  - `test_missing_file_is_an_error_and_creates_nothing` (Review Focus 2), `test_unconfigured` ;
  - `test_default_categories_are_english` (`Action and adventure`, `Shooter`, `Arcade and other`, `Horror`, `RPG`, `Strategy and management`, `Story and investigation`, `Open world`, mêmes `id`, couleurs et genres que l'original).
- [ ] Voir échouer, puis porter `Book`, `clean`, `check`/`read`/`write` des catégories. Messages traduits.
- [ ] Vérifier, puis commit.

## Étape 2 : Jaquettes

**Files :** créer `backend/game_covers.py` ; modifier `backend/games.py`, `backend/app.py`, `backend/credentials.py`, `tests/test_games.py`.

**Interfaces produites :**

- Fonctions de `covers.py` avec le dossier en premier argument : `read_index(folder)`, `search(folder, title, year, query="", keys=None)`, `fetch`, `store`, `auto`, `move` ; `key(title, year) -> "Titre|Année"`. Les commandes en masse ne sont pas reprises.
- `POST /api/games` : `cover_search`, `cover_auto`, `cover_set` (`item`), `cover_upload` (`data` en base64, 8 Mo au plus).
- `GET /api/games/cover/<20 hex>.(jpg|png|webp)` : image du dossier, `Cache-Control: private, max-age=31536000, immutable`.
- Entrée de coffre `igdb`, valeur `client_id:client_secret` ; `POST` et `DELETE /api/credentials/igdb`. L'ajouter aux deux listes de `credentials.py`.

- [ ] Tests (`game_covers.get` remplacé) : `test_cover_file_name_is_strict` (`../`, autre extension : 404), `test_cover_needs_session`, `test_only_title_and_year_leave`, `test_upload_rejects_non_image`, `test_redirect_to_other_host_refused`, `test_igdb_entry_saved_in_temporary_vault`.
- [ ] Voir échouer, porter, vérifier, commit.

À savoir : un coffre qui contient `igdb` est refusé par le code d'avant cette étape. Ne tester qu'avec un coffre temporaire.

## Étape 3 : Prochain jeu et dernier noté

**Files :** modifier `backend/games.py`, `tests/test_games.py`.

**Interfaces produites :** dans `read`, `next: int | None` (numéro de ligne) et `rated: list[int]` (le plus récent d'abord, 20 au plus). Nouvel `op` : `next` (`version`, `row` ou `null`). Mémoires dans les réglages SQLite `games_next` et `games_rated`, sous forme de clés `Titre|Année`.

Règles : seul un jeu `todo` peut être `next`, sinon `Only a game you still have to play can be next.` Un `add` avec note ou un `update` qui change la note place le jeu en tête de `rated` ; une note effacée l'en retire. `next` est oublié quand le jeu reçoit une note ou cesse d'être `todo`. Un renommage suit la clé, une suppression l'oublie. `read` ignore un `next` qui n'est plus `todo`.

- [ ] Un test par règle, dont `test_next_finished_outside_is_not_shown` (Review Focus 1) et `test_duplicate_title_year` (Review Focus 4).
- [ ] Voir échouer, coder, vérifier, commit.

## Étape 4 : La page en anglais

**Files :** créer `web/games.html`, `web/games.css`, `web/games.js` (tirés de `index.html`), `tests-frontend/games-page.spec.js` ; modifier `backend/app.py`, `eslint.config.js`, `package.json`.

**Interfaces :**

- Consomme : les routes des étapes 1 à 3.
- `/games.html` servi avec `X-Frame-Options: SAMEORIGIN` ; la page principale garde `DENY`.
- Adresses d'ouverture : `#collection`, `#frise` devient `#timeline`, `#bilan` devient `#stats`, `#piocher` devient `#play`, `#add`, `#game/<encodeURIComponent(clé)>` (la clé, jamais le numéro de ligne).
- Messages vers la page parente, même origine : `{type:'games:changed'}` après tout enregistrement, `{type:'games:close'}` pour `Échap` sans fiche ouverte, `{type:'games:settings'}`.
- Préférences sous `localStorage['vi.games.pref']`.

Termes : Collection, Timeline, Stats, What to play?, Add game, Covers, Shelf, List, All, Finished, To play, No story. Nombres et dates en `en-GB`. La fiche d'un jeu à faire gagne `Play next` / `Remove from next`.

- [ ] Tests (réponses de `/api/games` simulées, forme de l'étape 3) : les quatre écrans s'affichent ; ajout, modification et suppression envoient le bon `op` et la bonne `version` ; `Play next` envoie `op:'next'` ; non configuré affiche `Choose your games file in Settings.` ; réponse 428 affiche `Unlock your Vi Studio vault first.` (Review Focus 5) ; aucun texte français visible ; `#game/<clé>` ouvre la bonne fiche.
- [ ] Voir échouer, porter la page avec son style d'origine, vérifier (tests et lint), commit.

## Étape 5 : Style Violet night

**Files :** modifier `web/games.css` (et `games.js` seulement si un style y est écrit), `tests-frontend/games-page.spec.js`.

Valeurs : fond `#090b18` avec `radial-gradient(ellipse at 94% 38%,#6b4bd23d,transparent 52%)` ; cartes `#1c1d38e6`, bord `#8f86d033`, coins `24px` ; texte `#f2f1fb`, secondaire `#c3c2de` ; accent `#b7aaff` à la place de la mangue ; bouton principal `#4a3f8f` ; boutons et onglets en pilule ; étagère : fins rayons violets à la place du bois. Couleurs de catégorie inchangées. Aucun cyan, aucun flou d'arrière-plan.

- [ ] Tests : fond du bouton principal `rgb(74, 63, 143)` ; contraste d'au moins 4,5 sur textes, boutons et dos de jeux (`tests-frontend/contrast.js`) ; aucune transition avec les animations réduites.
- [ ] Voir échouer, restyler, capturer les quatre écrans et la fiche dans `artifacts/games-etape-5-*.png`, les regarder, commit.

## Étape 6 : Settings, fenêtre et tuile Small

**Files :** modifier `web/app.js` (carte Settings), `web/dashboard-widgets.js`, `web/dashboard.js`, `web/dashboard.css` ; créer `tests-frontend/games-widget.spec.js`.

**Interfaces produites :**

- Carte `Games` dans l'onglet `Workplace and data` : `Excel file`, `Games folder`, `IGDB client ID` et `IGDB client secret` facultatifs.
- Fiche : `{id:'games', title:'My Games', description:'Your collection and what to play next.', icon:'games', color:'violet', sizes:['small'], defaultSize:'small', defaultSide:'right', source:'games', interval:0, full:'open-games', actions:['open-games','games-settings'], permissions:['games']}`.
- Dans `dashboard-widgets.js` : source `games`, icône `games` (manette), actions `open-games`, `open-game`, `add-game`, `draw-game`, `play-next`, `games-settings`, toutes de permission `games`.
- Chargeur `games` : la réponse de `GET /api/games`.
- `open-games` ouvre la fenêtre des widgets avec `<iframe src="/games.html#…">` à la place des blocs ; les messages ne sont acceptés que de ce cadre et de `location.origin`.

Contenu de Small : `Choose your games file` avec un bouton `Settings` (`games-settings`, qui ouvre la page Settings ; le message `games:settings` fait de même) ; sinon `Next · Titre` ; sinon le premier de `rated`, `Titre · 8/10` (le titre raccourci, jamais la note : fonction `line`) ; sinon `128 to play`.

Placement, la première fois que la disposition enregistrée ne connaît pas `games` : prendre le premier côté, `right` puis `left`, où la largeur de Vi reste la même ; si aucun, `hidden: true`.

- [ ] Tests : les quatre contenus de Small ; à 1440 × 1000, Vi a la même largeur avec et sans le widget ; la fenêtre s'ouvre, `Échap` depuis le cadre la ferme et rend le focus à la tuile ; `games:changed` actualise la tuile ; la carte Settings envoie `op:'paths'` ; l'aperçu de la galerie a un exemple.
- [ ] Voir échouer, coder, capture à 1440 × 1000 dans `artifacts/games-etape-6.png`, commit.

## Étape 7 : Tuiles Medium et Large

**Files :** modifier `web/widget-blocks.js`, `web/dashboard-widgets.js`, `web/dashboard.js`, `web/dashboard.css`, `tests-frontend/widget-blocks.spec.js`, `tests-frontend/games-widget.spec.js`.

**Interfaces produites :**

- Bloc `{type:'covers', label?, items:[{file?, title, action, value?}]}`. `file` doit respecter `^[0-9a-f]{20}\.(jpg|png|webp)$` ; l'image vient de `/api/games/cover/<file>`. Sans `file`, le titre est affiché à la place. Chaque image est un bouton nommé par le titre.
- La fiche passe à `sizes:['small','medium','large']`.

La fiche déclare désormais aussi `open-game`, `add-game`, `draw-game` et `play-next`. Sans chemins, Medium et Large montrent le même texte et le même bouton que Small.

Medium : `covers` (le jeu tiré), titre (bloc `list`, `open: 'open-game'`), plateforme, `Draw again` (`draw-game`, jamais deux fois le même jeu de suite s'il y en a d'autres), `Play next` (`play-next`, valeur : la clé). Le tirage est gardé dans `r.view`. Sans jeu à faire : `Nothing left to play.`

Large : `stats` (`Finished`, `To play`, `No story`), `bars` des 10 années finissant cette année, zéros compris ; 4 `covers` (les `rated` d'abord, puis les terminés par année décroissante) ; `Add game`. Cliquer une jaquette : `open-game` ouvre `#game/<clé>` ; `add-game` ouvre `#add`.

- [ ] Tests : un nom de fichier invalide fait refuser le bloc ; contenu et actions de Medium et Large ; `.dw-body` sans débordement (`scrollHeight <= clientHeight`) dans les deux tailles ; états chargement, vide, erreur avec `Retry`.
- [ ] Voir échouer, coder, captures des trois tailles dans `artifacts/games-etape-7-*.png`, commit.

## Étape 8 : Vi lit la collection

**Files :** modifier `backend/vi_context.py`, `backend/app.py`, `web/vi-context.js`, `tests/test_games.py`, `AGENTS.md`.

**Interfaces :** `SOURCES["games"] = "Games"`, `read_games`, `overview_games`, une entrée `QUESTIONS["games"]` (`my games`, `mes jeux`, et les formes voisines) ; `["games","Games"]` dans `vi-context.js`. Migration unique `vi_read_games`, sur le modèle de `vi_read_all`, qui ajoute `games` aux sources d'un Vi Core déjà activé.

Résumé : `267 games: 127 finished, 128 to play, 12 without story. Next: <titre>.` Détails : titres, statut, note et année des jeux demandés, dans la limite `room`.

- [ ] Tests : résumé et détails ; rien sans la source ; un modèle en ligne ne les reçoit que si la case de partage est cochée ; la migration ne s'applique qu'une fois ; fichier non configuré : aucune ligne.
- [ ] Voir échouer, coder, lancer toute la suite Python et Playwright, décrire les nouveaux fichiers dans `AGENTS.md`, commit.

## Essai par Flo, après l'étape 8

Copier d'abord `GAMES.xlsx` à la main, redémarrer Vi Studio, renseigner Settings → Games, puis : ouvrir la fenêtre, noter un jeu, vérifier l'Excel et ses couleurs, choisir `Play next`, essayer les trois tailles.

## Suivi

- [x] 1. Excel
  - Suite : étape 2. `games._covers` (lecture seule de `jaquettes/index.json`) est à remplacer par `game_covers.read_index`.
  - `update` ne déplace pas encore la jaquette d'un jeu renommé : appeler `move` après `book.save` dans `games.change`.
- [x] 2. Jaquettes
  - Suite : étape 3. `key` vient de `game_covers` (toujours accessible par `games.key`) ; un renommage déplace déjà la jaquette dans `games.change`.
  - Pour l'étape 4 : les `op` `cover_*` répondent `{"items"}` ou `{"cover"}` comme la page d'origine, pas la forme de `read` ; la source Wikipédia s'appelle `Wikipedia`.
- [x] 3. Prochain jeu et dernier noté
  - Suite : étape 4. `next` et `rated` sont des numéros de ligne (la page en tire la clé `titre|année` pour `#game/`) ; `op:'next'` attend aussi la `version` et répond comme `read`.
  - Refus de `op:'next'` : `Only a game you still have to play can be next.` (409). `rated` ne garde que les jeux qui ont encore une note.
- [x] 4. Page en anglais
  - Suite : étape 5. `games.css` est le style d'origine (seuls les commentaires sont traduits) ; `games.js` écrit aussi des couleurs (`LCOL`, `SWATCH`, `art`, `legible` avec `#0e0e10`) et quelques styles en ligne.
  - Pour l'étape 6 : donner le focus au cadre à l'ouverture, sinon `Échap` ne part pas de la page. `#add` et `#game/<clé>` redeviennent `#collection` ; un champ de recherche rempli garde `Échap` pour se vider.
- [x] 5. Style
  - Suite : étape 6. Les couleurs sont dans `:root` de `games.css` (`--violet`, `--action`, `--card`) ; `games.js` n'a pas changé. `contrast.js` lit maintenant les couleurs `color(srgb …)` que donne `color-mix`.
  - La page porte son propre fond (`#090b18`, lueur violette fixe) : dans la fenêtre des widgets, le cadre doit la remplir sans marge.
- [x] 6. Settings, fenêtre, Small
  - Suite : étape 7. La fiche `games` (`dashboard-widgets.js`, `myGames`) n'a que `small` ; `toPlay` y reprend la règle de `status`. Ajouter les actions `open-game`, `add-game`, `draw-game`, `play-next` à la fiche et à `act` ; `gamesPage` doit alors recevoir le `#…` à ouvrir.
  - À 1440 × 1000 les deux colonnes par défaut sont pleines : le widget arrive caché (`placeNewcomer`), les tests le posent par une disposition enregistrée. `/api/settings` donne `games_file` et `games_folder` (ajout hors liste, pour remplir la carte).
- [x] 7. Medium et Large
  - Suite : étape 8 (Vi). La règle « à faire » et la clé `titre|année` sont côté page dans `dashboard-widgets.js` (`toPlay`, `gameKey`) ; côté serveur, `games.status` et `games.key`.
  - Ajout au plan : si le jeu tiré est déjà le prochain, Medium affiche `Next ·` et retire `Play next`. Coffre verrouillé : Medium et Large disent `Unlock your Vi Studio vault first.`
- [x] 8. Vi
  - Suite : essai par Flo (ci-dessus). Vi lit les jeux quand la question parle de la collection (« my games », « mes jeux », « what should I play ») ; le titre seul (« Did I finish Hades? ») ne suffit pas.
  - Ajout au plan : une question sur les jeux « à faire » ou « terminés » ne lit que ceux-là ; une liste coupée dit combien de jeux manquent.
