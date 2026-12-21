"""Start Vi Studio and ask the existing service manager to start local services."""
import os,sys,time,json,subprocess,urllib.request,fcntl,shutil
from pathlib import Path
root=Path(__file__).resolve().parents[1]
url='http://127.0.0.1:8776'
home=Path.home()/'.local/state/vi-studio'
home.mkdir(parents=True,exist_ok=True)
lock=(home/'launch.lock').open('w')
fcntl.flock(lock,fcntl.LOCK_EX)
def live():
 try:
  with urllib.request.urlopen(url+'/api/build',timeout=1) as r:return json.load(r).get('build')=='vi-studio-23'
 except Exception:return False
def notify(message):
 if shutil.which('notify-send'):subprocess.run(['notify-send','Vi Studio',message])
 print(message)
folder=Path(os.environ.get('VI_STUDIO_DATA_DIR') or Path(os.environ.get('XDG_DATA_HOME') or Path.home()/'.local/share')/'vi-studio')
fallback=home/'original-bridge.desktop'
if fallback.is_file() and not (folder/'bridge-path').exists() and shutil.which('gio'):
 import socket
 try:
  with socket.create_connection(('127.0.0.1',8765),timeout=.5):pass
 except OSError:
  unit=shutil.which('systemctl')
  if not unit or subprocess.run([unit,'--user','show','vi-bridge.service','-p','LoadState','--value'],capture_output=True,text=True).stdout.strip()!='loaded':
   subprocess.run(['gio','launch',str(fallback)],timeout=15,check=False)
if not live():
 with (home/'launch.log').open('a') as log:
  proc=subprocess.Popen([sys.executable,'backend/app.py'],cwd=root,env=dict(os.environ,VI_START_SERVICES='1',VI_STUDIO_PORT='8776'),start_new_session=True,stdin=subprocess.DEVNULL,stdout=log,stderr=log)
 for i in range(100):
  if live():break
  if proc.poll()!=None:break
  time.sleep(.2)
else:
 try:
  folder=Path(os.environ.get('VI_STUDIO_DATA_DIR') or Path(os.environ.get('XDG_DATA_HOME') or Path.home()/'.local/share')/'vi-studio')
  token=(folder/'launcher-token').read_text().strip()
  req=urllib.request.Request(url+'/api/launcher',data=b'',headers={'X-Vi-Launch':token})
  with urllib.request.urlopen(req,timeout=4) as reply:reply.read()
 except Exception:notify('Studio is open. Check local services in Settings.')
if not live():
 notify('Startup failed. See '+str(home/'launch.log'));sys.exit(1)
def app_command():
 for name in ('brave-browser','brave','brave-browser-stable','com.brave.Browser'):
  exe=shutil.which(name)
  if exe:return [exe,'--app='+url]
 flatpak=shutil.which('flatpak')
 if flatpak and subprocess.run([flatpak,'info','com.brave.Browser'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:
  return [flatpak,'run','com.brave.Browser','--app='+url]
 for name in ('chromium','chromium-browser','google-chrome'):
  exe=shutil.which(name)
  if exe:return [exe,'--app='+url]
 notify('Brave not found. Opening Studio in your default browser.')
 return ['xdg-open',url]
subprocess.Popen(app_command(),start_new_session=True)
