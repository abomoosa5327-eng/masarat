import { json, clean, makePass, newSession, EMPTY } from '../_utils.js';

export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch (e) { return json({ ok: false, message: 'تعذّر قراءة البيانات، حاول مرة أخرى.' }, 400); }

  const name = clean(b.name, 60).replace(/\s+/g, ' ');
  const username = clean(b.username, 24).toLowerCase();
  const password = String(b.password || '');

  if (name.length < 2) return json({ ok: false, field: 'name', message: 'اكتب اسمك كما تريده أن يظهر في الشهادة.' }, 400);
  if (!/^[a-z0-9_]{6,24}$/.test(username))
    return json({ ok: false, field: 'username', message: 'اسم المستخدم بالحروف الإنجليزية أو الأرقام فقط، وستة أحرف على الأقل.' }, 400);
  if (password.length < 8) return json({ ok: false, field: 'password', message: 'كلمة السر ثمانية أحرف على الأقل.' }, 400);
  if (password.length > 100) return json({ ok: false, field: 'password', message: 'كلمة السر طويلة جدًا، اجعلها أقل من مئة حرف.' }, 400);

  const taken = await env.DB.prepare('SELECT id FROM users WHERE username_lc = ?').bind(username).first();
  if (taken) return json({ ok: false, field: 'username', code: 'taken', message: 'هذا الاسم يستخدمه شخص آخر، جرّب اسمًا غيره.' }, 409);

  const pass = await makePass(password);
  let res;
  try {
    res = await env.DB.prepare('INSERT INTO users (username, username_lc, name, pass, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(username, username, name, pass, new Date().toISOString()).run();
  } catch (e) {
    return json({ ok: false, field: 'username', code: 'taken', message: 'هذا الاسم يستخدمه شخص آخر، جرّب اسمًا غيره.' }, 409);
  }

  const id = res.meta.last_row_id;
  const state = { ...EMPTY, profile: { name } };
  await env.DB.prepare('INSERT INTO state (user_id, json, pages, minutes, certs_count, updated_at) VALUES (?, ?, 0, 0, 0, ?)')
    .bind(id, JSON.stringify(state), new Date().toISOString()).run();
  const token = await newSession(env, id);
  return json({ ok: true, token, user: { id, name, username }, state });
}
