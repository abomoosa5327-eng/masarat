// السجل العام للقارئ: كتبه وتعليقاته ورصيده
import { json, totals } from './_utils.js';

async function pubToken(env, id) {
  const secret = String(env.RESET_SECRET || 'masareen-public-profile');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(id)));
  const hex = [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  return hex + '-' + id;
}
async function idFromToken(env, tok) {
  const m = /^([0-9a-f]{16})-(.+)$/.exec(tok);
  if (!m) return null;
  const expect = await pubToken(env, m[2]);
  return expect === tok ? m[2] : null;
}

export async function onRequestGet({ request, env }) {
  const u = String(new URL(request.url).searchParams.get('u') || '').trim().toLowerCase();
  let row = null, canonical = null;
  // المعرّف العام صار رمزًا عشوائيًا غير قابل للتخمين؛ الروابط القديمة (بريد/اسم) تتحول إليه
  if (/^[0-9a-f]{16}-/.test(u)) {
    const id = await idFromToken(env, u);
    if (id) row = await env.DB.prepare('SELECT id, username, name, created_at FROM users WHERE id = ?').bind(id).first();
  }
  if (!row) {
    const okUser = /^[a-z0-9_.-]{3,32}$/.test(u) || /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,64}\.[a-z]{2,12}$/.test(u);
    if (!okUser) return json({ ok: false, error: 'bad_user' }, 400);
    row = await env.DB.prepare('SELECT id, username, name, created_at FROM users WHERE username_lc = ?').bind(u).first();
  }
  if (!row) return json({ ok: false, error: 'not_found' }, 404);
  canonical = await pubToken(env, row.id);
  let state = {};
  try {
    const s = await env.DB.prepare('SELECT json FROM state WHERE user_id = ?').bind(row.id).first();
    state = s && s.json ? JSON.parse(s.json) : {};
  } catch (e) { state = {}; }
  const t = totals(state);
  let books = [];
  const bs = state.books || {};
  for (const id in bs) {
    const r = Array.isArray(bs[id].read) ? bs[id].read.length : 0;
    if (r > 0) books.push({ id, read: r, rating: bs[id].rating || 0, finished: !!bs[id].finished });
  }
  const certs = (state.certs || []).map(c => ({ title: c.title, kind: c.kind, date: c.date, code: c.code, pages: c.pages || 0 })).slice(0, 60);
  let reviews = [];
  try {
    const idx = JSON.parse((await env.REVIEWS.get(`mine:${row.id}`)) || '{}');
    reviews = Object.keys(idx).map(b => ({ book: b, rating: idx[b].rating || 0, text: idx[b].text || '', at: idx[b].at }))
      .sort((a, b) => b.at - a.at).slice(0, 40);
  } catch (e) {}
  // لا نُعيد البريد أو اسم الدخول إطلاقًا في السجل العام
  return json({ ok: true, canonical, user: { name: row.name, joined: row.created_at }, totals: t, books, certs, reviews });
}
