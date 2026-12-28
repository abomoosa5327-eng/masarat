// استخراج بيانات المحاضرة من رابط (يوتيوب / بودكاست / صفحة صوتية)
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'cache-control': 'public, max-age=1800'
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

// يحاول عدة واجهات حتى يجد المدة
async function ytPlayer(videoId, key, ver) {
  const clients = [
    { name: 'WEB', ver: ver || '2.20241201.01.00', ua: UA, extra: {} },
    { name: 'MWEB', ver: '2.20241201.01.00', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', extra: {} },
    { name: 'ANDROID', ver: '19.09.37', ua: 'com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip', extra: { androidSdkVersion: 30 } },
    { name: 'IOS', ver: '19.09.3', ua: 'com.google.ios.youtube/19.09.3 (iPhone; U; CPU iPhone OS 17_0 like Mac OS X)', extra: { deviceModel: 'iPhone14,3' } },
    { name: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', ver: '2.0', ua: UA, extra: {} }
  ];
  for (const c of clients) {
    try {
      const url = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false' + (key ? '&key=' + key : '');
      const body = {
        videoId,
        context: { client: Object.assign({ clientName: c.name, clientVersion: c.ver, hl: 'ar', gl: 'SA' }, c.extra) }
      };
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': c.ua, 'accept-language': 'ar,en;q=0.8', origin: 'https://www.youtube.com' },
        body: JSON.stringify(body)
      });
      if (!r.ok) continue;
      const j = await r.json();
      const d = (j && j.videoDetails) || {};
      if (d.lengthSeconds) {
        const secs = Number(d.lengthSeconds);
        if (secs > 43200) return null;
        return { minutes: Math.max(1, Math.round(secs / 60)), title: d.title || '', author: d.author || '' };
      }
    } catch (e) {}
  }
  return null;
}

async function fromYouTube(url) {
  const id = ytId(url);
  if (!id) return null;
  let title = '', author = '', minutes = 0, key = null, ver = null, html = '';
  try {
    const r = await fetch('https://www.youtube.com/watch?v=' + id + '&hl=ar&gl=SA&has_verified=1', {
      headers: { 'user-agent': UA, 'accept-language': 'ar,en;q=0.8', cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+123' }
    });
    html = await r.text();
    const t = html.match(/"videoDetails":\{[\s\S]{0,600}?"title":"((?:[^"\\]|\\.){3,300})"/);
    const a = html.match(/"videoDetails":\{[\s\S]{0,3000}?"author":"((?:[^"\\]|\\.){2,120})"/) ||
              html.match(/"ownerChannelName":"((?:[^"\\]|\\.){2,120})"/);
    const len = html.match(/"lengthSeconds":"(\d+)"/);
    const k = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
    const v = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
    if (t) title = decode(t[1]);
    if (a) author = decode(a[1]);
    if (len && Number(len[1]) <= 43200) minutes = Math.max(1, Math.round(Number(len[1]) / 60));
    if (k) key = k[1];
    if (v) ver = v[1];
  } catch (e) {}

  if (!minutes) {
    const p = await ytPlayer(id, key, ver);
    if (p) {
      minutes = p.minutes;
      title = title || p.title;
      author = author || p.author;
    }
  }
  if (!title) {
    try {
      const r2 = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
      if (r2.ok) { const j = await r2.json(); title = j.title; author = author || j.author_name; }
    } catch (e) {}
  }
  if (!title) return null;
  return { ok: true, provider: 'يوتيوب', title, author, minutes: minutes || null, url, thumbnail: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' };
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
    return { ok: true, provider: 'ملف صوتي', title: name.replace(/\.[a-z0-9]+$/i, ''), author: '', minutes: null, url };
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
  return { ok: true, provider: 'صفحة صوتية', title, author, minutes: minutes || null, url };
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
