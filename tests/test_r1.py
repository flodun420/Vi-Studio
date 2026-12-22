import os, json, tempfile, subprocess, threading, unittest, io, shutil
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from unittest.mock import Mock
from backend.app import StudioServer,Handler,StudioState,bridge_intent

class Credentials:
    def get(self,name): return 'dummy'
    def available(self): return True

class Repair(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state=StudioState(temp.name, Credentials())
        # These command tests describe models that run on this computer.
        self.state.is_local_model=lambda name:True
        self.state.save_settings({'selected_model':'vi','model_tool_permissions':{'vi':dict(application_control=True,system_monitor=True)}})
        self.state.services=Mock()
        self.state.services.bridge_snapshot.return_value=({'gpu':{'gpu_usage_percent':37},'system':{'ram_used_percent':45}}, {})
        self.state.services.bridge_applications.return_value=[dict(name='Music Player',id='org.test.music',permission='full_control')]
        self.state.services.bridge_application_action.return_value={'application':'Music Player'}
        self.state.available_tools=lambda:dict(legacy_monitor_available=True)
        self.state.model_tool_ids=lambda name:[]
        self.streams=[]
        def upstream(req,timeout):
            self.streams.append(json.loads(req.data))
            return io.BytesIO(('data: '+json.dumps({'choices':[{'delta':{'content':'Response '+str(len(self.streams))}}]})+'\n\ndata: {"choices":[],"usage":{}}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n').encode())
        self.state.http_open=upstream
        server=StudioServer(('127.0.0.1',0),Handler)
        server.state=self.state
        self.cookie=server.browser_session.cookie().split(';')[0]
        self.url='http://127.0.0.1:'+str(server.server_port)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever,args=(.01,),daemon=True).start()
        self.chat=self.state.create_chat('vi')['id']
    def send(self,text,**kwargs):
        data=dict(chat_id=self.chat,model_id='vi',message=text,direct_bridge=True)
        data.update(kwargs)
        r=Request(self.url+'/api/chat/stream',json.dumps(data).encode(),{'Content-Type':'application/json','Origin':self.url,'Cookie':self.cookie})
        with urlopen(r,timeout=4) as resp:return resp.read().decode()
    def test_command(self):
        self.assertIn('accepted',self.send('Open Music Player.'))
        self.state.services.bridge_application_action.assert_called_once_with('dummy','org.test.music','open')
        self.assertFalse(self.streams)
    def test_denied(self):
        self.assertIn('permission',self.send('Open Music Player',model_id='other'))
        self.state.services.bridge_application_action.assert_not_called()
    def test_unknown(self):
        self.assertIn('exact application',self.send('Open unknown'))
        self.state.services.bridge_application_action.assert_not_called()
    def test_monitor(self):
        self.assertIn('37',self.send('Check my GPU usage'))
        self.assertFalse(self.streams)
        self.assertEqual(bridge_intent('Ouvre Spotify'),('open','spotify'))
        self.assertEqual(bridge_intent('What is my current CPU usage?'),('read','cpu'))
        self.assertIsNone(bridge_intent('Tell a story about opening Spotify'))
    def test_repeat(self):
        self.send('Open Music Player')
        mid=self.state.get_chat(self.chat)['messages'][-1]['id']
        with self.assertRaises(HTTPError) as error:self.send('',operation='regenerate',message_id=mid)
        self.assertEqual(error.exception.code,409)
        self.state.services.bridge_application_action.assert_called_once()
    def test_regen(self):
        self.send('Hello')
        mid=self.state.get_chat(self.chat)['messages'][-1]['id']
        self.assertIn('Response 2',self.send('',operation='regenerate',message_id=mid,confirmed_repeat=True))
        self.assertEqual(self.streams[-1]['tool_ids'],['vi_system_monitor'])
        self.assertEqual(len(self.state.get_chat(self.chat)['messages'][-1]['versions']),2)
    @unittest.skipUnless(shutil.which('node'),'Requires Node')
    def test_ui(self):
        self.send('Hello')
        subprocess.run(['node','tests/r1.cjs',self.url,self.chat],check=True,timeout=10)
        self.assertEqual(len(self.streams),3)
        self.assertEqual(len(self.state.list_chats()),2)
