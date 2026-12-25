"""Twenty questions per period, to see which narrator respects it."""
if __package__:
    from . import gm_dossiers, gm_lore, gm_time
    from .common import AppError
else:
    import gm_dossiers, gm_lore, gm_time
    from common import AppError

TEXT = {"type": "string"}
VERDICTS = ["right", "partial", "wrong"]
ANSWER = ("You are the game master of a Star Wars game set in the period given. Answer the question as things stand at that moment, in two or three short sentences. "
          "Use lore and time when they are given. Never use anything from another era or from later. If nobody could know, say so.")
GRADE = ("Grade an answer about a fictional period. right: it agrees with expected. partial: true but it misses the main point. "
         "wrong: it contradicts expected or contains anything from disqualifying. Judge the meaning, not the wording. reason: one short sentence.")


def ask_one(data, ask, cloud):
    dossier, n = gm_dossiers.load(data.get("dossier")), data.get("n")
    questions = dossier["exam"] if dossier else []
    if type(n) is not int or not 1 <= n <= len(questions):
        raise AppError(400, "gm_request", "Invalid exam request.")
    row = questions[n - 1]
    payload = {"setting": "Star Wars", "era": "Old Republic", "period": dossier["period"], "question": row["question"]}
    if data.get("withPeriod") is True:
        state = gm_time.begin(dossier)
        for event in dossier["events"]:
            if event["phase"] <= row["phase"] and event["id"] not in {d["id"] for d in state["done"]}:
                state = gm_time.stamp(dossier, {**state, "minute": max(state["minute"], event["day"] * gm_time.DAY), "done": state["done"] + [{"id": event["id"], "result": "happened"}]})
        payload["time"] = gm_time.brief(dossier, state, None)
        payload["lore"] = [c["truth"] for c in gm_lore.cards(dossier, state, {"action": row["question"]}, 3 if cloud else 2)]
    answer = ask(ANSWER, payload, {"type": "object", "properties": {"answer": TEXT}, "required": ["answer"]}, 200).get("answer")
    answer = answer.strip()[:800] if isinstance(answer, str) else ""
    wrong = gm_lore.guard(dossier, row["phase"], answer, row["question"])[0]
    schema = {"type": "object", "properties": {"verdict": {"type": "string", "enum": VERDICTS}, "reason": TEXT}, "required": ["verdict", "reason"]}
    grade = ask(GRADE, {k: row[k] for k in ("question", "expected", "disqualifying")} | {"answer": answer}, schema, 120)
    verdict = grade.get("verdict") if grade.get("verdict") in VERDICTS and answer else "wrong"
    return {"question": row["question"], "answer": answer, "expected": row["expected"], "verdict": "wrong" if wrong else verdict,
            "reason": "Uses a word from another period: " + wrong[0] if wrong else str(grade.get("reason") or "")[:300],
            "total": len(questions), "next": n + 1 if n < len(questions) else None}
