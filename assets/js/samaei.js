/* مسارين — المسار السماعي: الأقسام الثمانية، المشغّل المدمج، تتبّع الاستماع، التقييمات */
(() => {
  const TYPES = { video: 'مقطع واحد', playlist: 'قائمة تشغيل', channel: 'قناة على يوتيوب', telegram: 'قناة على تليجرام', list: 'قائمة مقاطع' };
  const TICON = { video: 'head', playlist: 'pages', channel: 'link', telegram: 'link', list: 'play' };
  let DATA = null, CURSEC = null, CUR = null, P = null, TOTAL = 1;
  let NEXT = null, autoTimer = null, autoOn = false, cdLeft = 0;
  let acc = 0, lastT = null, ticker = null, dirty = false, savedAt = 0, playing = false;
  const $ = s => document.querySelector(s);
  const byId = id => {
    if (!DATA) return null;
    for (const s of DATA.sections) {
      const it = s.items.find(x => x.id === id);
      if (it) return { sec: s, item: it };
      for (const p of s.items) {
        if (!p.kids) continue;
        const k = p.kids.find(x => x.id === id);
        if (k) return { sec: s, item: k, parent: p };
      }
    }
    return null;
  };

  /* ——— سجل التتبّع ——— */
  function store() { const d = M.load(); if (!d.listening) d.listening = {}; return d.listening; }
  function rec(id) { return store()[id] || null; }
  function put(id, patch, meta) {
    const s = store();
    const r = Object.assign({ pct: 0, pos: 0, dur: 0, idx: 0, watched: 0, status: 'new', updated: 0 }, s[id] || {}, patch || {});
    if (meta) Object.assign(r, meta);
    s[id] = r; dirty = true;
    return r;
  }
  function flush(force) {
    if (!dirty) return;
    const now = Date.now();
    if (!force && now - savedAt < 6000) return;
    savedAt = now; dirty = false; M.save();
  }
  const statusOf = r => !r || !r.pct ? 'new' : (r.pct >= 100 ? 'done' : 'live');
  const statusTxt = st => st === 'done' ? 'مكتملة' : st === 'live' ? 'قيد الاستماع' : 'لم تبدأ';
  const fmtPct = v => { v = Number(v) || 0; return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + '%'; };
  const fmtClock = sec => {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s2 = sec % 60;
    const p = n => String(n).padStart(2, '0');
    return h ? `${h}:${p(m)}:${p(s2)}` : `${m}:${p(s2)}`;
  };
  function speakerOf(it) {
    let a = String(it.author || '').trim();
    if (!a) return '';
    a = a.replace(/^القناة الرسمية ل(ل)?/, '').replace(/^قناة\s+/, '').replace(/^قناه\s+/, '').trim();
    // نعرض اسم المحاضر فقط إذا كان الاسم اسم شخص، لا اسم قناة أو سلسلة
    if (/الشيخ|الشيخه|د\.|الدكتور|الإمام|ابن|بن/.test(a)) return a;
    return '';
  }

  /* ——— الأدوات ——— */
  function loadYT() {
    if (window.YT && window.YT.Player) return Promise.resolve();
    if (window.__ytP) return window.__ytP;
    window.__ytP = new Promise(res => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); res(); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => res();
      document.head.appendChild(s);
      setTimeout(res, 9000);
    });
    return window.__ytP;
  }

  /* ——— توسيع القنوات إلى مقاطع تعمل داخل المنصة ——— */
  function expand() {
    for (const s of DATA.sections) {
      for (const it of s.items) {
        it.sec = s.id;
        if (it.type === 'telegram' && it.ref && !it.tg) it.tg = String(it.ref);
        if (!['channel', 'list'].includes(it.type) || !Array.isArray(it.videos) || !it.videos.length) continue;
        it.kids = it.videos.map(v => ({
          id: it.id + '~' + v.vid, type: 'video', vid: v.vid, title: v.title,
          url: 'https://www.youtube.com/watch?v=' + v.vid,
          thumb: 'https://i.ytimg.com/vi/' + v.vid + '/mqdefault.jpg',
          author: it.title, grp: it.id, sec: s.id
        }));
      }
    }
  }
  /* العدد والمعدود: ١ مفرد، ٢ مثنى، ٣–١٠ جمع، ١١+ مفرد منصوب */
  const clipsTxt = n => {
    n = Number(n) || 0;
    if (n === 1) return 'مقطع واحد';
    if (n === 2) return 'مقطعان';
    if (n >= 3 && n <= 10) return `${M.fmt(n)} مقاطع`;
    return `${M.fmt(n)} مقطعًا`;
  };
  const listsTxt = n => {
    n = Number(n) || 0;
    if (n === 1) return 'قائمة واحدة';
    if (n === 2) return 'قائمتان';
    if (n >= 3 && n <= 10) return `${M.fmt(n)} قوائم`;
    return `${M.fmt(n)} قائمة`;
  };
  const secCount = sec => (sec.count === 'clips' || sec.items.every(x => x.type === 'video') ? clipsTxt(sec.items.length) : listsTxt(sec.items.length));
  function grpStat(ch) {
    let sum = 0, n = 0, done = 0;
    for (const k of ch.kids) {
      const r = rec(k.id);
      if (!r || !r.pct) continue;
      n++; sum += r.pct; if (r.pct >= 95) done++;
    }
    return { pct: n ? Math.round(sum / n) : 0, started: n, done, total: ch.kids.length };
  }
  function rowHtml(it) {
    const r = rec(it.id), st = statusOf(r), pct = r ? r.pct : 0;
    const isGrp = !!it.kids, g = isGrp ? grpStat(it) : null;
    const ext = it.type === 'telegram' || (it.type === 'channel' && !isGrp);
    const soon = it.type === 'list' && !isGrp;          // قائمة أُعلنت ولم تُضف مقاطعها بعد
    const sub = isGrp
      ? `${clipsTxt(it.kids.length)} داخل المنصة`
      : soon ? 'قائمة مقاطع · تُضاف قريبًا'
      : `${TYPES[it.type] || ''}${it.ytitle && it.ytitle !== it.title ? ' · ' + M.esc(it.ytitle) : ''}`;
    const barPct = isGrp ? g.pct : pct;
    const badge = isGrp
      ? (g.started ? `${M.fmt(g.done)} من ${M.fmt(g.total)} مكتمل` : clipsTxt(g.total))
      : soon ? 'قريبًا'
      : (st === 'new' ? (ext ? 'خارجي' : 'لم تبدأ') : (st === 'done' ? icon('check') + ' مكتملة' : statusTxt(st) + ' · ' + pct + '%'));
    return `<button class="sama-row" data-id="${it.id}" type="button">
        <span class="sr-ic">${icon(isGrp ? 'play' : (TICON[it.type] || 'head'))}</span>
        <span class="sr-t"><b>${M.esc(it.title)}</b>
          <span class="sr-s">${sub}</span>
          ${barPct ? `<span class="sr-p"><i style="width:${barPct}%"></i></span>` : ''}</span>
        <span class="sr-b ${isGrp ? (g.done === g.total ? 'done' : g.started ? 'live' : 'new') : soon ? 'soon' : st}">${badge}</span>
        ${(!isGrp && !soon && it.url) ? `<span class="sr-play" data-play="${it.id}" role="button" tabindex="0" title="شغّل داخل المنصة">شغّل هنا</span>` : ''}
        <span class="sr-go">${icon('back')}</span>
      </button>`;
  }
  function bindRows(scope) {
    document.querySelectorAll(scope + ' .sama-row').forEach(b => {
      b.onclick = (e) => {
        const hit = byId(b.dataset.id);
        if (!hit) return;
        /* «شغّل هنا»: المشغّل المضمّن داخل المنصة (خيار ثانوي) */
        if (e.target.closest && e.target.closest('.sr-play')) {
          e.preventDefault(); e.stopPropagation();
          openItem(b.dataset.id);
          const ps = $('#panelSec'); if (ps) ps.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        if (hit.item.kids) openGroup(hit.item);
        else if (hit.item.type === 'list') openSoon(hit.item, hit.sec);
        /* الافتراضي: يفتح يوتيوب في تاب جديد */
        else if (hit.item.url) { const w = window.open(hit.item.url, '_blank', 'noopener'); if (!w) openItem(b.dataset.id); }
        else openItem(b.dataset.id);
      };
    });
  }

  /* ——— الأقسام ——— */
  function renderTiles() {
    $('#tiles').innerHTML = DATA.sections.map(s => {
      const n = s.items.length;
      return `<button class="sama-tile${CURSEC === s.id ? ' active' : ''}" data-sec="${s.id}" type="button">
        <span class="ic">${icon(s.icon || 'head')}</span>
        <span class="st-t">${M.esc(s.title)}</span>
        <span class="st-n">${secCount(s)}</span>
      </button>`;
    }).join('');
    document.querySelectorAll('#tiles .sama-tile').forEach(b => b.onclick = () => openSection(b.dataset.sec, true));
  }

  /* ——— قائمة مقاطع مُقسَّمة: ٣٠ صفًا ثم زر «المزيد» ——— */
  const PAGE = 30;
  function pagedList(items, render, bind) {
    const id = 'pl' + Math.random().toString(36).slice(2, 8);
    setTimeout(() => {
      const box = document.getElementById(id);
      if (!box) return;
      const more = document.createElement('button');
      more.type = 'button'; more.id = 'moreBtn'; more.className = 'btn ghost sama-more'; more.textContent = 'المزيد';
      let shown = 0;
      const step = () => {
        const n = Math.min(PAGE, items.length - shown);
        box.insertAdjacentHTML('beforeend', items.slice(shown, shown + n).map(render).join(''));
        shown += n;
        if (bind) bind(box);
        if (shown >= items.length) { more.remove(); return; }
        more.textContent = 'المزيد (' + M.fmt(items.length - shown) + ' متبقٍ)';
      };
      if (items.length > PAGE) {
        more.onclick = step;
        box.insertAdjacentHTML('afterend', '');
        box.parentNode.insertBefore(more, box.nextSibling);
      }
      step();
    }, 0);
    return id;
  }

  function openSection(id, scroll) {
    CURSEC = id; CUR = null; renderTiles();
    const sec = DATA.sections.find(s => s.id === id);
    if (!sec) return;
    const rows = sec.items.map(rowHtml).join('');
    $('#panel').innerHTML = `<div class="sama-sec">
      <div class="sec-head"><div><span class="kicker">قسم</span><h2>${M.esc(sec.title)}</h2><p>${M.esc(sec.desc)}</p></div>
        <span class="pill">${secCount(sec)}</span></div>
      <div class="sama-list">${rows}</div>
      <p class="tiny muted" style="margin:14px 0 0">كل مقطع يُشغَّل داخل المنصة ويُحفظ موضعه، وقنوات القائمة تُفتح بمقاطعها الحديثة.</p>
    </div>`;
    bindRows('#panel');
    $('#panelSec').hidden = false;
    if (scroll) $('#panelSec').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ——— صفحة القناة: مقاطعها داخل المنصة ——— */
  function openGroup(ch) {
    CUR = null; CURSEC = ch.sec || CURSEC; renderTiles();
    const g = grpStat(ch);
    $('#panel').innerHTML = `<div class="sama-sec">
      <div class="sec-head"><div><span class="kicker">${ch.type === 'list' ? 'قائمة' : 'قناة'}</span><h2>${M.esc(ch.title)}</h2>
        <p>${ch.type === 'list' ? 'مقاطع هذه القائمة' : 'آخر ' + clipsTxt(ch.kids.length) + ' من القناة'}، تُشغَّل كلها داخل المنصة مع حفظ موضع الاستماع والتقييم.</p></div>
        <span class="pill">${clipsTxt(ch.kids.length)}</span></div>
      <div class="sama-list" id="${pagedList(ch.kids, rowHtml, box => box.querySelectorAll('.sama-row').forEach(b => {
        b.onclick = () => { const hit = byId(b.dataset.id); if (!hit) return; if (hit.item.kids) openGroup(hit.item); else if (hit.item.type === 'list') openSoon(hit.item, hit.sec); else openItem(b.dataset.id); };
      }))}"></div>
      <p class="tiny muted" style="margin:14px 0 0">${g.started ? `${M.fmt(g.done)} مكتمل من ${M.fmt(g.total)} · متوسط التقدّم ${g.pct}%` : 'لم تبدأ أي مقطع بعد.'}</p>
    </div>`;
    $('#panelSec').hidden = false;
    $('#panelSec').scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(null, '', '#g=' + ch.id);
  }

  /* قائمة أُعلنت ولم تصل مقاطعها بعد: صفحة هادئة بلا أي شارة حمراء */
  function openSoon(it, sec) {
    CUR = null; CURSEC = sec ? sec.id : CURSEC; renderTiles();
    $('#panel').innerHTML = `<div class="sama-sec">
      <div class="sec-head"><div><span class="kicker">قائمة</span><h2>${M.esc(it.title)}</h2>
        <p>هذه القائمة قيد التجهيز، وستُضاف مقاطعها وتُشغَّل داخل المنصة مثل بقية القوائم.</p></div>
        <span class="pill">قريبًا</span></div>
      <div class="sama-empty">${icon('play')}<b>لم تُضف مقاطعها بعد</b>
        <span>اختر قسمًا آخر من الأقسام الثمانية، أو ارجع إلى «بثوث (بودكاست)» لبقية القوائم.</span></div>
    </div>`;
    $('#panelSec').hidden = false;
    $('#panelSec').scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(null, '', '#g=' + it.id);
  }

  /* ——— العنصر ——— */
  function openItem(id) {
    const hit = byId(id);
    if (!hit) return;
    CUR = hit.item; CURSEC = hit.sec.id; renderTiles();
    const it = CUR, r = rec(it.id) || { pct: 0, pos: 0, status: 'new' };
    const isTg = it.type === 'telegram';
    const isChFallback = it.type === 'channel' && !it.kids;
    const ext = isTg || isChFallback;
    const par = hit.parent;
    const rest = par ? par.kids.filter(x => x.id !== it.id) : hit.sec.items.filter(x => x.id !== it.id);
    const backTo = par ? par.title : hit.sec.title;
    /* المادة التالية في نفس القناة/القسم: للانتقال التلقائي بعد انتهاء المقطع */
    const seq = par ? par.kids : hit.sec.items;
    const i0 = seq.findIndex(x => x.id === it.id);
    NEXT = null;
    for (let i = i0 + 1; i < seq.length; i++) { if (seq[i].type !== 'telegram') { NEXT = seq[i]; break; } }
    stopAuto();
    const auto = autoOn; autoOn = false;
    const altHref = M.esc(it.url);
    const altTxt = isTg ? 'افتح على تليجرام' : 'افتح على يوتيوب';
    const subLine = isTg
      ? 'قناة على تليجرام'
      : (par ? M.esc(par.title) : (TYPES[it.type] || '')) + (it.ytitle && it.ytitle !== it.title ? ' · ' + M.esc(it.ytitle) : '');

    $('#panel').innerHTML = `<div class="sama-player">
      <div class="pl-top">
        <button class="btn sm ghost" id="backSec" type="button">${icon('arrowR')} ${M.esc(backTo)}</button>
        <div class="pl-h"><h2>${M.esc(it.title)}</h2>
          <p class="tiny muted">${subLine}</p></div>
      </div>
      ${isTg
        ? `<div class="pl-frame tg"><iframe src="https://t.me/${M.esc(it.tg || '')}?embed=1" title="${M.esc(it.title)}" frameborder="0" scrolling="no" allowfullscreen></iframe></div>
           <p class="tiny muted" style="margin:10px 0 0">تُعرض منشورات القناة داخل الصفحة. ودجت تليجرام لا يبلّغ عن حالة التشغيل، فلا تُحتسب له نسبة استماع ولا شهادة.
             · <a href="${altHref}" target="_blank" rel="noopener">افتح على تليجرام</a></p>`
        : isChFallback
          ? `<div class="pl-ext"><span class="pe-ic">${icon('user')}</span>
             <p>هذه قناة على يوتيوب ولم تُجهَّز مقاطعها بعد، فتُفتح خارج المنصة.</p>
             <a class="btn" href="${altHref}" target="_blank" rel="noopener">${altTxt}</a></div>`
          : `<div class="pl-frame"><div id="ytHost"></div></div>
           <div class="pl-state">
             <div class="pl-bar"><i id="plBar" style="width:${(() => { const v = Number(r.pctX != null ? r.pctX : r.pct) || 0; return v > 0 ? Math.max(1.5, v) : 0; })()}%"></i></div>
             <div class="pl-meta"><span id="plPct">${fmtPct(r.pctX != null ? r.pctX : r.pct)}</span><span id="plStat">${statusTxt(statusOf(r))}</span>
               <span class="pl-watch" id="plWatch">${r.iw ? `سُمع ${fmtClock(r.iw)} من ${fmtClock(r.dur)}` : 'لم يُسمع منه شيء بعد'}</span>
               <button class="btn sm ghost" id="rateBtn" type="button">${icon('star')} قيّم</button>
               ${NEXT ? `<button class="btn sm ghost" id="plNextBtn" type="button">${icon('arrowL')} المقطع التالي</button>` : ''}
             </div>
             <p class="pl-note">${icon('check')} يُقاس التقدّم بزمن مشاهدتك الفعلي: التقديم اليدوي أو السحب على الشريط لا يُحتسب، ولا يكتمل المقطع إلا بمشاهدته حتى نهايته.</p>
           </div>`}
      ${NEXT ? `<div class="pl-next" id="plNext" hidden>
        <span class="pn-t">انتهى المقطع · التالي: <b>${M.esc(NEXT.title)}</b></span>
        <span class="pn-cd" id="plCd"></span>
        <span class="pn-btns"><button class="btn sm gold" id="plGoNext" type="button">${icon('play')} شغّله الآن</button>
          <button class="btn sm ghost" id="plStay" type="button">إلغاء</button></span>
      </div>` : ''}
      <div class="pl-rate" id="plRate"></div>
      <div class="pl-rest">
        <h3>${par ? 'بقية مقاطع القناة' : 'بقية ' + M.esc(hit.sec.title)}</h3>
        <div class="sama-list" id="${pagedList(rest, x => {
          const rr = rec(x.id), st = statusOf(rr);
          return `<button class="sama-row sm" data-id="${x.id}" type="button">
            <span class="sr-ic">${icon(TICON[x.type] || 'head')}</span>
            <span class="sr-t"><b>${M.esc(x.title)}</b><span class="sr-s">${M.esc(TYPES[x.type] || '')}</span></span>
            <span class="sr-b ${st}">${st === 'new' ? '' : statusTxt(st) + ' · ' + rr.pct + '%'}</span></button>`;
        }, box => box.querySelectorAll('.sama-row').forEach(b => b.onclick = () => { openItem(b.dataset.id); $('#panelSec').scrollIntoView({ behavior: 'smooth', block: 'start' }); }))}"></div>
      </div>
    </div>`;

    $('#backSec').onclick = () => par ? openGroup(par) : openSection(hit.sec.id, true);
    $('#panelSec').hidden = false;
    history.replaceState(null, '', '#i=' + it.id);
    const gn = $('#plGoNext'), gb = $('#plNextBtn'), gs = $('#plStay');
    if (gn) gn.onclick = goNext;
    if (gb) gb.onclick = goNext;
    if (gs) gs.onclick = () => { stopAuto(); const bar = $('#plNext'); if (bar) bar.hidden = true; };
    loadReviews(it.id, $('#plRate'));
    if (!ext) {
      if ($('#rateBtn')) $('#rateBtn').onclick = () => rateModal(it);
      mountPlayer(it, auto);
    }
  }

  function mountPlayer(it, auto) {
    const r = rec(it.id) || {};
    lastT = null; playing = false;
    loadYT().then(() => {
      const host = document.getElementById('ytHost');
      if (!host) return;
      if (!(window.YT && window.YT.Player)) {
        host.innerHTML = '<div class="notice err">تعذّر تحميل المشغّل داخل المنصة. <a class="yt-alt" href="' + M.esc(it.url) + '" target="_blank" rel="noopener">افتح على يوتيوب</a></div>';
        return;
      }
      const opts = {
        host: 'https://www.youtube-nocookie.com',
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1, hl: 'ar', autoplay: auto ? 1 : 0 },
        events: {
          onReady: ev => {
            P = ev.target;
            try {
              const pl = P.getPlaylist && P.getPlaylist();
              TOTAL = (pl && pl.length) || 1;
            } catch (e) { TOTAL = 1; }
            const pos = Number(r.pos) || 0;
            if (pos > 5) { try { P.seekTo(pos, true); } catch (e) {} }
            if (auto) { try { P.playVideo(); } catch (e) {} }
            startTick();
          },
          onStateChange: ev => {
            if (ev.data === window.YT.PlayerState.PLAYING) { playing = true; startTick(); }
            else if (ev.data === window.YT.PlayerState.PAUSED) { playing = false; stopTick(); persist(true); }
            else if (ev.data === window.YT.PlayerState.ENDED) {
              playing = true; persist(true, true); playing = false; stopTick();
              let lastOfPL = false;
              try { lastOfPL = CUR && CUR.type === 'playlist' && TOTAL > 1 && (P.getPlaylistIndex() || 0) < TOTAL - 1; } catch (e) {}
              if (NEXT && !lastOfPL) startAuto();      // الانتقال للدرس التالي داخل المشغّل
            }
          }
        }
      };
      if (it.type === 'playlist') {
        opts.playerVars.listType = 'playlist';
        opts.playerVars.list = it.list;
        opts.playerVars.index = Number(r.idx) || 0;
      } else {
        opts.videoId = it.vid;
      }
      new window.YT.Player(host, opts);
    });
  }

  /* ——— الانتقال التلقائي للدرس التالي ——— */
  function stopAuto() { if (autoTimer) { clearInterval(autoTimer); autoTimer = null; } }
  function startAuto() {
    const bar = document.getElementById('plNext'), cd = document.getElementById('plCd');
    if (!bar || !NEXT) return;
    bar.hidden = false; cdLeft = 7;
    if (cd) cd.textContent = 'يبدأ خلال ' + M.fmt(cdLeft) + ' ثوانٍ';
    stopAuto();
    autoTimer = setInterval(() => {
      if (document.querySelector('.modal.open')) return;   // ننتظر إغلاق نافذة التقييم
      cdLeft -= 1;
      if (cdLeft <= 0) { stopAuto(); goNext(); return; }
      if (cd) cd.textContent = 'يبدأ خلال ' + M.fmt(cdLeft) + ' ثوانٍ';
    }, 1000);
  }
  function goNext() {
    if (!NEXT) return;
    const id = NEXT.id;
    stopAuto(); autoOn = true;
    openItem(id);
    const p = document.getElementById('panelSec');
    if (p) p.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function startTick() { stopTick(); ticker = setInterval(persist, 1000); }
  function stopTick() { if (ticker) { clearInterval(ticker); ticker = null; } }

  function paintProgress(pctX, st, iw, dur) {
    const bar = document.getElementById('plBar'), pctEl = document.getElementById('plPct'),
      statEl = document.getElementById('plStat'), watchEl = document.getElementById('plWatch');
    const v = Math.max(0, Math.min(100, Number(pctX) || 0));
    if (bar) bar.style.width = (v > 0 ? Math.max(1.5, v) : 0) + '%';
    if (pctEl) pctEl.textContent = fmtPct(v);
    if (statEl) statEl.textContent = statusTxt(st);
    if (watchEl && dur) watchEl.textContent = `سُمع ${fmtClock(iw)} من ${fmtClock(dur)}`;
  }
  function persist(force, atEnd) {
    if (!P || !CUR) return;
    let t = 0, d = 0, idx = 0;
    try { t = P.getCurrentTime() || 0; d = P.getDuration() || 0; idx = (P.getPlaylistIndex && P.getPlaylistIndex()) || 0; } catch (e) { return; }
    const prev = rec(CUR.id) || {};
    /* الزمن الحقيقي المسموع: أي قفزة في المؤشر (تقديم أو رجوع) لا تُحتسب استماعًا */
    let gained = 0;
    if (lastT != null && t > lastT) {
      const delta = t - lastT;
      if (delta < 6) gained = delta;
    }
    lastT = t;
    if (!d) return;
    // لا نكتب فوق تقدّم محفوظ إلا أثناء تشغيل فعلي
    if (!playing && !force) return;
    if (!force && t < 2) return;
    if (gained > 0) {
      acc += gained;
      if (acc >= 60) { const m = Math.floor(acc / 60); acc -= m * 60; M.bump('minutes', m); }
    }
    const isPL = CUR.type === 'playlist' && TOTAL > 1;
    const sameIdx = Number(prev.idx || 0) === idx;
    let iw = (sameIdx ? (Number(prev.iw) || 0) : 0) + gained;   // المسموع فعلًا من المقطع الحالي
    let dc = Number(prev.dc) || 0;                              // عدد المقاطع المكتملة في القائمة
    if (!sameIdx) {
      const pd = Number(prev.dur) || 0, pw = Number(prev.iw) || 0;
      if (pd && pw >= pd * 0.97) dc = Math.min(TOTAL, dc + 1);
    }
    /* الوصول لنهاية المقطع لا يمنح إكمالًا إلا إذا كان معظمه قد سُمع فعلًا — يمنع القفز للنهاية */
    if (atEnd && d && iw >= d * 0.95) { iw = d; if (isPL) dc = Math.min(TOTAL, dc + 1); }
    const itemDone = d ? iw >= d * 0.97 : false;
    const finished = isPL ? dc >= TOTAL : itemDone;
    let raw;
    if (isPL) raw = Math.round((Math.min(TOTAL, dc + (d ? Math.min(1, iw / d) : 0)) / TOTAL) * 100);
    else raw = Math.round(Math.min(1, d ? iw / d : 0) * 100);
    const pct = finished ? 100 : Math.min(99, Math.max(Number(prev.pct) || 0, raw));
    const pctX = finished ? 100 : (isPL
      ? Math.min(99, (Math.min(TOTAL, dc + (d ? Math.min(1, iw / d) : 0)) / TOTAL) * 100)
      : Math.min(99, d ? (iw / d) * 100 : 0));
    const watched = (Number(prev.watched) || 0) + gained;
    const st = finished ? 'done' : pct > 0 ? 'live' : 'new';
    const r = put(CUR.id, {
      pct, pctX: Math.round(pctX * 10) / 10, pos: t >= 2 ? Math.round(t) : (prev.pos || 0), dur: Math.round(d), idx, watched,
      iw: Math.round(iw), dc, status: st, updated: Date.now()
    }, { title: CUR.title, sec: CURSEC, type: CUR.type, minutes: Math.round(d / 60) });
    paintProgress(pctX, st, iw, d);
    if (st === 'done' && prev.status !== 'done') onDone(CUR, r);
    flush(!!force);
    if (force) renderLog();
  }

  function onDone(it, r) {
    // مدة الشهادة: طول المقطع إن كان مقطعًا واحدًا، وإلا مجموع ما سُمع
    const mins = it.type === 'video'
      ? Math.max(1, r.minutes || Math.round((r.dur || 60) / 60))
      : Math.max(1, Math.round((r.watched || r.dur || 60) / 60));
    const certData = { kind: 'lecture', title: it.title, subtitle: speakerOf(it), minutes: mins, item: it.id };
    flush(true); renderLog();
    if (!Auth.get()) {                       // زائر: نحفظ الإنجاز ونطلب الدخول بدل تحويل مفاجئ
      stashPending(certData);
      showLoginPrompt(it);
      return;
    }
    const cert = M.addCert(certData);
    flush(true); renderLog();
    toast(`أتممت «${it.title}» — صدرت شهادتك.`);
    rateModal(it, cert);
  }

  /* شهادات الزائر: تُحفظ محليًا وتُصدر تلقائيًا بعد الدخول */
  function stashPending(cert) {
    try {
      const k = 'masarayn.pending';
      const list = JSON.parse(localStorage.getItem(k) || '[]');
      if (!list.some(x => x.item === cert.item)) list.push(cert);
      localStorage.setItem(k, JSON.stringify(list));
    } catch (e) {}
  }
  function flushPending() {
    if (!Auth.get()) return;
    try {
      const k = 'masarayn.pending';
      const list = JSON.parse(localStorage.getItem(k) || '[]');
      if (!list.length) return;
      const have = new Set((M.load().certs || []).map(c => c.item));
      let n = 0;
      for (const c of list) if (!have.has(c.item)) { M.addCert(c); n++; }
      localStorage.removeItem(k);
      if (n) { flush(true); renderLog(); }
    } catch (e) {}
  }
  function showLoginPrompt(it) {
    const host = document.querySelector('.pl-state');
    const back = '/listen.html#i=' + it.id;
    if (host && !document.getElementById('plLogin')) {
      host.insertAdjacentHTML('afterend', `<div class="notice blue pl-login" id="plLogin">
        <span><b>أتممت «${M.esc(it.title)}».</b> تقدّمك محفوظ، وسجّل دخولك عشان تطلع شهادتك وتتحفظ في حسابك.</span>
        <a class="btn sm gold" href="${Auth.loginUrl(back)}">تسجيل الدخول</a></div>`);
    } else {
      toast('أتممت المقطع — سجّل دخولك عشان تطلع شهادتك.');
    }
  }

  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'sama-toast'; el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('on'), 30);
    setTimeout(() => { el.classList.remove('on'); setTimeout(() => el.remove(), 300); }, 4200);
  }

  /* ——— التقييمات ——— */
  function starsRow(n, cls) { return starRow(Math.round(n || 0), cls || 'stars-static'); }

  async function loadReviews(id, box) {
    if (!box) return;
    box.innerHTML = '<div class="tiny muted">جارٍ تحميل التقييمات…</div>';
    let d = null;
    try { d = await Auth.api('/api/reviews?book=' + encodeURIComponent(id)); } catch (e) {}
    if (!d || !d.ok) { box.innerHTML = '<div class="tiny muted">تعذّر تحميل التقييمات.</div>'; return; }
    const items = (d.items || []).slice(0, 4);
    box.innerHTML = `<div class="rv-head">
        <b>تقييم المستمعين</b>
        ${d.count ? `<span class="rv-avg">${starsRow(d.average)} <span class="num">${d.average}</span> <span class="tiny muted">(${M.fmt(d.count)} تقييم)</span></span>` : '<span class="tiny muted">لا تقييم بعد — كن أول من يقيّم.</span>'}
      </div>
      ${items.map(x => `<div class="rv"><div class="rv-n">${M.esc(x.name || 'مستمع')} ${x.rating ? starsRow(x.rating) : ''}</div>
        ${x.text ? `<p>${M.esc(x.text)}</p>` : ''}</div>`).join('')}`;
  }

  async function rateModal(it, cert) {
    if (!Auth.get()) { Auth.go('/listen.html#i=' + it.id); return; }
    // نقرأ تقييمي السابق أولًا حتى أقدر أعدّله أو أحذفه
    let mine = null;
    try {
      const d = await Auth.api('/api/reviews?book=' + encodeURIComponent(it.id));
      mine = (d && d.mine) || null;
    } catch (e) {}
    const id = 'rvm' + Date.now().toString(36);
    const cur = mine ? (mine.rating || 0) : 0;
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal open" id="${id}"><div class="box">
        <h3>تقييم «${M.esc(it.title)}»</h3>
        <p class="small muted">${mine ? 'لديك تقييم محفوظ لهذه المحاضرة — يمكنك تعديله أو حذفه في أي وقت.' : 'تقييمك يظهر لكل المستمعين مع اسمك.'}</p>
        <div class="field"><label class="f">تقييمك</label>
          <div class="stars" id="${id}s">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-v="${i}" class="${i <= cur ? 'on' : ''}">${icon('star')}</button>`).join('')}</div></div>
        <div class="field"><label class="f">ما استفدته (اختياري)</label>
          <textarea class="i" id="${id}t" placeholder="اكتب فائدة مما سمعت…">${mine && mine.text ? M.esc(mine.text) : ''}</textarea></div>
        <div class="actions">
          <button class="btn gold" id="${id}b" type="button">${mine ? 'حفظ التعديل' : 'حفظ التقييم'}</button>
          ${mine ? `<button class="btn ghost" id="${id}d" type="button" style="color:#a3271f">حذف تقييمي</button>` : ''}
          ${cert ? `<a class="btn ghost" href="cert.html?id=${cert.id}">عرض الشهادة</a>` : ''}
          <button class="btn ghost" type="button" onclick="document.getElementById('${id}').remove()">إغلاق</button>
        </div></div></div>`);
    let rating = cur;
    const box = document.getElementById(id + 's');
    box.querySelectorAll('button').forEach(b => b.onclick = () => {
      rating = Number(b.dataset.v);
      box.querySelectorAll('button').forEach(x => x.classList.toggle('on', Number(x.dataset.v) <= rating));
    });
    const refresh = () => { loadReviews(it.id, document.getElementById('plRate')); renderRatings(); };
    document.getElementById(id + 'b').onclick = async () => {
      const text = document.getElementById(id + 't').value.trim();
      if (!rating && !text) return;
      const btn = document.getElementById(id + 'b');
      btn.disabled = true; btn.textContent = 'جارٍ الحفظ…';
      const r = await Auth.api('/api/reviews', { method: 'POST', body: JSON.stringify({ book: it.id, rating, text }) });
      if (r.ok) { document.getElementById(id).remove(); refresh(); toast(mine ? 'حُدّث تقييمك.' : 'حُفظ تقييمك، وشكرًا لك.'); }
      else { btn.disabled = false; btn.textContent = mine ? 'حفظ التعديل' : 'حفظ التقييم'; toast(r.status === 401 ? 'سجّل الدخول أولًا.' : 'تعذّر حفظ التقييم.'); }
    };
    const del = document.getElementById(id + 'd');
    if (del) del.onclick = async () => {
      del.disabled = true; del.textContent = 'جارٍ الحذف…';
      const r = await Auth.api('/api/reviews?book=' + encodeURIComponent(it.id), { method: 'DELETE' });
      if (r.ok) { document.getElementById(id).remove(); refresh(); toast('حُذف تقييمك.'); }
      else { del.disabled = false; del.textContent = 'حذف تقييمي'; toast('تعذّر حذف التقييم.'); }
    };
  }

  /* ——— محاضرات مقترحة ——— */
  function renderSuggest() {
    const picks = [];
    const take = (sec, n) => { const s = DATA.sections.find(x => x.id === sec); if (s) s.items.filter(i => i.type === 'video' || i.type === 'playlist').slice(0, n).forEach(i => picks.push({ sec: s, item: i })); };
    take('mokhtara', 2); take('tilawat', 2); take('podcast', 1); take('dawaa', 1);
    $('#suggest').innerHTML = picks.map(({ sec, item }) => `
      <button class="sama-card" data-id="${item.id}" type="button">
        <span class="sc-thumb">${item.thumb ? `<img loading="lazy" src="${M.esc(item.thumb)}" alt="">` : `<span class="sc-ic">${icon(TICON[item.type] || 'head')}</span>`}</span>
        <span class="sc-b"><b>${M.esc(item.title)}</b>
          <span class="sc-s">${M.esc(sec.title)} · ${TYPES[item.type]}</span>
          <span class="sc-go">استمع الآن ${icon('arrowR')}</span></span>
      </button>`).join('');
    document.querySelectorAll('#suggest .sama-card').forEach(b => b.onclick = () => { openItem(b.dataset.id); $('#panelSec').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }

  /* ——— سجل السماع ——— */
  function renderLog() {
    const s = store();
    const rows = Object.entries(s)
      .map(([id, r]) => ({ id, r, hit: byId(id) }))
      .filter(x => x.r && x.r.pct > 0)
      .sort((a, b) => (b.r.updated || 0) - (a.r.updated || 0));
    const box = $('#log');
    if (!rows.length) {
      box.innerHTML = `<div class="sama-empty">${icon('head')}<b>لم تسجّل استماعًا بعد</b>
        <span>اختر قسمًا من الأقسام الثمانية، وابدأ أول محاضرة، وسيُحفظ موضعك تلقائيًا.</span></div>`;
      return;
    }
    box.innerHTML = `<div class="log-list">${rows.map(({ id, r, hit }) => {
      const st = statusOf(r);
      const dur = r.minutes ? M.fmtDur(r.minutes) : (r.dur ? M.fmtDur(Math.round(r.dur / 60)) : '—');
      return `<div class="log-row">
        <span class="lg-ic">${icon('head')}</span>
        <span class="lg-t"><b>${M.esc(r.title || (hit && hit.item.title) || 'محاضرة')}</b>
          <span class="lg-s">${M.esc((hit && hit.sec.title) || '')}${st === 'done' ? '' : ' · الدقيقة ' + Math.round((r.pos || 0) / 60)}</span>
          <span class="lg-bar"><i style="width:${r.pct}%"></i></span></span>
        <span class="lg-meta">
          <span class="lg-dur">${dur}</span>
          <span class="lg-st ${st}">${st === 'done' ? icon('check') + ' مكتملة' : statusTxt(st) + ' · ' + r.pct + '%'}</span>
        </span>
        <button class="btn sm ghost lg-go" data-id="${id}" type="button">${st === 'done' ? 'أعد السماع' : 'أكمل'}</button>
      </div>`;
    }).join('')}</div>`;
    document.querySelectorAll('#log .lg-go').forEach(b => b.onclick = () => { openItem(b.dataset.id); $('#panelSec').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }

  /* ——— تقييمات المسموعات (علنية) ——— */
  async function renderRatings() {
    const box = $('#ratings');
    box.innerHTML = `<div class="sama-empty" style="grid-column:1/-1"><b>جارٍ تحميل التقييمات…</b></div>`;
    let d = null, failed = false;
    try { d = await (await fetch('/api/feed')).json(); } catch (e) { failed = true; }
    if (failed) {
      box.innerHTML = `<div class="sama-empty" style="grid-column:1/-1">${icon('star')}<b>تعذّر تحميل التقييمات</b><span>حدّث الصفحة للمحاولة مرة أخرى.</span></div>`;
      return;
    }
    const all = ((d && d.reviews) || []).filter(x => String(x.book || '').startsWith('sm-'));
    if (!all.length) {
      box.innerHTML = `<div class="sama-empty" style="grid-column:1/-1">${icon('star')}<b>لا تقييمات منشورة بعد</b>
        <span>استمع إلى محاضرة وقيّمها، ليستفيد منها غيرك.</span></div>`;
      return;
    }
    const groups = {};
    all.forEach(x => { (groups[x.book] = groups[x.book] || []).push(x); });
    const list = Object.entries(groups).map(([id, items]) => {
      const hit = byId(id);
      const rated = items.filter(x => x.rating > 0);
      const avg = rated.length ? Math.round(rated.reduce((s, x) => s + x.rating, 0) / rated.length * 10) / 10 : 0;
      return { id, items, hit, avg, count: items.length, at: Math.max(...items.map(x => x.at || 0)) };
    }).sort((a, b) => b.at - a.at);
    box.innerHTML = list.map(g => `
      <a class="rv-card" href="listen.html#i=${encodeURIComponent(g.id)}">
        <div class="rc-h"><b>${M.esc(g.hit ? g.hit.item.title : g.id)}</b>
          <span class="rc-avg">${g.avg ? starsRow(g.avg) + ' <span class="num">' + g.avg + '</span>' : ''}</span></div>
        <div class="tiny muted">${g.hit ? M.esc(g.hit.sec.title) : ''} · ${M.fmt(g.count)} تقييم</div>
        ${g.items.slice(0, 2).map(x => `<div class="rc-r"><span class="rc-n">${M.esc(x.name || 'مستمع')}</span>${x.text ? `<p>${M.esc(x.text)}</p>` : ''}</div>`).join('')}
        <span class="rc-go">افتح المادة ${icon('arrowR')}</span>
      </a>`).join('');
  }

  /* ——— الإضافة برابط (الأداة السابقة) ——— */
  function bindAdd() {
    const btn = document.getElementById('addBtn');
    if (!btn) return;
    btn.onclick = () => {
      document.body.insertAdjacentHTML('beforeend', `
        <div class="modal open" id="addModal"><div class="box">
          <h3>أضف محاضرة سمعتها خارج المنصة</h3>
          <p class="small muted">ألصق رابط المحاضرة، فيُستخرج عنوانها ومُلقيها ومدتها، وتُضاف دقائقها إلى رصيدك وتصدر شهادتها.</p>
          <div class="field"><label class="f">رابط المحاضرة</label>
            <input class="i" id="url" dir="ltr" placeholder="https://www.youtube.com/watch?v=…"></div>
          <button class="btn block" id="fetchBtn" type="button">استخراج بيانات المحاضرة</button>
          <div id="result" style="margin-top:16px"></div>
          <div class="actions"><button class="btn ghost" type="button" onclick="document.getElementById('addModal').remove()">إغلاق</button></div>
        </div></div>`);
      document.getElementById('fetchBtn').onclick = fetchLink;
    };
  }

  let MEDIA = null;
  async function fetchLink() {
    if (!Auth.get()) { Auth.go('/listen.html'); return; }
    const url = document.getElementById('url').value.trim();
    const box = document.getElementById('result');
    if (!/^https?:\/\//i.test(url)) { box.innerHTML = '<div class="notice err">ألصق رابطًا صحيحًا يبدأ بـ https://</div>'; return; }
    /* النموذج يقبل روابط يوتيوب فقط */
    if (!/^https?:\/\/(?:[\w-]+\.)*(?:youtube\.com|youtu\.be)(?:\/|$)/i.test(url)) {
      box.innerHTML = '<div class="notice err">هذا الرابط ليس من يوتيوب. يقبل النموذج روابط يوتيوب فقط، مثل https://www.youtube.com/watch?v=… أو https://youtu.be/…</div>';
      return;
    }
    if (!ytIdOf(url)) {
      box.innerHTML = '<div class="notice err">الرابط من يوتيوب لكنه لا يحتوي على معرّف فيديو صالح. انسخ رابط الفيديو من صفحته.</div>';
      return;
    }
    box.innerHTML = '<div class="notice blue">جارٍ استخراج بيانات المحاضرة…</div>';
    let d = null;
    try { const r = await fetch('/api/media?url=' + encodeURIComponent(url)); if (r.ok) d = await r.json(); } catch (e) {}
    if (d && d.ok) {
      MEDIA = d;
      box.innerHTML = mediaCard(d, !d.minutes);
      if (!d.minutes) {
        const mins = await ytDuration(url);
        if (mins) { MEDIA.minutes = mins; box.innerHTML = mediaCard(MEDIA, false); }
        else {
          box.innerHTML = '<div class="notice err" style="margin-bottom:12px">تعذّر قراءة مدة الفيديو من يوتيوب. أدخل المدة بالدقائق يدويًا لإتمام الإضافة.</div>' + manualCard();
          const t = document.getElementById('mTitle'), sp = document.getElementById('mSpeaker');
          if (t) t.value = d.title || '';
          if (sp) sp.value = d.author || '';
        }
      }
      bindSave(url);
    } else { MEDIA = null; box.innerHTML = manualCard(); bindSave(url); }
  }
  function mediaCard(d, probing) {
    const hasDur = d.minutes > 0;
    return `<div class="medcard">
      <div class="medhead"><span class="medbadge">${icon('head')}</span>
        <div class="medbody"><h3 class="medtitle">${M.esc(d.title || 'محاضرة')}</h3></div></div>
      <div class="medrows">
        <div class="medrow">${icon('user')}<span class="k">القناة</span><b>${M.esc(d.author || 'قناة غير محددة')}</b></div>
        <div class="medrow dur">${icon('clock')}<span class="k">المدة</span><b>${hasDur ? M.fmtDur(d.minutes) : (probing ? 'جارٍ تحديد المدة…' : 'المدة غير متاحة')}</b></div>
      </div>
      <div class="medacts"><button class="btn gold block" id="saveBtn" type="button" ${hasDur ? '' : 'disabled'}>أضف إلى إنجازي</button></div></div>`;
  }
  function manualCard() {
    return `<div class="medcard"><div class="medhead"><span class="medbadge">${icon('head')}</span>
      <div class="medbody"><h3 class="medtitle">إدخال يدوي</h3><p class="small muted" style="margin:6px 0 0">تعذّر الاستخراج التلقائي — أدخل البيانات يدويًا.</p></div></div>
      <div class="medrows">
        <div class="field"><label class="f">عنوان المحاضرة</label><input class="i" id="mTitle"></div>
        <div class="field"><label class="f">المُلقي</label><input class="i" id="mSpeaker"></div>
        <div class="field"><label class="f">المدة بالدقائق</label><input class="i num" id="mMin" inputmode="numeric" placeholder="60"></div>
      </div><div class="medacts"><button class="btn gold block" id="saveBtn" type="button" disabled>أضف إلى إنجازي</button></div></div>`;
  }
  const ytIdOf = u => (String(u || '').match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/) || [])[1] || '';
  function ytDuration(url) {
    const id = ytIdOf(url);
    if (!id) return Promise.resolve(null);
    return loadYT().then(() => new Promise(res => {
      if (!(window.YT && window.YT.Player)) return res(null);
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;inset-inline-start:-9999px';
      document.body.appendChild(host);
      let done = false, pl = null;
      const fin = v => { if (done) return; done = true; try { pl && pl.destroy(); } catch (e) {} host.remove(); res(v); };
      try {
        pl = new window.YT.Player(host, { videoId: id, playerVars: { autoplay: 0, controls: 0 }, events: {
          onReady: () => { let n = 0; const tk = () => { n++; let d = 0; try { d = pl.getDuration() || 0; } catch (e) {} if (d > 0) return fin(Math.max(1, Math.round(d / 60))); if (n > 16) return fin(null); setTimeout(tk, 500); }; setTimeout(tk, 600); },
          onError: () => fin(null) } });
      } catch (e) { fin(null); }
      setTimeout(() => fin(null), 14000);
    }));
  }
  function bindSave(url) {
    const btn = document.getElementById('saveBtn'); if (!btn) return;
    const mi = document.getElementById('mMin'), ti = document.getElementById('mTitle');
    const refresh = () => { btn.disabled = !((MEDIA && MEDIA.minutes > 0) || Number(mi && mi.value) > 0) || !(MEDIA || (ti && ti.value.trim())); };
    if (mi) mi.addEventListener('input', refresh);
    if (ti) ti.addEventListener('input', refresh);
    refresh();
    btn.onclick = () => {
      const minutes = (MEDIA && MEDIA.minutes > 0) ? MEDIA.minutes : Number(mi && mi.value) || 0;
      if (!minutes) return;
      const title = MEDIA ? MEDIA.title : ti.value.trim();
      const speaker = MEDIA ? (MEDIA.author || '') : document.getElementById('mSpeaker').value.trim();
      if (!title) return;
      const id = 'lnk-' + Date.now().toString(36);
      put(id, { pct: 100, status: 'done', watched: minutes * 60, minutes, dur: minutes * 60, updated: Date.now() },
        { title, sec: 'listen', type: 'video', url });
      M.bump('minutes', minutes);
      const cert = M.addCert({ kind: 'lecture', title, subtitle: speaker, minutes, item: id });
      flush(true);
      document.getElementById('addModal').remove();
      renderLog();
      location.href = 'cert.html?id=' + cert.id;
    };
  }

  /* ——— التشغيل ——— */
  async function init() {
    try { DATA = await (await fetch('data/samaei.json')).json(); } catch (e) { return; }
    expand();
    flushPending();
    renderTiles(); renderSuggest(); renderLog(); renderRatings(); bindAdd();
    const m = location.hash.match(/^#i=(.+)$/);
    const sm = location.hash.match(/^#s=([a-z]+)$/);
    const gm = location.hash.match(/^#g=(.+)$/);
    if (m) { openItem(decodeURIComponent(m[1])); setTimeout(() => $('#panelSec').scrollIntoView({ block: 'start' }), 120); }
    else if (gm) {
      const g = byId(decodeURIComponent(gm[1]));
      if (g && g.item.kids) openGroup(g.item);
      else if (g && g.item.type === 'list') openSoon(g.item, g.sec);
    }
    else if (sm) { openSection(sm[1], true); }
    else if (location.hash === '#sections') document.getElementById('tilesSec').scrollIntoView({ behavior: 'smooth' });
    window.addEventListener('hashchange', () => {
      const h = location.hash.match(/^#i=(.+)$/);
      if (h) { openItem(decodeURIComponent(h[1])); setTimeout(() => $('#panelSec').scrollIntoView({ block: 'start' }), 120); return; }
      const g2 = location.hash.match(/^#g=(.+)$/);
      if (g2) {
        const hit = byId(decodeURIComponent(g2[1]));
        if (hit && hit.item.kids) openGroup(hit.item);
        else if (hit && hit.item.type === 'list') openSoon(hit.item, hit.sec);
      }
    });
    window.addEventListener('beforeunload', () => { if (P && CUR) persist(true); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && P && CUR) persist(true); });
  }
  document.addEventListener('DOMContentLoaded', init);
})();
