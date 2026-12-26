# Les messages à coller pour les corrections des audits

Une conversation par étape, dans cet ordre. Attends la fin d'une étape avant d'ouvrir la suivante.

## Étape 1 · Writer et tests

Modèle : **Sonnet**.

```text
Corrections des audits, étape 1 : Writer et tests.
Lis docs/superpowers/plans/2026-12-27-audit-fixes/00-overview.md, puis docs/superpowers/plans/2026-12-27-audit-fixes/01-writer-and-tests.md.
Fais seulement l'étape 1, un test avant chaque correction, sans sous-agent.
Les plans et le document Aurora ne sont pas encore enregistrés dans Git : commence par la partie « Start ».
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 2 · Assistant

Modèle : **Opus**.

```text
Corrections des audits, étape 2 : Assistant.
Lis docs/superpowers/plans/2026-12-27-audit-fixes/00-overview.md, puis docs/superpowers/plans/2026-12-27-audit-fixes/02-assistant.md.
Fais seulement l'étape 2, un test avant chaque correction, sans sous-agent.
Si ma réponse sur le partage des projets n'est pas notée dans 00-overview.md, demande-la-moi avant la tâche 4.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```

## Étape 3 · Game Master

Modèle : **Opus**.

```text
Corrections des audits, étape 3 : Game Master.
Lis docs/superpowers/plans/2026-12-27-audit-fixes/00-overview.md, puis docs/superpowers/plans/2026-12-27-audit-fixes/03-game-master.md.
Fais seulement l'étape 3, un test avant chaque correction, sans sous-agent.
Ne me montre jamais un secret de campagne. À la fin, demande-moi si tu peux envoyer la branche et ouvrir la demande de fusion sur GitHub.
À la fin, coche l'étape, fais les commits locaux sans rien envoyer sur GitHub, et réponds-moi en français : ce qui a changé, les tests réussis, échoués ou non faits, et ce qui n'est pas vérifié.
```
