import json,os,subprocess,urllib.parse,http.client,time
keys=dict(l.strip().split('=',1) for l in open(os.path.expanduser('~/.ia/keys')) if '=' in l)
AUTH=f"LOW {keys['access']}:{keys['secret']}"
OUT='/workspace/tg/ktb_pdfs'; COV='/workspace/tg/ktb_covers'; LED='/workspace/tg/ktb_ledger.json'
L=json.load(open(LED))
bad=[i for i in L['items'] if i['status']=='uploaded' and not i.get('verify',{}).get('ok')]
def put(ident,name,path,meta):
    size=os.path.getsize(path)
    h={'Authorization':AUTH}; h.update({k:urllib.parse.quote(v) for k,v in meta.items()}); h['Content-Length']=str(size)
    c=http.client.HTTPSConnection('s3.us.archive.org',timeout=300)
    c.putrequest('PUT', f"/{ident}/{urllib.parse.quote(name)}", skip_accept_encoding=True)
    for k,v in h.items(): c.putheader(k,v)
    c.endheaders()
    with open(path,'rb') as f:
        while True:
            ch=f.read(262144)
            if not ch: break
            c.send(ch)
    r=c.getresponse(); b=r.read().decode('utf-8','ignore')[:100]; c.close(); return r.status,b
fixed=0
for i in bad:
    p=os.path.join(OUT,i['id']+'.pdf'); cv=os.path.join(COV,i['id'])
    if not os.path.exists(cv+'.jpg'):
        if not os.path.exists(p): print('missing pdf',i['id']); continue
        subprocess.run(['pdftoppm','-f','1','-l','1','-r','110','-jpeg','-jpegopt','quality=82','-singlefile',p,cv],capture_output=True,timeout=180)
    if not os.path.exists(cv+'.jpg'): print('no cover',i['id']); continue
    meta={'x-archive-meta-mediatype':'texts','x-archive-meta-collection':'opensource','x-archive-meta-language':'ara',
          'x-archive-meta-title':(i['title'] or i['id'])[:200],'x-archive-meta-creator':i.get('author') or 'غير معروف'}
    for att in range(3):
        st,b=put(i['archive'],'cover.jpg',cv+'.jpg',meta)
        if st==200:
            i['verify']={'ok':True,'files':(i.get('verify') or {}).get('files',0)+1,'text':'','text_bytes':0}; fixed+=1
            json.dump(L,open(LED,'w'),ensure_ascii=False,indent=1); print('cover ok',i['id'],flush=True); break
        if st in (503,429): time.sleep(5*(att+1)); continue
        print('fail',i['id'],st,b[:50]); break
json.dump(L,open(LED,'w'),ensure_ascii=False,indent=1)
print('covers fixed',fixed,'of',len(bad))
