"""Hidden scenario, chapter summaries, the narrator exam, and the direct Claude provider. No real model is called."""
import base64
import io
import json
import re
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from backend import app, game_master, gm_claude, gm_dossiers, gm_exam, gm_plot
from tests.test_gm_period import COLD, EMPIRE, PERIODS, WAR, Requests, secrets

PLOT = {"truth": "The quartermaster sells the route lists to pay for her son.", "antagonist": {"name": "Sel Kavrin", "wants": "One last sale"},
        "clues": ["A ledger with two hands", "A child's ticket", "A locker that hums"], "falseLead": "The new guard asks too many questions."}


def decoded(text):
    return json.loads(base64.b64decode(text))


class Keys:
    def __init__(self, **keys):
        self.keys = keys

    def get(self, service):
        return self.keys.get(service)


class State:
    def __init__(self, *replies, **keys):
        self.credentials, self.replies, self.sent = Keys(**({"anthropic": "sk-ant-test"} if not keys else keys)), list(replies), []

    def http_open(self, request, timeout=10):
        self.sent.append(request)
        reply = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        if isinstance(reply, Exception):
            raise reply
        return io.BytesIO(reply)


def stream(content, stop="end_turn", model="claude-opus-5-6", **usage):
    events = [{"type": "message_start", "message": {"model": model, "usage": {"input_tokens": 100, "cache_read_input_tokens": 2000, "cache_creation_input_tokens": 400, "output_tokens": 1, **usage}}},
              {"type": "content_block_start", "index": 0, "content_block": {"type": "thinking", "thinking": ""}},
              {"type": "content_block_stop", "index": 0},
              {"type": "content_block_start", "index": 1, "content_block": {"type": "text", "text": ""}}]
    events += [{"type": "content_block_delta", "index": 1, "delta": {"type": "text_delta", "text": content[i:i + 7]}} for i in range(0, len(content), 7)]
    events += [{"type": "content_block_stop", "index": 1}, {"type": "message_delta", "delta": {"stop_reason": stop}, "usage": {"output_tokens": 500}}, {"type": "message_stop"}]
    return "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events).encode()


class Plot(Requests):
    def write(self, name, *replies, provider="ollama"):
        sent, queue = [], list(replies)

        def ollama(path, body=None, **options):
            if path == "/api/tags":
                return {"models": [{"name": "local"}]}
            sent.append(body)
            return {"message": {"content": json.dumps(queue.pop(0) if len(queue) > 1 else queue[0])}}

        start = game_master.game_master_call({"op": "start", "dossier": name, "hero": {"species": "Human", "class": "Smuggler"}, "log": []})["start"]
        with patch.object(game_master, "local_ollama", side_effect=ollama):
            result = game_master.game_master_call({"op": "plot", "model": "local", "dossier": name, "start": start,
                                                   "hero": {"species": "Human", "class": "Smuggler", "bio": "b" * 2400, "instructions": "c" * 800}})
        return result, sent

    def test_the_scenario_uses_secret_cards_and_fits_the_local_budget(self):
        for name in PERIODS:
            result, sent = self.write(name, PLOT)
            self.assertEqual(decoded(result["plot"]), PLOT)
            text = sent[0]["messages"][1]["content"]
            self.assertTrue(any(secret in json.loads(text)["secrets"] for _, secret in secrets(gm_dossiers.load(name))))
            self.assertLess(sum(len(m["content"]) for m in sent[0]["messages"]), 8600)

    def test_a_copied_secret_or_another_period_is_refused(self):
        secret = max((s for _, s in secrets(gm_dossiers.load(EMPIRE))), key=len)
        for bad in ({**PLOT, "truth": "Listen. " + secret}, {**PLOT, "falseLead": "A stormtrooper asks questions."}, {**PLOT, "clues": []}, {"truth": 3}):
            result, sent = self.write(EMPIRE, bad, PLOT)
            self.assertEqual((decoded(result["plot"]), len(sent)), (PLOT, 2))
            with self.assertRaises(app.AppError) as caught:
                self.write(EMPIRE, bad)
            self.assertEqual(caught.exception.code, "gm_plot")
            self.assertNotIn(secret[:30], caught.exception.message)

    def test_play_shows_one_clue_at_a_time_and_never_the_file(self):
        plot = base64.b64encode(json.dumps(PLOT).encode()).decode()
        for turns, clue in ((0, 0), (9, 1), (500, 2)):
            _, sent = self.cloud(self.context(EMPIRE, plot=plot, turnsPlayed=turns))
            view = json.loads(sent[0][0][1]["content"])["plot"]
            self.assertEqual((view["clue"], view["found"]), (PLOT["clues"][clue], PLOT["clues"][:clue]))
            _, sent = self.local(self.context(EMPIRE, plot=plot, turnsPlayed=turns))
            view = json.loads(sent[0]["messages"][1]["content"])["plot"]
            self.assertEqual(sorted(view), ["antagonist", "clue"])
        for broken in ("x", "e30=", 4, None):
            _, sent = self.local(self.context(EMPIRE, plot=broken))
            self.assertNotIn("plot", json.loads(sent[0]["messages"][1]["content"]))

    def test_a_chapter_summary(self):
        scenes = [["I ask", "She answers."]] * 20
        with patch.object(game_master, "gm_catalog", return_value=(["cloud"], "hit")), \
                patch.object(game_master, "gm_cloud_reply", return_value={"message": {"content": '{"summary":"They met. A debt remains."}'}}) as reply:
            result = game_master.game_master_call({"op": "chapter", "provider": "gemini", "model": "cloud", "dossier": EMPIRE, "scenes": scenes}, object())
        self.assertEqual(result["summary"], "They met. A debt remains.")
        self.assertIn("She answers.", json.dumps(reply.call_args[0][2]))


