import { json, currentUser, clean, checkPass, makePass, recoveryCode, normRecovery } from '../_utils.js';

const isEmail = s => /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(s);

export async function onRequestPost({ request, env }) {
  const u = await currentUser(request, env);
  if (!u) return json({ ok: false, message: 'انتهت الجلسة، سجّل الدخول من جديد.' }, 401);

  let b = {};
  try { b = await request.json(); } catch (e) { b = {}; }

  const name = clean(b.name, 60);
  const email = clean(b.email, 120).toLowerCase();
  const currentPassword = String(b.currentPassword || '');
  const newPassword = String(b.newPassword || '');
  const code = String(b.code || '');

  if (name.length < 2) return json({ ok: false, field: 'name', message: 'اكتب الاسم كاملًا، حرفين على الأقل.' }, 400);
  if (!isEmail(email)) return json({ ok: false, field: 'email', message: 'اكتب بريدًا إلكترونيًا صحيحًا، مثل name@example.com.' }, 400);
  if (newPassword && newPassword.length < 8) return json({ ok: false, field: 'newPassword', message: 'كلمة السر الجديدة ثمانية أحرف على الأقل.' }, 400);

  const row = await env.DB.prepare('SELECT id, name, username_lc, pass FROM users WHERE id = ?').bind(u.id).first();
  if (!row) return json({ ok: false, message: 'الحساب غير موجود.' }, 404);

  const emailChanged = email !== String(row.username_lc || '').toLowerCase();
  const passChanged = newPassword.length > 0;

  if (emailChanged || passChanged) {
    const wantCode = normRecovery(await recoveryCode(env, row));
    const given = normRecovery(currentPassword);
    // كود التحقق في خانة كلمة السر: نرفضه برسالة صريحة بدل «كلمة السر غير صحيحة»
    if (given && given === wantCode && given.length >= 8) {
      return json({ ok: false, field: 'code', message: 'هذا كود تحقق، ضعه في خانة كود التحقق.' }, 400);
    }
    let ok = currentPassword ? await checkPass(currentPassword, row.pass) : false;
    if (!ok && code) ok = normRecovery(code) === wantCode;
    if (!ok) {
      if (!currentPassword && !code) return json({ ok: false, field: 'currentPassword', message: 'أدخل كلمة السر الحالية أو كود التحقق لتأكيد التغيير.' }, 400);
      return json({ ok: false, field: 'currentPassword', message: 'كلمة السر الحالية غير صحيحة.' }, 400);
    }
  }

  if (emailChanged) {
    const taken = await env.DB.prepare('SELECT id FROM users WHERE username_lc = ? AND id <> ?').bind(email, u.id).first();
    if (taken) return json({ ok: false, field: 'email', message: 'هذا البريد مستخدم في حساب آخر.' }, 409);
  }

  const sets = ['name = ?'];
  const args = [name];
  if (emailChanged) { sets.push('username = ?', 'username_lc = ?'); args.push(email, email); }
  if (passChanged) { sets.push('pass = ?'); args.push(await makePass(newPassword)); }
  args.push(u.id);
  await env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...args).run();

  return json({ ok: true, user: { id: u.id, name, email } });
}
