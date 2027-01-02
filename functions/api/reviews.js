// تقييمات القراء — تعليق واحد لكل حساب على كل كتاب (KV)
import { currentUser } from './_utils.js';

const MAX_ITEMS = 200;

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store, no-cache, must-revalidate, max-age=0',
      'cdn-cache-control': 'no-store',
      'surrogate-control': 'no-store',
      'pragma': 'no-cache',
      'vary': 'authorization',
      'access-control-allow-origin': '*'
    }
  });
}
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
const BID = /^[A-Za-z0-9_~-]{3,80}$/;

async function readAll(env, book) {
  const list = await env.REVIEWS.list({ prefix: `r:${book}:`, limit: 400 });
  const keys = list.keys.slice(-MAX_ITEMS);
  const items = await Promise.all(keys.map(async k => {
    const v = await env.REVIEWS.get(k.name);
    try { const o = JSON.parse(v); o.key = k.name; return o; } catch (e) { return null; }
  }));
  return items.filter(Boolean).sort((a, b) => b.at - a.at);
}

export async function onRequestGet({ request, env }) {
  const book = clean(new URL(request.url).searchParams.get('book'), 40);
  if (!BID.test(book)) return json({ ok: false, error: 'bad_book' }, 400);
  const u = await currentUser(request, env);
  const all = await readAll(env, book);
  // تعليق واحد لكل شخص: أحدث تعليق لكل اسم/حساب
  const seen = new Set();
  const items = [];
  for (const x of all) {
    const k = x.uid ? 'u' + x.uid : 'n' + x.name;
    if (seen.has(k)) continue;
    seen.add(k);
    items.push({ name: x.name, rating: x.rating || 0, text: x.text || '', at: x.at, mine: !!(u && x.uid === u.id) });
  }
  // صاحب التعليق يشوف تعليقه فورًا حتى لو قائمة KV لسه ما اتزامنتش
  if (u && !items.some(x => x.mine)) {
    try {
      const idx = JSON.parse((await env.REVIEWS.get(`mine:${u.id}`)) || '{}');
      const own = idx[book];
      if (own && (own.text || own.rating)) {
        items.unshift({ name: u.name || 'قارئ', rating: own.rating || 0, text: own.text || '', at: own.at || Date.now(), mine: true });
      }
    } catch (e) {}
  }
  const count = items.length;
  const rated = items.filter(x => x.rating > 0);
  const average = rated.length ? Math.round((rated.reduce((s, x) => s + x.rating, 0) / rated.length) * 10) / 10 : 0;
  const mine = u ? items.find(x => x.mine) || null : null;
  return json({ ok: true, book, count, average, items, mine, signedIn: !!u });
}

export async function onRequestPost({ request, env }) {
  const u = await currentUser(request, env);
  if (!u) return json({ ok: false, error: 'auth' }, 401);
  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'bad_json' }, 400); }
  const book = clean(body.book, 40);
  const text = clean(body.text, 800);
  const rating = Math.max(0, Math.min(5, Math.round(Number(body.rating) || 0)));
  if (!BID.test(book)) return json({ ok: false, error: 'bad_book' }, 400);
  if (!rating && !text) return json({ ok: false, error: 'empty' }, 400);

  const ip = request.headers.get('cf-connecting-ip') || 'x';
  const hour = new Date().toISOString().slice(0, 13);
  const rlKey = `ip:${ip}:${hour}`;
  const used = Number((await env.REVIEWS.get(rlKey)) || 0);
  if (used >= 40) return json({ ok: false, error: 'rate_limited' }, 429);
  await env.REVIEWS.put(rlKey, String(used + 1), { expirationTtl: 7200 });

  const item = { book, uid: u.id, name: clean(u.name || 'قارئ', 40), rating, text, at: Date.now() };
  await env.REVIEWS.put(`r:${book}:u:${u.id}`, JSON.stringify(item));
  // فهرس تعليقات المستخدم لصفحة السجل العام
  const idxKey = `mine:${u.id}`;
  let idx = {};
  try { idx = JSON.parse((await env.REVIEWS.get(idxKey)) || '{}'); } catch (e) { idx = {}; }
  idx[book] = { rating, text, at: item.at };
  await env.REVIEWS.put(idxKey, JSON.stringify(idx));
  return json({ ok: true, item });
}

export async function onRequestDelete({ request, env }) {
  const u = await currentUser(request, env);
  if (!u) return json({ ok: false, error: 'auth' }, 401);
  const book = clean(new URL(request.url).searchParams.get('book'), 40);
  if (!BID.test(book)) return json({ ok: false, error: 'bad_book' }, 400);
  await env.REVIEWS.delete(`r:${book}:u:${u.id}`);
  const idxKey = `mine:${u.id}`;
  let idx = {};
  try { idx = JSON.parse((await env.REVIEWS.get(idxKey)) || '{}'); } catch (e) { idx = {}; }
  delete idx[book];
  await env.REVIEWS.put(idxKey, JSON.stringify(idx));
  return json({ ok: true });
}
