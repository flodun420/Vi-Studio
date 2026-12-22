# Vi Studio 2.0 : conception

Statut : direction validée par Flo le 22 décembre 2026. Chaque étape a son propre plan ; seule l'étape 1 est détaillée ici.

## Intention

Ne plus changer de page pour parler à Vi. Elle connaît la journée de Flo, agit dans Studio et sur le PC, et reste à portée pendant l'écriture ou une partie.

## Buts

- Vi Core s'active et se désactive avec un seul réglage.
- Vi lit le briefing, la météo, LouLou, les projets Writer et la partie Game Master en cours.
- Vi change de page, ouvre une application ou un fichier sur demande explicite de Flo.
- Vi reste visible au-dessus des autres fenêtres et apparaît quand Flo dit « Vi ».

## Hors périmètre

- Exécuter des commandes shell produites par un modèle.
- Démarrer avec l'ordinateur.
- Le Builder : projet séparé, après la 2.0.

## Ce qui serait un échec

- Un micro qui écoute sans que Flo le voie, ou du son enregistré sur le disque.
- Des données personnelles envoyées à un modèle cloud sans accord.
- Des parties Game Master perdues pendant la migration.

## Règles

| Sujet | Règle |
|---|---|
| Navigation dans Studio | immédiate |
| Ouvrir une application ou un fichier | confirmation (décision Flo) ; aujourd'hui, l'ouverture d'application n'en demande pas |
| Fermer une application | confirmation, comme aujourd'hui |
| Fichiers | uniquement dans les dossiers choisis par Flo |
| Deux modèles (décision Flo) | **Auto** discute, cloud ou local. **Local** exécute les commandes et lit les données sans changer le modèle de la conversation. Les échanges personnels sont retirés de l'historique envoyé au cloud |
| Limites du cloud (décision Flo) | Jamais d'ouverture d'application, de terminal ni de réglages. Il peut naviguer (Writer, Game Master) et lire les sources cochées **Cloud** (tâches par défaut) ; cela remplace l'accord demandé à chaque fois |
| Demandes complexes | Le modèle Local les passe au modèle Auto, sauf matière privée |
| Méthode | TDD : test en échec avant tout code |
| Données personnelles | modèles locaux seulement ; cloud après accord explicite |
| Origine d'une action | la phrase de Flo, jamais un texte produit par un modèle ou lu dans un document |
| Interface | en anglais |
| Langue de Vi | Vi comprend le français et l'anglais et répond **toujours en anglais** (décision Flo). Exceptions : un texte que Flo demande explicitement d'écrire ou de traduire dans une autre langue, les corrections de Writer, qui gardent la langue du passage, et Game Master, qui a son propre réglage |

## Approches envisagées

**Appel de Vi.** Raccourci clavier : fiable, micro coupé. Mot d'appel : mains libres, mais micro ouvert en permanence. **Choix de Flo : le mot « Vi ».**
Conséquences : détection locale uniquement, son gardé en mémoire vive puis jeté, réglage désactivé par défaut, indicateur visible quand le micro écoute. « Vi » est très court : un prototype mesurera les déclenchements ratés et intempestifs sur la voix de Flo, et « Hey Vi » restera l'alternative si « Vi » seul n'est pas fiable.

**Fenêtre de bureau.** (a) Fenêtre Brave gardée au premier plan par une règle KDE : simple, réutilise la session. (b) Widget Plasma natif : mieux intégré, mais code et connexion séparés. (c) Petite application GTK/WebKit : contrôle complet, support du micro à vérifier. Prototype jetable de (a) puis (b) avant de choisir.

**Lecture des données.** Un résumé construit par le serveur, avec une source par module, plutôt que la lecture de la page affichée : le widget doit fonctionner même si Studio n'est pas ouvert sur la bonne page.

## Étapes

1. **Fiabiliser les commandes** et couvrir les adresses sans test. Essai avec les vrais services.
2. **Game Master dans SQLite** : aujourd'hui dans le stockage du navigateur, donc invisible d'un autre navigateur. Copie de sauvegarde avant migration, ancien stockage conservé.
3. **Vi Core 2.0** : interrupteur, résumé des données, distinction local/cloud, fichiers via Vi Bridge.
4. **Présence sur le bureau** : prototype de fenêtre, prototype du mot d'appel, puis version finale.

## Étape 1 en détail

- L'interface reconnaît les façons courantes de demander une page, en français et en anglais, avec ou sans « Vi » et formule de politesse.
- Une phrase qui contient autre chose (« go to writer and write a poem ») reste un message pour le modèle.
- « Open the app settings » désigne une application, pas une page de Studio.
- Demander un fichier donne un message clair au lieu de chercher une application de ce nom.
- Les adresses du serveur sans test reçoivent des tests isolés, avec faux identifiants.

## Laissé au développeur

Numéro technique : la série 3.2.x continue, « Vi Studio 2.0 » est le nom public.
