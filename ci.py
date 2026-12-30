import yaml,subprocess,sys,os,glob,time,signal,re
d=sys.argv[1]; os.chdir(d)
wf=yaml.safe_load(open('.github/workflows/build.yml'))
steps=wf['jobs'][list(wf['jobs'])[0]]['steps']
gv=None; runs=[]
for s in steps:
    if 'setup-gradle' in s.get('uses',''): gv=(s.get('with') or {}).get('gradle-version')
    n=s.get('name','')
    if 'run' in s and 'Publish' not in n: runs.append((n,s['run']))
log=open('/tmp/build.log','w'); ok=True
for n,r in runs:
    r=re.sub(r'\$\{\{[^}]*\}\}','',r)
    print('== ',n,file=log,flush=True)
    if subprocess.run(['bash','-e','-c',r],stdout=log,stderr=log,timeout=1500).returncode: ok=False; break
jars=glob.glob('build/libs/*.jar')
res={'build':'OK' if ok and jars else 'FAIL','server':'-'}
if ok:
    for rd in ('run','runs/server'):
        os.makedirs(rd,exist_ok=True); open(rd+'/eula.txt','w').write('eula=true\n')
    g='./gradlew' if os.path.exists('gradlew') else 'gradle'
    sl=open('/tmp/server.log','w')
    p=subprocess.Popen([g,'runServer','--console=plain'],stdout=sl,stderr=sl,stdin=subprocess.PIPE,start_new_session=True)
    t=time.time(); res['server']='TIMEOUT'
    while time.time()-t<900:
        time.sleep(5); x=open('/tmp/server.log',errors='replace').read()
        if re.search(r'Done \([\d.,]+s\)!',x):
            time.sleep(15); res['server']='OK'; break
        if p.poll() is not None or 'Crash report' in x or 'Failed to start the minecraft server' in x: res['server']='FAIL'; break
    try: os.killpg(p.pid,signal.SIGKILL)
    except Exception: pass
out='/tmp/res/'+os.path.basename(d.rstrip('/')); os.makedirs(out,exist_ok=True)
open(out+'/status.txt','w').write(f"build={res['build']} server={res['server']}\n")
b=open('/tmp/build.log',errors='replace').read().splitlines()
if res['build']!='OK':
    e=[l for l in b if re.search(r'error:|^\* What went wrong|Exception:|FAIL|symbol:|location:',l)]
    open(out+'/build.log','w').write('\n'.join(e[:150]+['---']+b[-80:]))
if os.path.exists('/tmp/server.log'):
    s=open('/tmp/server.log',errors='replace').read().splitlines()
    e=[l for l in s if re.search(r'ERROR|Exception|Failed to|Couldn\'t|Missing|Caused by|Parsing error|Unknown registry|WARN.*testall',l)]
    open(out+'/server.log','w').write('\n'.join(e[:150]+['---']+s[-60:]))
print(res)
