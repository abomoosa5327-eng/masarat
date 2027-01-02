// السجل العام للقارئ: كتبه وتعليقاته ورصيده
import { json, totals } from './_utils.js';

export async function onRequestGet({ request, env }) {
  const u = String(new URL(request.url).searchParams.get('u') || '').trim().toLowerCase();
  // الحساب قد يكون باسم مستخدم أو ببريد إلكتروني (التسجيل بالبريد يجعل البريد هو الاسم)
  const okUser = /^[a-z0-9_.-]{3,32}$/.test(u) || /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,64}\.[a-z]{2,12}$/.test(u);
  if (!okUser) return json({ ok: false, error: 'bad_user' }, 400);
  const row = await env.DB.prepare('SELECT id, username, name, created_at FROM users WHERE username_lc = ?').bind(u).first();
  if (!row) return json({ ok: false, error: 'not_found' }, 404);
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
  return json({ ok: true, user: { username: row.username, name: row.name, joined: row.created_at }, totals: t, books, certs, reviews });
}
