import asyncio, json, re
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
    c=TelegramClient('/workspace/tg/hossam', API_ID, API_HASH)
    await c.connect()
    books=[]
    # حدود كل مؤلف داخل نفس القناة
    same=[(i,r) for i,r in enumerate(INDEX) if r['channel']=='ktbAlulamapdf' and r.get('msg')]
    same.sort(key=lambda x:x[1]['msg'])
    for idx,(i,rec) in enumerate(same):
        start=rec['msg']
        end=same[idx+1][1]['msg'] if idx+1<len(same) else None
        ent=await c.get_entity(rec['channel'])
        n=0
        async for m in c.iter_messages(ent, min_id=start-1, max_id=(end-1 if end else None), reverse=True, limit=None):
            if m.document is not None and (m.document.mime_type or '').startswith('application/pdf'):
                books.append({'author':rec['name'],'channel':rec['channel'],'msg':m.id,
                              'raw':clean(m.text)[:300],'size':m.document.size,'mime':m.document.mime_type,
                              'fname':next((a.file_name for a in m.document.attributes if getattr(a,'file_name',None)),None)})
                n+=1
        rec['books_in_range']=n
        print(rec['name'],'range',start,'-',end,'books',n)
    for rec in INDEX:
        if rec['channel']=='ktbAlulamapdf': continue
        ent=await c.get_entity(rec['channel'])
        n=0
        if rec.get('msg'):
            # منشور فهرس داخل قناة أخرى: خد الكتب من نفس القناة كلها
            pass
        async for m in c.iter_messages(ent, limit=None):
            if m.document is not None and (m.document.mime_type or '').startswith('application/pdf'):
                books.append({'author':rec['name'],'channel':rec['channel'],'msg':m.id,
                              'raw':clean(m.text)[:300],'size':m.document.size,'mime':m.document.mime_type,
                              'fname':next((a.file_name for a in m.document.attributes if getattr(a,'file_name',None)),None)})
                n+=1
        rec['books_in_range']=n
        print(rec['name'],'channel books',n)
    seen=set(); uniq=[]
    for b in books:
        k=(b['channel'],b['msg'])
        if k in seen: continue
        seen.add(k); uniq.append(b)
    json.dump({'books':uniq}, open('/workspace/tg/ktb_books.json','w'), ensure_ascii=False)
    json.dump(INDEX, open('/workspace/tg/ktb_index.json','w'), ensure_ascii=False, indent=1)
    print('TOTAL',len(uniq),'GB',round(sum(b['size'] for b in uniq)/1e9,1))
asyncio.run(main())
