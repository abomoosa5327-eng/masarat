import { json, checkPass } from '../_utils.js';

// حذف الحساب نهائيًا: يتحقق من كلمة السر، ثم يمسح الجلسات والبيانات والحساب.
export async function onRequestPost({ request, env }) {
  const h = request.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token || token.length !== 64) return json({ ok: false, message: 'لازم تكون مسجل الدخول.' }, 401);

  let b = {};
  try { b = await request.json(); } catch (e) {}
  const password = String(b.password || '');
  if (!password) return json({ ok: false, message: 'اكتب كلمة السر للتأكيد.' }, 400);

  const u = await env.DB.prepare(
    'SELECT u.id AS id, u.pass AS pass FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?'
  ).bind(token, new Date().toISOString()).first();
  if (!u) return json({ ok: false, message: 'الجلسة انتهت، سجّل الدخول من جديد.' }, 401);
  if (!(await checkPass(password, u.pass)))
    return json({ ok: false, message: 'كلمة السر غير صحيحة.' }, 401);

  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id).run();
  await env.DB.prepare('DELETE FROM state WHERE user_id = ?').bind(u.id).run();
  await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.id).run();
  return json({ ok: true });
}
