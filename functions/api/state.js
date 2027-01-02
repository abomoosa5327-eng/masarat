import { json, currentUser, EMPTY, totals, pubToken } from './_utils.js';

async function load(env, userId) {
  const row = await env.DB.prepare('SELECT json FROM state WHERE user_id = ?').bind(userId).first();
  let state = EMPTY;
  try { state = row && row.json ? JSON.parse(row.json) : EMPTY; } catch (e) { state = EMPTY; }
  return state;
}

export async function onRequestGet({ request, env }) {
  const u = await currentUser(request, env);
  if (!u) return json({ ok: false }, 401);
  const state = await load(env, u.id);
  state.profile = Object.assign({}, state.profile || {}, { name: u.name });
  return json({ ok: true, user: { id: u.id, name: u.name, username: u.username, pub: await pubToken(env, u.id) }, state });
}

export async function onRequestPut({ request, env }) {
  const u = await currentUser(request, env);
  if (!u) return json({ ok: false }, 401);
  let b;
  try { b = await request.json(); } catch (e) { return json({ ok: false, message: 'bad_json' }, 400); }
  const state = b && b.state;
  if (!state || typeof state !== 'object') return json({ ok: false, message: 'bad_state' }, 400);
  if (JSON.stringify(state).length > 900000) return json({ ok: false, message: 'too_large' }, 413);

  state.profile = Object.assign({}, state.profile || {}, { name: u.name });
  const t = totals(state);
  await env.DB.prepare(
    'INSERT INTO state (user_id, json, pages, minutes, certs_count, updated_at) VALUES (?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT(user_id) DO UPDATE SET json = excluded.json, pages = excluded.pages, minutes = excluded.minutes, certs_count = excluded.certs_count, updated_at = excluded.updated_at'
  ).bind(u.id, JSON.stringify(state), t.pages, t.minutes, t.certs, new Date().toISOString()).run();
  return json({ ok: true, totals: t });
}
