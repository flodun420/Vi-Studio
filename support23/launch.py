import os,sys,subprocess as sp, time,json,shutil,http.client,fcntl
from pathlib import Path
root=Path(__file__).resolve().parents[1]
os.chdir(root)
sys.path.insert(0,str(root))
from backend.app import default_data_dir
from backend.vi_ops import diagnostics,probe,SERVICES
home=default_data_dir();home.mkdir(parents=True,exist_ok=True)
def error(msg):
    if shutil.which('kdialog'):sp.run(['kdialog','--error',msg])
    sys.exit(msg)
if '--diagnose' in sys.argv:
    print(diagnostics(home,[],{n:probe(n) for n in SERVICES}))
    print(home/'diagnostics/Vi-Diagnostic.zip')
    if shutil.which('dolphin'):sp.Popen(['dolphin','--select',str(home/'diagnostics/Vi-Diagnostic.zip')])
    sys.exit()
lock=(home/'launch.lock').open('a')
try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
except BlockingIOError:sys.exit()
url='http://127.0.0.1:8776'
def call(start=False):
    c=http.client.HTTPConnection('127.0.0.1',8776,timeout=2)
    try:
        if start:c.request('POST','/api/launcher',b'{}',{'X-Vi-Launch':(home/'launcher-token').read_text(),'Content-Type':'application/json'})
        else:c.request('GET','/api/build')
        return json.loads(c.getresponse().read(1024)).get('build')=='vi-studio-23'
    except (OSError,ValueError,http.client.HTTPException,AttributeError):return False
    finally:c.close()
if not call():
    p=sp.Popen([sys.executable,'backend/app.py'],cwd=root,env=dict(os.environ,VI_STUDIO_PORT='8776'),start_new_session=True,stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
    for _ in range(60):
        if call():break
        if p.poll() is not None:break
        time.sleep(.2)
if not call() or not call(True):error('Could not start Vi Studio R2.3. Check port 8776 and restart the previous server.')
if shutil.which('brave-browser'):args=['brave-browser']
elif shutil.which('flatpak') and not sp.run(['flatpak','info','com.brave.Browser'],stdout=sp.DEVNULL,stderr=sp.DEVNULL).returncode:args=['flatpak','run','com.brave.Browser']
else:args=[]
sp.Popen(args+['--app='+url,'--new-window'] if args else ['xdg-open',url],start_new_session=True)
