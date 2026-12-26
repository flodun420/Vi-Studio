# My Games dans Vi Studio

Statut : design validé par Flo, rien n'est codé. 26 décembre 2026.

## Intention

Flo a une petite application séparée, « Mes Jeux » (`Documents/with Claude/mes-jeux`), qui lit et écrit `Documents/1) Docs Perso/GAMES.xlsx` (267 jeux). Il s'agit de l'intégrer à Vi Studio : un widget en trois tailles sur le Dashboard et l'application complète en grande fenêtre, en anglais, au style du Dashboard.

## Buts

- Toutes les fonctions actuelles : Collection (jaquettes, étagère, liste, recherche, filtres, catégories), Timeline (ex-Frise), Stats (ex-Bilan), What to play? (ex-Que jouer ?), fiche d'un jeu, ajout, modification, suppression, choix de la jaquette.
- Style « Violet night » du Dashboard.
- `GAMES.xlsx` reste la seule source des jeux. Rien n'est recopié dans la base de Vi Studio, sauf les deux mémoires du prochain jeu et du dernier noté (voir plus bas).
- L'application séparée n'est ni modifiée ni arrêtée. L'accès par téléphone (Tailscale) continue de passer par elle, en français.

## Hors périmètre

- L'accès par téléphone à Vi Studio.
- Les commandes de téléchargement en masse (`covers.py --steam-hd`, `--igdb`) et `comparatif-jaquettes.html`.
- Une modification des jeux par Vi : Vi lit seulement.

## Ce qui serait un échec

- `GAMES.xlsx` abîmé, ou ses couleurs et largeurs de colonnes perdues.
- Une fonction de l'application actuelle disparue.
- Un essai automatique qui écrit dans le vrai fichier.
- Vi rétrécie sans que Flo ait agrandi le widget.

## Les trois tailles

| Taille | Contenu |
|---|---|
| Small | `Next · Titre` si un prochain jeu est choisi, sinon le dernier jeu noté `Titre · 8/10` |
| Medium | **What to play?** : un jeu « à faire » tiré au hasard (jaquette, titre, plateforme), `Draw again`, `Play next` ; cliquer la jaquette ou le titre ouvre la fiche |
| Large | Totaux `Finished`, `To play`, `No story` ; barres des jeux terminés par année ; 4 dernières jaquettes ; `Add game` |

- **Fonction nouvelle : `Play next`.** Flo choisit un seul prochain jeu parmi les jeux à faire, depuis la tuile Medium ou depuis la fiche du jeu (`Play next`, `Remove from next`). En choisir un autre remplace le précédent. Dès que le jeu reçoit une note ou une année de complétion depuis Vi Studio, il cesse d'être le prochain.
- **Dernier jeu noté.** L'Excel n'a aucune date de saisie : Vi Studio retient le jeu chaque fois que Flo change sa note depuis Vi Studio (ajout avec une note compris). Sans prochain jeu ni note retenue, Small affiche le nombre de jeux à faire : `128 to play`.
- Ces deux mémoires sont dans la base de Vi Studio, pas dans l'Excel : le téléphone ne les voit pas. Un jeu retenu puis renommé est suivi ; supprimé, il est oublié. Une saisie faite dans l'application séparée ou dans le tableur n'est pas retenue.
- Cliquer une jaquette ouvre la grande fenêtre sur la fiche du jeu. `Add game` l'ouvre sur le formulaire.
- Le tirage de Medium prend parmi tous les jeux à faire ; les filtres de catégorie et de plateforme restent dans la grande fenêtre. Le jeu tiré reste affiché jusqu'à `Draw again` ou un nouvel affichage du Dashboard.
- Barres : les 10 dernières années (la tuile est trop étroite pour les années depuis 2002, que Stats montre toutes).
- « Dernières jaquettes » : les derniers notés d'abord, puis les terminés les plus récents par année.
- États de chargement, vide et erreur comme les autres widgets. Fichier non configuré : `Choose your games file` avec un bouton qui ouvre Settings.

## La grande fenêtre

