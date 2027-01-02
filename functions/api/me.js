import { json, currentUser, EMPTY, pubToken } from './_utils.js';

export async function onRequestGet({ request, env }) {
  const u = await currentUser(request, env);
  if (!u) return json({ ok: false }, 401);
  const row = await env.DB.prepare('SELECT json FROM state WHERE user_id = ?').bind(u.id).first();
  let state = EMPTY;
  try { state = row && row.json ? JSON.parse(row.json) : EMPTY; } catch (e) { state = EMPTY; }
  state.profile = { name: u.name };
  return json({ ok: true, user: { id: u.id, name: u.name, username: u.username, pub: await pubToken(env, u.id) }, state });
}
