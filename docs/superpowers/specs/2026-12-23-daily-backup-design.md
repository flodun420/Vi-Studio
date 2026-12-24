# Sauvegarde quotidienne

Statut : « une fois par jour » choisi par Flo le 23 décembre 2026.

## Intention

Flo peut retrouver ses textes, conversations, parties et tâches après une erreur ou une base abîmée.

## Comportement

- Le serveur fait une copie au premier passage de chaque jour, tant qu'il tourne.
- Contenu : la base SQLite (copie cohérente) et le coffre chiffré, tel quel.
- Emplacement : `~/.local/share/vi-studio/backups/daily/AAAA-MM-JJ/`, lisible par Flo seul.
- Les 7 dernières copies sont gardées. Seuls les dossiers datés de `daily/` sont supprimés.
- Une copie interrompue n'est jamais présentée comme faite.
- Settings, « Workplace and data » : date de la dernière sauvegarde.

## Approches

- **Une fois par jour (choisie).** Marche même avec « Keep services running ». Les dernières heures peuvent manquer.
- **À la fermeture.** Contient toute la séance, mais rien en cas de plantage.

## Limites

Même disque que les originaux : ne protège pas d'une panne de disque. Ne contient ni les images de cartes Game Master, ni les réglages gardés dans le navigateur, ni les fichiers de musique.
