import json,os,time,urllib.parse,http.client,subprocess
keys=dict(l.strip().split('=',1) for l in open(os.path.expanduser('~/.ia/keys')) if '=' in l)
AUTH=f"LOW {keys['access']}:{keys['secret']}"
LED='/workspace/tg/ktb_ledger.json'; OUT='/workspace/tg/ktb_pdfs'; COV='/workspace/tg/ktb_covers'
def put(ident,name,path,meta,tries=4):
    size=os.path.getsize(path); h={'Authorization':AUTH,'Content-Length':str(size)}
    h.update({k:urllib.parse.quote(v) for k,v in meta.items()})
    for a in range(tries):
        try:
            c=http.client.HTTPSConnection('s3.us.archive.org',timeout=600)
            c.putrequest('PUT', f"/{ident}/{urllib.parse.quote(name)}", skip_accept_encoding=True)
            for k,v in h.items(): c.putheader(k,v)
            c.endheaders()
            with open(path,'rb') as f:
                while True:
                    ch=f.read(262144)
                    if not ch: break
                    c.send(ch)
            r=c.getresponse(); r.read(); c.close()
            if r.status==200: return 200
        except Exception: pass
        time.sleep(6*(a+1))
    return 0
def has(ident,name):
    u=f"https://archive.org/download/{ident}/{name}"
    r=subprocess.run(['curl','-sL','-o','/dev/null','-w','%{http_code}','--max-time','40',u],capture_output=True,text=True)
    return r.stdout.strip()=='200'
L=json.load(open(LED))
bad=[i for i in L['items'] if i['status']=='uploaded' and not i.get('verify',{}).get('ok')]
print('to fix',len(bad),flush=True)
for it in bad:
    meta={'x-archive-meta-mediatype':'texts','x-archive-meta-collection':'opensource','x-archive-meta-language':'ara',
          'x-archive-meta-title':(it['title'] or it['id'])[:200],'x-archive-meta-creator':it.get('author') or 'غير معروف',
          'x-archive-meta-description':f"{it['title']} — {it.get('author','')} | المصدر: t.me/{it['channel']}/{it['msg']}"}
    cv=os.path.join(COV,it['id']+'.jpg'); p=os.path.join(OUT,it['id']+'.pdf')
    if not os.path.exists(cv) and os.path.exists(p):
        subprocess.run(['pdftoppm','-f','1','-l','1','-r','110','-jpeg','-jpegopt','quality=82','-singlefile',p,os.path.join(COV,it['id'])],capture_output=True,timeout=180)
    if has(it['archive'],'cover.jpg'):
        it['verify']={'ok':has(it['archive'],'book.pdf'),'files':0,'text':'','text_bytes':0}
        json.dump(L,open(LED,'w'),ensure_ascii=False,indent=1); print('already ok',it['id'],flush=True); continue
    st=put(it['archive'],'cover.jpg',cv,meta)
    time.sleep(3)
    ok=has(it['archive'],'cover.jpg')
    if not ok and os.path.exists(p):
        put(it['archive'],'book.pdf',p,meta); time.sleep(3); st=put(it['archive'],'cover.jpg',cv,meta); time.sleep(3); ok=has(it['archive'],'cover.jpg')
    it['verify']={'ok':ok,'files':0,'text':'','text_bytes':0}
    json.dump(L,open(LED,'w'),ensure_ascii=False,indent=1)
    print('fix',it['id'],'put',st,'cover_now',ok,flush=True)
