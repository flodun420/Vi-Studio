# Confort d'écriture

Statut : tout est codé le 25 décembre 2026 (mode Focus et sa touche F2, détails de scène, objectif du jour facultatif, gras et italique visibles). Essai réel par Flo à faire.

## Intention

Écrire sans voir de symboles ni de distractions, suivre son avancée du jour, et noter sur une scène de roman ce qui sert à un roman.

## Gras et italique, visibles pendant la frappe

- `Ctrl+B` et `Ctrl+I`, ou deux boutons dans la barre de mise en forme, sur la sélection. Le même geste retire le style.
- Les étoiles ne se voient jamais dans Writer. Le texte enregistré reste le même qu'aujourd'hui (`*italique*`, `**gras**`) : aucun document n'est converti, et un ancien texte avec des étoiles s'affiche penché ou gras.
- Une étoile seule, `* * *` ou `2 * 3` restent des étoiles.
- Fonctionne aussi en mode blocs.
- Exports : Word, OpenDocument, PDF et HTML ont le vrai style ; `.txt` n'a pas d'étoiles ; `.md` les garde.
- Le compte de caractères ne compte pas les étoiles. La relecture de Vi retrouve une citation avec ou sans elles.

## Mode sans distraction

Un bouton `Focus` met en plein écran le titre, le texte et le compteur. `Échap` pour sortir.

## Objectif du jour

- Facultatif, désactivé par défaut. Un seul objectif pour tout Writer, réglé dans les options du document (`Daily word goal`). Le compteur affiche alors `320 / 500 today`.
- Mots ajoutés moins mots effacés, jamais sous zéro, remis à zéro chaque jour.
- Compte l'éditeur de Writer seulement, et reste dans ce navigateur.

## Détails de scène

Roman et nouvelle : `Characters present`, `Point of view`, `Date and time`, `Scene goal`. Pièce et scénario : inchangés. Les champs de scène de Flo sont vides : rien n'est perdu.

## Approches pour le gras et l'italique

- **Étoiles visibles, rendu à la demande.** Petit et sûr, mais on voit les étoiles en écrivant. Écartée par Flo.
- **Zone d'écriture avec mise en forme visible (choisie).** Ci-dessous.
- **Bibliothèque d'éditeur riche.** Écartée : le projet n'a aucune dépendance à l'exécution, et le format enregistré changerait.

## Comment (choix proposés par Claude)

- La zone d'écriture devient un bloc modifiable en texte seul (`contenteditable="plaintext-only"`). Son contenu reste exactement le texte enregistré ; les étoiles y sont présentes mais non affichées, et le curseur les saute.
- Elle se présente au reste du code comme l'ancienne zone de texte (`value`, sélection, remplacement) : les liens `[[ ]]`, le bouton Vi, les compteurs et les alertes continuent de fonctionner sans être réécrits.
- Annuler et rétablir sont à refaire : ceux du navigateur ne survivent pas au réaffichage. C'est le principal risque, avec le curseur.
- Le widget Quick Note ne change pas et montre les étoiles.
- Copier-coller garde le style dans Writer ; collé ailleurs, le texte montre les étoiles.
- La nouvelle zone est dans `web/rich-text.js`. Les liens `[[ ]]` y sont dessinés directement : l'ancienne copie transparente derrière le texte est retirée.

## Ordre de réalisation

1. Détails de scène, objectif du jour, mode sans distraction.
2. Gras et italique dans les exports.
3. La nouvelle zone d'écriture.
