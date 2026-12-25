# Relecture de cohérence par Vi

Statut : codé le 25 décembre 2026, essai réel par Flo à faire.

## Intention

Vi relit en connaissant l'histoire et signale les incohérences. Elle ne réécrit jamais le texte.

## Hors du périmètre

- Réécriture, correction, avis sur le style.
- Carnet de faits tenu par Vi (possible plus tard, pour les longs romans).

## Trois entrées

| Où | Bouton | Ce que Vi lit | Où arrivent les alertes |
|---|---|---|---|
| Writer, scène ouverte | `Check consistency` | la scène, la scène précédente, les fiches liées | panneau à côté du texte |
| Writer, page de n'importe quel projet, à côté de l'export | `Check project` | le projet entier | panneau sur la page du projet |
| Assistant | `Check project`, puis choix d'un projet ou d'un de ses documents | le projet entier, ou le document choisi avec la scène précédente et les fiches liées | la conversation |

## Une alerte

Un sujet, la phrase d'un document, la phrase qui la contredit, et un lien vers chaque document. Aucune proposition de texte. Sans incohérence trouvée, Vi le dit, sans affirmer que l'histoire est cohérente.

## Approches

- **Scène précédente et fiches liées (choisie pour la scène).** Rapide et peu coûteux. Manque les contradictions éloignées.
- **Projet entier (choisie pour `Check project`).** Attrape les contradictions éloignées. Plus coûteux sur un modèle cloud, impossible en local pour un long projet.
- **Carnet de faits (écartée pour l'instant).** Tient sur un long roman, mais il faut l'entretenir et il peut contenir des erreurs.

## Règles

- Un modèle cloud ne lit les documents que si la case de partage est cochée (Settings, Assistant, Personal information). Sinon le bouton l'explique et n'envoie rien.
- Si le texte dépasse ce que le modèle peut lire, Vi le dit et ne vérifie pas une partie en silence.
- Aucun document n'est modifié.

## Contraintes relevées

- Aujourd'hui Vi lit au plus 8 000 caractères de Vi Studio en local et 60 000 en cloud (`backend/vi_context.py`, `ROOM`, `CLOUD_ROOM`). La relecture a besoin de sa propre limite, selon le modèle.
- Le bouton Vi de Writer ne reçoit que le passage sélectionné : la relecture est une opération nouvelle.
- Les fiches de Flo sont presque vides : au début, les alertes viendront surtout du texte des scènes.

## Choix proposés par Claude

- « Projet entier » : le manuscrit et les fiches (personnages, lieux, univers). Le plan et les notes sont exclus, car des idées abandonnées donneraient de fausses alertes. Un projet `Blank`, sans dossier de manuscrit, est lu en entier.
- Fiche liée : citée par `[[ ]]`, inscrite dans « Characters present », ou dont le nom apparaît dans la scène.
- Scène précédente : celle d'avant dans l'ordre du manuscrit. La première scène n'est comparée qu'aux fiches.
- Modèle : dans Writer, celui choisi dans le widget Vi ; dans l'Assistant, celui de la conversation.
- Dans Writer les alertes ne sont pas conservées ; dans l'Assistant elles restent avec la conversation.
