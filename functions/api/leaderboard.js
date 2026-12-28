import { json, currentUser } from './_utils.js';

export async function onRequestGet({ request, env }) {
  const u = await currentUser(request, env);
  if (!u) return json({ ok: false }, 401);
  const rs = await env.DB.prepare(
    'SELECT u.name AS name, u.username AS username, s.pages AS pages, s.minutes AS minutes, s.certs_count AS certs_count ' +
    'FROM state s JOIN users u ON u.id = s.user_id ORDER BY s.pages DESC, s.minutes DESC LIMIT 50'
  ).all();
  const items = (rs.results || []).map((x, i) => ({ rank: i + 1, ...x }));
  const mine = items.find(x => x.username === u.username) || null;
  return json({ ok: true, items, me: mine, user: u.username });
}
