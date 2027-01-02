// وسيط صور الصفحات: يمرّر الصور من أرشيف عبر كاش Cloudflare الطويل
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-max-age': '86400'
};

const OK_IMG = /^https:\/\/archive\.org\/download\/[A-Za-z0-9._-]+\/(page\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)|pages\/n[0-9]{4}\.webp|n[0-9]{4}\.webp|p-[0-9]{4}\.webp|sheets\/s[0-9]{2}\.webp|sheets10\/t[0-9]{3}\.webp)$/;

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestGet({ request }) {
  const u = new URL(request.url).searchParams.get('u') || '';
  if (!OK_IMG.test(u)) return new Response('bad image', { status: 400, headers: CORS });
  let r;
  try { r = await fetch(u, { redirect: 'follow' }); } catch (e) { return new Response('upstream failed', { status: 502, headers: CORS }); }
  const out = new Headers(CORS);
  const ct = r.headers.get('content-type'); if (ct) out.set('content-type', ct);
  const cl = r.headers.get('content-length'); if (cl) out.set('content-length', cl);
  out.set('cache-control', 'public, max-age=604800, immutable');
  return new Response(r.body, { status: r.status, headers: out });
}
