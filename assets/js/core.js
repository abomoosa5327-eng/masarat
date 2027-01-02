/* مسارين — النواة المشتركة */
const BRAND = 'مسارين';
const BRAND_EN = 'Masarayn';

const M = (() => {
  const KEY = 'masarayn.v2';
  const OLD = 'masarat.v1';
  const DEF = { profile: { name: '', avatar: '' }, books: {}, listens: [], listening: {}, daily: {}, certs: [], custom: [] };
  let data = null;

  function load() {
    if (data) return data;
    try {
      let raw = localStorage.getItem(KEY);
      if (!raw) raw = localStorage.getItem(OLD); // ترحيل بيانات النسخة السابقة
      data = Object.assign({}, DEF, JSON.parse(raw || '{}'));
    } catch (e) { data = Object.assign({}, DEF); }
    data.books = data.books || {}; data.listens = data.listens || [];
    data.daily = data.daily || {}; data.certs = data.certs || []; data.custom = data.custom || [];
    data.listening = data.listening || {};
    data.profile = data.profile || { name: '', avatar: '' };
    return data;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(load())); } catch (e) {} try { if (typeof Auth !== 'undefined') Auth.push(); } catch (e) {} }

  const pad = n => String(n).padStart(2, '0');
  function dayKey(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function parseDay(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
  function startOfWeek(d = new Date()) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // بداية الأسبوع: الاثنين
    return x;
  }
  function sums() {
    const d = load().daily, now = new Date();
    const wk = startOfWeek(now), mo = new Date(now.getFullYear(), now.getMonth(), 1), yr = new Date(now.getFullYear(), 0, 1);
    const out = { today: { pages: 0, minutes: 0 }, week: { pages: 0, minutes: 0 }, month: { pages: 0, minutes: 0 }, year: { pages: 0, minutes: 0 } };
    const tk = dayKey(now);
    for (const [k, v] of Object.entries(d)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      const dt = parseDay(k);
      const add = o => { o.pages += v.pages || 0; o.minutes += v.minutes || 0; };
      if (k === tk) add(out.today);
      if (dt >= wk) add(out.week);
      if (dt >= mo) add(out.month);
      if (dt >= yr) add(out.year);
    }
    return out;
  }
  function bump(kind, n) {
    const d = load(); const k = dayKey();
    d.daily[k] = d.daily[k] || { pages: 0, minutes: 0 };
    d.daily[k][kind] = (d.daily[k][kind] || 0) + n;
    save();
  }
  function bookState(slug) {
    const d = load();
    if (!d.books[slug]) d.books[slug] = { read: [], last: 1, started: Date.now(), finished: null, oath: null, rating: 0, benefit: '' };
    return d.books[slug];
  }
  function pagesTotal(b) { return Number(b && b.pages) || 0; }
  function markPage(slug, page) {
    const st = bookState(slug);
    if (!st.read.includes(page)) { st.read.push(page); st.read.sort((a, b) => a - b); bump('pages', 1); }
    st.last = page; save();
  }
  function code(prefix) {
    const s = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = ''; for (let i = 0; i < 6; i++) out += s[Math.floor(Math.random() * s.length)];
    return `${prefix}-${new Date().getFullYear()}-${out}`;
  }
  function addCert(c) {
    const d = load(); c.id = c.id || ('c' + Date.now().toString(36)); c.date = c.date || new Date().toISOString();
    c.code = c.code || code(c.kind === 'lecture' ? 'L' : 'B');
    d.certs.unshift(c); save(); return c;
  }
  function name() { return (load().profile.name || '').trim(); }
  function setName(v) { load().profile.name = v.trim(); save(); }
  function initials() { const n = name(); return n ? n.trim()[0] : '؟'; }


  function avatar() { return load().profile.avatar || ''; }
  function setAvatar(v) { load().profile.avatar = v || ''; save(); }
  function shortName() {
    const n = name();
    if (!n) return 'حسابي';
    const parts = n.split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).join(' ');
  }
  function avatarHtml(cls) {
    const a = avatar();
    if (a) return `<span class="avatar has-img ${cls || ''}"><img src="${esc(a)}" alt=""></span>`;
    return `<span class="avatar ${cls || ''}">${esc(initials())}</span>`;
  }
  /* الكتب الخاصة بالقارئ (مقرءاتي) */
  function customs() { return load().custom || []; }
  function customById(id) { return customs().find(b => b.id === id) || null; }
  function addCustom(b) {
    const d = load();
    b.id = b.id || ('c' + Date.now().toString(36));
    b.read = b.read || [];
    b.last = b.last || 1;
    b.created = b.created || Date.now();
    d.custom.push(b); save(); return b;
  }
  function updateCustom(id, patch) {
    const d = load(); const i = d.custom.findIndex(b => b.id === id);
    if (i < 0) return null;
    d.custom[i] = Object.assign({}, d.custom[i], patch); save(); return d.custom[i];
  }
  function delCustom(id) {
    const d = load(); d.custom = d.custom.filter(b => b.id !== id); save();
  }
  function allBooks(platform) {
    return (platform || []).concat(customs().map(b => ({
      id: b.id, title: b.title, author: b.author || '', section: 'mine',
      pages: Number(b.pages) || 0, cover: b.cover || '', custom: true, note: b.note || '', arch: b.arch || null
    })));
  }

  /* أغلفة تصميمية للكتب التي لا غلاف لها: لون القسم + العنوان + المؤلف */
  const SECSTYLE = {
    kids:        ['#0E6E5C', '#0A4F42', 'للصغار والأطفال'],
    arba3iniyat: ['#7A4416', '#4E2A0C', 'الأربعينيات'],
    manawaat:    ['#2C4A7C', '#1B3055', 'منوعات'],
    uluma:       ['#0C4D97', '#072F5F', 'كتب العلماء'],
    quran:       ['#0C4D97', '#072F5F', 'القرآن وعلومه'],
    hadith:      ['#155E4B', '#0B3A2E', 'الحديث وعلومه'],
    kholasa:     ['#5B3A7A', '#3B2452', 'الخلاصة العلمية'],
    works:       ['#8A5A12', '#5C3A08', 'الأعمال الكاملة'],
    mine:        ['#43506B', '#2A3345', 'مقرءاتي الخاصة'],
    tarefi:      ['#123E5C', '#0A2438', 'كتب الطريفي']
  };
  function wrapTitle(t, maxChars) {
    const words = String(t || '').replace(/\s+/g, ' ').trim().split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      if (!cur) { cur = w; continue; }
      if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function coverSvg(b) {
    b = b || {};
    const sec = SECSTYLE[b.section || b.sec] || ['#43506B', '#2A3345', 'مسارين'];
    const title = String(b.title || b.t || 'كتاب').trim();
    const author = String(b.author || b.a || '').trim();
    let fs = 42, lines = [];
    for (const f of [42, 36, 31, 27, 23]) {
      fs = f;
      lines = wrapTitle(title, Math.floor(500 / (f * 0.56)));
      if (lines.length <= 4) break;
    }
    if (lines.length > 4) { lines = lines.slice(0, 4); lines[3] = lines[3].replace(/.{2}$/, '') + '…'; }
    const lh = Math.round(fs * 1.5);
    const blockH = lines.length * lh;
    const startY = 400 - Math.round(blockH / 2) + fs;
    const titleTspans = lines.map((l, i) =>
      `<tspan x="300" y="${startY + i * lh}">${esc(l)}</tspan>`).join('');
    const authorLine = author
      ? `<text x="300" y="${Math.min(740, startY + blockH + 58)}" text-anchor="middle" font-family="serif" font-size="26" fill="#EBD9A8">${esc(author.slice(0, 42))}</text>`
      : '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="${sec[0]}"/><stop offset="1" stop-color="${sec[1]}"/></linearGradient></defs>
<rect width="600" height="800" fill="url(#g)"/>
<rect x="26" y="26" width="548" height="748" fill="none" stroke="#C09A55" stroke-width="2" opacity=".55"/>
<rect x="40" y="40" width="520" height="720" fill="none" stroke="#FFFFFF" stroke-width="1" opacity=".18"/>
<text x="300" y="108" text-anchor="middle" font-family="serif" font-size="24" fill="#EBD9A8" letter-spacing="2">${esc(sec[2])}</text>
<line x1="230" y1="132" x2="370" y2="132" stroke="#C09A55" stroke-width="2" opacity=".7"/>
<text text-anchor="middle" font-family="serif" font-weight="700" font-size="${fs}" fill="#FFFFFF">${titleTspans}</text>
${authorLine}
<text x="300" y="756" text-anchor="middle" font-family="serif" font-size="19" fill="#FFFFFF" opacity=".72">مسارين</text>
</svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  const coverOf = b => {
    if (!b) return coverSvg({});
    if (b.cover) return b.cover;
    if (b.nc) return coverSvg(b);
    return (b.arch && b.arch.id) ? `https://archive.org/services/img/${b.arch.id}` : coverSvg(b);
  };
  // أي صورة تغلاف مكسورة تُستبدل بغلاف مُولَّد (حرف/عنوان على خلفية) بدل أيقونة الصورة المفقودة
  if (typeof document !== 'undefined') {
    document.addEventListener('error', function (e) {
      const t = e.target;
      if (!t || t.tagName !== 'IMG' || t.dataset.fb) return;
      t.dataset.fb = '1';
      const title = (t.getAttribute('alt') || '').trim() || 'كتاب';
      const sec = t.dataset.sec || '';
      t.src = coverSvg({ title: title, section: sec });
    }, true);
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => new Intl.NumberFormat('en-US').format(n || 0);
  const fmtDate = iso => { const d = new Date(iso); return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`; };
  /* قواعد العدد والمعدود في العربية: ١ مفرد، ٢ مثنى، ٣–١٠ جمع، ١١+ مفرد منصوب */
  function arCount(n, one, two, few, many) {
    n = Math.round(n || 0);
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return `${fmt(n)} ${few}`;
    return `${fmt(n)} ${many}`;
  }
  function arHours(n) { return arCount(n, 'ساعة', 'ساعتان', 'ساعات', 'ساعة'); }
  function arMinutes(n) { return arCount(n, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة'); }
  function fmtDur(min) {
    min = Math.round(min || 0);
    const h = Math.floor(min / 60), m = min % 60;
    if (h && m) return `${arHours(h)} و${arMinutes(m)}`;
    if (h) return arHours(h);
    return arMinutes(m);
  }
  /* أيقونات الفلاتر: مجموعة أيقونات خطّية حرّة (Feather/MIT) لكل فلتر، بلا أي شكل يشبه الصليب */
  const FICON_SVG = {
    all: '<path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/>',
    mine: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
    progress: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    done: '<path d="M21 11.1V12a9 9 0 1 1-5.3-8.2"/><path d="m8.5 11.5 3 3L22 5"/>',
    quran: '<path d="M4 4h7a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H4z"/><path d="M20 4h-3a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5H20z"/><path d="M12 3v2"/>',
    hadith: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h6"/>',
    kholasa: '<path d="m12 2 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
    manawaat: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    works: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    arbaeen: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
    selections: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 8 5-3 5 3-1.5-8"/>',
    kids: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>'
  };
  const FTITLES = { all: 'كل الكتب', mine: 'مقروءاتي الخاصة', progress: 'قيد القراءة', done: 'مكتملة', kids: 'للصغار والأطفال' };
  /* شريط فلاتر «كل الكتب»: ثمانية عناصر فقط بهذا الترتيب.
     الأقسام الخمسة (العلماء، الأعمال الكاملة، الأربعينيات، مختارات، الصغار) لا تظهر هنا، بل داخل «منوعات». */
  function libraryFilters() {
    return [
      ['all', FTITLES.all], ['mine', FTITLES.mine], ['progress', FTITLES.progress], ['done', FTITLES.done],
      ['quran', 'القرآن وعلومه'], ['hadith', 'الحديث وعلومه'], ['kholasa', 'الخلاصة العلمية'], ['manawaat', 'منوعات']
    ];
  }
  /* شريط الفلاتر في بقية الأقسام: الأقسام الخاصة بالصفحة */
  function filterItems(sections) {
    const base = [['all', FTITLES.all], ['mine', FTITLES.mine], ['progress', FTITLES.progress], ['done', FTITLES.done]];
    const DEF = [['quran', 'القرآن وعلومه'], ['hadith', 'الحديث وعلومه'], ['kholasa', 'الخلاصة العلمية'], ['manawaat', 'منوعات'], ['works', 'الأعمال الكاملة']];
    const src = (sections && sections.length) ? sections : DEF.map(([id, title]) => ({ id, title }));
    const secs = src.filter(s => s.id !== 'mine' && s.id !== 'kids').map(s => [s.id, s.title]);
    return base.concat(secs);
  }
  function chipIcon(k) {
    const p = FICON_SVG[k] || FICON_SVG.all;
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  }
  function emptyState(key) {
    const hints = { mine: 'لم تُضِف كتبًا خاصة بعد. تقدر تضيف كتابك من صفحة مقروءاتي الخاصة.',
                    progress: 'لم تبدأ أي كتاب بعد. افتح أي كتاب وابدأ القراءة ليظهر هنا.',
                    done: 'لا كتاب مكتمل بعد. أكمل صفحات أي كتاب ليظهر هنا.' };
    return `<div class="soon-empty">
      <div class="se-ic">${chipIcon(key)}</div>
      <h3>لا توجد كتب في هذا التصنيف</h3>
      <p>${esc(hints[key] || 'جرّب كلمة أخرى في البحث، أو اختر تصنيفًا مختلفًا.')}</p>
    </div>`;
  }
  function chipsHtml(items, active) {
    return items.map(([k, t]) =>
      `<button class="chip2${active === k ? ' active' : ''}" data-f="${k}"><span class="ci">${chipIcon(k)}</span><span class="ct">${esc(t)}</span></button>`).join('');
  }
  // شريط الأقسام الثمانية — يُعرض أعلى كل صفحة قسم (بند ١٧)
  const SECTIONS8 = [
    ['all', 'كل الكتب', 'books.html'],
    ['mine', 'مقروءاتي الخاصة', 'custom.html'],
    ['progress', 'قيد القراءة', 'books.html?f=progress'],
    ['done', 'مكتملة', 'books.html?f=done'],
    ['quran', 'القرآن وعلومه', 'books.html?s=quran'],
    ['hadith', 'الحديث وعلومه', 'books.html?s=hadith'],
    ['kholasa', 'الخلاصة العلمية', 'books.html?s=kholasa'],
    ['manawaat', 'منوعات', 'manawaat.html']
  ];
  const sectionStrip = key => {
    const css = '<style>.secstrip{display:flex;gap:8px;overflow-x:auto;padding:2px 0 10px;scrollbar-width:none}'
      + '.secstrip::-webkit-scrollbar{display:none}'
      + '.secstrip a{flex:0 0 auto;display:inline-flex;align-items:center;padding:9px 14px;border-radius:999px;'
      + 'border:1px solid var(--line,#e5e7eb);background:#fff;color:inherit;text-decoration:none;font-size:14px;white-space:nowrap}'
      + '.secstrip a.on{background:#0C4D97;color:#fff;border-color:#0C4D97;font-weight:600}'
      + '.secstrip .strip-share{flex:0 0 auto;padding:9px 14px;border-radius:999px;border:1px solid var(--line,#e5e7eb);'
      + 'background:#FBF3DF;color:#8A6A24;font:inherit;font-size:14px;white-space:nowrap;cursor:pointer}</style>';
    const INNER = [
      ['uluma', 'كتب العلماء', 'uluma.html'],
      ['works', 'الأعمال الكاملة', 'works.html'],
      ['arba3iniyat', 'الأربعينيات', 'arba3iniyat.html'],
      ['mokhtarat', 'مختارات', 'manawaat.html#mokhtarat'],
      ['kids', 'للصغار والأطفال', 'kids.html'],
      ['listen', 'المسار السماعي', 'listen.html']
    ];
    const html = SECTIONS8.concat(INNER).map(([k, t, h]) => `<a href="${h}"${k === key ? ' class="on" aria-current="page"' : ''}>${esc(t)}</a>`).join('')
      + '<button type="button" class="strip-share" id="stripShare">مشاركة</button>';
    return css + `<nav class="secstrip" aria-label="أقسام المكتبة">${html}</nav>`;
  };
  return { load, save, dayKey, startOfWeek, sums, bump, bookState, pagesTotal, markPage, addCert, name, setName, initials, avatar, setAvatar, shortName, avatarHtml, customs, customById, addCustom, updateCustom, delCustom, allBooks, coverOf, coverSvg, esc, fmt, fmtDate, fmtDur, arCount, arHours, arMinutes, code, filterItems, libraryFilters, chipsHtml, chipIcon, emptyState, sectionStrip, SECTIONS8 };
})();

/* أيقونات SVG */
const ICONS = {
  book: '<path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H11v16H5.5A2.5 2.5 0 0 0 3 21.5zM21 5.5A2.5 2.5 0 0 0 18.5 3H13v16h5.5A2.5 2.5 0 0 1 21 21.5z"/>',
  head: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.5" y="13.5" width="4.5" height="7" rx="2"/><rect x="17" y="13.5" width="4.5" height="7" rx="2"/>',
  cert: '<circle cx="12" cy="9" r="5.5"/><path d="M8.5 13.5 7 22l5-2.5L17 22l-1.5-8.5"/>',
  check: '<path d="m4 12.5 5 5L20 6.5"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M8 14h3M8 17h6"/>',
  medal: '<circle cx="12" cy="9" r="6"/><path d="m9 14.5-1.6 6.5 4.6-2.6 4.6 2.6L15 14.5"/><path d="m9.6 9 1.7 1.7L14.8 7"/>',
  star: '<path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  pages: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
  arrowR: '<path d="M14 6l6 6-6 6M20 12H4"/>',
  arrowL: '<path d="M10 6l-6 6 6 6M4 12h16"/>',
  print: '<path d="M7 8V3h10v5"/><rect x="4" y="8" width="16" height="8" rx="2"/><path d="M7 16h10v5H7z"/>',
  download: '<path d="M12 3v12M7 11l5 5 5-5M4 21h16"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
  quote: '<path d="M9 7H5v5h4v5H5M19 7h-4v5h4v5h-4"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  back: '<path d="M9 6l6 6-6 6"/>',
  quran: '<path d="M4 4h7a3 3 0 0 1 3 3v13a2.5 2.5 0 0 0-2.5-2.5H4z"/><path d="M20 4h-3a3 3 0 0 0-3 3v13a2.5 2.5 0 0 1 2.5-2.5H20z"/><path d="M12 3v2"/>',
  podcast: '<circle cx="12" cy="10.5" r="2.8"/><path d="M6.8 16.8a7 7 0 1 1 10.4 0"/><path d="M4.2 19.6a10.6 10.6 0 1 1 15.6 0"/>',
  play: '<path d="M8.5 5.6v12.8L19 12z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/>',
  pen: '<path d="M16.6 3.4a2.2 2.2 0 0 1 3.1 3.1L8 18.2 3.4 19.6 4.8 15z"/><path d="M14.4 5.6l4 4"/>'
};
function icon(name, cls = 'ico') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}
function starRow(n, cls = 'stars-static') {
  return `<span class="${cls}" aria-label="${n} من 5">${[1, 2, 3, 4, 5].map(i => `<svg class="ico ${i <= n ? 'on' : ''}" viewBox="0 0 24 24" fill="${i <= n ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9z"/></svg>`).join('')}</span>`;
}

/* الترويسة والتذييل وشريط التنقل السفلي */
/* ——— أزرار الفوتر: مشاركة المنصة وتثبيتها كتطبيق ——— */
let INSTALL_EVT = null;
function wireFooterActions() {
  const share = document.getElementById('shareBtn');
  const install = document.getElementById('installBtn');
  const note = document.getElementById('installNote');
  if (share) {
    share.hidden = false;
    share.onclick = async () => {
      const url = location.origin + '/';
      const text = 'مسارين — مسار قرائي وسماعي: كتب تُقرأ صفحة بصفحة داخل المنصة، ومحاضرات تُشغَّل في مكانها.';
      try { if (navigator.share) { await navigator.share({ title: 'مسارين', text, url }); return; } } catch (e) {}
      try {
        await navigator.clipboard.writeText(url);
        const sp = share.querySelector('span');
        sp.textContent = 'تم نسخ الرابط';
        setTimeout(() => { sp.textContent = 'شارك المنصة'; }, 2200);
      } catch (e) { window.prompt('انسخ رابط المنصة:', url); }
    };
  }
  if (install) {
    const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
    if (!standalone) {
      install.hidden = false;
      install.onclick = async () => {
        if (INSTALL_EVT) {
          INSTALL_EVT.prompt();
          const r = await INSTALL_EVT.userChoice.catch(() => null);
          if (r && r.outcome === 'accepted') { INSTALL_EVT = null; install.hidden = true; if (note) note.hidden = true; }
          return;
        }
        if (note) note.hidden = !note.hidden;
      };
    }
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); INSTALL_EVT = e; const b = document.getElementById('installBtn'); if (b) b.hidden = false; });
  window.addEventListener('appinstalled', () => { INSTALL_EVT = null; const b = document.getElementById('installBtn'); if (b) b.hidden = true; const n = document.getElementById('installNote'); if (n) n.hidden = true; });
}

function paintChrome(active, opts) {
  const planCta = (opts && opts.plan) ? `
  <section class="plan-cta" style="padding:30px 0 6px">
    <div class="wrap" style="text-align:center">
      <a class="btn plan-btn" href="mokhatat.html"><span class="pb-ic">${icon('cal')}</span><span class="pb-t">احصل على خطتك الشهرية</span></a>
      <p class="small muted" style="margin:10px 0 0">لوحة تخطيط ومتابعة شهرية جاهزة للطباعة — نموذج مطبوع بمثال، ونموذج فارغ تكتب عليه بالقلم.</p>
    </div>
  </section>` : '';
  const nav = [
    ['index.html', 'الرئيسية', 'home', 'book'],
    ['books.html', 'المكتبة', 'books', 'pages'],
    ['sections.html', 'الأقسام', 'sec', 'menu'],
    ['ask.html', 'اسألني', 'ask', 'search'],
    ['listen.html', 'المسار السماعي', 'listen', 'head'],
    ['achievements.html', 'إنجازاتي', 'ach', 'cert']
  ];
  const nm = M.name();
  const guest = !(typeof Auth !== 'undefined' && Auth.get());
  const head = `
  <header class="topbar"><div class="wrap">
    <button class="backbtn" id="backBtn" type="button" aria-label="رجوع" title="رجوع">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
    </button>
    <a class="brand" href="index.html">
      <img class="brandmark-img" src="assets/img/logo.png" alt="مسارين">
      <span class="brandtxt"><b>مسارين</b><span>مسار قرائي · مسار سماعي</span></span>
    </a>
    <nav class="nav">
      ${nav.map(([h, t, k]) => `<a href="${h}" class="${k === active ? 'active' : ''}">${t}</a>`).join('')}
      ${guest
        ? `<a class="who" id="whoBtn" href="account.html" title="دخول"><span class="avatar">${icon('user', 'ico')}</span><span class="whoname">دخول</span></a>
           <a class="who mobi" id="whoBtn2" href="account.html" title="دخول"><span class="avatar">${icon('user', 'ico')}</span></a>`
        : `<button class="who" id="whoBtn" title="ملفي">
        ${M.avatarHtml('avatar')}
        <span class="whoname">${M.esc(M.shortName())}</span>
      </button>
      <button class="who mobi" id="whoBtn2" title="ملفي">${M.avatarHtml('avatar')}</button>`}
    </nav>
  </div></header>`;
  const foot = `
  <section class="band-gold" style="padding:26px 0">
    <div class="wrap">
      <div class="bg-txt">
        <h3>قناة الكتب والصوتيات على التليجرام</h3>
        <p>كتب جديدة ومختارات صوتية تُنشر أولًا على القناة، فتابعها ليصلك الجديد.</p>
      </div>
      <a class="btn" href="https://t.me/dgegtyn/15" target="_blank" rel="noopener">افتح القناة</a>
    </div>
  </section>${planCta}
  <footer class="site"><div class="wrap">
    <div class="fcol">
      <div class="fbrand"><img class="brandmark-img sm" src="assets/img/logo.png" alt="مسارين"><b>مسارين</b></div>
      <p class="small">منصة تُثبت مقروءاتك ومسموعاتك، وتحسب صفحاتك ودقائقك، وتصدر لك شهادة بعد كل كتاب ومحاضرة.</p>
    </div>
    <div class="fcol">
      <h4>المسارات</h4>
      <a href="books.html">المكتبة القرائية</a>
      <a href="listen.html">المحاضرات السماعية</a>
      <a href="achievements.html">إنجازاتي وشهاداتي</a>
      <a href="participants.html">إنجازات المشاركين وتقييماتهم</a>
    </div>

    <div class="fcol">
      <h4>ملفي</h4>
      <a href="account.html">حسابي</a>
      <a href="account.html">نسخة من بياناتي</a>
      <span class="tiny">بياناتك محفوظة في حسابك.</span>
    </div>
    <div class="fbadges">
      <a class="fbadge" href="https://khatma.islamic1.workers.dev/#/app" target="_blank" rel="noopener" title="ختمتين — ختمتي الشهرية والسنوية" aria-label="ختمتين — ختمتي الشهرية والسنوية"><img src="assets/img/khatma.png" alt="ختمتين" width="40" height="40" loading="lazy" decoding="async"></a>
      <a class="fbadge" href="https://daqiqatayn.pages.dev" target="_blank" rel="noopener" title="دقيقتين — فائدة في دقيقتين" aria-label="دقيقتين — فائدة في دقيقتين"><img src="assets/img/daqiqatayn.png" alt="دقيقتين" width="40" height="40" loading="lazy" decoding="async"></a>
      <button class="fbtn" id="shareBtn" type="button" hidden><span>شارك المنصة</span></button>
      <button class="fbtn" id="installBtn" type="button" hidden><span>تثبيت كتطبيق</span></button>
      <p class="fnote" id="installNote" hidden>للتثبيت: من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p>
    </div>
  </div></footer>
  <nav class="tabbar">
    ${nav.map(([h, t, k, ic]) => `<a href="${h}" class="${k === active ? 'active' : ''}">${icon(ic, 'ico')}<span>${t.replace('المسار السماعي', 'السماعي')}</span></a>`).join('')}
  </nav>`;
  document.body.insertAdjacentHTML('afterbegin', head);
  wireFooterActions();
  document.body.insertAdjacentHTML('beforeend', foot);
  const bk = document.getElementById('backBtn');
  if (bk) bk.addEventListener('click', () => {
    if (history.length > 1) history.back();
    else location.href = 'index.html';
  });
  document.getElementById('whoBtn').addEventListener('click', openProfile);
  document.getElementById('whoBtn2').addEventListener('click', openProfile);
}

function openProfile() {
  const nm = M.name();
  document.body.insertAdjacentHTML('beforeend', `
  <div class="modal open" id="profModal"><div class="box">
    <h3>ملفي في مسارين</h3>
    <p class="muted small">الاسم الذي يظهر على شهاداتك وتقييماتك.</p>
    <div class="field"><label class="f">الاسم الكامل</label>
      <input class="i" id="pfName" value="${M.esc(nm)}" placeholder="مثال: عبد الله محمد"></div>
    <div class="actions">
      <button class="btn" onclick="saveProfile()">حفظ</button>
      <button class="btn ghost" onclick="closeModal('profModal')">إغلاق</button>
    </div>
  </div></div>`);
  const inp = document.getElementById('pfName'); inp.focus();
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') saveProfile(); });
}
function saveProfile() {
  const v = document.getElementById('pfName').value.trim();
  if (!v) return;
  M.setName(v); closeModal('profModal'); location.reload();
}
function closeModal(id) { const el = document.getElementById(id); if (el) el.remove(); }
function exportData() {
  const blob = new Blob([JSON.stringify(M.load(), null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'masarayn-backup.json'; a.click();
}


/* ——— الحسابات ——— */
const Auth = (() => {
  const TK = 'msn.token';
  const get = () => { try { return localStorage.getItem(TK) || ''; } catch (e) { return ''; } };
  const set = t => { try { localStorage.setItem(TK, t); } catch (e) {} };
  const clear = () => { try { localStorage.removeItem(TK); } catch (e) {} };
  async function api(path, opts) {
    opts = opts || {};
    const headers = Object.assign({}, opts.headers || {});
    if (get()) headers['authorization'] = 'Bearer ' + get();
    if (opts.body) headers['content-type'] = 'application/json';
    const r = await fetch(path, Object.assign({}, opts, { headers }));
    let data = {};
    try { data = await r.json(); } catch (e) {}
    data.status = r.status;
    return data;
  }
  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
    clear();
    try { localStorage.removeItem('masarayn.v2'); } catch (e) {}
    location.replace('account.html');
  }
  let t = null;
  function push() {
    clearTimeout(t);
    t = setTimeout(async () => {
      if (!get()) return;
      try { await api('/api/state', { method: 'PUT', body: JSON.stringify({ state: M.load() }) }); } catch (e) {}
    }, 1000);
  }
  const loginUrl = next => '/account?next=' + encodeURIComponent(next || (location.pathname + location.search));
  const go = next => { location.href = loginUrl(next); };
  const guest = () => !get();
  return { get, set, clear, api, logout, push, loginUrl, go, guest };
})();

function openProfile() {
  if (typeof Auth !== 'undefined' && !Auth.get()) { Auth.go(); return; }
  location.href = 'account.html';
}

(async () => {
  const path = location.pathname.replace(/\/+$/, '');
  if (/\/account(\.html)?$/.test(path)) return;
  if (!Auth.get()) {
    if (/\/(reader|achievements|cert)(\.html)?$/.test(path)) location.replace(Auth.loginUrl(path + location.search));
    return;
  }
  const r = await Auth.api('/api/state');
  if (r.status === 401) { Auth.clear(); location.replace('account.html'); return; }
  if (r.ok && r.state) {
    const fresh = JSON.stringify(r.state);
    let cached = '';
    try { cached = localStorage.getItem('masarayn.v2') || ''; } catch (e) {}
    if (fresh !== cached) {
      try { localStorage.setItem('masarayn.v2', fresh); } catch (e) {}
      if (cached && !sessionStorage.getItem('msn.synced')) { sessionStorage.setItem('msn.synced', '1'); location.reload(); }
    }
  }
})();

/* تسجيل عامل الخدمة: تثبيت على الجهاز، عمل بلا اتصال، وتنبيه عند وجود تحديث */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloading) return;
        reloading = true;
        location.reload();
      });
      function showUpdate(worker) {
        if (document.getElementById('swUpdateBar') || !worker) return;
        const bar = document.createElement('div');
        bar.id = 'swUpdateBar';
        bar.dir = 'rtl';
        bar.style.cssText = 'position:fixed;inset-inline:0;bottom:0;z-index:99999;background:#0C4D97;color:#fff;display:flex;gap:12px;align-items:center;justify-content:center;padding:12px 16px;font-family:inherit;font-size:15px;box-shadow:0 -2px 12px rgba(0,0,0,.18)';
        bar.innerHTML = '<span>في تحديث للتطبيق — اضغط تحديث الآن.</span>';
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = 'تحديث الآن';
        b.style.cssText = 'background:#C09A55;color:#fff;border:0;border-radius:8px;padding:8px 16px;font:inherit;cursor:pointer';
        b.onclick = () => { worker.postMessage({ type: 'SKIP_WAITING' }); b.disabled = true; b.textContent = 'جارٍ التحديث…'; };
        bar.appendChild(b);
        document.body.appendChild(bar);
      }
      if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdate(nw);
        });
      });
      // فحص دوري: قد تكون النسخة الجديدة جاهزة قبل تركيب المستمع
      setInterval(() => {
        if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
      }, 4000);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
      });
      reg.update().catch(() => {});
    } catch (e) {}
  });
}
