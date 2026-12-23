"""Vi Studio local service lifecycle and synthetic UI diagnostics."""
import io, json, os, sys, shutil, tempfile, time, threading, subprocess as sp, zipfile, re, secrets, http.client, wave
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

ROOT=Path(__file__).resolve().parents[1]
TOOLS=ROOT/'support23'
# The order of this table is the start-up order.
SERVICES={'Ollama':('vi-ollama',11434,'/api/tags'),'Open WebUI':('vi-webui',3000,'/health'),'Kokoro':('vi-kokoro',8880,'/v1/audio/voices'),'Whisper':('',0,''),'Vosk':('',0,''),'Vi Bridge':('',8765,'/system')}
# Seconds a service may take to answer. Open WebUI alone needs 24 to 36 s here, more on a cold disk.
CONTAINER_WAIT,SERVICE_WAIT,EAR_WAIT=180,30,10
GAVE_UP=('Container missing or Podman unavailable','Start failed')
def run(args,timeout=12):
    try:
        p=sp.run(args,stdin=sp.DEVNULL,stdout=sp.PIPE,stderr=sp.DEVNULL,timeout=timeout,text=True)
        return p.stdout.strip() if p.returncode==0 else None
    except (OSError,sp.TimeoutExpired,UnicodeError):return None

def silence():
    """Half a second of nothing: enough to make Open WebUI load its Whisper model."""
    out=io.BytesIO()
    with wave.open(out,'wb') as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(16000);w.writeframes(bytes(16000))
    return out.getvalue()

def probe(name, bridge_key=""):
    if name=='Whisper':return 'Loads inside Open WebUI'
    _,port,path=SERVICES[name]
    if not port:return 'Offline'
    c=http.client.HTTPConnection('127.0.0.1',port,timeout=1.5)
    try:
        c.request('GET',path,headers={'X-API-Key':bridge_key} if name=='Vi Bridge' and bridge_key else {})
        status=c.getresponse().status
        if status==200:return 'Online'
        if name=='Vi Bridge' and status==422 and not bridge_key:return 'Reachable · unlock vault or save Bridge key'
        if status in (401,403):return 'Reachable · auth required'
        return 'HTTP '+str(status)
    except (OSError,http.client.HTTPException):return 'Offline'
    finally:c.close()

def background(fn,*args):
    t=threading.Thread(target=fn,args=args,daemon=True);t.start();return t

def bridge_unit():
    return run(['systemctl','--user','show','vi-bridge.service','-p','LoadState','--value'])=='loaded'

def inspect(name):
    cid=SERVICES[name][0]
    if not cid:return run(['systemctl','--user','show','vi-bridge.service','-p','ActiveState','-p','InvocationID'])
    try:
        info=json.loads(run(['podman','container','inspect',cid]) or '[]')[0]
        state=info['State']
        return ' '.join((state['Status'],info.get('Id') or info['ID'],str(state['StartedAt'])))
    except (ValueError,TypeError,KeyError,IndexError):return None

