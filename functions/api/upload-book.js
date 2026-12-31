// رفع كتاب المستخدم إلى archive.org — لا يُخزَّن أي ملف على كلاود فلير
import { json, clean, currentUser } from './_utils.js';

const MAX = 45 * 1024 * 1024; // 45MB

// عدّ الصفحات من بايتات PDF (بدون مكتبات خارجية)
function countPages(bytes) {
  const s = new TextDecoder('latin1').decode(bytes);
  let pages = 0;
  const re = /\/Type\s*\/Page(?![s\w])/g;
  let m;
  while ((m = re.exec(s)) !== null) pages++;
  // احتياط: /Count في شجرة الصفحات
  let maxCount = 0;
  const re2 = /\/Count\s+(\d+)/g;
  while ((m = re2.exec(s)) !== null) {
    const n = Number(m[1]);
    if (n > maxCount && n < 100000) maxCount = n;
  }
  if (maxCount > pages) pages = maxCount;
  return pages;
}

function slugify(s, fallback) {
  const t = String(s || '').replace(/[\\/:*?"<>|#%{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
  return t || fallback;
}

export async function onRequestPost({ request, env }) {
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'سجّل الدخول أولًا لرفع كتابك.' }, 401);
  if (!env.IA_ACCESS || !env.IA_SECRET) return json({ error: 'خدمة الأرشيف غير مهيأة على الخادم.' }, 503);

  let form;
  try { form = await request.formData(); } catch (e) { return json({ error: 'تعذّر قراءة الملف.' }, 400); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return json({ error: 'اختر ملف PDF للكتاب.' }, 400);
  if (file.size > MAX) return json({ error: 'حجم الملف كبير: الحد ٤٥ ميجابايت.' }, 413);
  const buf = new Uint8Array(await file.arrayBuffer());
  const head = new TextDecoder('latin1').decode(buf.slice(0, 5));
  if (head !== '%PDF-') return json({ error: 'الملف ليس PDF صالحًا.' }, 400);

  const pages = countPages(buf);
  if (!pages || pages < 1) return json({ error: 'تعذّر عدّ صفحات الملف — تأكد أنه PDF سليم.' }, 422);

  const title = clean(form.get('title') || '', 140) || 'كتاب';
  const author = clean(form.get('author') || '', 90);
  const uid = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(user.id)));
  const tag = [...new Uint8Array(uid)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
  const ident = `masareen-user-${tag}`;
  const fname = `${slugify(title, 'book')}${pages}p.pdf`;

  const url = `https://s3.us.archive.org/${ident}/${encodeURIComponent(fname)}`;
  const meta = {
    'x-amz-auto-make-bucket': '1',
    'x-archive-meta-mediatype': 'texts',
    'x-archive-meta-collection': 'opensource',
    'x-archive-meta-language': 'ara',
    'x-archive-meta-title': `مقرءاتي الخاصة — ${title}`,
    'x-archive-meta-creator': author || clean(user.name || '', 60) || 'قارئ مسارين',
    'x-archive-meta-description': 'كتاب رفعه قارئ على منصة مسارين (مقرءاتي الخاصة).',
    'x-archive-queue-derive': '1',
    'authorization': `LOW ${env.IA_ACCESS}:${env.IA_SECRET}`,
    'content-type': 'application/pdf'
  };
  let res;
  try {
    res = await fetch(url, { method: 'PUT', headers: meta, body: buf });
  } catch (e) {
    return json({ error: 'تعذّر الوصول لأرشيف الإنترنت. حاول مرة أخرى.' }, 502);
  }
  if (!res.ok) {
    const t = (await res.text().catch(() => '')).slice(0, 160);
    return json({ error: 'رفض الأرشيف الملف.', detail: t, status: res.status }, 502);
  }
  return json({
    ok: true,
    identifier: ident,
    file: fname,
    pages,
    read_url: `https://archive.org/download/${ident}/page/n0_w1200.jpg`,
    details: `https://archive.org/details/${ident}`
  });
}
