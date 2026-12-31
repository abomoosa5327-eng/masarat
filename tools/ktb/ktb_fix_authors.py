import json,os,re,subprocess,collections
L=json.load(open('/workspace/tg/ktb_ledger.json'))
up=[i for i in L['items'] if i['status']=='uploaded']
NAMES=['ابن تيمية','ابن القيم','ابن كثير','الذهبي','ابن حجر','النووي','السيوطي','ابن حزم','ابن عبد البر',
 'محمد بن عبدالوهاب','ابن باز','ابن عثيمين','الألباني','السعدي','الشوكاني','ابن رجب','ابن قدامة','الحجاوي',
 'منصور البهوتي','مرعي الكرمي','ابن مفلح','الشافعي','أحمد بن حنبل','مالك بن أنس','أبو حنيفة','الطبري','القرطبي',
 'ابن أبي الدنيا','الغزالي','ابن الجوزي','شيخ الإسلام','ابن أمير الحاج','الشنقيطي','الأمين الشنقيطي','ابن عاشور',
 'الطحاوي','البخاري','مسلم','أبو داود','الترمذي','النسائي','ابن ماجه','الدارمي','البيهقي','اللالكائي','الآجري',
 'عبدالرحمن بن حسن','سليمان بن عبدالله','عبداللطيف بن عبدالرحمن','حمد بن عتيق','فيصل آل المبارك','عبدالله بن حميد',
 'صالح الفوزان','عبدالعزيز الراجحي','ربيع المدخلي','مقبل الوادعي','محمد أمان الجامي']
def txt(p,first=1,last=6):
    try:
        r=subprocess.run(['pdftotext','-f',str(first),'-l',str(last),p,'-'],capture_output=True,text=True,timeout=60)
        return r.stdout
    except Exception: return ''
sugg=[]
for i in up:
    a=(i.get('author') or '').strip(); pg=i.get('pages') or 0
    t=(i.get('title') or '').replace('_',' ')
    sus = (a=='ابن أبي الدنيا' and pg>250)
    if not sus: continue
    p='/workspace/tg/ktb_pdfs/'+i['id']+'.pdf'
    s=txt(p) if os.path.exists(p) else ''
    hits=collections.Counter({n:s.count(n) for n in NAMES if s.count(n)>=2})
    best=[n for n,_ in hits.most_common(3)]
    sugg.append({'id':i['id'],'title':t[:70],'pages':pg,'author':a,'in_title':best,'hits':dict(hits.most_common(3))})
json.dump(sugg,open('/workspace/tg/author_suspects.json','w'),ensure_ascii=False,indent=1)
print('suspects',len(sugg))
for s in sugg[:8]: print(' ',s['id'],s['pages'],s['title'][:40],'->',s['hits'])
