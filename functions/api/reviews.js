// تقييمات القراء — مشتركة بين كل المشاركين (KV)
const MAX_ITEMS = 120;

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*'
    }
  });
}

const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);

export async function onRequestGet({ request, env }) {
  const book = clean(new URL(request.url).searchParams.get('book'), 40);
  if (!/^[a-z0-9-]{3,40}$/.test(book)) return json({ ok: false, error: 'bad_book' }, 400);
  const list = await env.REVIEWS.list({ prefix: `r:${book}:`, limit: 300 });
  const keys = list.keys.slice(-MAX_ITEMS);
  const items = await Promise.all(keys.map(async k => {
    const v = await env.REVIEWS.get(k.name);
    try { return JSON.parse(v); } catch (e) { return null; }
  }));
  const clean_items = items.filter(Boolean).sort((a, b) => b.at - a.at);
  const count = clean_items.length;
  const average = count ? Math.round((clean_items.reduce((s, x) => s + (x.rating || 0), 0) / count) * 10) / 10 : 0;
  return json({ ok: true, book, count, average, items: clean_items });
}

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'bad_json' }, 400); }
  const book = clean(body.book, 40);
  const name = clean(body.name, 40);
  const text = clean(body.text, 600);
  const rating = Math.max(0, Math.min(5, Math.round(Number(body.rating) || 0)));
  if (!/^[a-z0-9-]{3,40}$/.test(book)) return json({ ok: false, error: 'bad_book' }, 400);
  if (name.length < 2) return json({ ok: false, error: 'bad_name' }, 400);
  if (!rating && !text) return json({ ok: false, error: 'empty' }, 400);

  // حد بسيط لكل عنوان IP في الساعة
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  const hour = new Date().toISOString().slice(0, 13);
  const rlKey = `ip:${ip}:${hour}`;
  const used = Number((await env.REVIEWS.get(rlKey)) || 0);
  if (used >= 12) return json({ ok: false, error: 'rate_limited' }, 429);
  await env.REVIEWS.put(rlKey, String(used + 1), { expirationTtl: 7200 });

  const item = { book, name, rating, text, at: Date.now() };
  const key = `r:${book}:${String(item.at).padStart(14, '0')}:${Math.random().toString(36).slice(2, 8)}`;
  await env.REVIEWS.put(key, JSON.stringify(item));
  return json({ ok: true, item });
}
