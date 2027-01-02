// موجز عام: إنجازات المشاركين وأحدث التقييمات (بلا بيانات حساسة)
import { json, pubToken } from './_utils.js';

export async function onRequestGet({ env }) {
  let readers = [];
  try {
    const rs = await env.DB.prepare(
      'SELECT u.id AS id, u.name AS name, s.pages AS pages, s.minutes AS minutes, s.certs_count AS certs_count ' +
      'FROM state s JOIN users u ON u.id = s.user_id ORDER BY s.pages DESC, s.minutes DESC LIMIT 30'
    ).all();
    readers = await Promise.all((rs.results || []).map(async (x, i) => ({
      rank: i + 1, name: x.name, user: await pubToken(env, x.id),
      pages: x.pages, minutes: x.minutes, certs_count: x.certs_count
    })));
  } catch (e) {}

  let reviews = [];
  try {
    const list = await env.REVIEWS.list({ prefix: 'r:', limit: 1000 });
    const keys = list.keys.slice(-400);
    const rows = await Promise.all(keys.map(async k => {
      const v = await env.REVIEWS.get(k.name);
      try {
        const o = JSON.parse(v);
        o.book = k.name.split(':')[1];
        return o;
      } catch (e) { return null; }
    }));
    const seen = new Set();
    reviews = rows.filter(Boolean).sort((a, b) => (b.at || 0) - (a.at || 0)).filter(x => {
      const k = (x.uid ? 'u' + x.uid : 'n' + x.name) + ':' + x.book;
      if (seen.has(k)) return false;
      seen.add(k); return true;
    }).slice(0, 60).map(x => ({
      book: x.book, name: x.name, rating: x.rating || 0,
      text: String(x.text || '').slice(0, 400), at: x.at
    }));
  } catch (e) {}

  return json({ ok: true, readers, reviews });
}
