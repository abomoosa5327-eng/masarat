import { json, clean, checkPass, newSession, EMPTY } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch (e) { return json({ ok: false, message: 'تعذّر قراءة البيانات، حاول مرة أخرى.' }, 400); }
  const username = clean(b.username, 24).toLowerCase();
  const password = String(b.password || '');
  if (!username || !password) return json({ ok: false, message: 'اكتب اسم المستخدم وكلمة السر.' }, 400);

  const u = await env.DB.prepare('SELECT id, name, username, pass FROM users WHERE username_lc = ?').bind(username).first();
  if (!u || !(await checkPass(password, u.pass)))
    return json({ ok: false, message: 'اسم المستخدم أو كلمة السر غير صحيحة.' }, 401);

  const row = await env.DB.prepare('SELECT json FROM state WHERE user_id = ?').bind(u.id).first();
  let state = EMPTY;
  try { state = row && row.json ? JSON.parse(row.json) : EMPTY; } catch (e) { state = EMPTY; }
  state.profile = { name: u.name };
  const token = await newSession(env, u.id);
  return json({ ok: true, token, user: { id: u.id, name: u.name, username: u.username }, state });
}
