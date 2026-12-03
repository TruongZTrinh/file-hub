"""Emulator-only UI fixture helper; no physical-device commands. Requires ANDROID_HOME."""
import os,sys,subprocess,json,xml.etree.ElementTree as ET,urllib.request
from pathlib import Path
adb=Path(os.environ['ANDROID_HOME'])/'platform-tools/adb.exe'
def run(*args,binary=False):
 p=subprocess.run([str(adb),'-s','emulator-5580',*args],capture_output=True,timeout=35)
 if p.returncode: raise RuntimeError(p.stderr.decode(errors='replace'))
 return p.stdout if binary else p.stdout.decode(errors='replace').strip()
if run('shell','getprop','ro.kernel.qemu')!='1':raise RuntimeError('This helper only operates on its dedicated emulator.')
def nodes():
 run('shell','uiautomator','dump','/data/local/tmp/filehub-ui.xml')
 xml=run('shell','cat','/data/local/tmp/filehub-ui.xml')
 return [n.attrib for n in ET.fromstring(xml).iter('node')]
def click(text,long=False):
 import re
 for n in sorted(nodes(),key=lambda n:n.get("class") not in ["android.widget.Button","android.widget.ImageButton"]):
  if n.get('text','').casefold()==text.casefold() or n.get('content-desc','').casefold()==text.casefold():
   v=list(map(int,re.findall(r'\d+',n['bounds'])))
   if v[2]>v[0] and v[3]>v[1]:
    x,y=str((v[0]+v[2])//2),str((v[1]+v[3])//2)
    return run('shell','input','swipe',x,y,x,y,'900') if long else run('shell','input','tap',x,y)
 raise RuntimeError('Not visible: '+text)
def control(endpoint,body=None):
 cfg=json.loads(Path('.test-runtime/android-qa-control.json').read_text())
 req=urllib.request.Request('http://127.0.0.1:'+str(cfg['port'])+'/'+endpoint,data=json.dumps(body or {}).encode(),headers={'Authorization':'Bearer '+cfg['token'],'Content-Type':'application/json'})
 return json.loads(urllib.request.urlopen(req,timeout=20).read().decode())
mode=sys.argv[1]
if mode=='texts': print(json.dumps([{k:n.get(k) for k in ['text','content-desc','class','bounds','enabled']} for n in nodes() if n.get('text') or n.get('content-desc')],ensure_ascii=True,indent=2))
elif mode=='summary':print(json.dumps([n.get('text') or n.get('content-desc') for n in nodes() if n.get('text') or n.get('content-desc')]))
elif mode=='click':click(sys.argv[2])
elif mode=='longpress':click(sys.argv[2],True)
elif mode=='type':run('shell','input','text',sys.argv[2])
elif mode=='back':run('shell','input','keyevent','4')
elif mode=='down':run('shell','input','swipe','540','1900','540','650','400')
elif mode=='up':run('shell','input','swipe','540','650','540','1900','400')
elif mode=='screenshot':Path(sys.argv[2]).write_bytes(run('exec-out','screencap','-p',binary=True))
elif mode=='connectfixture':
 import re,time
 cfg=json.loads(Path('.test-runtime/android-qa-control.json').read_text())
 allnodes=nodes()
 own=next(n['text'] for n in allnodes if '10.0.2.15:' in n.get('text',''))
 port=re.search(r'10\.0\.2\.15:(\d+)',own).group(1)
 run('forward','tcp:'+port,'tcp:'+port)
 field=next(n['text'] for n in allnodes if n.get('class')=='android.widget.EditText')
 click(field);run('shell','input','keycombination','113','29');run('shell','input','text','10.0.2.2:'+str(cfg['device']['port']));run('shell','input','keyevent','4');click('Connect');time.sleep(2)
 print(json.dumps(control('connect',{'text':'127.0.0.1:'+port})))
elif mode=='confirmpairfixture':
 import re,time
 for attempt in range(20):
  codes=[n['text'] for n in nodes() if re.fullmatch(r'[A-F0-9]{4} [A-F0-9]{4} [A-F0-9]{4}',n.get('text',''))]
  host=control('state')
  if codes and host['pairs']:break
  time.sleep(.25)
 assert codes[0]==host['pairs'][0]['code'],'Pairing codes differ'
 click('Codes match');print(json.dumps(control('confirm',{'code':codes[0]})))
elif mode=='approvefixture':
 import time
 for attempt in range(60):
  state=control('state')
  if any(j['direction']=='in' and j['status']=='waiting' for j in state['jobs']):
   print(json.dumps(control('approve')));break
  time.sleep(.25)
 else:raise RuntimeError('No incoming fixture offer')
elif mode=='control':
 cfg=json.loads(Path('.test-runtime/android-qa-control.json').read_text())
 body=({"code":sys.argv[3]} if sys.argv[2]=="confirm" else {"text":sys.argv[3]}) if len(sys.argv)>3 else {}
 req=urllib.request.Request('http://127.0.0.1:'+str(cfg['port'])+'/'+sys.argv[2],data=json.dumps(body).encode(),headers={'Authorization':'Bearer '+cfg['token'],'Content-Type':'application/json'})
 print(urllib.request.urlopen(req,timeout=20).read().decode())
else:raise RuntimeError('Unknown QA helper command')
