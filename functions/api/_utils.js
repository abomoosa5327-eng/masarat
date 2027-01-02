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

/* ——— توقيع روابط إعادة تعيين كلمة السر (بدون جدول إضافي) ——— */
export const b64url = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey('raw', te.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, te.encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export const resetSecret = env => String(env.RESET_SECRET || '');

export async function makeResetToken(env, user) {
  const secret = resetSecret(env);
  if (!secret) return null;
  const payload = { u: user.id, exp: Date.now() + 1000 * 60 * 60, pwh: (await sha256hex(String(user.pass || ''))).slice(0, 16) };
  const body = b64url(JSON.stringify(payload));
  return body + '.' + (await hmacHex(secret, body));
}

export async function readResetToken(env, token) {
  const secret = resetSecret(env);
  if (!secret || !token || token.indexOf('.') < 0) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const want = await hmacHex(secret, body);
  if (want !== sig) return null;
  let p;
  try { p = JSON.parse(unb64url(body)); } catch (e) { return null; }
  if (!p || !p.u || !p.exp || Date.now() > Number(p.exp)) return null;
  return p;
}

export async function sendMail(env, to, subject, html) {
  const brevo = String(env.BREVO_API_KEY || '');
  const resend = String(env.RESEND_API_KEY || '');
  const fromEmail = String(env.MAIL_FROM || 'abomoosa5327@gmail.com');
  const fromName = String(env.MAIL_FROM_NAME || 'مسارين');
  if (brevo) {
    try {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': brevo, 'content-type': 'application/json', 'accept': 'application/json' },
        body: JSON.stringify({
          sender: { email: fromEmail, name: fromName },
          to: [{ email: to }],
          subject,
          htmlContent: html
        })
      });
      return { ok: r.ok, status: r.status };
    } catch (e) { return { ok: false, reason: 'mail_failed' }; }
  }
  const key = resend;
  const from = String(env.MAIL_FROM || 'مسارين <no-reply@masareen-2.pages.dev>');
  if (!key) return { ok: false, reason: 'mail_not_configured' };
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'authorization': 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, html })
    });
    return { ok: r.ok, status: r.status };
  } catch (e) { return { ok: false, reason: 'mail_failed' }; }
}

/* معرّف عام غير قابل للتخمين لكل قارئ (HMAC على معرّف المستخدم) — لا يُعيد البريد أبدًا */
export async function pubToken(env, id) {
  const secret = String(env.RESET_SECRET || 'masareen-public-profile');
  const key = await crypto.subtle.importKey('raw', te.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, te.encode(String(id)));
  const hex = [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  return hex + '-' + id;
}

export const isEmail = s => /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(String(s || ''));

/* ——— كود الاستعادة (مشتق من الباسورد + سر الخادم، بدون تخزين) ——— */
const RC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export async function recoveryCode(env, user) {
  const secret = resetSecret(env) || 'masareen-default-recovery-secret';
  const sig = await hmacHex(secret, `rc:${user.id}:${user.pass}`);
  const bytes = sig.match(/.{2}/g).map(h => parseInt(h, 16));
  let out = '';
  for (let i = 0; i < 16; i++) out += RC_ALPHABET[bytes[i] % RC_ALPHABET.length];
  return out.match(/.{1,4}/g).join('-');
}
export const normRecovery = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
