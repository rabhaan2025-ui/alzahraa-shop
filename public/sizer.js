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
    // a different zoom or screen makes an old match wrong, so it only counts at the same pixel ratio
    if (saved && saved.ppm >= MIN && saved.ppm <= MAX && saved.dpr === window.devicePixelRatio) { st.ppm = saved.ppm; st.cal = true; }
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
        '<div class="rs-row"><button type="button" class="rs-ok" id="rsOk" data-act="ok"></button><button type="button" class="linkish" data-act="reset">' + esc(t('rsReset')) + '</button></div>') +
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
    el('rsOk').classList.toggle('on', st.cal);
    var stage = el('rsRingStage');
    if (stage) {
      if (!stage.firstChild || ringPpm !== st.ppm) { stage.innerHTML = rings(); ringPpm = st.ppm; }
      stage.querySelector('.f').setAttribute('r', st.dia * st.ppm / 2);
      stage.querySelector('.n').textContent = st.dia.toFixed(1);
    }
    fill('rsPpm'); fill('rsDia');
    var html = result();
    if (html !== shown) { el('rsOut').innerHTML = html; shown = html; }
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
    return '<dl class="rs-res' + (ok ? '' : ' dim') + '">' + cell(t('rsUS'), r.us == null ? '\u2014' : r.us, 'main') + cell(t('rsEU'), r.eu) + cell(t('rsUK'), r.uk) + cell(t('rsJP'), r.jp) +
      cell(t('rsD'), r.dia) + cell(t('rsC'), r.circ) + '</dl>' +
      (ok
        ? '<p class="rs-help rs-note">' + esc(t('rsNote')) + '</p>' +
          (r.us == null || api.only ? '' : '<button type="button" class="btn block" data-act="use">' + esc(t(api.fromProduct ? 'rsUse' : 'rsBrowse')) + '</button>') +
          '<div class="rs-two"><button type="button" class="btn' + (api.only ? '' : ' ghost') + '" data-act="copy">' + esc(t('rsCopy')) + '</button>' +
          (navigator.share ? '<button type="button" class="btn ghost" data-act="share">' + esc(t('rsShare')) + '</button>' : '') + '</div>'
        : '<p class="rs-warn">' + esc(t('rsNeedCard')) + '</p><button type="button" class="btn block" data-act="tocard">' + esc(t('rsToCard')) + '</button>');
  }

  function keep() {
    st.cal = true;
    try { localStorage.setItem('az_ppm', JSON.stringify({ ppm: st.ppm, dpr: window.devicePixelRatio })); } catch (e) { /* storage blocked */ }
  }
  function shareText() {
    var r = current();
    return t('rsMine') + ': US ' + (r.us == null ? '\u2014' : r.us) + ' \u00B7 EU ' + r.eu + ' \u00B7 UK ' + r.uk + ' \u00B7 JP ' + r.jp + ' \u00B7 \u2300 ' + r.dia + ' mm';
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
    if (e.target.id === 'rsPpm') { st.ppm = parseFloat(e.target.value); keep(); }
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
    if (act === 'ok') { keep(); paint(); }
    if (act === 'reset') {
      st.ppm = START; st.cal = false; el('rsPpm').value = START;
      try { localStorage.removeItem('az_ppm'); } catch (err) { /* storage blocked */ }
      paint();
    }
    if (act === 'tocard') el('rsStep1').scrollIntoView();
    if (act === 'use') { var r = current(); api.onSize({ us: r.us, eu: r.eu }); }
    if (act === 'copy') copy(shareText());
    if (act === 'share') navigator.share({ text: shareText(), url: location.origin + (api.only ? '/' : '/ring-size') }).catch(function () { /* closed by the visitor */ });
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
    if (now === drawn) return;
    drawn = now; render();
  }
  return { wake: wake, refresh: refresh };
};
