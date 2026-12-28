// أدوات مشتركة للحسابات
export const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });

export const clean = (s, n) =>
  String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);

const te = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function hashPass(password, salt) {
  const key = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: unb64(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return b64(bits);
}

export async function makePass(password) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const h = await hashPass(password, salt);
  return `pbkdf2$100000$${salt}$${h}`;
}

export async function checkPass(password, stored) {
  const p = String(stored || '').split('$');
  if (p.length !== 4 || p[0] !== 'pbkdf2') return false;
  const h = await hashPass(password, p[2]);
  return h === p[3];
}

export async function sha256hex(s) {
  const d = await crypto.subtle.digest('SHA-256', te.encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function newSession(env, userId) {
  const raw = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
  const token = await sha256hex(raw);
  const now = new Date();
  const exp = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 120);
  await env.DB.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(token, userId, now.toISOString(), exp.toISOString()).run();
  return token;
}

export async function currentUser(request, env) {
  const h = request.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token || token.length !== 64) return null;
  const row = await env.DB.prepare(
    'SELECT u.id AS id, u.name AS name, u.username AS username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?'
  ).bind(token, new Date().toISOString()).first();
  return row || null;
}

export const EMPTY = { profile: { name: '' }, books: {}, listens: [], daily: {}, certs: [] };

export function totals(state) {
  let pages = 0, minutes = 0;
  const daily = (state && state.daily) || {};
  for (const k in daily) { pages += Number(daily[k].pages) || 0; minutes += Number(daily[k].minutes) || 0; }
  const certs = Array.isArray(state && state.certs) ? state.certs.length : 0;
  return { pages, minutes, certs };
}