- La fenêtre des widgets (1140 px au plus, 94 % de l'écran, 90 % de la hauteur), avec la page des jeux dans un cadre de même origine.
- La page garde sa structure. Changements de style : fond nuit à lueur violette, cartes translucides, coins de 24 px, boutons en pilule, violet à la place de l'orange mangue, onglets en pilules, étagère en bois remplacée par de fins rayons violets. Les couleurs de catégorie restent, car elles ont un sens. Le cyan reste réservé à Vi.
- Contraste d'au moins 4,5 pour 1 et animations réduites respectées.
- `Échap` ferme d'abord la fiche ouverte, puis la fenêtre, même quand le focus est dans le cadre.
- Un enregistrement dans la fenêtre actualise aussitôt la tuile.
- Tous les textes, y compris les erreurs du serveur, en anglais. Les valeurs de l'Excel sont affichées telles quelles. Les noms de catégories par défaut sont traduits.

## Fichiers et données

- **Settings → Games** (nouvelle carte) : chemin du fichier Excel, dossier de l'application actuelle, clés IGDB facultatives. Rien n'est écrit en dur dans le dépôt. La base de développement démarre sans chemin.
- Le dossier actuel reste la source des jaquettes (43 Mo, `jaquettes/`) et de `categories.json`. Les deux applications les partagent : une catégorie modifiée dans Vi Studio apparaît aussi sur le téléphone. Ce dossier ne doit donc pas être supprimé.
- Écriture de l'Excel reprise telle quelle : seules les cellules modifiées changent, refus si le tableur est ouvert ou si le fichier a changé depuis la lecture, copie avant chaque écriture (30 gardées) dans le dossier de données de Vi Studio.
- Jaquettes : comme aujourd'hui, seuls le titre et l'année partent vers Steam, GOG, Wikipédia et IGDB.
- Clés IGDB dans le coffre chiffré (entrée `igdb`). `igdb-cles.txt` n'est pas lu par Vi Studio.
- Comme les autres données, la collection est inaccessible tant que le coffre est verrouillé.

## Vi

Vi lit la collection sans la modifier : un résumé (totaux) à chaque message, les titres et notes quand la question les demande. Un modèle en ligne ne les reçoit que si la case de partage est cochée.

## Découpage technique

- `backend/games.py` (Excel, catégories, prochain jeu, dernier noté, routes) et `backend/game_covers.py` (recherche et copie des jaquettes), repris de `app.py`, `categories.py` et `covers.py`, sans dépendance nouvelle.
- `web/games.html`, `web/games.css`, `web/games.js`, à partir de `index.html`. Seule cette page est autorisée dans un cadre de même origine ; la page principale garde `X-Frame-Options: DENY`.
- Les jaquettes sont servies sous `/api/` : le cookie de session de Vi Studio n'est envoyé que là.
- Widget : source `games`, permission `games`, actions dans la liste fermée, et un nouveau bloc `covers`. Le bloc ne reçoit qu'un nom de fichier de jaquette validé, jamais une adresse libre.
- Lecture de Vi dans `backend/vi_context.py`.
- Essais : d'abord un test qui échoue ; copie temporaire d'un classeur d'exemple ; aucune requête réelle vers les sites de jaquettes.

## Disposition

Le widget arrive en Small, à droite. À 1440 × 1000, Vi doit garder sa taille : si la colonne droite n'a pas la place, il arrive à gauche ou reste à ajouter depuis `Customize`. Passer en Medium ou Large suit les règles actuelles.

## Approches

- **A, retenue par Flo.** La page existante traduite, dans un cadre. Fidèle, rapide à vérifier, sans collision de code avec Vi Studio. Le style doit être repris à part.
- **B.** Tout réécrire avec les composants de Vi Studio. Style parfaitement commun, mais gros travail et risque de perdre des détails.
- **C.** Afficher l'application séparée. Peu de code, mais deux programmes à démarrer et un original à modifier.

## Laissé au développeur

Noms des routes et des fonctions, valeurs exactes des couleurs dans le respect du contraste, dessin de l'icône (une manette, couleur violette).
