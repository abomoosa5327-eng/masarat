import json,os,subprocess,sys,time,urllib.parse,http.client
keys=dict(l.strip().split('=',1) for l in open(os.path.expanduser('~/.ia/keys')) if '=' in l)
AUTH=f"LOW {keys['access']}:{keys['secret']}"
LED='/workspace/tg/ktb_ledger.json'; OCRS='/workspace/tg/ktb_ocr_state.json'; OUT='/workspace/tg/ktb_pdfs'; OCR='/workspace/tg/ocr'
os.makedirs(OCR,exist_ok=True)
BUDGET=int(sys.argv[1]) if len(sys.argv)>1 else 1800
os.environ['TESSDATA_PREFIX']='/workspace/tg/tessdata'
def put(ident,name,path):
    size=os.path.getsize(path)
    h={'Authorization':AUTH,'Content-Length':str(size),'x-archive-meta-mediatype':'texts'}
    c=http.client.HTTPSConnection('s3.us.archive.org',timeout=300)
    c.putrequest('PUT', f"/{ident}/{urllib.parse.quote(name)}", skip_accept_encoding=True)
    for k,v in h.items(): c.putheader(k,v)
    c.endheaders()
    with open(path,'rb') as f:
        while True:
            ch=f.read(262144)
            if not ch: break
            c.send(ch)
    r=c.getresponse(); r.read(); c.close(); return r.status
t0=time.time(); done=0
while time.time()-t0<BUDGET:
    L=json.load(open(LED))
    S=json.load(open(OCRS)) if os.path.exists(OCRS) else {}
    todo=[i for i in L['items'] if i['status']=='uploaded' and i['id'] not in S]
    todo.sort(key=lambda i: i.get('pages') or 99999)
    if not todo: break
    it=todo[0]
    p=os.path.join(OUT,it['id']+'.pdf')
    if not os.path.exists(p):
        S[it['id']]={'chars':-1}; json.dump(S,open(OCRS,'w'),ensure_ascii=False); continue
    out=os.path.join(OCR,it['id']+'.txt')
    try:
        subprocess.run(['ocrmypdf','--force-ocr','--sidecar',out,'-l','ara','--jobs','2',
                        '--output-type','pdf','--optimize','0',p,'/tmp/ocr_out.pdf'],
                       capture_output=True,timeout=3000,check=True)
        txt=open(out,encoding='utf-8',errors='ignore').read() if os.path.exists(out) else ''
        n=len(txt.strip()); up=False
        if n>200:
            up = (put(it['archive'], it['archive']+'_djvu.txt', out)==200)
        S[it['id']]={'chars':n,'up':up,'pages':it.get('pages')}
        json.dump(S,open(OCRS,'w'),ensure_ascii=False)
        print('OCR',it['id'],n,up,flush=True)
        done+=1
    except subprocess.TimeoutExpired:
        S[it['id']]={'chars':-2}; json.dump(S,open(OCRS,'w'),ensure_ascii=False); print('TIMEOUT',it['id'],flush=True)
    except Exception as e:
        S[it['id']]={'chars':-3,'err':str(e)[:80]}; json.dump(S,open(OCRS,'w'),ensure_ascii=False); print('ERR',it['id'],str(e)[:60],flush=True)
print('done',done,flush=True)
