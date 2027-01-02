#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""يولّد data/counts.json من مصادر البيانات نفسها — يُشغَّل بعد كل نشر (كتب/صفحات/أعمال).

المصادر: data/uluma/index.json (عدّاد كتب العلماء والمؤلفين والصفحات)،
data/books.json + data/more.json (كتب المكتبة)، data/tarefi.json، data/pg.json (كتب لها صفحات).
counts.json مخرج مشتق — لا يُحرَّر يدويًا.
"""
import json, os
B = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')
def L(f):
    try:
        return json.load(open(os.path.join(B, f)))
    except Exception:
        return {}

ix = L('uluma/index.json'); uc = ix.get('counts') or {}
b = L('books.json'); m = L('more.json'); t = L('tarefi.json'); pg = L('pg.json')
lib = len(b.get('books', [])) + len(m.get('books', []))
w = L('works.json')
cnt = {}
for x in m.get('books', []):
    cnt[x.get('sec')] = cnt.get(x.get('sec'), 0) + 1
for x in b.get('books', []):
    cnt[x.get('section')] = cnt.get(x.get('section'), 0) + 1
out = {
    'uluma': uc.get('books', 0),
    'ulumaAuthors': uc.get('authors', 0),
    'ulumaPages': uc.get('pages', 0),
    'ulumaWithText': uc.get('withText', 0),
    'kids': cnt.get('kids', 0), 'manawaat': cnt.get('manawaat', 0), 'arba3iniyat': cnt.get('arba3iniyat', 0),
    'moreTotal': len(m.get('books', [])),
    'tarefi': len(t.get('books', [])),
    'lib': lib,
    'works': sum(len(a.get('books') or []) for a in (w.get('authors') or [])),
    'mokhtarat': 28,
    'withPages': len(pg),
}
out['books'] = out['lib'] + out['uluma']   # كل الكتب في المنصة = المكتبة + كتب العلماء
json.dump(out, open(os.path.join(B, 'counts.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(json.dumps(out, ensure_ascii=False))
