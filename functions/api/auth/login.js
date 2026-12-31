import { json, clean, checkPass, newSession, EMPTY, recoveryCode } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch (e) { return json({ ok: false, message: 'تعذّر قراءة البيانات، حاول مرة أخرى.' }, 400); }

  // يقبل البريد الإلكتروني أو اسم المستخدم القديم
  const idRaw = clean(b.email || b.username, 120).toLowerCase();
  const password = String(b.password || '');
  if (!idRaw || !password) return json({ ok: false, message: 'اكتب بريدك الإلكتروني وكلمة السر.' }, 400);

  const u = await env.DB.prepare('SELECT id, name, username, pass FROM users WHERE username_lc = ?').bind(idRaw).first();
  if (!u || !(await checkPass(password, u.pass)))
    return json({ ok: false, message: 'البريد الإلكتروني أو كلمة السر غير صحيحة.' }, 401);

  const row = await env.DB.prepare('SELECT json FROM state WHERE user_id = ?').bind(u.id).first();
  let state = EMPTY;
  try { state = row && row.json ? JSON.parse(row.json) : EMPTY; } catch (e) { state = EMPTY; }
  state.profile = { name: u.name };
  const token = await newSession(env, u.id);
  const email = u.username && u.username.indexOf('@') > 0 ? u.username : '';
  const recovery = await recoveryCode(env, u);
  return json({ ok: true, token, recovery, user: { id: u.id, name: u.name, username: u.username, email }, state });
}
