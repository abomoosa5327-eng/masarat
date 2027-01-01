import { json, clean, isEmail, makeResetToken, sendMail } from '../_utils.js';

const SITE = 'https://masareen-2.pages.dev';

export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch (e) { return json({ ok: false, message: 'تعذّر قراءة البيانات، حاول مرة أخرى.' }, 400); }
  const email = clean(b.email, 120).toLowerCase();

  // الرد واحد دائمًا حتى لا نكشف من له حساب ومن ليس له
  const reply = { ok: true, message: 'لو البريد مسجّل عندنا، هيوصلك رابط لإعادة تعيين كلمة السر خلال دقائق.' };
  if (!isEmail(email)) return json(reply);

  const u = await env.DB.prepare('SELECT id, name, username, pass FROM users WHERE username_lc = ?').bind(email).first();
  if (!u) return json(reply);

  const token = await makeResetToken(env, u);
  if (!token) return json({ ok: true, mail: false, message: 'خدمة البريد غير مهيّأة بعد، حاول بعد قليل.' });

  const link = SITE + '/reset?t=' + encodeURIComponent(token);
  const html = `
    <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.9;color:#212327">
      <h2 style="color:#032A62;margin:0 0 10px">إعادة تعيين كلمة السر — مسارين</h2>
      <p>أهلًا ${u.name || ''}،</p>
      <p>وصلنا طلب لإعادة تعيين كلمة السر لحسابك في مسارين. اضغط هذا الرابط لتعيين كلمة سر جديدة:</p>
      <p><a href="${link}" style="display:inline-block;background:#0C4D97;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none">تعيين كلمة سر جديدة</a></p>
      <p style="color:#808285;font-size:13px">الرابط صالح لمدة ساعة ولمرة واحدة. وإن لم تكن أنت من طلبه، فتجاهل الرسالة، وستبقى كلمة السر الحالية صالحة.</p>
    </div>`;

  const sent = await sendMail(env, email, 'إعادة تعيين كلمة السر — مسارين', html);
  return json({ ok: true, mail: !!sent.ok, message: reply.message });
}
