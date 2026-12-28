// استخراج بيانات المحاضرة من رابط (يوتيوب / بودكاست / صفحة صوتية)
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'cache-control': 'public, max-age=3600'
    }
  });
}

function decode(s) {
  if (!s) return '';
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\\u0026/g, '&')
    .replace(/\\"/g, '"').replace(/\\n/g, ' ');
}

function ytId(url) {
  const u = new URL(url);
  if (/youtu\.be$/.test(u.hostname)) return u.pathname.slice(1).split('/')[0];
  if (u.searchParams.get('v')) return u.searchParams.get('v');
  const m = u.pathname.match(/\/(shorts|embed|live)\/([\w-]{6,})/);
  return m ? m[2] : null;
}

async function fromYouTube(url) {
  const id = ytId(url);
  if (!id) return null;
  let title = '', author = '', minutes = 0;
  try {
    const r = await fetch('https://www.youtube.com/watch?v=' + id + '&hl=ar', {
      headers: { 'user-agent': UA, 'accept-language': 'ar,en;q=0.8' }
    });
    const html = await r.text();
    const vd = html.match(/"videoDetails":\{[\s\S]{0,4000}?"lengthSeconds":"(\d+)"/);
    const t = html.match(/"videoDetails":\{[\s\S]{0,600}?"title":"((?:[^"\\]|\\.){3,300})"/) ||
              html.match(/<meta name="title" content="([^"]{3,300})"/);
    const a = html.match(/"videoDetails":\{[\s\S]{0,3000}?"author":"((?:[^"\\]|\\.){2,120})"/) ||
              html.match(/"ownerChannelName":"((?:[^"\\]|\\.){2,120})"/);
    const len = vd || html.match(/"lengthSeconds":"(\d+)"/);
    if (t) title = decode(t[1]);
    if (a) author = decode(a[1]);
    if (len) minutes = Math.max(1, Math.round(Number(len[1]) / 60));
  } catch (e) {}
  if (!minutes) {
    try {
      const k = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
      const v = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
      if (k && v) {
        const pr = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false&key=' + k[1], {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': UA, 'accept-language': 'ar,en;q=0.8' },
          body: JSON.stringify({ videoId: id, context: { client: { clientName: 'WEB', clientVersion: v[1], hl: 'ar' } } })
        });
        if (pr.ok) {
          const pj = await pr.json();
          const d = (pj && pj.videoDetails) || {};
          if (d.lengthSeconds) minutes = Math.max(1, Math.round(Number(d.lengthSeconds) / 60));
          if (!title && d.title) title = d.title;
          if (!author && d.author) author = d.author;
        }
      }
    } catch (e) {}
  }
  if (!title || !minutes) {
    try {
      const r2 = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
      if (r2.ok) { const j = await r2.json(); title = title || j.title; author = author || j.author_name; }
    } catch (e) {}
  }
  if (!title) return null;
  return { ok: true, provider: 'يوتيوب', title, author, minutes, url, thumbnail: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' };
}

function isoToMinutes(s) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(s || '');
  if (!m) return 0;
  return Math.round((+(m[1] || 0)) * 1440 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) + (+(m[4] || 0)) / 60);
}

async function fromPage(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'ar,en;q=0.8' }, redirect: 'follow' });
  const type = r.headers.get('content-type') || '';
  if (type.startsWith('audio/') || type.includes('mpegurl')) {
    const name = decodeURIComponent(url.split('/').pop() || 'محاضرة صوتية');
    return { ok: true, provider: 'ملف صوتي', title: name.replace(/\.[a-z0-9]+$/i, ''), author: '', minutes: 0, url };
  }
  const html = await r.text();
  const pick = (re) => { const m = html.match(re); return m ? decode(m[1]).trim() : ''; };
  const title = pick(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i) ||
    pick(/<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)/i) ||
    pick(/<title[^>]*>([^<]{3,200})<\/title>/i);
  const author = pick(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)/i) ||
    pick(/<meta[^>]+name=["']author["'][^>]+content=["']([^"']+)/i);
  let minutes = 0;
  const dur = pick(/<meta[^>]+(?:property|name)=["'](?:music:duration|video:duration|duration)["'][^>]+content=["'](\d+)/i);
  if (dur) minutes = Math.max(1, Math.round(Number(dur) / 60));
  const itdur = pick(/itunes:duration["'][^>]*>([\d:]+)</i);
  if (!minutes && itdur) {
    const p = itdur.split(':').map(Number);
    const secs = p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : p[0];
    minutes = Math.max(1, Math.round(secs / 60));
  }
  const isodur = pick(/"duration":["'](PT[^"']+)["']/i);
  if (!minutes && isodur) minutes = isoToMinutes(isodur);
  if (!title) return null;
  return { ok: true, provider: 'صفحة صوتية', title, author, minutes, url };
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url).searchParams.get('url');
  if (!url || !/^https?:\/\//i.test(url)) return json({ ok: false, error: 'invalid_url' }, 400);
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    let out = null;
    if (/youtube\.com|youtu\.be/.test(host)) out = await fromYouTube(url);
    if (!out) out = await fromPage(url);
    if (!out) return json({ ok: false, error: 'not_found' }, 404);
    out.host = host;
    return json(out);
  } catch (e) {
    return json({ ok: false, error: 'fetch_failed' }, 502);
  }
}