class Exam(Requests):
    def ask(self, *replies, **data):
        sent, queue = [], list(replies)

        def ollama(path, body=None, **options):
            if path == "/api/tags":
                return {"models": [{"name": "local"}]}
            sent.append(body)
            return {"message": {"content": json.dumps(queue.pop(0))}}

        with patch.object(game_master, "local_ollama", side_effect=ollama):
            return game_master.game_master_call({"op": "exam", "model": "local", "dossier": EMPIRE, "n": 1, "withPeriod": True, **data}), sent

    def test_a_question_is_answered_then_graded(self):
        result, sent = self.ask({"answer": "Nobody knows."}, {"verdict": "right", "reason": "Matches."})
        question = gm_dossiers.load(EMPIRE)["exam"][0]
        self.assertEqual((result["question"], result["verdict"], result["total"], result["next"]), (question["question"], "right", 20, 2))
        first, second = (json.dumps(body, ensure_ascii=False) for body in sent)
        self.assertNotIn(question["expected"], first)
        self.assertIn(question["expected"], second.replace('\\\\"', '"').replace('\\"', '"'))
        self.assertEqual(self.ask({"answer": "x"}, {"verdict": "right", "reason": ""}, n=20)[0]["next"], None)

    def test_the_period_file_can_be_left_out(self):
        _, sent = self.ask({"answer": "x"}, {"verdict": "wrong", "reason": ""}, withPeriod=False)
        self.assertNotIn("lore", json.loads(sent[0]["messages"][1]["content"]))
        _, sent = self.ask({"answer": "x"}, {"verdict": "wrong", "reason": ""})
        self.assertIn("time", json.loads(sent[0]["messages"][1]["content"]))

    def test_a_word_from_another_period_is_always_wrong(self):
        result, _ = self.ask({"answer": "Two stormtroopers."}, {"verdict": "right", "reason": "ok"})
        self.assertEqual(result["verdict"], "wrong")

    def test_no_secret_card_helps_the_answer(self):
        for name in PERIODS:
            for n in range(1, 21):
                _, sent = self.ask({"answer": "x"}, {"verdict": "right", "reason": ""}, dossier=name, n=n)
                text = sent[0]["messages"][1]["content"]
                self.assertEqual([i for i, secret in secrets(gm_dossiers.load(name)) if json.dumps(secret, ensure_ascii=False)[1:-1] in text], [])

    def test_bad_requests(self):
        for bad in ({"dossier": "x"}, {"n": 0}, {"n": 21}, {"n": "1"}):
            with self.assertRaises(app.AppError):
                self.ask({"answer": "x"}, {"verdict": "right", "reason": ""}, **bad)


