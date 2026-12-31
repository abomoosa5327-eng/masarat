import asyncio, json, re
from telethon import TelegramClient
API_ID=2040; API_HASH='b18441a1ff607e10a989891a5462e627'
INDEX=json.load(open('/workspace/tg/ktb_index.json'))
def clean(t):
    t=t or ''
    t=re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', t); t=re.sub(r'https?://\S+','',t)
    t=re.sub(r'[*_`>#]+','',t); t=re.sub(r'[\u200b-\u200f\u202a-\u202e]','',t)
    return re.sub(r'[ \t]+',' ',t).strip()
async def main():
    c=TelegramClient('/workspace/tg/hossam', API_ID, API_HASH); await c.connect()
    books=[]
    for rec in INDEX:
        if rec['channel']=='ktbAlulamapdf': continue
        ent=await c.get_entity(rec['channel'])
        n=0
        async for m in c.iter_messages(ent, limit=None):
            if m.document is not None and (m.document.mime_type or '').startswith('application/pdf'):
                books.append({'author':rec['name'],'channel':rec['channel'],'msg':m.id,'raw':clean(m.text)[:300],
                              'size':m.document.size,'mime':m.document.mime_type,
                              'fname':next((a.file_name for a in m.document.attributes if getattr(a,'file_name',None)),None)})
                n+=1
        print(rec['name'],'books',n,flush=True)
    json.dump({'books':books}, open('/workspace/tg/ktb_books_channels.json','w'), ensure_ascii=False)
    print('TOTAL',len(books),'GB',round(sum(b['size'] for b in books)/1e9,1),flush=True)
asyncio.run(main())
