# Export du manuscrit

Statut : codé le 25 décembre 2026, essai réel par Flo à faire.

## Intention

Flo garde chaque scène séparée et peut l'exporter seule. Flo peut aussi sortir tout le manuscrit d'un projet en un seul fichier.

## Hors du périmètre

- Fusionner les scènes, ou les afficher d'un seul bloc dans Writer.
- Résumés et états de scène, relecture par Vi, gras et italique.

## Comportement

- Page du projet : une action `Export manuscript` (roman, nouvelle) ou `Export script` (pièce, scénario).
- Formats : ceux d'une scène (Word, PDF, ODT, HTML, `.md`, `.txt`).
- Le fichier commence par le titre du projet. Chaque dossier du manuscrit (chapitre, acte, partie) donne un titre et commence une nouvelle page. Deux scènes qui se suivent sont séparées par `* * *`.
- Ordre : celui affiché dans Writer (classement manuel, sinon ordre alphabétique et numérique).
- Exclus : personnages, lieux, univers, notes, plan, fichiers importés, documents archivés ou dans la corbeille, projets en pause.
- Titres de scène : absents pour un roman et une nouvelle, présents pour une pièce et un scénario.
- Mise en page : les réglages du projet, comme pour l'export d'une scène.
- L'export d'une scène ne change pas.

## Approches

- **Assembler dans la page (choisie).** Réutilise la mise en paragraphes de l'export d'une scène : un seul endroit à maintenir.
- **Assembler sur le serveur.** Il faudrait réécrire la mise en paragraphes en Python, et les deux exports pourraient diverger.

## Contraintes relevées

- Le serveur limite l'export Word et ODT à 500 000 caractères et 20 000 paragraphes (`backend/writer.py`, `export_writer_document`). Les deux limites sont à relever pour un roman long.
- Le serveur ne connaît pas encore de paragraphe « titre de chapitre » ni de saut de page.

## Choix laissés à la réalisation (proposés par Claude)

- Dossiers du manuscrit : `Manuscript` (roman), `Draft` (nouvelle), `Acts` (pièce), `Script` ou, sans structure guidée, `Sequences` et `Scenes` (scénario). Un projet `Blank` n'a pas l'action.
- Les scènes vides sont ignorées. Un manuscrit sans texte affiche un message au lieu de créer un fichier.
- Un titre de scène est imprimé sans l'extension `.txt` (les scènes créées par défaut s'appellent `Scene1.txt`).
