"""GM 14.2 integration. Only the external model provider is simulated."""
from http.client import HTTPConnection
import json
from pathlib import Path
import subprocess
from threading import Thread
import unittest
from unittest.mock import Mock, patch

from backend import app, common, game_master, gm_local, gm_scene

ROOT = Path(__file__).resolve().parents[1]


class GameMaster(unittest.TestCase):
    def test_browser_engine(self):
        subprocess.run(["node", "tests/gm_live.cjs"], cwd=ROOT, check=True, timeout=15)

    def test_model_cannot_write_mechanics(self):
        proposal = {"skill": "stealth", "dc": "moderate", "stakes": "Alarm", "total": 20}
        context = {"rules": {"skills": ["stealth"], "difficulty": {"moderate": 12}}}
        with patch.object(game_master, "local_ollama", side_effect=self.local):
            self.result.update(check=proposal, hp=999, credits=1000000, dice=[20])
            result = app.game_master_call(dict(self.request, context=context))
            self.assertEqual(result["check"], dict(skill="stealth", dc="moderate", stakes="Alarm"))
            self.assertFalse({"hp", "credits", "dice"} & result.keys())
            for key in ["skill", "dc", "stakes"]:
                self.result["check"] = dict(proposal, **{key: ""})
                self.assertIsNone(app.game_master_call(dict(self.request, context=context))["check"])

    def setUp(self):
        self.request = dict(op="turn", model="local", context={})
        self.result = dict(narration="The door opens.", choices=["Wait", "Look", "Enter", "Leave"])
        self.reason = "stop"

    def local(self, path, body=None, **options):
        if path == "/api/tags":
            return {"models": [{"name": "local"}]}
        assert path == "/api/chat"
        return {"message": {"content": json.dumps(self.result)}, "done_reason": self.reason}

    def start_api(self):
        server = app.StudioServer(("127.0.0.1", 0), app.Handler)
        server.state = Mock()
        server.state.credentials.mode = "test"
        thread = Thread(target=server.serve_forever, kwargs={"poll_interval": .03}, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(thread.join, 2)
        self.addCleanup(server.shutdown)
        provider = patch.object(game_master, "local_ollama", side_effect=self.local)
        self.addCleanup(provider.stop)
        provider.start()
        self.server = server

    def post(self, status=200, **values):
        conn = HTTPConnection(*self.server.server_address, timeout=3)
        try:
            conn.request("POST", "/api/game-master", json.dumps(dict(self.request, **values)),
                         {"Content-Type": "application/json", "Cookie": self.server.browser_session.cookie().split(";")[0], "Origin": f"http://127.0.0.1:{self.server.server_port}"})
            r = conn.getresponse()
            body = json.loads(r.read())
            self.assertEqual(r.status, status, body)
            return body
        finally:
            conn.close()

    def test_turn_route(self):
        self.start_api()
        self.assertEqual(self.post()["choices"], [])
        self.assertEqual(self.post(400, model="missing")["error"]["code"], "gm_model")
        self.assertEqual(self.post(400, context={"x": "a"*24001})["error"]["code"], "gm_context")
        self.reason = "length"
        self.assertEqual(self.post(502)["error"]["code"], "gm_turn")
        self.reason = "stop"
        self.result["choices"] = ["1", "2", "3", "4"]
        self.assertEqual(self.post()["choices"], [])

    def test_scene_cleanup(self):
        self.start_api()
        self.result["narration"]="world.location: Nar Shaddaa world.environment: The crowd scatters. What will you do? 1. Run. 2. Fight."
        self.assertEqual(self.post()["narration"],"The crowd scatters.")
        self.result["narration"]="You access the terminal. Do you"
        self.assertEqual(self.post()["narration"],"You access the terminal.")
        self.result["narration"]="You pass checkpoint 1. Patrols move on."
        self.assertEqual(self.post()["narration"],self.result["narration"])

    def test_dialogue(self):
        self.start_api()
        line="For a lead like this, fifty thousand credits. " * 7
        self.result.update(narration='Jaxx nods. "' + line.strip() + '”',
                           dialogue=[dict(npc="Jaxx",line=line[:245])]*2)
        result=self.post()
        self.assertEqual(result["narration"],"Jaxx nods.")
        self.assertEqual(result["dialogue"],[dict(npc="Jaxx",line=line.strip())])

    def test_contradictions(self):
        self.start_api()
        cases=[
            ("The merchant, Silas, walks away.",dict(recentSpeakers=[dict(name="Jaxx",intro="Jaxx, a gruff merchant with a cybernetic eye")])),
            ("A Krogan patrol arrives.",dict(setting="Star Wars")),
            ("You fire, the blaster bolt slamming against his chest.",dict(resolution=dict(outcomes=[dict(skill="blasters",hit=False)]))),
            ("They spot you.",dict(resolution=dict(outcomes=[dict(skill="stealth",hit=True)])))]
        for narration,ctx in cases:
            self.result["narration"]=narration
            self.assertEqual(self.post(502,context=ctx)["error"]["code"],"gm_conflict")
        self.result["narration"]="The guards search the alley. You remain hidden."
        self.assertEqual(self.post(context=ctx)["narration"],self.result["narration"])

    def test_free_action(self):
        self.start_api()
        del self.result["choices"]
        with patch.object(game_master, "local_ollama", side_effect=self.local) as model:
            for ctx in ({"opening": True}, {"action":"I ask about Xylos", "previous":[["", "Rain falls."]]}):
                self.assertEqual(self.post(context=ctx)["choices"], [])
                req=model.call_args.args[1]
                self.assertNotIn("choices", req["format"]["required"])
                self.assertNotIn("choices", req["format"]["properties"])
                self.assertNotIn("choices", req["messages"][0]["content"])
                self.assertEqual(json.loads(req["messages"][1]["content"]),ctx)

    def test_no_repeat(self):
        self.start_api()
        ctx={"previous":[["", "THE DOOR opens."]],"action":"Enter"}
        self.assertEqual(self.post(502,context=ctx)["error"]["code"], "gm_repeat")
        with patch.object(game_master, "local_ollama") as model:
            def respond(path, body=None, **kw):
                result=self.local(path, body, **kw)
                if path == "/api/chat":
                    self.result["narration"]="Inside stands a guard."
                return result
            model.side_effect=respond
            self.assertEqual(self.post(context=ctx)["narration"],"Inside stands a guard.")


    def test_local_retry(self):
        self.start_api()
        self.reason = "length"
        with patch.object(game_master, "local_ollama") as provider:
            def respond(path, body=None, **kw):
                result = self.local(path, body, **kw)
                if path == "/api/chat":
                    self.reason = "stop"
                return result
            provider.side_effect = respond
            self.assertEqual(self.post()["choices"], [])
            calls = [x for x in provider.call_args_list if x.args[0] == "/api/chat"]
            self.assertEqual(len(calls), 2)
            self.assertEqual(calls[-1].args[1]["options"]["num_predict"], 128)
            self.assertEqual(list(calls[-1].args[1]["format"]["properties"]),["check","narration"])
            self.assertEqual([c.args[1]["options"]["num_ctx"] for c in calls],[4096,4096])

    def test_hot_window(self):
        self.start_api()
        with patch.object(game_master, "local_ollama", side_effect=self.local) as model:
            for ctx in ({"setting":"Star Wars","opening":True}, {"action":"Talk."},
                        {"action":"Ask about the ship.", "journal":[["note","y"*300]]*10}):
                self.post(context=ctx)
                body=model.call_args.args[1]
                self.assertEqual(body["options"]["num_ctx"],4096)
                self.assertEqual(body["keep_alive"],"15m")
                self.assertEqual(body["options"]["num_predict"],256 if ctx.get("opening") else 192)
                self.assertNotIn("world",body["format"]["properties"])
                self.assertLess(len(body["messages"][0]["content"]),1400)
                self.assertEqual(body["format"]["required"],["check","narration"])

    def test_budget_and_state(self):
        self.start_api()
        ctx = dict(character="Scout",action="Take cover.", inventory=[["Medpac",2]],
                   vitality=9, boundaries=dict(lines="test"), directorInstructions=["Quiet."],
                   campaignMemory=dict(pinned=["Jaxx is a merchant."], recent=[{"text":"x"*400}]*24),
                   resolution=dict(outcomes=[dict(hit=False,skill="blasters")]),
                   worldState=dict(location="Docks",npcs=[{"name":"Jaxx"}]),
                   journal=[["note","x"*320]]*8,previous=[["a","b"*600]]*2,
                   rules=dict(skills=["stealth"],difficulty={"moderate":12}))
        original=json.dumps(ctx)
        data=gm_local.compact(ctx)
        self.assertEqual(json.dumps(ctx),original)
        for key in ["inventory","boundaries","vitality","rules","resolution","action","directorInstructions"]:
            self.assertEqual(data[key],ctx[key])
        self.assertEqual(data["campaignMemory"]["pinned"],ctx["campaignMemory"]["pinned"])
        self.assertLess(len(json.dumps(data)),len(original)//2)
        with patch.object(game_master, "local_ollama",side_effect=self.local) as model:
            self.post(context=ctx)
            self.post(400,context={"action":"x"*13000})
            self.assertEqual(sum(call.args[0]=="/api/chat" for call in model.call_args_list),1)

    def test_recover_complete_fields(self):
        self.start_api()
        for content in ('{"narration":"The door opens.","check":null}',
                        '{"narration":"The door opens.","check":null,"world":{"location":"invalid',
                        '{"narration":"The door opens.","check":null,"dialogue":[{"npc":"X"'):
            def capped(path, body=None, **kw):
                if not body:
                    return self.local(path)
                return dict(message={"content":content}, done_reason="length",load_duration=523000000,
                            eval_count=50,prompt_eval_count=510,eval_duration=2500000000)
            with patch.object(game_master, "local_ollama",side_effect=capped):
                result=self.post()
            self.assertEqual(result["world"],{})
            self.assertEqual(result["dialogue"],[])
            self.assertEqual(len(result["gmStats"]),1)
            row=result["gmStats"][0]
            self.assertEqual(row["outcome"],"recovered")
            self.assertEqual(row["loadMs"],523)
            self.assertEqual(row["generationMs"],2500)
            self.assertNotIn("opens",str(row))

    def test_preserve_roll(self):
        self.start_api()
        self.reason="length"
        self.result["check"]={"skill":"tech","dc":"easy","stakes":"Alarm"}
        ctx={"rules":{"skills":["tech"],"difficulty":{"easy":10}}}
        result=self.post(context=ctx)
        self.assertEqual(result["check"],self.result["check"])
        self.assertEqual(len(result["gmStats"]),1)
        self.result["check"]["dc"]="wrong"
        self.assertEqual(len(self.post(502,context=ctx)["gmStats"]),2)

    def test_no_invented_endings(self):
        self.start_api()
        for raw in ('{"narration":"He opens', '{"narration":"Rain falls.","check":{"skill":"ste',
                    '{"narration":"Do you","check":null}', '{"narration":"Rain falls.","check":null,"narration":"x'):
            def partial(path, body=None, **kw):
                return self.local(path) if not body else dict(message={"content":raw},done_reason="length")
            with patch.object(game_master, "local_ollama",side_effect=partial):
                failure=self.post(502)
                self.assertEqual([x["outcome"] for x in failure["gmStats"]],["limit","limit"])

    def test_no_retry_for_timeout(self):
        self.start_api()
        def timeout(path,body=None,**kw):
            if not body:
                return self.local(path)
            raise app.AppError(504,"gm_timeout","Ollama timed out.")
        with patch.object(game_master, "local_ollama",side_effect=timeout):
            result=self.post(504)
            self.assertEqual(len(result["gmStats"]),1)
            self.assertEqual(result["gmStats"][0]["outcome"],"error")

    def test_human_gm_route(self):
        self.start_api()
        player = dict(name="Lina", concept="Scout", personality="Bold", goal="Escape",
                      bio="Pilot", classId="scout", species="Human")
        self.result = {"players": [player]}
        ctx = dict(count=1, classes=[["scout", "Scout"]], species=["Human"])
        self.assertEqual(self.post(op="players", context=ctx), self.result)
        self.post(502, op="players", context=dict(ctx, species=["Elf"]))
        decision = dict(choice=4, action="I signal for help", reason="Storm")
        self.result = {"decisions": [decision]}
        ctx = dict(count=1, choices=[])
        self.assertEqual(self.post(op="player_decision", context=ctx), self.result)
        decision["choice"] = 0
        self.post(502, op="player_decision", context=ctx)
        ctx["choices"] = ["Run", "Talk", "Listen", "Hide"]
        picked = self.post(op="player_decision", context=ctx)
        self.assertEqual(picked["decisions"][0]["action"], "Run")
        decision.update(choice=4, action="Hide")
        self.post(502, op="player_decision", context=ctx)

    def test_recorded_effects_local_and_cloud(self):
        self.start_api()
        ctx = dict(action="take cover", resolution=dict(action="take cover", effects=["Cover +2"], outcomes=[], success=True))
        self.post(context=ctx)
        self.assertIn("Cover +2", str(game_master.local_ollama.call_args))
        name = "models/gemini-3.5-flash-lite"
        self.server.state.fetch_models.return_value = [dict(id=name, name=name)]
        with patch.object(game_master, "gm_cloud_reply", return_value=self.local("/api/chat")) as cloud:
            self.post(context=ctx, provider="gemini", model=name)
            self.assertIn("Cover +2", str(cloud.call_args))
            self.assertIn("Recorded effects", str(cloud.call_args))

    def test_continuation_prompt(self):
        self.start_api()
        ctx=dict(continuing=True,action="Continue the current scene. No player action.", previous=[["Wait","The door shakes."]])
        self.post(context=ctx)
        self.assertIn("Continue from the last line", str(game_master.local_ollama.call_args))
        name="models/gemini-3.5-flash-lite"
        self.server.state.fetch_models.return_value=[dict(id=name,name=name)]
        with patch.object(game_master, "gm_cloud_reply",return_value=self.local("/api/chat")) as cloud:
            self.post(context=ctx,provider="gemini",model=name)
            self.assertIn("Continue from the last line",str(cloud.call_args))

    def test_cloud_route_with_stub(self):
        self.start_api()
        name = "models/gemini-3.5-flash-lite"
        self.server.state.fetch_models.return_value = [dict(id=name, name=name)]
        with patch.object(game_master, "gm_cloud_reply", return_value=self.local("/api/chat")):
            result = self.post(provider="gemini", model=name)
        self.assertEqual(result["narration"], self.result["narration"])
        self.assertEqual(result["choices"],self.result["choices"])
        self.assertNotIn("gmStats",result)


    def test_short_recovery(self):
        self.start_api()
        ctx={"rules":{"skills":["tech"],"difficulty":{"easy":10}}}
        check=dict(skill="tech",dc="easy",stakes="Alarm")
        for raw in ('"The lock resists. The terminal blinks and', '"The lock resists. He says \\"Wait. We',
                    '"The lock resists. The terminal blinks"}'):
            content='{"check":'+json.dumps(check)+',"narration":'+raw
            def partial(path, body=None, **kw):
                return self.local(path) if not body else dict(message={"content":content},done_reason="length")
            with patch.object(game_master, "local_ollama",side_effect=partial):
                result=self.post(context=ctx)
            self.assertEqual(result["narration"],"The lock resists.")
            self.assertEqual(result["check"],check)
            self.assertEqual([r["outcome"] for r in result["gmStats"]],["recovered"])

    def test_no_partial_quotes_or_missing_checks(self):
        for raw in ('{"check":null,"check":null,"narration":"The door is open."}',
                    '{"check":null,"narration":"The door is open but',
                    '{"check":null,"narration":"He says \\"Guards are coming. We',
                    '{"narration":"The door opens. Someone',
                    '{"check":null,"narration":"They spoke to Dr. Jones'):
            with self.assertRaises(ValueError):
                gm_local.decode(dict(message={"content":raw},done_reason="length"),{})

    def test_delta_and_resolved_action(self):
        self.start_api()
        self.result.update(check=dict(skill="tech",dc="easy",stakes="Alarm"),
                           speech=[dict(npc="Jaxx",line="Take this.")],
                           updates=dict(key="Pass", faction="Guild",location="Quay",
                                        npc=dict(name="Jaxx",attitude="wary"),hp=999,clock=5))
        ctx=dict(worldState=dict(keys=["Chip"]),resolution=dict(outcomes=[dict(skill="tech",hit=True)]),
                 rules=dict(skills=["tech"],difficulty={"easy":10}))
        result=self.post(context=ctx)
        self.assertIsNone(result["check"])
        self.assertEqual(result["dialogue"],[dict(npc="Jaxx",line="Take this.")])
        self.assertEqual(result["world"],dict(keys=["Chip","Pass"],factions=["Guild"],
                         location="Quay",npcs=[dict(name="Jaxx",attitude="wary")]))
        self.assertEqual(len(result["gmStats"]),1)
        self.assertEqual(gm_local.world_delta({"key":"Chip"},ctx),{})
        raw='{"check":null,"narration":"The door opens.","updates":{"location":"Dock","key":"Ha'
        recovered=gm_local.decode(dict(message={"content":raw},done_reason="length"),ctx)
        self.assertNotIn("world",recovered)

    def test_ollama_error_privacy(self):
        import io
        from urllib.error import HTTPError
        original=app.local_ollama
        self.start_api()
        for detail, category in (("CUDA out of memory","memory"),("runner crashed","runner"),
                                 ("CUDA failure","gpu"),("invalid format","format"),
                                 ("context length exceeded","context"),("other","unknown")):
            body=io.BytesIO(json.dumps({"error":{"message":detail+" private story"}}).encode())
            def send(path, payload=None, **kw):
                if not payload:
                    return self.local(path)
                return original(path,payload,**kw)
            with patch.object(game_master, "local_ollama",side_effect=send),patch.object(common, "build_opener") as opener:
                opener.return_value.open.side_effect=HTTPError("local",500,"failure",{},body)
                result=self.post(502)
            self.assertTrue(body.closed)
            self.assertNotIn("private story",str(result))
            self.assertIn("HTTP 500",result["error"]["message"])
            self.assertEqual([r["diagnosis"] for r in result["gmStats"]],[category])

    def test_ship_obstacle(self):
        self.start_api()
        ctx=dict(action="I approach the nearest merchant",character="Pilot",
                 previous=[["","You stand on the bridge of the cruiser. A klaxon blares."]])
        self.result.update(narration="You fire at the merchant.",world=dict(location="Market"),
                           dialogue=[dict(npc="Merchant",line="Hi.")])
        result=self.post(context=ctx,technical=True)
        self.assertIn("no merchant",result["narration"])
        self.assertEqual((result["world"],result["dialogue"],result["check"]),({},[],None))
        self.assertEqual(result["gmTrace"][-1]["status"],"obstacle")
        self.assertEqual(len(result["gmStats"]),1)
        ctx["previous"][0][1]+=" A merchant stands beside you."
        self.result.update(narration="The merchant steps back.")
        self.assertIn("steps back",self.post(context=ctx)["narration"])

    def test_player_intent(self):
        self.start_api()
        for action, bad in (("I refuse the deal.","You accept the deal."),
                            ("I ask for help.","You fire at the guard."),
                            ("I observe.","Pilot stood in the doorway."),
                            ("Je refuse.","Tu acceptes la proposition.")):
            self.result.update(narration=bad)
            result=self.post(502,context=dict(action=action,character="Pilot"),technical=True)
            self.assertEqual(result["error"]["code"],"gm_conflict")
            self.assertEqual(len(result["gmStats"]),2)
            self.assertEqual(result["gmTrace"][-1]["status"],"conflict")

    def rejected(self, action, narration):
        return bool(gm_scene.review(dict(action=action, character="Pilot"), narration, [])[3])

    def test_the_narrator_cannot_undo_a_refusal(self):
        for action, *scenes in (
                ("Je décline la proposition.", "Tu acceptes le marché."), ("Non merci.", "Tu paies le marchand.", "Tu lui donnes les crédits."),
                ("Je refuse.", "Tu signes le contrat.", "Vous signez le contrat.", "Tu l’acceptes.", "Il sourit. Finalement, tu acceptes."),
                ("I decline.", "You sign the contract.", "You shake on it.", "You reluctantly accept the deal.", "You accept that deal."),
                ("Je ne signe pas.", "Tu signes le contrat."), ("Je pars sans payer.", "Tu paies le marchand."),
                ("I can't accept this.", "You accept the deal."), ("Je refuse de rester.", "Tu acceptes de rester."),
                ("Je refuse de tirer.", "Tu tires.", "Tu lui tires dessus.", "Tu tires sur le garde.", "Tu ouvres le feu."),
                ("Je ne tire pas.", "Vous tirez.", "Tu tires une rafale."), ("I hold my fire.", "You open fire.", "You shoot the guard.", "Pilot shoots."),
                ("I don't shoot, I talk to him.", "You fire at him."), ("J'observe.", "Tu tires sur le garde.")):
            for narration in scenes:
                with self.subTest(action=action, narration=narration):
                    self.assertTrue(self.rejected(action, narration))

    def test_a_good_scene_after_a_refusal_is_kept(self):
        for action, *scenes in (
                ("Je refuse.", "Si tu acceptes, il te paiera.", "Il attend que tu signes.", "Le marchand accepte ton refus.", "Tu n'acceptes pas.",
                 "« Tu acceptes », dit-il.", "Il insiste. Tu acceptes, oui ou non ?", "Tu donnes un coup de poing sur la table.", "Tu donnes une réponse sèche."),
                ("I refuse.", "He waits until you sign.", "Do you accept?", "“You accept,” he says.", "The price you pay is his anger.",
                 "He wonders whether you agree.", "You sign to him to wait.", "Unless you pay, he stays.", "You never accept.", "You pay him no attention.",
                 "You accept nothing."),
                ("Je ne réponds pas à sa question.", "Tu paies ton verre."),
                ("Je refuse de tirer.", "Le garde tire. Tu recules.", "Tu ne tires pas.", "Tu tires une chaise vers toi.", "Tu tires doucement la porte.", "Tu tires profit du bruit.", "Avant que tu tires, il fuit."),
                ("Je tire sur le garde", "Tu tires."), ("J'ouvre le feu.", "Tu ouvres le feu."), ("Je ne parle pas, je tire.", "Tu tires."),
                ("Je ne tire pas.", "Tu donnes un coup d'épaule dans la porte."), ("Je refuse de payer, je tire", "Tu tires."),
                ("Je refuse de payer mais je signe", "Tu signes le contrat."), ("Je ne dors pas, je paie le garde.", "Tu paies le garde."),
                ("I refuse to wait, I talk to the vendor.", "You pay the vendor two coins."), ("Je ne refuse pas le marché.", "Tu acceptes le marché."),
                ("Le marchand refuse, je paie le double.", "Tu paies le double."), ("I start the ship.", "You fire up the engines.")):
            for narration in scenes:
                with self.subTest(action=action, narration=narration):
                    self.assertFalse(self.rejected(action, narration))

    def test_technical_combat(self):
        self.start_api()
        ctx=dict(action="I shoot.",resolution=dict(outcomes=[
            dict(skill="blasters",target="Opponent 1",hit=True,damage=5,hpAfter=1),
            dict(skill="Counterattack",hit=True,hpAfter=13)]))
        self.result.update(narration="Opponent 1 retaliates, dealing 5 damage to the vessel.",
                           world={"location":"New ship"})
        result=self.post(context=ctx,technical=True)
        self.assertEqual(result["gmTrace"][-1]["status"],"combat")
        self.assertNotRegex(result["narration"],r"Opponent|vessel|\d")
        self.assertIn("You take a hit",result["narration"])
        self.assertEqual(result["world"],{})
        self.assertEqual(len(result["gmStats"]),1)
        self.result.update(narration="Your shot misses.")
        self.assertEqual(self.post(502,context=ctx)["error"]["code"],"gm_conflict")

    def test_unclosed_and_repeated(self):
        self.start_api()
        self.result.update(narration="The shields fail. The shields fail. “This is a trap")
        self.assertEqual(self.post()["narration"],"The shields fail.")
        self.result.update(narration="The officer says “The captain’s gone.”")
        self.assertEqual(self.post()["narration"],self.result["narration"])
        self.result.update(narration="Opponent 1 takes cover.")
        self.assertEqual(self.post()["narration"],"The opponent takes cover.")

    def test_speaker(self):
        self.start_api()
        self.result.update(narration="The price has doubled.", dialogue=[dict(npc="B",line="Who knows?")])
        ctx=dict(action="I ask him the price.",recentSpeakers=[dict(name="Jaxx")],
                 previous=[["","Jaxx holds up the chip."]])
        self.result["dialogue"][0]["npc"]="Silas"
        self.assertEqual(self.post(502,context=ctx)["error"]["code"],"gm_conflict")
        self.result["dialogue"][0]["npc"]="Jaxx"
        self.assertEqual(self.post(context=ctx)["dialogue"][0]["npc"],"Jaxx")

    def test_trace_both_providers_and_roles(self):
        self.start_api()
        name="models/gemini-3.5-flash-lite"
        self.server.state.fetch_models.return_value=[dict(name=name,id=name)]
        player=dict(name="Pilot",concept="Scout",personality="Brave",goal="Escape",
                    bio="Secret",classId="pilot",species="Human")
        for provider,model in [("gemini",name),("ollama","local")]:
            for op,content in [("models",{}),("turn",dict(narration="Secret.",choices=list("abcd"))),
                               ("players",dict(players=[player])),
                               ("player_decision",dict(decisions=[dict(action="Secret",reason="Rain",choice=4)]))]:
                self.result=content
                reply=dict(self.local("/api/chat"),usage=dict(prompt_tokens=82,completion_tokens=42))
                with patch.object(game_master, "gm_cloud_reply",return_value=reply):
                    r=self.post(op=op,context=dict(count=1,classes=[["pilot","Pilot"]],species=["Human"]),
                                model=model,provider=provider,technical=True)
                self.assertEqual(r["gmTrace"][0]["stage"],"catalog")
                self.assertNotIn("Secret",json.dumps(r["gmTrace"]))
                if op!="models" and provider=="gemini":
                    self.assertEqual(r["gmTrace"][1]["output"],42)
                if op in ("players","player_decision"):
                    self.assertEqual(r["gmTrace"][1]["stage"],"generation")

    def test_cloud_trace_error(self):
        self.start_api()
        name="models/gemini-3.5-flash-lite"
        self.server.state.fetch_models.return_value=[dict(name=name,id=name)]
        with patch.object(game_master, "gm_cloud_reply",side_effect=app.AppError(502,"gm_cloud","Upstream failure.")):
            result=self.post(502,provider="gemini",model=name,technical=True)
        self.assertEqual(result["gmTrace"][-1]["status"],"error")
        self.assertEqual(result["gmTrace"][-1]["stage"],"generation")

    def test_cloud_adapter_numeric_trace(self):
        import io
        self.start_api()
        name="models/gemini-3.5-flash-lite"
        self.server.state.fetch_models.return_value=[dict(name=name,id=name)]
        self.server.state.credentials.get.return_value="dummy"
        result={"choices":[{"message":{"content":json.dumps(self.result)},"finish_reason":"stop"}],
                "usage":{"prompt_tokens":70,"completion_tokens":12,"private":"never copy"}}
        self.server.state.http_open.return_value=io.BytesIO(json.dumps(result).encode())
        reply=self.post(provider="gemini",model=name,technical=True)
        self.assertEqual(reply["gmTrace"][1]["input"],70)
        self.assertEqual(reply["gmTrace"][1]["output"],12)
        self.assertNotIn("never copy",str(reply))
        self.assertNotIn("dummy",str(reply))
        self.assertEqual(self.server.state.http_open.call_count,1)

class CheckParity(unittest.TestCase):
    def test_vectors(self):
        rows = subprocess.check_output(["node","tests/gm_live.cjs","--vectors"],cwd=ROOT,text=True).splitlines()
        self.assertGreater(len(rows),2000)
        for line in rows:
            payload, expected = json.loads(line)
            self.assertEqual(app.gm_checks.resolve(payload),expected,payload)

    def test_service(self):
        server=app.StudioServer(("127.0.0.1",0),app.Handler)
        server.state=Mock()
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        for face,status in [(20,200),(21,400),(True,400)]:
            conn=HTTPConnection(*server.server_address,timeout=3)
            payload=dict(system="starwars",skill="stealth",modifier=3,faces=[face],dc=12)
            conn.request("POST","/api/game-master/check",json.dumps(payload),
                         {"Content-Type":"application/json","Cookie":server.browser_session.cookie().split(";")[0],"Origin":f"http://127.0.0.1:{server.server_port}"})
            r=conn.getresponse()
            result=json.loads(r.read())
            conn.close()
            self.assertEqual(r.status,status,result)
            if status==200:self.assertEqual(result,dict(total=23,degree="critical"))
