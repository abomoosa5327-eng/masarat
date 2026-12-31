import asyncio, json, os, sys
from telethon import TelegramClient
API_ID=2040; API_HASH='b18441a1ff607e10a989891a5462e627'
N=int(sys.argv[1]); OUT='/workspace/tg/ktb_pdfs'
os.makedirs(OUT, exist_ok=True)
L=json.load(open('/workspace/tg/ktb_ledger.json'))
items=L['items']
todo=[i for i in items if i['status']=='pending'][:N]
async def main():
    c=TelegramClient('/workspace/tg/hossam', API_ID, API_HASH); await c.connect()
    ents={}
    done=0
    for it in todo:
        p=os.path.join(OUT, it['id']+'.pdf')
        if os.path.exists(p) and os.path.getsize(p)>10000:
            it['status']='downloaded'; done+=1; continue
        if it['channel'] not in ents: ents[it['channel']]=await c.get_entity(it['channel'])
        try:
            msgs=await c.get_messages(ents[it['channel']], ids=[it['msg']])
            m=msgs[0] if msgs else None
            if not m or m.document is None: raise RuntimeError('no doc')
            await c.download_media(m, file=p)
            it['status']='downloaded'; done+=1
            print('OK',it['id'],round(os.path.getsize(p)/1e6,1),'MB',flush=True)
        except Exception as e:
            it['status']='dl_failed'; it['error']=type(e).__name__+':'+str(e)[:100]
            print('FAIL',it['id'],it['error'],flush=True)
    json.dump(L, open('/workspace/tg/ktb_ledger.json','w'), ensure_ascii=False, indent=1)
    print('downloaded',done,'of',len(todo),flush=True)
asyncio.run(main())
