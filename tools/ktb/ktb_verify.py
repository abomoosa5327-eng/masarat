import json,urllib.request,concurrent.futures as cf,sys
L=json.load(open('/workspace/tg/ktb_ledger.json'))
up=[i for i in L['items'] if i['status']=='uploaded']
def chk(i):
    try:
        d=json.load(urllib.request.urlopen(f"https://archive.org/metadata/{i['archive']}",timeout=40))
        fs={f['name']:(int(f.get('size') or 0)) for f in d.get('files',[])}
        txt=[n for n in fs if n.endswith('_djvu.txt')]
        return i, {'ok': ('book.pdf' in fs and 'cover.jpg' in fs), 'files':len(fs),
                   'text': txt[0] if txt else '', 'text_bytes': fs[txt[0]] if txt else 0}
    except Exception as e:
        return i, {'ok': False, 'err': type(e).__name__}
with cf.ThreadPoolExecutor(8) as ex:
    for i,v in ex.map(chk,up): i['verify']=v
json.dump(L,open('/workspace/tg/ktb_ledger.json','w'),ensure_ascii=False,indent=1)
ok=sum(1 for i in up if i.get('verify',{}).get('ok'))
txt=sum(1 for i in up if i.get('verify',{}).get('text'))
err=sum(1 for i in up if i.get('verify',{}).get('err'))
print(json.dumps({'checked':len(up),'ok':ok,'with_text':txt,'errors':err},ensure_ascii=False))
