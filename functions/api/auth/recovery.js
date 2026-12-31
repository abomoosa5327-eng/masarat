import { json, currentUser, recoveryCode } from '../_utils.js';

export async function onRequestGet({ request, env }) {
  const u = await currentUser(request, env);
  if (!u) return json({ ok: false }, 401);
  const row = await env.DB.prepare('SELECT id, pass FROM users WHERE id = ?').bind(u.id).first();
  if (!row) return json({ ok: false }, 404);
  return json({ ok: true, recovery: await recoveryCode(env, row) });
}
