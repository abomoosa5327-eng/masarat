/* مسارين — عامل الخدمة: تثبيت على الجهاز وعمل بلا اتصال، مع تحديث فوري بعد كل نشر */
const V = 'masarayn-2027-01-02-2';
const SHELL = [
  '/', '/listen', '/books', '/uluma', '/kids', '/arba3iniyat', '/manawaat',
  '/achievements', '/ask', '/offline.html', '/manifest.webmanifest',
  '/assets/css/style.css', '/assets/css/fonts.css', '/assets/js/core.js',
  '/assets/img/icon-192.png'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await Promise.all(SHELL.map(u =>
      c.add(new Request(u, { cache: 'reload' })).catch(() => {})
    ));
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== V).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

const ASSET = /\.(png|jpe?g|webp|svg|ico|woff2?|ttf)$/i;

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== location.origin) return;              // archive.org ويوتيوب: لا نتدخّل
  if (url.pathname.startsWith('/api/')) return;            // بيانات الحساب الحيّة لا تُخزَّن

  // صور وأيقونات وخطوط: من المخزَّن أولًا لتخفيف الشبكة
  if (ASSET.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(V);
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r && r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
      if (hit) return hit;
      return (await net) || new Response('', { status: 504 });
    })());
    return;
  }

  // كل ما عدا ذلك (الصفحات وcss/js والبيانات): الشبكة أولًا دائمًا، بتجاوز كاش المتصفح
  e.respondWith((async () => {
    try {
      const res = await fetch(new Request(req, { cache: 'no-store' }));
      if (res && res.ok) {
        const c = await caches.open(V);
        c.put(req, res.clone());
      }
      return res;
    } catch (err) {
      const c = await caches.open(V);
      const hit = (await c.match(req)) || (await c.match(url.pathname.replace(/\.html$/, '')));
      if (hit) return hit;
      return (await c.match('/offline.html')) ||
        new Response('<!doctype html><meta charset="utf-8"><p>لا يوجد اتصال بالإنترنت.</p>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
  })());
});
