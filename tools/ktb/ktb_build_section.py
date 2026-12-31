import json,re,collections
L=json.load(open('/workspace/tg/ktb_ledger.json'))
up=[i for i in L['items'] if i['status']=='uploaded']
authors=sorted({i.get('author','') for i in L['items'] if i.get('author')}, key=len, reverse=True)
def clean_title(t):
    t=(t or '').replace('.pdf','')
    t=t.replace('_',' ')
    t=re.sub(r'\s+',' ',t).strip()
    return t
out=[]; suspect=[]
for i in up:
    t=clean_title(i.get('title') or i.get('fname') or i['id'])
    a=(i.get('author') or '').strip()
    found=[x for x in authors if x and x in t and x!=a]
    if found:
        suspect.append((i['id'],a,found[0],t[:60]))
    out.append({'id':i['id'],'t':t,'a':a,'p':i.get('pages') or 0,
                'arch':i.get('archive'),'f':'book.pdf',
                'src':f"t.me/{i['channel']}/{i['msg']}"})
json.dump(out,open('/workspace/tg/section_books.json','w'),ensure_ascii=False,indent=0)
print('built',len(out),'| suspect-author',len(suspect))
for s in suspect[:10]: print(' ',s)
print('pages<20:',sum(1 for x in out if x['p']<20),'| pages>=100:',sum(1 for x in out if x['p']>=100))
