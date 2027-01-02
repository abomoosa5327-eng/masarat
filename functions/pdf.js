// وسيط PDF بشرائح مخزّنة على الحافة: يمرّر طلبات المدى (Range) إلى أرشيف،
// ويقسّم الملف إلى شرائح ثابتة (٦٤ كيلوبايت) تُخزَّن في Cache API بمفتاح ثابت،
// فأول قارئ يدفع ثمن الجلب وكل قارئ بعده يقرأ من الحافة.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'range, if-range, content-type',
  'access-control-expose-headers': 'content-range, content-length, accept-ranges, etag',
  'access-control-max-age': '86400'
};

const OK_TARGET = /^https:\/\/archive\.org\/download\/[A-Za-z0-9._-]+\/[A-Za-z0-9._%\- ]+\.pdf$/;
const SLICE = 65536;            // ٦٤ كيلوبايت
const MAX_ASSEMBLE = 4 << 20;   // لا نجمّع أكثر من ٤ ميجابايت في الذاكرة
const TTL = 60 * 60 * 24 * 30;  // ٣٠ يومًا

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

const sliceKey = (u, i) => new Request('https://pdf-slice.cache/' + encodeURIComponent(u) + '?s=' + i, { method: 'GET' });
const metaKey = (u) => new Request('https://pdf-slice.cache/' + encodeURIComponent(u) + '?meta=1', { method: 'GET' });

async function getMeta(cache, u) {
  const hit = await cache.match(metaKey(u));
  if (hit) { try { return await hit.json(); } catch (e) {} }
  let total = 0, type = 'application/pdf';
  try {
    const r = await fetch(u, { headers: { range: 'bytes=0-0' }, redirect: 'follow' });
    const cr = r.headers.get('content-range') || '';
    const m = /\/(\d+)\s*$/.exec(cr);
    if (m) total = Number(m[1]);
    if (r.headers.get('content-type')) type = r.headers.get('content-type');
    if (!total) {
      const h = await fetch(u, { method: 'HEAD', redirect: 'follow' });
      const cl = h.headers.get('content-length');
      if (cl) total = Number(cl);
    }
  } catch (e) {}
  const meta = { total, type };
  if (total) await cache.put(metaKey(u), new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=' + TTL } }));
  return meta;
}

async function getSlice(cache, u, i) {
  const k = sliceKey(u, i);
  const hit = await cache.match(k);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const start = i * SLICE, end = start + SLICE - 1;
  const r = await fetch(u, { headers: { range: `bytes=${start}-${end}` }, redirect: 'follow' });
  if (!r.ok && r.status !== 206) throw new Error('upstream ' + r.status);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length) {
    await cache.put(k, new Response(buf, {
      headers: { 'content-type': 'application/octet-stream', 'cache-control': 'public, max-age=' + TTL }
    }));
  }
  return buf;
}

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url).searchParams.get('u') || '';
  if (!OK_TARGET.test(u)) return new Response('bad target', { status: 400, headers: CORS });

  const range = request.headers.get('range') || '';
  const m = /bytes=(\d+)-(\d*)/.exec(range);
  const cache = caches.default;

  // بلا مدى، أو مدى كبير: تمرير مباشر
  if (!m) {
    let r;
    try { r = await fetch(u, { redirect: 'follow' }); } catch (e) { return new Response('upstream failed', { status: 502, headers: CORS }); }
    const out = new Headers(CORS);
    ['content-type', 'content-length', 'accept-ranges', 'etag', 'last-modified'].forEach(k => { const v = r.headers.get(k); if (v) out.set(k, v); });
    if (!out.get('content-type')) out.set('content-type', 'application/pdf');
    out.set('cache-control', 'public, max-age=604800, immutable');
    return new Response(r.body, { status: r.status, headers: out });
  }

  const start = Number(m[1]);
  let end = m[2] ? Number(m[2]) : 0;
  const meta = await getMeta(cache, u);
  const total = meta.total || 0;
  if (!end && total) end = total - 1;
  if (total && start >= total) return new Response('bad range', { status: 416, headers: CORS });
  const want = end - start + 1;

  if (want > MAX_ASSEMBLE) {
    let r;
    try { r = await fetch(u, { headers: { range: `bytes=${start}-${end}` }, redirect: 'follow' }); }
    catch (e) { return new Response('upstream failed', { status: 502, headers: CORS }); }
    const out = new Headers(CORS);
    ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag'].forEach(k => { const v = r.headers.get(k); if (v) out.set(k, v); });
    out.set('cache-control', 'public, max-age=604800, immutable');
    return new Response(r.body, { status: r.status, headers: out });
  }

  const first = Math.floor(start / SLICE), last = Math.floor(end / SLICE);
  const idx = [];
  for (let i = first; i <= last; i++) idx.push(i);
  // جلب محدود التزامن (٤ شرائح) مع إعادة محاولة واحدة: أرشيف يرفض الطلبات المتوازية الكثيرة
  const parts = new Array(idx.length);
  let bad = false;
  const worker = async (w) => {
    for (let k = w; k < idx.length; k += 4) {
      let ok = false;
      for (let attempt = 0; attempt < 2 && !ok; attempt++) {
        try { parts[k] = await getSlice(cache, u, idx[k]); ok = true; }
        catch (e) { await new Promise(r => setTimeout(r, 120 * (attempt + 1))); }
      }
      if (!ok) { bad = true; return; }
    }
  };
  await Promise.all([0, 1, 2, 3].map(worker));
  if (bad) return new Response('upstream failed', { status: 502, headers: CORS });
  const joined = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let off = 0;
  for (const p of parts) { joined.set(p, off); off += p.length; }
  const from = start - first * SLICE;
  const body = joined.slice(from, from + want);
  const headers = new Headers(CORS);
  headers.set('content-type', meta.type || 'application/pdf');
  headers.set('accept-ranges', 'bytes');
  headers.set('content-length', String(body.length));
  if (total) headers.set('content-range', `bytes ${start}-${start + body.length - 1}/${total}`);
  headers.set('cache-control', 'public, max-age=604800, immutable');
  return new Response(body, { status: total ? 206 : 200, headers });
}
