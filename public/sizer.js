/* Ring size finder: its own page at /ring-size (/ring-size?p=ID when it was opened from a product).
   Sizes: US from inner diameter, EU = inner circumference in mm, UK and JP from their standard steps. */
window.AZSizer = function (api) {
  'use strict';
  var CARD_W = 53.98, CARD_H = 85.6;
  var box = document.getElementById('rsView');
  var t = api.t, esc = api.esc;
  var st = { mode: 'ring', ppm: guess(), cal: false, dia: 17.3, circ: '' };
  try {
    var saved = JSON.parse(localStorage.getItem('az_ppm') || 'null');
    // every visit starts at the card; a saved match only presets the slider, and only on the same screen and zoom
    if (saved && saved.ppm >= 3 && saved.ppm <= 12 && saved.dpr === window.devicePixelRatio) st.ppm = saved.ppm;
  } catch (e) { /* storage blocked */ }

  function guess() { return window.matchMedia('(pointer: coarse)').matches ? 6.1 : 3.78; }
  function half(x) { return Math.round(x * 2) / 2; }
  function sizesFor(d) {
    var c = Math.PI * d;
    var us = half((d - 11.63) / 0.8128);
    var ukI = half((c - 37.75) / 1.25);
    var jp = Math.round((d - 13) * 3 + 1);
    return {
      us: us >= 1 && us <= 16 ? us : null,
      uk: ukI >= 0 && ukI <= 25.5 ? String.fromCharCode(65 + Math.floor(ukI)) + (ukI % 1 ? '\u00BD' : '') : '\u2014',
      eu: Math.round(c), jp: jp >= 1 && jp <= 30 ? jp : '\u2014', dia: d, circ: c
    };
  }
  function current() {
    if (st.mode === 'ring') return st.cal ? sizesFor(st.dia) : null;
    var c = parseFloat(st.circ);
    return c >= 40 && c <= 78 ? sizesFor(c / Math.PI) : null;
  }

  function slider(id, min, max, step, val, label) {
    return '<div class="rs-ctl" dir="ltr"><button type="button" data-nudge="-1" aria-label="' + esc(t('rsSmaller')) + '">&minus;</button>' +
      '<input id="' + id + '" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" aria-label="' + esc(label) + '">' +
      '<button type="button" data-nudge="1" aria-label="' + esc(t('rsLarger')) + '">+</button></div>';
  }
  function render() {
    document.body.classList.toggle('rs-cal', st.mode === 'ring' && !st.cal);
    var h = '<div class="rs-tabs" role="tablist">' + ['ring', 'strip'].map(function (m) {
      return '<button type="button" role="tab" data-mode="' + m + '" aria-selected="' + (st.mode === m) + '">' + esc(t(m === 'ring' ? 'rsTabRing' : 'rsTabStrip')) + '</button>';
    }).join('') + '</div>';
    if (st.mode === 'ring' && !st.cal) {
      h += '<div class="rs-text"><p class="rs-step">' + esc(t('rsStep', { n: 1 })) + '</p><h2>' + esc(t('rsCalT')) + '</h2><p class="rs-help">' + esc(t('rsCal')) + '</p></div>' +
        '<div class="rs-stage"><div class="rs-card" id="rsCard"><i></i><span>' + esc(t('rsCard')) + '</span></div></div>' +
        '<div class="rs-dock">' + slider('rsPpm', 3, 12, 0.01, st.ppm, t('rsCalT')) +
        '<button type="button" class="btn block" data-act="caldone">' + esc(t('rsCalDone')) + '</button></div>';
    } else if (st.mode === 'ring') {
      h += '<div class="rs-text"><p class="rs-step">' + esc(t('rsStep', { n: 2 })) + '</p><h2>' + esc(t('rsRingT')) + '</h2><p class="rs-help">' + esc(t('rsRing')) + '</p></div>' +
        '<div class="rs-stage" id="rsRingStage"></div>' +
        '<div class="rs-dock">' + slider('rsDia', 12.5, 24, 0.05, st.dia, t('rsDia')) + '<div id="rsOut"></div>' +
        '<button type="button" class="linkish" data-act="recal">' + esc(t('rsRecal')) + '</button></div>';
    } else {
      h += '<div class="rs-text"><h2>' + esc(t('rsStripT')) + '</h2><p class="rs-help">' + esc(t('rsStrip')) + '</p></div>' +
        '<div class="rs-stage"><svg class="rs-fig" viewBox="0 0 300 150" aria-hidden="true"><path d="M30 16H214a27 27 0 0 1 0 54H30"/><path class="nail" d="M206 28h16a15 15 0 0 1 0 30h-16a6 6 0 0 1-6-6V34a6 6 0 0 1 6-6Z"/>' +
        '<path class="band" d="M78 14q-9 29 0 58h14q-9-29 0-58Z"/><path class="band" d="M30 98h162v14H30ZM192 92v26"/><path class="nail" d="M24 118h256v24H24Z"/><path class="nail" d="M30 118v12M38 118v7M46 118v7M54 118v7M62 118v7M70 118v12M78 118v7M86 118v7M94 118v7M102 118v7M110 118v12M118 118v7M126 118v7M134 118v7M142 118v7M150 118v12M158 118v7M166 118v7M174 118v7M182 118v7M190 118v12M198 118v7M206 118v7M214 118v7M222 118v7M230 118v12M238 118v7M246 118v7M254 118v7M262 118v7M270 118v12"/></svg></div>' +
        '<div class="rs-dock"><label class="rs-mm"><span>' + esc(t('rsCirc')) + '</span><span class="rs-in" dir="ltr"><input id="rsCirc" type="text" inputmode="decimal" maxlength="6" placeholder="54" value="' + esc(st.circ) + '"><em>mm</em></span></label><div id="rsOut"></div></div>';
    }
    box.className = 'rs-body' + (st.mode === 'ring' && !st.cal ? ' cal' : '');
    box.innerHTML = h; shown = null;
    paint();
  }
  /* one repaint per frame, and only of what changed, so dragging stays smooth on slow phones */
  var shown = null, queued = 0;
  function schedule() { if (!queued) queued = requestAnimationFrame(function () { queued = 0; paint(); }); }
  function paint() {
    var card = document.getElementById('rsCard');
    if (card) { card.style.width = CARD_W * st.ppm + 'px'; card.style.height = CARD_H * st.ppm + 'px'; card.style.borderRadius = 3.18 * st.ppm + 'px'; }
    var stage = document.getElementById('rsRingStage');
    if (stage) {
      if (!stage.firstChild) stage.innerHTML = rings();
      stage.querySelector('.f').setAttribute('r', st.dia * st.ppm / 2);
      stage.querySelector('text').textContent = st.dia.toFixed(1);
    }
    var out = document.getElementById('rsOut'); var html = out ? result() : '';
    if (out && html !== shown) { out.innerHTML = html; shown = html; }
  }
  function rings() {
    var S = 26 * st.ppm, c = S / 2, h = '<svg class="rs-rings" width="' + S + '" height="' + S + '" viewBox="0 0 ' + S + ' ' + S + '" aria-hidden="true">';
    for (var D = 12; D <= 24; D += 2) h += '<circle class="g" cx="' + c + '" cy="' + c + '" r="' + D * st.ppm / 2 + '"/>';
    return h + '<circle class="f" cx="' + c + '" cy="' + c + '"/><text x="' + c + '" y="' + c + '"></text></svg>';
  }
  function result() {
    var r = current();
    if (!r) return '<p class="rs-help rs-wait">' + esc(t(st.circ && parseFloat(st.circ) > 9 ? 'rsRange' : 'rsWait')) + '</p>';
    var cell = function (k, v) { return '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>'; };
    return '<div class="rs-res"><p class="rs-us"><span>' + esc(t('rsYour')) + '</span><strong dir="ltr">' + (r.us == null ? '\u2014' : r.us) + '</strong><em>US</em></p>' +
      '<dl dir="ltr">' + cell('EU', r.eu) + cell('UK', r.uk) + cell('JP', r.jp) + cell('\u2300 mm', r.dia.toFixed(1)) + '</dl></div>' +
      (r.us == null ? '' : '<button type="button" class="btn block" data-act="use">' + esc(t(api.fromProduct ? 'rsUse' : 'rsBrowse')) + '</button>') +
      '<p class="rs-note">' + esc(t('rsNote')) + '</p>';
  }
  function saveCal() {
    st.cal = true;
    try { localStorage.setItem('az_ppm', JSON.stringify({ ppm: st.ppm, dpr: window.devicePixelRatio })); } catch (e) { /* storage blocked */ }
  }

  /* ----- motion: the card outline closes into the ring circle ----- */
  var EASE = 'cubic-bezier(.16, 1, .3, 1)', busy = false;
  var canMove = !api.reduced && !!box.animate;
  function all(sel) { return Array.prototype.slice.call(box.querySelectorAll(sel)); }
  function rise(els, delay, step) {
    if (canMove) els.forEach(function (el, i) {
      el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: delay + i * step, easing: EASE, fill: 'backwards' });
    });
  }
  function enter() { rise(all('.rs-text, .rs-stage, .rs-dock'), 0, 90); }
  function cardToRing() {
    var card = document.getElementById('rsCard');
    if (!canMove || !card) { render(); top(); return; }
    busy = true;
    var from = card.getBoundingClientRect(), r0 = card.style.borderRadius;
    var head = Array.prototype.slice.call(document.querySelectorAll('.size-page-head > *'));
    var gone = head.concat(all('.rs-tabs, .rs-text, .rs-dock, .rs-card span, .rs-card i')).map(function (el) {
      return el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease', fill: 'forwards' });
    });
    setTimeout(function () {
      var m = document.createElement('div');
      m.className = 'rs-morph';
      document.body.appendChild(m);
      render(); top();
      var to = box.querySelector('.f').getBoundingClientRect();
      var px = function (n) { return n + 'px'; };
      var morph = m.animate([
        { left: px(from.left), top: px(from.top), width: px(from.width), height: px(from.height), borderRadius: r0, backgroundColor: 'rgba(201,160,58,.07)', boxShadow: '0 0 0 0 rgba(233,196,106,0)' },
        { left: px(to.left), top: px(to.top), width: px(to.width), height: px(to.height), borderRadius: px(to.width / 2), backgroundColor: 'rgba(201,160,58,0)', boxShadow: '0 0 44px 2px rgba(233,196,106,.45)' }
      ], { duration: 950, easing: 'cubic-bezier(.65, 0, .2, 1)', fill: 'forwards' });
      box.querySelector('.f').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 900, fill: 'backwards' });
      /* the ring moves alone; when it has settled, everything else appears from top to bottom */
      var START = 1050, STEP = 95;
      var above = head.concat(all('.rs-tabs, .rs-text > *')), below = all('.rs-ctl, #rsOut > *, .rs-dock > .linkish');
      var ringAt = START + above.length * STEP, belowAt = ringAt + 260;
      rise(above, START, STEP);
      all('.g').forEach(function (g, i) {
        g.animate([{ opacity: 0, transform: 'scale(.72)' }, { opacity: 1, transform: 'none' }], { duration: 800, delay: ringAt + i * 45, easing: EASE, fill: 'backwards' });
      });
      box.querySelector('.rs-rings text').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: ringAt + 120, fill: 'backwards' });
      rise(below, belowAt, STEP);
      gone.forEach(function (x) { x.cancel(); });
      setTimeout(function () { busy = false; }, belowAt + below.length * STEP);
      var done = function () {
        var out = m.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, easing: 'ease', fill: 'forwards' });
        out.onfinish = function () { m.remove(); };
      };
      morph.onfinish = done;
    }, 260);
  }
  /* leaving for the shop: the page dims first, and is restored if the visitor comes back with the Back button */
  var leaving = null;
  function leave(go) {
    if (!canMove) { go(); return; }
    busy = true;
    leaving = document.querySelector('main').animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 380, easing: 'ease', fill: 'forwards' });
    leaving.onfinish = go;
  }
  window.addEventListener('pageshow', function (e) { if (e.persisted && leaving) { leaving.cancel(); leaving = null; busy = false; } });

  box.addEventListener('input', function (e) {
    if (e.target.id === 'rsPpm') st.ppm = parseFloat(e.target.value);
    if (e.target.id === 'rsDia') st.dia = parseFloat(e.target.value);
    if (e.target.id === 'rsCirc') {
      st.circ = e.target.value.replace(/[\u0660-\u0669]/g, function (d) { return d.charCodeAt(0) - 0x660; })
        .replace(/[\u06F0-\u06F9]/g, function (d) { return d.charCodeAt(0) - 0x6F0; }).replace(/[,\u066B]/g, '.');
    }
    schedule();
  });
  box.addEventListener('click', function (e) {
    if (busy) return;
    var n = e.target.closest('[data-nudge]');
    if (n) {
      var inp = n.parentNode.querySelector('input');
      inp.value = parseFloat(inp.value) + Number(n.getAttribute('data-nudge')) * (inp.id === 'rsPpm' ? 0.02 : 0.1);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    var m = e.target.closest('[data-mode]');
    if (m) { if (st.mode !== m.getAttribute('data-mode')) { st.mode = m.getAttribute('data-mode'); render(); top(); enter(); } return; }
    var a = e.target.closest('[data-act]');
    if (!a) return;
    var act = a.getAttribute('data-act');
    if (act === 'caldone') { saveCal(); cardToRing(); }
    if (act === 'recal') { st.cal = false; render(); top(); enter(); }
    if (act === 'use') { var r = current(); leave(function () { api.onSize({ us: r.us, eu: r.eu }); }); }
  });
  function top() { window.scrollTo({ top: 0, behavior: 'instant' }); }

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
    var first = !drawn; drawn = now; render(); if (first) enter();
  }
  return { wake: wake, refresh: refresh };
};
