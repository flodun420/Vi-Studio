# Rappels de bureau

Statut : approche choisie par Flo le 23 décembre 2026 (le serveur). Ce document attend sa validation.

## Intention

Flo est averti avant ce qu'il a noté, quelle que soit la page affichée. Aujourd'hui, la notification ne part que si le Planner est ouvert sur le calendrier.

## Buts

- Une notification KDE pour les événements, les tâches dues et le vétérinaire de LouLou.
- Jamais deux fois le même rappel, même après un redémarrage.
- Un rappel manqué parce que Studio était fermé sort au lancement suivant.

## Hors périmètre

- Démarrage automatique ou minuteur système.
- Capture par la voix ou le texte, et sauvegarde automatique : conceptions séparées.
- Répéter ou reporter un rappel.

## Approches

- **Le serveur (choisie).** Il vérifie l'heure et appelle `notify-send`. Indépendant de la page affichée. Studio doit tourner.
- **La page.** Changement plus petit, mais s'arrête avec la fenêtre et le navigateur peut la ralentir.
- **Minuteur système.** Marche Studio fermé, mais impose un démarrage automatique. Écartée.

## Ce qui prévient, et quand (propositions)

| Source | Moment |
|---|---|
| Événement avec rappel | le délai choisi dans le Planner, répétitions comprises |
| Tâche avec une date d'échéance, non terminée | le jour prévu à 9 h |
| Rendez-vous vétérinaire non fait | 1 heure avant |

## Comportement

- Le serveur vérifie une fois par minute, tant qu'il tourne. Le coffre verrouillé ne l'empêche pas.
- Rappel manqué : envoyé au lancement s'il date de moins de 24 heures. Plusieurs rappels manqués font une seule notification.
- Les rappels envoyés sont notés dans la base, dans une nouvelle table. Rien d'existant n'est modifié.
- Réglage « Desktop reminders » : activé par défaut.
- Réglage « Speak reminders » (Kokoro) : désactivé par défaut. Si la voix échoue, la notification reste.
- La notification du navigateur et le bouton « Enable notifications » du Planner sont retirés, pour éviter les doublons.
- Si `notify-send` manque, les réglages l'indiquent. Aucune réussite n'est simulée.

## Limite

Avec « Full shutdown », fermer la fenêtre arrête le serveur : aucun rappel ne sort. Pour les recevoir fenêtre fermée, choisir « Keep services running ». Studio ne change pas ce réglage tout seul, et le texte à côté de « Desktop reminders » explique cette limite.

## Vérification

TDD. Tests avec base temporaire, horloge et envoi de notification simulés. Puis essai réel par Flo : une notification KDE visible, fenêtre réduite.

## Laissé au développeur

Découpage des modules et forme de la table.
