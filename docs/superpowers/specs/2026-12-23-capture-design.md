# Capture par la voix ou le texte

Statut : approche C, validée par Flo le 23 décembre 2026 avec deux décisions : aucune confirmation avant d'enregistrer, et modèle cloud privilégié.

## Intention

Flo dit ou écrit ce qu'il faut retenir. Vi enregistre aussitôt et dit que c'est fait.

## Ce qu'on peut capturer

| Exemple | Résultat |
|---|---|
| « rappelle-moi d'appeler le vétérinaire demain à 10 h » | événement avec rappel à l'heure dite |
| « add task pay rent friday » | tâche à échéance vendredi |
| « note que le chapitre 3 manque de tension » | note rapide |
| « LouLou a mangé 200 g » | repas LouLou, maintenant |

## Approches

- **A. Phrases fixes.** Prévisible et immédiat, mais demande des tournures précises.
- **B. Modèle local.** Libre, mais plus lent et il peut se tromper de date.
- **C. Les deux (choisie).** Phrases d'abord ; le modèle ne sert que si elles échouent.

## Règles

- Aucune confirmation (décision Flo). Vi répond en quelques mots, en variant : « OK », « Alright, done », « Added ».
- La demande de Flo est la seule source. Un texte produit par un modèle de conversation ou lu dans un document ne déclenche jamais une capture.
- Phrases en français et en anglais, réponses en anglais.
- Les tournures sont listées dans Settings → Vi Core → Commands.

## Dates (propositions)

- « aujourd'hui », « demain », un jour de la semaine (le prochain), « le 5 janvier », « à 10 h », « dans 30 minutes », et leurs équivalents anglais.
- Heure sans jour et déjà passée : demain.
- « next week », « la semaine prochaine » : dans 7 jours (décision Flo).
- Rappel avec une date sans heure : tâche à échéance ce jour-là.
- Rappel sans date : tâche sans échéance.

## Le modèle de secours

- Seulement si la phrase commence comme une capture (« rappelle-moi », « remind me », « ajoute », « add », « note ») et que les phrases fixes échouent. Une conversation normale ne lui est jamais envoyée.
- Le modèle choisi là où Flo écrit (widget Vi, Assistant, Dashboard), cloud compris ; à la voix, celui du widget ouvert, sinon le « Auto model ». Le « Local model » (vi) prend le relais (décision Flo, 24 décembre).
- Seules la phrase et la date du jour sont envoyées, sans autre donnée ni outil.
- Sa réponse est une fiche (type, titre, date, heure) que le serveur vérifie. Une fiche invalide est refusée.
- Sans réponse valable, rien n'est enregistré. Pour « rappelle-moi » et « remind me », Vi donne un exemple de tournure qui marche ; une phrase qui commence par « add », « ajoute » ou « note » reste un message ordinaire.

## Hors périmètre

- Modifier ou supprimer par la voix.
- Répétitions (« tous les lundis »).
- Sauvegarde automatique : conception suivante.

## Vérification

TDD, avec une horloge fixe et un modèle simulé. Essai réel par Flo avec le micro.

## Laissé au développeur

Découpage des modules et forme des phrases acceptées au-delà des exemples.
