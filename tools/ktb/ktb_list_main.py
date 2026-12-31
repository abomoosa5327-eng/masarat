import asyncio, json, re, sys
from telethon import TelegramClient
API_ID=2040; API_HASH='b18441a1ff607e10a989891a5462e627'
INDEX=json.load(open('/workspace/tg/ktb_index.json'))
def clean(t):
    t=t or ''
    t=re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', t)
    t=re.sub(r'https?://\S+','',t)
    t=re.sub(r'[*_`>#]+','',t)
    t=re.sub(r'[\u200b-\u200f\u202a-\u202e]','',t)
    t=re.sub(r'[ \t]+',' ',t)
    return t.strip()
async def main():
    c=TelegramClient('/workspace/tg/hossam', API_ID, API_HASH); await c.connect()
    same=sorted([r for r in INDEX if r['channel']=='ktbAlulamapdf' and r.get('msg')], key=lambda r:r['msg'])
    books=[]
    ent=await c.get_entity('ktbAlulamapdf')
    bounds=[]
    for i,rec in enumerate(same):
        end=same[i+1]['msg'] if i+1<len(same) else None
        bounds.append((rec['name'],rec['msg'],end))
    for name,start,end in bounds:
        n=0
        async for m in c.iter_messages(ent, min_id=start-1, max_id=(end-1 if end else None), reverse=True, limit=None):
            if m.document is not None and (m.document.mime_type or '').startswith('application/pdf'):
                books.append({'author':name,'channel':'ktbAlulamapdf','msg':m.id,'raw':clean(m.text)[:300],
                              'size':m.document.size,'mime':m.document.mime_type,
                              'fname':next((a.file_name for a in m.document.attributes if getattr(a,'file_name',None)),None)})
                n+=1
        print(name,'books',n,flush=True)
    json.dump({'books':books}, open('/workspace/tg/ktb_books_main.json','w'), ensure_ascii=False)
    print('TOTAL',len(books),'GB',round(sum(b['size'] for b in books)/1e9,1),flush=True)
asyncio.run(main())