class Manager:
    def __init__(self,home,server):
        self.home=Path(home);self.home.mkdir(exist_ok=True,parents=True)
        self.server=server;self.lock=threading.Lock();self.diaglock=threading.Lock()
        self.token=secrets.token_hex(32)
        self.save('launcher-token',self.token)
        self.status=dict.fromkeys(SERVICES,'Checking')
        self.owned={};self.proc=None;self.diag='Not run';self.errors=[];self.tabs=set();self.generation=0
        self.loaded=None;self.whisper_lock=threading.Lock()
        self.mode='keep'
        try:
            v=(self.home/'exit-mode').read_text().strip()
            if v in ('keep','owned','full'):self.mode=v
        except OSError:pass
    def save(self,key,value):
        with tempfile.NamedTemporaryFile('w',dir=self.home,delete=False) as f:f.write(value)
        os.replace(f.name,self.home/key)
    def probe(self,name):
        if name=='Vosk':return self.server.state.ear.service_status()
        if name=='Whisper':
            if self.probe('Open WebUI')!='Online':return 'Offline'
            return 'Online' if self.loaded==self.webui() else 'Not loaded'
        key=self.server.state.credentials.get('vi-bridge') or '' if name=='Vi Bridge' else ''
        return probe(name,key)
    def follow_ear(self):
        # The Listening switch and the Vi logos drive Vi Ear without this manager: read it live.
        if self.status['Vosk']!='Starting':self.status['Vosk']=self.probe('Vosk')
    def snapshot(self):
        self.follow_ear()
        return dict(services=self.status.copy(),diagnostics=self.diag,mode=self.mode,busy=self.lock.locked())
    def change(self,name,restart=False,wait=True):
        """Start a service. With wait=False, return the function that waits for it."""
        follow=self.launch(name,restart)
        if follow and wait:follow();return None
        return follow
    def launch(self,name,restart):
        if name=='Whisper':
            if restart:self.loaded=None
            self.status[name]='Starting'
            return self.load_whisper
        if name=='Vosk':
            ear=self.server.state.ear
            if restart:ear.stop()
            self.status[name]='Starting';ear.start()
            return lambda:self.settle(name,EAR_WAIT,.25)
        cid=SERVICES[name][0]
        self.status[name]='Checking'
        live=self.probe(name)
        if live!='Offline' and not restart:
            self.status[name]=live;return
        before=inspect(name)
        self.status[name]='Starting'
        if cid:
            if not before:self.status[name]='Container missing or Podman unavailable';return
            stopped=before.split()[0] in ('exited','created','configured','stopped')
            if stopped or restart:
                if run(['podman','start' if stopped else 'restart',cid],45) is None:
                    self.status[name]='Start failed';return
                now=inspect(name)
                if now and (stopped or self.owned.get(name)==before):self.owned[name]=now
        elif bridge_unit():
            stopped=before and ('ActiveState=inactive' in before or 'ActiveState=failed' in before)
            if run(['systemctl','--user','restart' if restart else 'start','vi-bridge.service'],40) is None:
                self.status[name]='Service failed';return
            now=inspect(name)
            if now and (stopped or self.owned.get(name)==before):self.owned[name]=now
        else:
            if self.proc and self.proc.poll() is None:
                if restart:
                    self.proc.terminate();self.proc.wait(timeout=8)
                else:self.status[name]=live;return
            elif live!='Offline':
                self.status[name]='External · restart manually';return
            try:
                path=Path((self.home/'bridge-path').read_text())
                if not path.is_absolute() or not path.is_file():raise OSError()
                if path.suffix=='.sh':args=['/bin/bash',str(path)]
                elif path.suffix=='.py':
                    py=next((path.parent/x/'bin/python' for x in ('.venv','venv') if (path.parent/x/'bin/python').is_file()),sys.executable)
                    args=[str(py),str(path)]
                elif path.suffix=='.desktop':args=['gio','launch',str(path)]
                else:raise OSError()
                self.proc=sp.Popen(args,cwd=path.parent,stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL,start_new_session=True)
                self.owned[name]=self.proc
            except OSError:self.status[name]='Choose Bridge launcher in Settings';return
        return lambda:self.settle(name,CONTAINER_WAIT if cid else SERVICE_WAIT,.75)
    def settle(self,name,budget,step):
        deadline=time.monotonic()+budget
        while True:
            live=self.probe(name)
            if live!='Offline' or time.monotonic()>=deadline:break
            time.sleep(step)
        self.status[name]=live
    def webui(self):
        return inspect('Open WebUI') or 'external'
    def load_whisper(self):
        """Whisper lives inside Open WebUI, which only loads it on its first recording."""
        deadline=time.monotonic()+CONTAINER_WAIT
        while self.probe('Open WebUI')!='Online':
            if time.monotonic()>=deadline or self.status['Open WebUI'] in GAVE_UP:self.status['Whisper']='Offline';return
            time.sleep(.75)
        if not self.whisper_lock.acquire(False):return
        try:
            container=self.webui()
            if self.loaded!=container:
                if not self.server.state.credentials.get('open-webui'):
                    self.status['Whisper']='Not loaded · unlock vault or save API key';return
                self.status['Whisper']='Starting'
                try:self.server.state.ear.transcribe(silence())
                except Exception:self.status['Whisper']='Load failed';return
                self.loaded=container
            self.status['Whisper']='Online'
        finally:self.whisper_lock.release()
    def unlocked(self):
        background(self.load_whisper)
    def stop(self,name,full):
        if name=='Whisper':      # it goes away with Open WebUI
            if full:self.loaded=None;self.status[name]='Offline'
            return
        if name=='Vosk':
            self.server.state.ear.stop();self.status[name]=self.probe(name);return
        cid=SERVICES[name][0]
        owned=self.owned.get(name)
        if not full and not owned:return
        if not cid and self.proc and self.proc.poll() is None:
            self.proc.terminate();self.proc.wait(timeout=8)
        elif cid or bridge_unit():
            if not full and (not isinstance(owned,str) or inspect(name)!=owned):return
            cmd=['podman','stop','--time','8',cid] if cid else ['systemctl','--user','stop','vi-bridge.service']
            run(cmd,25)
        self.status[name]=self.probe(name)
        if self.status[name]=='Offline':self.owned.pop(name,None)
    def boot(self,from_launcher):
        # The launcher starts the services, a restart keeps them. Vi Ear stays off either way.
        if from_launcher:self.jobs('start')
        else:self.status['Vosk']=self.probe('Vosk')
    def jobs(self,action,name=None):
        if not self.lock.acquire(False):return False
        def work():
            try:
                def guarded(k,fn):
                    try:return fn()
                    except Exception:self.status[k]='Operation failed'
                def one(k):
                    if action=='check':self.status[k]=self.probe(k)
                    else:self.stop(k,action=='full')
                names=[name] if name else list(SERVICES)
                if action in ('start','restart'):
                    if name=='Open WebUI':names.append('Whisper')
                    if not name:     # Vi Ear opens the microphone: only the user switches it on
                        names.remove('Vosk');self.status['Vosk']=self.probe('Vosk')
                    # Start commands go out one by one, in order; the waiting is done together.
                    waits=[(k,guarded(k,lambda k=k:self.change(k,action=='restart',wait=False))) for k in names]
                    waits=[(k,w) for k,w in waits if w]
                    with ThreadPoolExecutor(max_workers=len(SERVICES)) as pool:list(pool.map(lambda x:guarded(*x),waits))
                else:
                    with ThreadPoolExecutor(max_workers=len(SERVICES)) as pool:list(pool.map(lambda k:guarded(k,lambda:one(k)),names))
                if action in ('owned','full'):
                    if self.mode==action and not self.tabs:self.server.shutdown()
            finally:self.lock.release()
        background(work);return True
    def presence(self,tab,opening):
        if opening:self.tabs.add(tab)
        else:self.tabs.discard(tab)
        self.generation+=1
        gen=self.generation
        if self.tabs or opening or self.mode=='keep':return
        def later():
            time.sleep(6)
            if self.tabs or gen!=self.generation:return
            mode=self.mode
            if mode=='full' and run(['kdialog','--yesno','Stop all managed Vi services, including pre-existing containers?'],90) is None:return
            if mode in ('owned','full') and not self.tabs and gen==self.generation:self.jobs(mode)
        background(later)
    def download(self):
        import io
        self.follow_ear()
        raw=io.BytesIO()
        with zipfile.ZipFile(self.home/'diagnostics/Vi-Diagnostic.zip') as src,zipfile.ZipFile(raw,'w',zipfile.ZIP_DEFLATED) as dst:
            for n in src.namelist():
                data=src.read(n)
                if n=='summary.json':
                    summary=json.loads(data);summary.update(live_js=self.errors[:],services=self.status.copy())
                    data=json.dumps(summary,indent=2)
                dst.writestr(n,data)
        return raw.getvalue()
    def diagnose(self):
        if not self.diaglock.acquire(False):return
        self.diag='Running'
        self.follow_ear()
        def job():
            try:self.diag=diagnostics(self.home,self.errors,self.status)
            except Exception:self.diag='Report failed'
            finally:self.diaglock.release()
        background(job)
    def command(self,d):
        a=d.get('action');name=d.get('name')
        if a=='quit' and self.lock.locked():return {'busyExit':True}
        if a=='mode' and d.get('mode') in ('keep','owned','full'):
            self.save('exit-mode',d['mode']);self.mode=d['mode']
        elif a=='diagnose':self.diagnose()
        elif a=='choose':
            background(choose_bridge,self)
        elif a=='check':self.jobs('check')
        elif a in ('restart','start') and isinstance(name,str) and name in SERVICES and d.get('confirmed') is True:self.jobs(a,name)
        elif a=='retry':self.jobs('start')
        elif a=='quit' and d.get('confirmed') is True:
            if self.mode=='keep':background(self.server.shutdown)
            else:
                self.tabs.clear();self.jobs(self.mode)
        else:return {'invalid':True}
        return self.snapshot()

