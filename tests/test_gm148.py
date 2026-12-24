import unittest
from unittest.mock import Mock, patch
from backend import app, game_master, gm_local


class Generation(unittest.TestCase):
    def test_cloud_cache(self):
        state=Mock()
        state.credentials.get.return_value="dummy"
        state.fetch_models.return_value=[{"id":x} for x in ["acme::chat","acme::chat","embed","audio","gpt-4o"]]
        data=dict(op="models",provider="gemini",technical=True)
        def catalog(**opts):
            return app.game_master_call(dict(data,**opts),state)
        self.assertEqual(catalog()["models"],["acme::chat","gpt-4o"])
        self.assertEqual(catalog()["gmTrace"][0]["cache"],"hit")
        self.assertEqual(state.fetch_models.call_count,1)
        catalog(refresh=True)
        state.credentials.get.return_value="other"
        catalog()
        with patch.object(app.time,"monotonic",return_value=10**12):
            catalog()
        self.assertEqual(state.fetch_models.call_count,4)
        with patch.object(game_master,"gm_cloud_reply",return_value={"message":{"content":'{"narration":"The door opens.","choices":["Wait","Look","Enter","Leave"]}'}}) as cloud:
            for profile in ("Fast","Balanced","Immersive"):
                app.game_master_call(dict(data,op="turn",context={},model="acme::chat",profile=profile),state)
            self.assertEqual(len(set(c.args[2][0]["content"] for c in cloud.call_args_list)),3)
            with self.assertRaises(app.AppError):
                app.game_master_call(dict(data,op="turn",context={},model="unlisted"),state)
            self.assertEqual(cloud.call_count,3)

    def test_local(self):
        call=Mock(return_value={})
        for name,profile,cap in [("gemma3:4b","Balanced",192),("gemma3:4b","Fast",144),("gemma3:4b","Immersive",288),("qwen3:1.7b","Balanced",176)]:
            gm_local.generate(call,name,gm_local.prepare({},""),{},[],profile=profile)
            req=call.call_args.args[1]
            self.assertEqual(req["options"],dict(num_predict=cap,num_ctx=4096))
            self.assertEqual("think" in req,name.startswith("qwen3"))
        with self.assertRaises(app.AppError):
            app.game_master_call(dict(op="models",profile="other"))