class Claude(Requests):
    SCENE = Requests.scene("The door opens.")

    def play(self, *replies, **extra):
        state = State(*replies)
        with patch.object(game_master, "gm_catalog", return_value=(["claude-opus-5-6"], "hit")):
            result = game_master.game_master_call({"op": "turn", "provider": "claude", "model": "claude-opus-5-6", "technical": True,
                                                   "context": self.context(EMPIRE, **extra)}, state)
        return result, state, [json.loads(r.data) for r in state.sent]

    def test_the_request(self):
        scenes = [["I look", "Rain."], ["I wait", "Night."]]
        result, state, bodies = self.play(stream(json.dumps(self.SCENE)), story=scenes, chapters=["They landed."])
        self.assertEqual(result["narration"], "The door opens.")
        request, body = state.sent[0], bodies[0]
        self.assertEqual(request.full_url, "https://api.anthropic.com/v1/messages")
        headers = {k.lower(): v for k, v in request.header_items()}
        self.assertEqual((headers["x-api-key"], headers["anthropic-version"], headers["anthropic-beta"]), ("sk-ant-test", "2026-10-21", "server-side-fallback-2026-07-01"))
        self.assertEqual((body["model"], body["fallbacks"], body["stream"]), ("claude-opus-5-6", "default", True))
        for name in ("temperature", "top_p", "thinking", "tools", "tool_choice"):
            self.assertNotIn(name, body)
        self.assertEqual([m["role"] for m in body["messages"]], ["user"])
        blocks = body["messages"][0]["content"]
        self.assertEqual([bool(b.get("cache_control")) for b in blocks], [False, False, True, False])
        self.assertIn("They landed.", blocks[0]["text"])
        self.assertIn("Night.", blocks[2]["text"])
        self.assertNotIn("Night.", blocks[3]["text"])
        self.assertTrue(body["system"][0]["cache_control"])

    def test_the_cached_part_does_not_move_between_turns(self):
        _, _, one = self.play(stream(json.dumps(self.SCENE)), story=[["a", "b"]], action="I sleep.")
        fight = {"action": "x", "success": False, "outcomes": [{"skill": "blasters", "hit": False}]}
        _, _, two = self.play(stream(json.dumps(self.SCENE)), story=[["a", "b"], ["c", "d"]], resolution=fight, callback="A datapad")
        self.assertEqual(one[0]["system"], two[0]["system"])
        self.assertEqual(one[0]["output_config"], two[0]["output_config"])
        strip = lambda blocks: [b["text"] for b in blocks]
        self.assertEqual(strip(one[0]["messages"][0]["content"])[:1], strip(two[0]["messages"][0]["content"])[:1])

    def test_the_schema_only_uses_what_the_api_accepts(self):
        _, _, bodies = self.play(stream(json.dumps(self.SCENE)))
        text = json.dumps(bodies[0]["output_config"]["format"]["schema"])
        self.assertIsNone(re.search(r"minItems|maxItems|minLength|maxLength|minimum|maximum", text))

        def walk(node):
            if isinstance(node, dict):
                if node.get("type") == "object":
                    self.assertIs(node["additionalProperties"], False)
                    self.assertEqual(sorted(node["required"]), sorted(node["properties"]))
                for value in node.values():
                    walk(value)
            elif isinstance(node, list):
                for value in node:
                    walk(value)
        walk(bodies[0]["output_config"]["format"]["schema"])

    def test_empty_optional_fields_are_dropped(self):
        scene = {**self.SCENE, "world": {"location": None, "objective": "Leave", "npcs": [{"name": "Vell", "goal": None}]}, "seed": None, "event": None, "deadline": None}
        result, _, _ = self.play(stream(json.dumps(scene)))
        self.assertEqual(result["world"]["objective"], "Leave")
        self.assertNotIn("location", result["world"])
        self.assertNotIn("goal", result["world"]["npcs"][0])

    def test_the_cost_of_a_turn(self):
        result, _, _ = self.play(stream(json.dumps(self.SCENE)))
        # 100 x $4 + 400 x $5 + 2000 x $0.20 + 500 x $20, per million tokens
        self.assertAlmostEqual(result["cost"], (400 + 2000 + 400 + 10000) / 1e6)

    def test_a_retry_adds_its_cost(self):
        bad = {**self.SCENE, "narration": "Two stormtroopers wait."}
        one = self.play(stream(json.dumps(self.SCENE)))[0]["cost"]
        result, _, bodies = self.play(stream(json.dumps(bad)), stream(json.dumps(self.SCENE)))
        self.assertEqual(len(bodies), 2)
        self.assertAlmostEqual(result["cost"], 2 * one)

    def test_stop_reasons(self):
        with self.assertRaises(app.AppError) as caught:
            self.play(stream("", stop="refusal"))
        self.assertEqual(caught.exception.code, "gm_refusal")
        result, _, bodies = self.play(stream("{", stop="schema_enforcement_failed"), stream(json.dumps(self.SCENE)))
        self.assertEqual(len(bodies), 2)
        with self.assertRaises(app.AppError):
            self.play(stream('{"narration":"The', stop="max_tokens"))

    def test_errors_never_show_the_key(self):
        for code, name in ((401, "gm_key"), (429, "gm_cloud"), (529, "gm_cloud"), (400, "gm_cloud")):
            error = HTTPError("https://api.anthropic.com", code, "x", {}, io.BytesIO(b'{"error":{"type":"t","message":"sk-ant-test"}}'))
            with self.assertRaises(app.AppError) as caught:
                self.play(error)
            self.assertEqual(caught.exception.code, name)
            self.assertNotIn("sk-ant", caught.exception.message)
        with patch.object(game_master, "gm_catalog", return_value=(["claude-opus-5-6"], "hit")), self.assertRaises(app.AppError) as caught:
            game_master.game_master_call({"op": "turn", "provider": "claude", "model": "claude-opus-5-6", "context": self.context(EMPIRE)}, State(b"", other="x"))
        self.assertEqual(caught.exception.code, "gm_key")

    def test_models_come_from_the_account(self):
        state = State(json.dumps({"data": [{"id": "claude-haiku-5-5"}, {"id": "claude-opus-5-6"}, {"id": "something-else"}]}).encode())
        result = game_master.game_master_call({"op": "models", "provider": "claude"}, state)
        self.assertEqual(result["models"], ["claude-haiku-5-5", "claude-opus-5-6"])
        self.assertEqual(state.sent[0].full_url, "https://api.anthropic.com/v1/models?limit=100")

    def test_no_fallback_for_haiku(self):
        body = gm_claude.body("claude-haiku-5-5", [{"role": "system", "content": "s"}, {"role": "user", "content": "u"}], {"type": "object", "properties": {}})
        self.assertNotIn("fallbacks", body)

    def test_live_text(self):
        drafts = []
        state = State(stream(json.dumps({**self.SCENE, "narration": 'She says "go". Rain falls.'})))
        with patch.object(game_master, "gm_catalog", return_value=(["claude-opus-5-6"], "hit")):
            game_master.game_master_call({"op": "turn", "provider": "claude", "model": "claude-opus-5-6", "context": self.context(EMPIRE)}, state, drafts.append)
        self.assertEqual(drafts[-1], 'She says "go". Rain falls.')
        self.assertTrue(all(b.startswith(a) for a, b in zip(drafts, drafts[1:])))

    def test_vault_accepts_the_key(self):
        import tempfile
        from pathlib import Path
        from backend.credentials import EncryptedCredentialVault
        with tempfile.TemporaryDirectory() as folder:
            vault = EncryptedCredentialVault(Path(folder) / "v")
            vault.create("a long test password")
            vault.put("anthropic", "sk-ant-test-123")
            vault.lock()
            vault.unlock("a long test password")
            self.assertEqual(vault.get("anthropic"), "sk-ant-test-123")


if __name__ == "__main__":
    unittest.main()
