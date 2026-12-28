/* مسارات — النواة المشتركة */
const M = (() => {
  const KEY = 'masarat.v1';
  const DEF = { profile: { name: '' }, books: {}, listens: [], daily: {}, certs: [], seeded: false };
  let data = null;

  function load() {
    if (data) return data;
    try { data = Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (e) { data = Object.assign({}, DEF); }
    data.books = data.books || {}; data.listens = data.listens || [];
    data.daily = data.daily || {}; data.certs = data.certs || [];
    return data;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(load())); } catch (e) {} }
  function reset() { data = Object.assign({}, DEF); save(); }

  const pad = n => String(n).padStart(2, '0');
  function dayKey(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function parseDay(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }

  function startOfWeek(d = new Date()) { // الأسبوع يبدأ السبت
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diff = (x.getDay() + 1) % 7; // السبت = 0
    x.setDate(x.getDate() - diff); return x;
  }
  function sums() {
    const d = load().daily, now = new Date();
    const wk = startOfWeek(now), mo = new Date(now.getFullYear(), now.getMonth(), 1), yr = new Date(now.getFullYear(), 0, 1);
    const out = { today: { pages: 0, minutes: 0 }, week: { pages: 0, minutes: 0 }, month: { pages: 0, minutes: 0 }, year: { pages: 0, minutes: 0 } };
    const tk = dayKey(now);
    for (const [k, v] of Object.entries(d)) {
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
  function initials() { const n = name(); return n ? n.split(' ').slice(0, 2).map(w => w[0]).join('') : '؟'; }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function fmt(n) { return new Intl.NumberFormat('en-US').format(n || 0); }
  function fmtDate(iso) { const d = new Date(iso); return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`; }
  function fmtDur(min) {
    min = Math.round(min || 0);
    const h = Math.floor(min / 60), m = min % 60;
    if (h && m) return `${fmt(h)} س ${m} د`;
    if (h) return `${fmt(h)} ساعة`;
    return `${m} دقيقة`;
  }
  function arNum(n) { return fmt(n); }

  return { load, save, reset, dayKey, startOfWeek, sums, bump, bookState, markPage, addCert, name, setName, initials, esc, fmt, fmtDate, fmtDur, code };
})();

/* الترويسة والتذييل */
function paintChrome(active) {
  const nav = [
    ['index.html', 'الرئيسية', 'home'],
    ['books.html', 'المكتبة', 'books'],
    ['listen.html', 'المسار السماعي', 'listen'],
    ['achievements.html', 'إنجازاتي', 'ach']
  ];
  const nm = M.name();
  const head = `
  <header class="topbar"><div class="wrap">
    <a class="brand" href="index.html">
      <img src="assets/img/logo.jpg" alt="شعار مسارات">
      <span><b>مسارات</b><span>مسار قرائي · مسار سماعي</span></span>
    </a>
    <nav class="nav">
      ${nav.map(([h, t, k]) => `<a href="${h}" class="${k === active ? 'active' : ''}">${t}</a>`).join('')}
      <button class="who" id="whoBtn" title="ملفي">
        <span class="avatar">${M.esc(M.initials())}</span>
        <span>${nm ? M.esc(nm.split(' ')[0]) : 'سجّل اسمك'}</span>
      </button>
    </nav>
  </div></header>`;
  const foot = `
  <footer class="site"><div class="wrap">
    <div>
      <h4>مسارات</h4>
      <p class="small" style="max-width:36ch">منصة تُثبت مقروءاتك ومسموعاتك، وتحسب صفحاتك ودقائقك، وتصدر لك شهادة بعد كل كتاب ومحاضرة.</p>
    </div>
    <div>
      <h4>المسارات</h4>
      <a href="books.html">المكتبة القرائية</a>
      <a href="listen.html">المحاضرات السماعية</a>
      <a href="achievements.html">إنجازاتي وشهاداتي</a>
    </div>
    <div>
      <h4>تنبيه</h4>
      <a href="#" onclick="openProfile();return false;">تعديل ملفي</a>
      <a href="#" onclick="exportData();return false;">نسخة من بياناتي</a>
      <span class="tiny" style="display:block;margin-top:8px">البيانات محفوظة على جهازك.</span>
    </div>
    <div class="copy">مسارات — جميع الحقوق محفوظة ${new Date().getFullYear()}</div>
  </div></footer>`;
  document.body.insertAdjacentHTML('afterbegin', head);
  document.body.insertAdjacentHTML('beforeend', foot);
  document.getElementById('whoBtn').addEventListener('click', openProfile);
}

function openProfile() {
  const nm = M.name();
  const html = `
  <div class="modal open" id="profModal"><div class="box">
    <h3>ملفي في مسارات</h3>
    <p class="muted small">الاسم الذي يظهر على شهاداتك.</p>
    <div class="field"><label class="f">الاسم الكامل</label>
      <input class="i" id="pfName" value="${M.esc(nm)}" placeholder="مثال: عبد الله محمد"></div>
    <div class="actions">
      <button class="btn" onclick="saveProfile()">حفظ</button>
      <button class="btn ghost" onclick="closeModal('profModal')">إغلاق</button>
    </div>
  </div></div>`;
  document.body.insertAdjacentHTML('beforeend', html);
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
  a.href = URL.createObjectURL(blob); a.download = 'masarat-backup.json'; a.click();
}
