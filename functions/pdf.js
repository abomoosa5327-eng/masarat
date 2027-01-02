// وسيط PDF: يمرّر طلبات المدى (Range) إلى أرشيف ويضيف هيدرز CORS
// حتى يقرأ القارئ ملفات PDF داخل الموقع بلا حجب من المتصفح.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'range, if-range, content-type',
  'access-control-expose-headers': 'content-range, content-length, accept-ranges, etag',
  'access-control-max-age': '86400'
};

const OK_TARGET = /^https:\/\/archive\.org\/download\/[A-Za-z0-9._-]+\/[A-Za-z0-9._%\- ]+\.pdf$/;
const OK_IMG = /^https:\/\/archive\.org\/download\/[A-Za-z0-9._-]+\/(page\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)|n[0-9]{4}\.webp|p-[0-9]{4}\.webp)$/;

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestGet({ request }) {
  const u = new URL(request.url).searchParams.get('u') || '';
  if (!OK_TARGET.test(u)) return new Response('bad target', { status: 400, headers: CORS });

  const range = request.headers.get('range') || request.headers.get('if-range');
  const headers = {};
  if (range) headers.range = range;

  let r;
  try {
    r = await fetch(u, { headers, redirect: 'follow' });
  } catch (e) {
    return new Response('upstream failed', { status: 502, headers: CORS });
  }

  const out = new Headers(CORS);
  const keep = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];
  keep.forEach(k => { const v = r.headers.get(k); if (v) out.set(k, v); });
  if (!out.get('content-type')) out.set('content-type', 'application/pdf');
  out.set('cache-control', 'public, max-age=604800, immutable');

  return new Response(r.body, { status: r.status, headers: out });
}
