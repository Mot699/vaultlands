import base64,json,subprocess,sys,time,urllib.request,os
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O='/tmp/vl/wk';os.makedirs(O,exist_ok=True)
subprocess.run(['npx','esbuild','test/webkit.ts','--bundle',f'--outfile={O}/w.js'],cwd=R,check=True,capture_output=True)
font=lambda n:base64.b64encode(open(f'{R}/fonts/{n}.woff2','rb').read()).decode()
open(O+'/i.html','w').write('<meta charset=utf-8><style>@font-face{font-family:"Vaultlands Caps";src:url(data:font/woff2;base64,%s)}@font-face{font-family:"Vaultlands Roman";src:url(data:font/woff2;base64,%s)}</style><canvas></canvas><script src=w.js></script>'%(font('IMFeENsc28P'),font('IMFeENrm28P')))
P=4477;d=subprocess.Popen(['xvfb-run','-a','WebKitWebDriver',f'--port={P}'],env={**os.environ,'WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS':'1','no_proxy':'*'})
op=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def call(m,u,b=None):
    r=urllib.request.Request(f'http://127.0.0.1:{P}'+u,method=m,data=None if b is None else json.dumps(b).encode(),headers={'Content-Type':'application/json'})
    try: return json.load(op.open(r,timeout=110))['value']
    except urllib.error.HTTPError as e: raise SystemExit(e.read()[:800])
try:
    time.sleep(2)
    s=call('POST','/session',{'capabilities':{'alwaysMatch':{'webkitgtk:browserOptions':{'binary':'/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser','args':['--automation']}}}});b='/session/'+s['sessionId'];print(s['capabilities'].get('browserName'),s['capabilities'].get('browserVersion'))
    call('POST',b+'/timeouts',{'script':100000});call('POST',b+'/url',{'url':'file://'+O+'/i.html'})
    run=lambda js:call('POST',b+'/execute/async',{'script':'const d=arguments[arguments.length-1];(async()=>{'+js+'})().then(d,e=>d("ERR "+(e.stack||e)))','args':[]})
    print(run('await Promise.all([document.fonts.load("20px \'Vaultlands Caps\'"),document.fonts.load("20px \'Vaultlands Roman\'")]);return navigator.userAgent'))
    print('screen ms',run('const r=screenMap("parchment");window.shot=document.querySelector("canvas").toDataURL("image/jpeg",.85);return r'));open(O+'/screen.jpg','wb').write(base64.b64decode(run('return shot').split(',')[1]))
    for n,a in (('free','null,"png","parchment"'),('a2','[594,420],"pdf","midnight"'),('p18','[609.6,457.2],"png","verdant"')):
        r=run(f'return await file({a})')
        if isinstance(r,str): print(n,r);continue
        open(f'{O}/{n}.{r["ext"]}','wb').write(base64.b64decode(r['data']));print(n,r['ms'],'ms',r['size'])
finally: d.terminate()
