import { json, currentUser, pubToken } from './_utils.js';

export async function onRequestGet({ request, env }) {
  const u = await currentUser(request, env);
  if (!u) return json({ ok: false }, 401);
  const rs = await env.DB.prepare(
    'SELECT u.id AS id, u.name AS name, s.pages AS pages, s.minutes AS minutes, s.certs_count AS certs_count ' +
    'FROM state s JOIN users u ON u.id = s.user_id ORDER BY s.pages DESC, s.minutes DESC LIMIT 50'
  ).all();
  const meTok = await pubToken(env, u.id);
  const items = await Promise.all((rs.results || []).map(async (x, i) => ({
    rank: i + 1, name: x.name, user: await pubToken(env, x.id),
    pages: x.pages, minutes: x.minutes, certs_count: x.certs_count
  })));
  const mine = items.find(x => x.user === meTok) || null;
  return json({ ok: true, items, me: mine, user: meTok });
}
