import json, os, sys, subprocess, urllib.parse, http.client, re, time, threading, queue
keys=dict(l.strip().split('=',1) for l in open(os.path.expanduser('~/.ia/keys')) if '=' in l)
AUTH=f"LOW {keys['access']}:{keys['secret']}"
OUT='/workspace/tg/ktb_pdfs'; COV='/workspace/tg/ktb_covers'; LED='/workspace/tg/ktb_ledger.json'
os.makedirs(COV, exist_ok=True)
N=int(sys.argv[1]); CONC=int(sys.argv[2]) if len(sys.argv)>2 else 4
LOCK=threading.Lock()
def load(): return json.load(open(LED))
def save(L):
    with LOCK:
        json.dump(L, open(LED,'w'), ensure_ascii=False, indent=1)
def slug(s): return re.sub(r'-+','-',re.sub(r'[^\w\-]+','-',s)).strip('-').lower()[:60]
def pages(p):
    try:
        r=subprocess.run(['pdfinfo',p],capture_output=True,text=True,timeout=90)
        m=re.search(r'Pages:\s+(\d+)', r.stdout); return int(m.group(1)) if m else 0
    except Exception: return 0
def cover(p,out):
    try:
        subprocess.run(['pdftoppm','-f','1','-l','1','-r','110','-jpeg','-jpegopt','quality=82','-singlefile',p,out],capture_output=True,timeout=180)
        return os.path.exists(out+'.jpg')
    except Exception: return False
def put(ident,name,path,meta):
    size=os.path.getsize(path)
    h={'Authorization':AUTH}; h.update({k:urllib.parse.quote(v) for k,v in meta.items()}); h['Content-Length']=str(size)
    conn=http.client.HTTPSConnection('s3.us.archive.org', timeout=900)
    conn.putrequest('PUT', f"/{ident}/{urllib.parse.quote(name)}", skip_accept_encoding=True)
    for k,v in h.items(): conn.putheader(k,v)
    conn.endheaders()
    with open(path,'rb') as f:
        while True:
            ch=f.read(262144)
            if not ch: break
            conn.send(ch)
    r=conn.getresponse(); body=r.read().decode('utf-8','ignore')[:150]; conn.close()
    return r.status, body
L=load()
todo=[i for i in L['items'] if i['status']=='downloaded']
todo.sort(key=lambda i: i.get('size') or 0)
todo=todo[:N]
q=queue.Queue()
for it in todo: q.put(it)
stats={'ok':0,'fail':0}
def worker():
    while True:
        try: it=q.get_nowait()
        except queue.Empty: return
        p=os.path.join(OUT, it['id']+'.pdf')
        if not os.path.exists(p):
            it['status']='missing_file'; save(L); continue
        pg=it.get('pages') or pages(p)
        if pg<20:
            it['status']='bad_pdf'; it['error']='pages<20 (fragment)'; save(L); stats['fail']+=1; continue
        it['pages']=pg
        ident='ktb-'+slug(it['id']); it['archive']=ident
        cv=os.path.join(COV, it['id'])
        has_cov=cover(p,cv)
        meta={'x-amz-auto-make-bucket':'1','x-archive-meta-mediatype':'texts','x-archive-meta-collection':'opensource',
              'x-archive-meta-language':'ara','x-archive-meta-title':(it['title'] or it['id'])[:200],
              'x-archive-meta-creator':it['author'] or 'غير معروف','x-archive-meta-subject':'كتب العلماء; كتب إسلامية; PDF',
              'x-archive-meta-description':f"{it['title']} — {it['author']} | المصدر: t.me/{it['channel']}/{it['msg']} | {pg} صفحة.",
              'x-archive-queue-derive':'1'}
        st=0
        for att in range(5):
            st,body=put(ident,'book.pdf',p,meta)
            if st==200: break
            if st in (503,429) or 'SlowDown' in body: time.sleep(8*(att+1)); continue
            break
        if st!=200:
            it['status']='up_failed'; it['error']=f'{st} {body[:60]}'; save(L); stats['fail']+=1; continue
        if has_cov:
            for att in range(3):
                s2,b2=put(ident,'cover.jpg',cv+'.jpg',meta)
                if s2==200: it['has_cover']=True; break
                if s2 in (503,429) or 'SlowDown' in b2: time.sleep(6*(att+1)); continue
                break
        it['status']='uploaded'; save(L); stats['ok']+=1
        print('OK',it['id'],pg,'p',flush=True)
t0=time.time()
ths=[threading.Thread(target=worker) for _ in range(CONC)]
[t.start() for t in ths]; [t.join() for t in ths]
sz=sum(os.path.getsize(os.path.join(OUT,i['id']+'.pdf')) for i in todo if os.path.exists(os.path.join(OUT,i['id']+'.pdf')))
dt=time.time()-t0
print(json.dumps({'conc':CONC,'ok':stats['ok'],'fail':stats['fail'],'secs':round(dt),'MBps':round(sz/1e6/max(dt,1),2)},ensure_ascii=False))
