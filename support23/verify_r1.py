"""Isolated UI verification. Run from the project root."""
import sys, os, subprocess
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from test_r1 import Repair
t=Repair('test_command')
try:
    t.setUp()
    t.state.fetch_models=lambda:[{'id':'vi','name':'Vi'}]
    t.state.openwebui_health=lambda:{'status':'online'}
    import io
    original=t.state.http_open
    def fake(req,timeout):
        if req.full_url.endswith('/process/web/search'):
            return io.BytesIO(b'{"items":[{"link":"https://example.org/vi","title":"Test","snippet":"Example search"}]}')
        return original(req,timeout)
    t.state.http_open=fake
    t.state.delete_chat(t.chat)
    t.state.save_settings({'selected_model':'vi','watcher_enabled':False})
    subprocess.run([sys.argv[1],str(Path(__file__).with_name('r1-browser.cjs')),t.url],check=True,timeout=65)
    t.state.services.bridge_application_action.assert_called_once()
finally:
    t.doCleanups()
