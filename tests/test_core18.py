import json
import unittest
from http.client import HTTPConnection
from threading import Thread
from unittest.mock import Mock
from backend import app, vi_core


class CoreTest(unittest.TestCase):
    def setUp(self):
        server = self.server = app.StudioServer(("127.0.0.1", 0), app.Handler)
        server.state = Mock()
        server.state.credentials.mode = "test"
        server.state.settings.return_value = {"watcher_enabled": False}
        server.state.entry_greeting.return_value = "Welcome back, Flo"
        self.origin = "http://127.0.0.1:" + str(server.server_port)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        Thread(target=server.serve_forever, args=(.02,), daemon=True).start()

    def request(self, method, path, **headers):
        conn = HTTPConnection(*self.server.server_address, timeout=3)
        try:
            conn.request(method, path, None if method == 'GET' else '{}', headers)
            response = conn.getresponse()
            return response.status, response.read(), response.getheader("Set-Cookie")
        finally:
            conn.close()

    def test_browser_session(self):
        status, _, cookie = self.request("GET", "/")
        self.assertEqual(status, 200)
        for flag in ("HttpOnly", "SameSite=Strict", "Path=/api/"):
            self.assertIn(flag, cookie)
        status, body, _ = self.request("GET", "/api/settings", Cookie=cookie.split(';')[0])
        self.assertEqual(status, 200)
        self.assertFalse(json.loads(body)["watcher_enabled"])
        self.assertEqual(self.request("GET", "/api/build")[0], 200)

    def test_api_guards(self):
        cookie = self.request("GET","/")[2].split(";")[0]
        for verb, path in [('GET','/api/settings'),('POST','/api/studio/quit'),('DELETE','/api/chats/demo')]:
            self.assertEqual(self.request(verb,path,Origin=self.origin)[0],401)
            self.assertEqual(self.request(verb,path,Cookie=cookie,Origin='http://localhost:3000')[0],403)
            self.assertEqual(self.request(verb,path,Cookie=cookie,Host='other.invalid')[0],403)
            self.assertEqual(self.request(verb,path,Cookie=cookie,**{'Sec-Fetch-Site':'cross-site'})[0],403)
            if verb != 'GET':
                self.assertEqual(self.request(verb,path,Cookie=cookie)[0],403)
        self.assertEqual(self.request('GET','/api/settings',Cookie=cookie+'wrong')[0],401)
        self.server.state.delete_chat.assert_not_called()

    def test_locked_session(self):
        self.server.state.credentials.mode='encrypted_vault'
        self.server.state.credentials.vault.exists=True
        self.server.state.credentials.vault.unlocked=False
        cookie=self.request('GET','/')[2].split(';')[0]
        self.assertEqual(self.request('GET','/api/settings',Cookie=cookie)[0],428)
        self.assertEqual(self.request('GET','/api/chat/access',Cookie=cookie)[0],200)

    def test_registry_and_permissions(self):
        items=vi_core.catalog()
        self.assertEqual(len(items),len({x['id'] for x in items}))
        table={'model_tool_permissions':{'m':{'system_monitor':True,'application_control':1}}}
        permission=vi_core.grants(table,'m')
        self.assertTrue(vi_core.allows(permission,'system.report'))
        for cap in ('application.open','application.close','unknown','go.writer'):
            self.assertFalse(vi_core.allows(permission,cap))
        self.assertFalse(any(vi_core.grants(table,'new').values()))

    def test_policy_change_during_turn(self):
        full = dict(application_control=True, system_monitor=True)
        for initial, current in [(full, {}), ({}, full)]:
            self.assertFalse(any(vi_core.effective(initial,current).values()))
        self.assertEqual(full, vi_core.effective(full,full))
