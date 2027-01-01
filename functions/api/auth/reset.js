import { json, makePass, readResetToken, sha256hex } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch (e) { return json({ ok: false, message: 'تعذّر قراءة البيانات، حاول مرة أخرى.' }, 400); }

  const token = String(b.token || '');
  const password = String(b.password || '');
  if (password.length < 8) return json({ ok: false, field: 'password', message: 'كلمة السر ثمانية أحرف على الأقل.' }, 400);
  if (password.length > 100) return json({ ok: false, field: 'password', message: 'كلمة السر طويلة جدًا، اجعلها أقل من مئة حرف.' }, 400);

  const p = await readResetToken(env, token);
  if (!p) return json({ ok: false, message: 'الرابط غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا.' }, 400);

  const u = await env.DB.prepare('SELECT id, pass FROM users WHERE id = ?').bind(p.u).first();
  if (!u) return json({ ok: false, message: 'الحساب غير موجود.' }, 404);

  // الرابط يُستخدم مرة واحدة: لو كلمة السر اتغيرت بعد إصداره يبقى لاغي
  const nowHash = (await sha256hex(String(u.pass || ''))).slice(0, 16);
  if (nowHash !== p.pwh) return json({ ok: false, message: 'الرابط مستخدم من قبل. اطلب رابطًا جديدًا.' }, 400);

  const pass = await makePass(password);
  await env.DB.prepare('UPDATE users SET pass = ? WHERE id = ?').bind(pass, u.id).run();
  // إنهاء كل الجلسات القديمة بعد التغيير
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id).run();
  return json({ ok: true, message: 'تم تعيين كلمة السر، ويمكنك الدخول بها الآن.' });
}
