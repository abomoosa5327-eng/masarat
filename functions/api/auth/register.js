import { json, clean, makePass, newSession, EMPTY, isEmail, recoveryCode } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch (e) { return json({ ok: false, message: 'تعذّر قراءة البيانات، حاول مرة أخرى.' }, 400); }

  const name = clean(b.name, 60).replace(/\s+/g, ' ');
  const password = String(b.password || '');
  const email = clean(b.email, 120).toLowerCase();
  const legacyUser = clean(b.username, 24).toLowerCase();

  if (name.length < 2) return json({ ok: false, field: 'name', message: 'اكتب اسمك كما تريده أن يظهر في الشهادة.' }, 400);
  if (password.length < 8) return json({ ok: false, field: 'password', message: 'كلمة السر ثمانية أحرف على الأقل.' }, 400);
  if (password.length > 100) return json({ ok: false, field: 'password', message: 'كلمة السر طويلة جدًا، اجعلها أقل من مئة حرف.' }, 400);

  // الحسابات الجديدة بالإيميل، والحسابات القديمة باسم المستخدم تفضل شغالة
  let username, usernameLc, hasEmail = false;
  if (email) {
    if (!isEmail(email)) return json({ ok: false, field: 'email', message: 'اكتب بريدًا إلكترونيًا صحيحًا، مثل name@example.com.' }, 400);
    username = email; usernameLc = email; hasEmail = true;
  } else {
    if (!/^[a-z0-9_]{6,24}$/.test(legacyUser))
      return json({ ok: false, field: 'email', message: 'اكتب بريدك الإلكتروني.' }, 400);
    username = legacyUser; usernameLc = legacyUser;
  }

  const taken = await env.DB.prepare('SELECT id FROM users WHERE username_lc = ?').bind(usernameLc).first();
  if (taken) {
    const msg = hasEmail ? 'هذا البريد مسجّل بالفعل، جرّب تسجيل الدخول أو استعادة كلمة السر.' : 'هذا الاسم يستخدمه شخص آخر، جرّب اسمًا غيره.';
    return json({ ok: false, field: hasEmail ? 'email' : 'username', code: 'taken', message: msg }, 409);
  }

  const pass = await makePass(password);
  let res;
  try {
    res = await env.DB.prepare('INSERT INTO users (username, username_lc, name, pass, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(username, usernameLc, name, pass, new Date().toISOString()).run();
  } catch (e) {
    return json({ ok: false, field: hasEmail ? 'email' : 'username', code: 'taken', message: 'هذا الحساب موجود بالفعل، جرّب تسجيل الدخول.' }, 409);
  }

  const id = res.meta.last_row_id;
  const state = { ...EMPTY, profile: { name } };
  await env.DB.prepare('INSERT INTO state (user_id, json, pages, minutes, certs_count, updated_at) VALUES (?, ?, 0, 0, 0, ?)')
    .bind(id, JSON.stringify(state), new Date().toISOString()).run();
  const token = await newSession(env, id);
  const recovery = await recoveryCode(env, { id, pass });
  return json({ ok: true, token, recovery, user: { id, name, username, email: hasEmail ? email : '' }, state });
}
