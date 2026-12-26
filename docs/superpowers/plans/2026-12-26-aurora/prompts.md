# Les messages à coller, un par conversation

Ouvre une nouvelle conversation dans le dossier de Vi Studio, choisis le modèle indiqué, puis colle le message. Attends la fin d'une étape avant d'ouvrir la suivante.

**D'abord, les trois étapes de corrections des audits** : leurs messages sont dans `docs/superpowers/plans/2026-12-27-audit-fixes/prompts.md`.

## Étape 1 · Base de départ

Modèle : **Opus**. Laisse Vi Studio ouvert sur le Dashboard : Claude mesurera l'usage du processeur graphique avec toi.

```text
Aurora, étape 1 : Base de départ.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/01-baseline-and-foundation.md.
Fais seulement l'étape 1, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
Vérifie d'abord que les corrections des audits sont fusionnées dans master. Pour les mesures, demande-moi l'adresse que j'utilise et le modèle local.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 2 · Navigation et boutons flottants

Modèle : **Opus**.

```text
Aurora, étape 2 : Navigation et boutons flottants.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/02-navigation-and-floating-buttons.md.
Fais seulement l'étape 2, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 3 · Dashboard

Modèle : **Sonnet**.

```text
Aurora, étape 3 : Dashboard.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/03-dashboard.md.
Fais seulement l'étape 3, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 4 · Coffre

Modèle : **Sonnet**.

```text
Aurora, étape 4 : Coffre.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/04-vault.md.
Fais seulement l'étape 4, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 5 · Fenêtres

Modèle : **Sonnet**.

```text
Aurora, étape 5 : Fenêtres.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/05-windows.md.
Fais seulement l'étape 5, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 6 · Assistant

Modèle : **Sonnet**.

```text
Aurora, étape 6 : Assistant.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/06-assistant.md.
Fais seulement l'étape 6, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 7 · Focus vocal

Modèle : **Opus**. Prévois ton micro : cette étape se finit par un essai réel.

```text
Aurora, étape 7 : Focus vocal.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/07-voice-focus.md.
Fais seulement l'étape 7, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
À la fin, demande-moi un essai réel avec mon micro.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 8 · Images de Game Master

Modèle : **Sonnet**. Tes images peuvent attendre la fin de cette étape.

```text
Aurora, étape 8 : Images de Game Master.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/08-gm-pictures.md.
Fais seulement l'étape 8, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
Utilise seulement des images inventées pour les tests. Quand tout marche, dis-moi comment ajouter les miennes.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 9 · Accueil et création de Game Master

Modèle : **Sonnet**.

```text
Aurora, étape 9 : Accueil et création de Game Master.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/09-gm-home-and-creation.md.
Fais seulement l'étape 9, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 10 · Session de Game Master

Modèle : **Opus**.

```text
Aurora, étape 10 : Session de Game Master.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/10-gm-session.md.
Fais seulement l'étape 10, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
Ne me montre jamais un secret de campagne, ni dans tes réponses, ni dans une capture.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 11 · Writer

Modèle : **Sonnet**.

```text
Aurora, étape 11 : Writer.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/11-writer.md.
Fais seulement l'étape 11, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 12 · Settings et Builder

Modèle : **Sonnet**.

```text
Aurora, étape 12 : Settings et Builder.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/12-settings-and-builder.md.
Fais seulement l'étape 12, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 13 · Vérification finale

Modèle : **Opus**. Prévois environ une heure pour l’essai avec toi, puis une heure d’usage normal.

```text
Aurora, étape 13 : Vérification finale.
Lis docs/superpowers/plans/2026-12-26-aurora/00-overview.md, puis docs/superpowers/specs/2026-12-26-aurora-design.md, puis docs/superpowers/plans/2026-12-26-aurora/13-final-check.md.
Fais seulement l'étape 13, un test avant chaque changement, sans sous-agent. Aucune fonction ne doit disparaître.
Guide-moi pour l'essai final, point par point, et demande-moi avant tout envoi sur GitHub.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les commandes déplacées, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```
