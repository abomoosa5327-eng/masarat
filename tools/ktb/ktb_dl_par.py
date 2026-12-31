import asyncio, json, os, sys, time
from telethon import TelegramClient
API_ID=2040; API_HASH='b18441a1ff607e10a989891a5462e627'
N=int(sys.argv[1]); CONC=int(sys.argv[2]) if len(sys.argv)>2 else 6
OUT='/workspace/tg/ktb_pdfs'; os.makedirs(OUT, exist_ok=True)
L=json.load(open('/workspace/tg/ktb_ledger.json'))
cand=[i for i in L['items'] if i['status'] in ('pending','dl_failed') and (i.get('size') or 0)>=800000]
cand.sort(key=lambda i: i.get('size') or 0)
todo=cand[:N]
async def main():
    c=TelegramClient('/workspace/tg/hossam', API_ID, API_HASH); await c.connect()
    ents={}; sem=asyncio.Semaphore(CONC); t0=time.time(); got=[0]
    async def one(it):
        p=os.path.join(OUT, it['id']+'.pdf')
        exp=it.get('size') or 0
        if os.path.exists(p) and os.path.getsize(p)>=max(10000, exp*0.99):
            it['status']='downloaded'; return
        if os.path.exists(p) and os.path.getsize(p)<max(10000, exp*0.99):
            try: os.remove(p)
            except Exception: pass
        if it['channel'] not in ents: ents[it['channel']]=await c.get_entity(it['channel'])
        async with sem:
            try:
                msgs=await c.get_messages(ents[it['channel']], ids=[it['msg']])
                m=msgs[0] if msgs else None
                if not m or m.document is None: raise RuntimeError('no doc')
                await c.download_media(m, file=p)
                it['status']='downloaded'; got[0]+=1
                json.dump(L, open('/workspace/tg/ktb_ledger.json','w'), ensure_ascii=False, indent=1)
                print('OK',it['id'],round(os.path.getsize(p)/1e6,1),'MB',flush=True)
            except Exception as e:
                it['status']='dl_failed'; it['error']=type(e).__name__+':'+str(e)[:80]
                json.dump(L, open('/workspace/tg/ktb_ledger.json','w'), ensure_ascii=False, indent=1)
                print('FAIL',it['id'],it['error'],flush=True)
    await asyncio.gather(*[one(i) for i in todo])
    dt=time.time()-t0
    sz=sum(os.path.getsize(os.path.join(OUT,i['id']+'.pdf')) for i in todo if os.path.exists(os.path.join(OUT,i['id']+'.pdf')))
    json.dump(L, open('/workspace/tg/ktb_ledger.json','w'), ensure_ascii=False, indent=1)
    print('got',got[0],'secs',round(dt),'MBps',round(sz/1e6/max(dt,1),2),flush=True)
asyncio.run(main())
