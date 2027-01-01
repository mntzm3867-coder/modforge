import re,base64,io,zipfile,os,sys,subprocess,shutil,time,functools,threading,http.server
from playwright.sync_api import sync_playwright
target=sys.argv[1]; l,m=target.split('-',1); root=os.getcwd(); JS=open('gen.js').read()
H=functools.partial(http.server.SimpleHTTPRequestHandler,directory=root+'/site'); H.log_message=lambda *a:None
srv=http.server.ThreadingHTTPServer(('127.0.0.1',3999),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
res='/tmp/res/'+target; os.makedirs(res,exist_ok=True); work='/tmp/work/testall'
summary=open(res+'/summary.txt','a')
def say(x): print(x,flush=True); summary.write(x+'\n'); summary.flush()
with sync_playwright() as p:
    b=p.chromium.launch()
    def gen(only):
        g=b.new_page(); g.goto('http://localhost:3999/'); g.wait_for_function('window.MF16_ENGINE')
        g.evaluate('MF16_ENGINE.fetchLoaderMeta()')
        r=g.evaluate(JS,[l,m,only]); g.close(); return r
    kinds=['addon']
    start=time.time()
    for k in kinds:
        if time.time()-start>90*60: say(k+' NOTRUN'); continue
        try: r=gen(k)
        except Exception as e: say(f'{k} GENERR {str(e)[:200]}'); continue
        if 'zip' not in r: say(f"{k} UNSUPPORTED {(r.get('skipped') or {}).get(k) or r.get('problems')}"[:300]); continue
        if r.get('problems'): say(f"{k} SITEWARN {r['problems'][:2]}"[:300])
        # reuse the gradle workspace between cards
        if os.path.isdir(work):
            for f in os.listdir(work):
                if f not in ('.gradle',): 
                    q=os.path.join(work,f); shutil.rmtree(q) if os.path.isdir(q) else os.remove(q)
        os.makedirs(work,exist_ok=True); zipfile.ZipFile(io.BytesIO(base64.b64decode(r['zip']))).extractall(work)
        for f in ('/tmp/build.log','/tmp/server.log'):
            if os.path.exists(f): os.remove(f)
        # المودات الأصلية وهمية بالاختبار، فنشيل الاعتمادية عليها
        fj=work+'/src/main/resources/fabric.mod.json'
        if os.path.exists(fj):
            import json; j=json.load(open(fj)); [j['depends'].pop(x,None) for x in ('A','B')]; json.dump(j,open(fj,'w'))
        for t in ('mods.toml','neoforge.mods.toml'):
            tp=work+'/src/main/resources/META-INF/'+t
            if os.path.exists(tp):
                x=open(tp).read().split('[[dependencies.'); open(tp,'w').write('[[dependencies.'.join([x[0]]+[b for b in x[1:] if not re.search(r'modId\s*=\s*"[AB]"',b)]))
        shutil.rmtree('/tmp/res/testall',ignore_errors=True)
        c=subprocess.run(['python3',root+'/ci.py',work],capture_output=True,text=True,timeout=2400)
        try: st=open('/tmp/res/testall/status.txt').read().strip()
        except Exception: st='CIERR '+c.stderr[-300:]
        say(f'{k} {st}')
        for n in ('build.log','server.log'):
            if os.path.exists('/tmp/res/testall/'+n) and ('FAIL' in st or 'TIMEOUT' in st): shutil.copy('/tmp/res/testall/'+n,f'{res}/{k}.{n}')