def choose_bridge(m):
    path=run(['kdialog','--getopenfilename',str(Path.home()),'*.sh *.py *.desktop|Vi Bridge launcher','--title','Select your trusted Vi Bridge launcher'],120)
    if path and Path(path).is_file() and Path(path).suffix in ('.sh','.py','.desktop'):
        m.save('bridge-path',path);m.jobs('start','Vi Bridge')
    else:m.status['Vi Bridge']='No launcher selected'

def diagnostics(home,errors,status):
    node=ROOT/'.tools/node/bin/node'
    env=dict(os.environ,NODE_PATH=str(ROOT/'node_modules'),PLAYWRIGHT_BROWSERS_PATH=str(ROOT/'.tools/ms-playwright'),PYTHONPATH='',PYTHONDONTWRITEBYTECODE='1')
    out=Path(home)/'diagnostics';out.mkdir(mode=0o700,parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        path=Path(d);env.update(VI_REPORT=d,VI_STUDIO_DATA_DIR=d,HOME=d,XDG_CONFIG_HOME=d,XDG_DATA_HOME=d)
        result='Chromium or Playwright unavailable'
        if node.is_file() and (ROOT/'node_modules/playwright').is_dir():
            try:
                p=sp.run([sys.executable,str(TOOLS/'verify_r1.py'),str(node)],cwd=ROOT,env=env,stdout=sp.DEVNULL,stderr=sp.DEVNULL,timeout=80)
                result='Passed' if not p.returncode else 'Browser checks failed'
            except sp.TimeoutExpired:result='Timed out'
            if not (path/'browser.json').exists():result='Browser runner unavailable or interrupted'
            elif not any(path.glob('*.png')):result='Chromium launch failed · no captures'
        with tempfile.NamedTemporaryFile(dir=out,delete=False) as tmp:
            with zipfile.ZipFile(tmp,'w',zipfile.ZIP_DEFLATED) as z:
                z.writestr('summary.json',json.dumps(dict(result=result,services=status,live_js=errors,scope='Isolated synthetic UI. No actual app launches, audio or AI requests.'),indent=2))
                for f in path.iterdir():
                    if re.fullmatch(r'(?:[0-9]+-[a-z]+\.png|browser\.json)',f.name) and not f.is_symlink():z.write(f,f.name)
        os.replace(tmp.name,out/'Vi-Diagnostic.zip')
    return result
