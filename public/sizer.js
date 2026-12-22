/* Ring size page (/ring-size, or /ring-size?p=ID when it was opened from a product): match a card, measure, read the size.
   Everything is on one scrolling page.
   Sizes: US from inner diameter, EU = inner circumference in mm, UK and JP from their standard steps. */
window.AZSizer = function (api) {
  'use strict';
  var CARD_W = 53.98, CARD_H = 85.6, MIN = 3, MAX = 9;
  var box = document.getElementById('rsView');
  var t = api.t, esc = api.esc;
  var touch = window.matchMedia('(pointer: coarse)').matches;
  var START = touch ? 6.1 : 3.78;
  var st = { mode: 'ring', ppm: START, cal: false, dia: 17.3, circ: '' };
  try {
    var saved = JSON.parse(localStorage.getItem('az_ppm') || 'null');
    // only presets the slider: the card is confirmed with the button on every visit
    // a different zoom or screen makes an old match wrong, so it only counts at the same pixel ratio
    if (saved && saved.ppm >= MIN && saved.ppm <= MAX && saved.dpr === window.devicePixelRatio) st.ppm = saved.ppm;
  } catch (e) { /* storage blocked */ }

  function el(id) { return document.getElementById(id); }
  function half(x) { return Math.round(x * 2) / 2; }
  function sizesFor(d) {
    var c = Math.PI * d;
    var us = half((d - 11.63) / 0.8128);
    var ukI = half((c - 37.75) / 1.25);
    var jp = Math.round((d - 13) * 3 + 1);
    return {
      us: us >= 1 && us <= 16 ? us : null,
      uk: ukI >= 0 && ukI <= 25.5 ? String.fromCharCode(65 + Math.floor(ukI)) + (ukI % 1 ? '\u00BD' : '') : '\u2014',
      eu: Math.round(c), jp: jp >= 1 && jp <= 30 ? jp : '\u2014', dia: d.toFixed(1), circ: c.toFixed(1)
    };
  }
  /* a string is measured with a ruler, so only the ring on the screen needs the card */
  function ready() { return st.mode === 'ring' ? st.cal : current() !== null; }
  function current() {
    if (st.mode === 'ring') return sizesFor(st.dia);
    var c = parseFloat(st.circ);
    return c >= 40 && c <= 78 ? sizesFor(c / Math.PI) : null;
  }

  /* ----- markup, drawn once per language ----- */
  function slider(id, min, max, step, val, label) {
    return '<div class="rs-ctl" dir="ltr"><button type="button" data-nudge="-1" aria-label="' + esc(t('rsSmaller')) + '">&minus;</button>' +
      '<input id="' + id + '" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" aria-label="' + esc(label) + '">' +
      '<button type="button" data-nudge="1" aria-label="' + esc(t('rsLarger')) + '">+</button></div>';
  }
  function step(n, title, help, body) {
    return '<section class="rs-panel" id="rsStep' + n + '"><div class="rs-top"><span class="rs-num" aria-hidden="true">' + (document.documentElement.lang === 'ar' ? '\u0661\u0662\u0663'.charAt(n - 1) : n) + '</span>' +
      '<div><h2>' + esc(title) + '</h2><p class="rs-help">' + esc(help) + '</p></div></div>' + body + '</section>';
  }
  function render() {
    box.innerHTML =
      step(1, t('rsCalT'), t('rsCal'),
        '<div class="rs-stage" id="rsCardStage"><div class="rs-card" id="rsCard"><i></i><span>' + esc(t('rsCard')) + '<small dir="ltr">85.6 mm</small></span></div></div>' +
        slider('rsPpm', MIN, MAX, 0.01, st.ppm, t('rsCalT')) +
        '<button type="button" class="btn block rs-ok" id="rsOk" data-act="ok"></button><button type="button" class="linkish rs-reset" data-act="reset">' + esc(t('rsReset')) + '</button>') +
      step(2, t('rsMeasureT'), t('rsMeasure'),
        '<div class="rs-tabs" role="tablist">' + ['ring', 'strip'].map(function (m) {
          return '<button type="button" role="tab" data-mode="' + m + '">' + esc(t(m === 'ring' ? 'rsTabRing' : 'rsTabStrip')) + '</button>';
        }).join('') + '</div><div id="rsMethod"></div>') +
      step(3, t('rsResultT'), t('rsResult'), '<div id="rsOut"></div>');
    method();
    paint();
  }
  function method() {
    Array.prototype.forEach.call(box.querySelectorAll('[data-mode]'), function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-mode') === st.mode)); });
    var ticks = '';
    for (var i = 0; i < 31; i++) ticks += 'M' + (30 + i * 8) + ' 118v' + (i % 5 ? 7 : 12);
    el('rsMethod').innerHTML = st.mode === 'ring'
      ? '<p class="rs-help">' + esc(t('rsRing')) + '</p><div class="rs-stage" id="rsRingStage"></div><p class="rs-help rs-cap">' + esc(t('rsCap')) + '</p>' + slider('rsDia', 12.5, 24, 0.05, st.dia, t('rsDia'))
      : '<p class="rs-help">' + esc(t('rsStrip')) + '</p><div class="rs-stage"><svg class="rs-fig" viewBox="0 0 300 150" aria-hidden="true"><path d="M30 16H214a27 27 0 0 1 0 54H30"/><path class="nail" d="M206 28h16a15 15 0 0 1 0 30h-16a6 6 0 0 1-6-6V34a6 6 0 0 1 6-6Z"/>' +
        '<path class="band" d="M78 14q-9 29 0 58h14q-9-29 0-58Z"/><path class="band" d="M30 98h162v14H30ZM192 92v26"/><path class="nail" d="M24 118h256v24H24Z' + ticks + '"/></svg></div>' +
        '<label class="rs-mm"><span>' + esc(t('rsCirc')) + '</span><span class="rs-in" dir="ltr"><input id="rsCirc" type="text" inputmode="decimal" maxlength="6" placeholder="54" value="' + esc(st.circ) + '"><em>mm</em></span></label>';
    shown = null;
  }

  /* ----- drawing: one repaint per frame, and only of what changed ----- */
  var shown = null, queued = 0, ringPpm = 0;
  function schedule() { if (!queued) queued = requestAnimationFrame(function () { queued = 0; paint(); }); }
  function fill(id) {
    var i = el(id);
    if (i) i.style.setProperty('--p', ((i.value - i.min) / (i.max - i.min) * 100).toFixed(2) + '%');
  }
  function paint() {
    var card = el('rsCard');
    card.style.width = CARD_W * st.ppm + 'px'; card.style.height = CARD_H * st.ppm + 'px'; card.style.borderRadius = 3.18 * st.ppm + 'px';
    // room for the usual card size is kept free, so the slider does not move away from the finger
    el('rsCardStage').style.height = CARD_H * Math.max(st.ppm, START + (touch ? 0.3 : 1.3)) + 24 + 'px';
    el('rsOk').textContent = (st.cal ? '\u2713 ' : '') + t(st.cal ? 'rsMatched' : 'rsCalDone');
    el('rsOk').classList.toggle('ghost', st.cal);
    var stage = el('rsRingStage');
    if (stage) {
      if (!stage.firstChild || ringPpm !== st.ppm) { stage.innerHTML = rings(); ringPpm = st.ppm; }
      stage.querySelector('.f').setAttribute('r', st.dia * st.ppm / 2);
      stage.querySelector('.n').textContent = st.dia.toFixed(1);
    }
    fill('rsPpm'); fill('rsDia');
    var html = result();
    if (html !== shown) { el('rsOut').innerHTML = html; shown = html; }
    prepare();
  }
  function rings() {
    var S = 26 * st.ppm, c = S / 2, lines = '', marks = '';
    for (var D = 12; D <= 24; D++) {
      var r = D * st.ppm / 2;
      lines += '<circle class="g' + (D % 2 ? ' s' : '') + '" cx="' + c + '" cy="' + c + '" r="' + r + '"/>';
      if (D % 2 === 0) {
        var a = (-90 + (D - 12) / 2 * 45) * Math.PI / 180;
        marks += '<text class="m" x="' + (c + r * Math.cos(a)).toFixed(1) + '" y="' + (c + r * Math.sin(a)).toFixed(1) + '">' + D + '</text>';
      }
    }
    return '<svg class="rs-rings" width="' + S + '" height="' + S + '" viewBox="0 0 ' + S + ' ' + S + '" aria-hidden="true">' + lines +
      '<circle class="f" cx="' + c + '" cy="' + c + '"/>' + marks + '<text class="n" x="' + c + '" y="' + c + '"></text></svg>';
  }
  function result() {
    var r = current();
    if (!r) return '<p class="rs-help rs-wait">' + esc(t(parseFloat(st.circ) > 9 ? 'rsRange' : 'rsWait')) + '</p>';
    var cell = function (k, v, cls) { return '<div class="' + (cls || '') + '"><dt>' + esc(k) + '</dt><dd dir="ltr">' + v + '</dd></div>'; };
    var ok = ready();
    if (!ok) r = { us: '\u2014', eu: '\u2014', uk: '\u2014', jp: '\u2014', dia: '\u2014', circ: '\u2014' };
    return '<dl class="rs-res' + (ok ? '' : ' dim') + '">' + cell(t('rsUS'), r.us == null ? '\u2014' : r.us, 'main') + cell(t('rsEU'), r.eu) + cell(t('rsUK'), r.uk) + cell(t('rsJP'), r.jp) +
      cell(t('rsD'), r.dia) + cell(t('rsC'), r.circ) + '</dl>' +
      (ok
        ? '<p class="rs-help rs-note">' + esc(t('rsNote')) + '</p>' +
          actions(r)
        : '<p class="rs-warn">' + esc(t('rsNeedCard')) + '</p><button type="button" class="btn block" data-act="tocard">' + esc(t('rsToCard')) + '</button>');
  }

  /* a slow glide to a step; it stops at once if the visitor scrolls */
  var gliding = 0;
  function stopGlide() { cancelAnimationFrame(gliding); gliding = 0; }
  ['touchstart', 'wheel', 'keydown', 'mousedown'].forEach(function (n) { window.addEventListener(n, stopGlide, { passive: true }); });
  function glide(node, wait) {
    stopGlide();
    var from = window.scrollY, to = null, t0 = 0, TIME = 1500;
    var go = function (y) { window.scrollTo({ top: y, behavior: 'instant' }); };
    var target = function () {
      var y = node.getBoundingClientRect().top + window.scrollY - document.getElementById('top').offsetHeight - 10;
      return Math.max(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight));
    };
    if (api.reduced) { go(target()); return; }
    gliding = requestAnimationFrame(function step(now) {
      if (!t0) t0 = now + wait;
      if (now >= t0) {
        if (to === null) { from = window.scrollY; to = target(); }
        var k = Math.min(1, (now - t0) / TIME);
        go(from + (to - from) * (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2));
        if (k === 1) { gliding = 0; return; }
      }
      gliding = requestAnimationFrame(step);
    });
  }

  function actions(r) {
    var list = [], wa = api.whatsapp();
    if (r.us != null && !api.only) list.push('<button type="button" class="BTN" data-act="use">' + esc(t(api.fromProduct ? 'rsUse' : 'rsBrowse')) + '</button>');
    if (wa) list.push('<a class="BTN" target="_blank" rel="noopener" href="https://wa.me/' + wa + '?text=' + encodeURIComponent(sizeText()) + '">' + esc(t('rsToShop')) + '</a>');
    list.push('<button type="button" class="BTN" data-act="image">' + esc(t(canShareImage() ? 'rsImage' : 'rsSaveImage')) + '</button>');
    list.push('<button type="button" class="BTN" data-act="copy">' + esc(t('rsCopy')) + '</button>');
    return '<div class="rs-acts">' + list.map(function (h, i) { return h.replace('BTN', i ? 'btn ghost' : 'btn'); }).join('') + '</div>';
  }

  function keep() {
    st.cal = true;
    try { localStorage.setItem('az_ppm', JSON.stringify({ ppm: st.ppm, dpr: window.devicePixelRatio })); } catch (e) { /* storage blocked */ }
  }
  /* one size per line, no link */
  function rows(r) {
    return [['rsUS', r.us == null ? '\u2014' : r.us], ['rsEU', r.eu], ['rsUK', r.uk], ['rsJP', r.jp], ['rsD', r.dia], ['rsC', r.circ]];
  }
  function sizeText() {
    return [t('rsMine')].concat(rows(current()).map(function (x) { return t(x[0]) + ': ' + x[1]; })).join('\n');
  }

  /* ----- the result as a picture ----- */
  var picture = null, pictureKey = '', pictureTimer = 0;
  var logo = new Image(); logo.src = '/logo-lg.webp';
  function canShareImage() {
    try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] })); } catch (e) { return false; }
  }
  function key() { return document.documentElement.lang + JSON.stringify(current()); }
  function draw() {
    var k = key(), r = current(), ar = document.documentElement.lang === 'ar';
    var display = ar ? '"Amiri", "Cormorant Garamond", serif' : '"Cormorant Garamond", serif', body = '"Hanken Grotesk", "Noto Sans Arabic", sans-serif', digits = '"Hanken Grotesk", sans-serif';
    var fonts = document.fonts ? Promise.all([document.fonts.load('400 80px "Amiri"', '\u0645'), document.fonts.load('300 80px "Cormorant Garamond"', 'A'), document.fonts.load('300 80px "Hanken Grotesk"', '7'), document.fonts.load('400 36px "Hanken Grotesk"', 'U'), document.fonts.load('400 36px "Noto Sans Arabic"', '\u0645')]).catch(function () { /* fallback fonts */ }) : Promise.resolve();
    var img = logo.complete ? Promise.resolve() : new Promise(function (ok) { logo.onload = logo.onerror = ok; });
    return Promise.all([fonts, img]).then(function () {
      var W = 1080, H = 1500, c = document.createElement('canvas'); c.width = W; c.height = H;
      var x = c.getContext('2d'), g;
      x.fillStyle = '#070707'; x.fillRect(0, 0, W, H);
      g = x.createRadialGradient(W / 2, 120, 60, W / 2, 120, 900); g.addColorStop(0, '#2A210F'); g.addColorStop(1, 'rgba(7,7,7,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
      var gold = x.createLinearGradient(200, 0, W - 200, 0); gold.addColorStop(0, '#C9A03A'); gold.addColorStop(.5, '#F3D88F'); gold.addColorStop(1, '#C9A03A');
      var box2 = function (l, tp, w, h, rad) { x.beginPath(); x.moveTo(l + rad, tp); x.arcTo(l + w, tp, l + w, tp + h, rad); x.arcTo(l + w, tp + h, l, tp + h, rad); x.arcTo(l, tp + h, l, tp, rad); x.arcTo(l, tp, l + w, tp, rad); x.closePath(); };
      x.strokeStyle = 'rgba(201,160,58,.55)'; x.lineWidth = 2; box2(36, 36, W - 72, H - 72, 34); x.stroke();
      if (logo.naturalWidth) { x.save(); x.beginPath(); x.arc(W / 2, 190, 100, 0, 7); x.clip(); x.drawImage(logo, W / 2 - 100, 90, 200, 200); x.restore(); x.beginPath(); x.arc(W / 2, 190, 101, 0, 7); x.stroke(); }
      x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      var put = function (s, cx, y, font, color, rtl) { x.font = font; x.fillStyle = color; x.direction = rtl ? 'rtl' : 'ltr'; x.fillText(String(s), cx, y); };
      put(t('rsTitle'), W / 2, 400, (ar ? '400 78px ' : '300 84px ') + display, '#F3EEE3', ar);
      var list = rows(r);
      x.fillStyle = 'rgba(201,160,58,.1)'; box2(90, 460, W - 180, 370, 26); x.fill(); x.stroke();
      put(t(list[0][0]), W / 2, 540, '400 40px ' + body, '#D9C08A', ar);
      put(list[0][1], W / 2, 762, '300 220px ' + digits, gold, false);
      var cell = function (i, l, tp, w) {
        x.strokeStyle = 'rgba(201,160,58,.3)'; box2(l, tp, w, 170, 22); x.stroke();
        put(t(list[i][0]), l + w / 2, tp + 62, '400 32px ' + body, '#ABA394', ar);
        put(list[i][1], l + w / 2, tp + 134, '300 64px ' + digits, '#F3EEE3', false);
      };
      var w2 = (W - 180 - 24) / 2, L = 90, R = 90 + w2 + 24;
      cell(1, ar ? R : L, 860, w2); cell(2, ar ? L : R, 860, w2);
      cell(3, ar ? R : L, 1054, w2); cell(4, ar ? L : R, 1054, w2);
      cell(5, L, 1248, W - 180);
      return new Promise(function (ok) { c.toBlob(function (b) { picture = b; pictureKey = k; ok(b); }, 'image/png'); });
    });
  }
  /* drawn ahead of time: phones only open the share menu straight from the tap */
  function prepare() {
    clearTimeout(pictureTimer);
    if (ready() && current() && key() !== pictureKey) pictureTimer = setTimeout(draw, 350);
  }
  function sendPicture() {
    var go = function (b) {
      var f = new File([b], 'ring-size.png', { type: 'image/png' });
      if (canShareImage()) { navigator.share({ files: [f] }).catch(function (e) { if (e && e.name !== 'AbortError') save(b); }); } else save(b);
    };
    if (picture && pictureKey === key()) go(picture); else draw().then(go);
  }
  function save(b) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'ring-size.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function copy(s) {
    var old = function () {
      var a = document.createElement('textarea'); a.value = s; a.className = 'sr'; document.body.appendChild(a); a.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* not allowed */ }
      a.remove(); return ok;
    };
    var say = function (ok) { api.toast(ok ? t('rsCopied') : s); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(function () { say(true); }, function () { say(old()); });
    else say(old());
  }

  box.addEventListener('input', function (e) {
    if (e.target.id === 'rsPpm') { st.ppm = parseFloat(e.target.value); st.cal = false; }
    if (e.target.id === 'rsDia') st.dia = parseFloat(e.target.value);
    if (e.target.id === 'rsCirc') {
      st.circ = e.target.value.replace(/[\u0660-\u0669]/g, function (d) { return d.charCodeAt(0) - 0x660; })
        .replace(/[\u06F0-\u06F9]/g, function (d) { return d.charCodeAt(0) - 0x6F0; }).replace(/[,\u066B]/g, '.');
    }
    schedule();
  });
  box.addEventListener('click', function (e) {
    var n = e.target.closest('[data-nudge]');
    if (n) {
      var inp = n.parentNode.querySelector('input');
      inp.value = parseFloat(inp.value) + Number(n.getAttribute('data-nudge')) * (inp.id === 'rsPpm' ? 0.02 : 0.1);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    var m = e.target.closest('[data-mode]');
    if (m) { st.mode = m.getAttribute('data-mode'); method(); paint(); return; }
    var a = e.target.closest('[data-act]');
    if (!a) return;
    var act = a.getAttribute('data-act');
    if (act === 'ok') { keep(); paint(); glide(el('rsStep2'), 350); }
    if (act === 'reset') {
      st.ppm = START; st.cal = false; el('rsPpm').value = START;
      try { localStorage.removeItem('az_ppm'); } catch (err) { /* storage blocked */ }
      paint();
    }
    if (act === 'tocard') glide(el('rsStep1'), 0);
    if (act === 'use') { var r = current(); api.onSize({ us: r.us, eu: r.eu }); }
    if (act === 'copy') copy(sizeText());
    if (act === 'image') sendPicture();
  });

  /* the dial on the home page: a gold circle moving through real sizes */
  var dial = document.getElementById('dial'), ring = document.getElementById('dialRing');
  var out = document.getElementById('dialUs'), mm = document.getElementById('dialMm');
  var seen = false, raf = 0;
  function setDial(d) {
    var us = String(sizesFor(d).us), m = d.toFixed(1) + ' mm';
    ring.style.transform = 'scale(' + (d * 5.6 / 100).toFixed(4) + ')';
    if (out.textContent !== us) out.textContent = us;
    if (mm.textContent !== m) mm.textContent = m;
  }
  var ticks = '';
  for (var i = 0; i < 72; i++) ticks += '<line x1="0" y1="' + (i % 6 ? -141 : -136) + '" x2="0" y2="-147" transform="rotate(' + i * 5 + ')"/>';
  document.getElementById('dialTicks').innerHTML = ticks;
  setDial(17.3);
  function loop(now) { raf = 0; if (!seen || document.body.classList.contains('lock')) return; setDial(17.8 + 2.4 * Math.sin(now / 2600)); raf = requestAnimationFrame(loop); }
  function wake() { if (seen && !api.reduced && !raf) raf = requestAnimationFrame(loop); }
  if (!api.reduced && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; dial.classList.toggle('paused', !seen); wake(); }).observe(dial);
  }

  var drawn = '';
  function refresh() {
    var now = document.documentElement.lang;
    if (now === drawn) { paint(); return; }
    drawn = now; render();
  }
  return { wake: wake, refresh: refresh };
};
