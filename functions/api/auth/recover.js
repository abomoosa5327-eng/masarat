import { json, clean, makePass, recoveryCode, normRecovery, isEmail } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch (e) { return json({ ok: false, message: 'تعذّر قراءة البيانات، حاول مرة أخرى.' }, 400); }
  const email = clean(b.email, 120).toLowerCase();
  const code = normRecovery(b.code);
  const password = String(b.password || '');
  if (!isEmail(email)) return json({ ok: false, field: 'email', message: 'اكتب بريدك الإلكتروني.' }, 400);
  if (code.length !== 16) return json({ ok: false, field: 'code', message: 'كود الاستعادة ١٦ خانة (٤ مجموعات من ٤).' }, 400);
  if (password.length < 8) return json({ ok: false, field: 'password', message: 'كلمة السر ثمانية أحرف على الأقل.' }, 400);

  const u = await env.DB.prepare('SELECT id, name, pass FROM users WHERE username_lc = ?').bind(email).first();
  const bad = { ok: false, message: 'البريد أو كود الاستعادة غير صحيح.' };
  if (!u) return json(bad, 401);

  const expected = normRecovery(await recoveryCode(env, u));
  if (expected !== code) return json(bad, 401);

  const pass = await makePass(password);
  await env.DB.prepare('UPDATE users SET pass = ? WHERE id = ?').bind(pass, u.id).run();
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id).run();
  const fresh = await recoveryCode(env, { id: u.id, pass });
  return json({ ok: true, recovery: fresh, message: 'تم تعيين كلمة السر. الكود القديم اتلغى، وده كودك الجديد.' });
}
