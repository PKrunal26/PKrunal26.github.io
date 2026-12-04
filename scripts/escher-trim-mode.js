/* Trim mode: a local editing aid, loaded only with ?trim. Mark sections and blocks to cut,
   watch the word count against the target, and keep choices in localStorage ("escher-trim"). */
(function () {
  if (!/[?&]trim\b/.test(location.search)) return;
  var TARGET = 2500, KEY = 'escher-trim';
  var SUGGEST = { evaluation: 1, models: 1, execution: 1, desktop: 1, outcome: 1 };
  var art = document.querySelector('article');
  if (!art) return;

  function words(t) { return (t.match(/[A-Za-z0-9$%’'.,-]+/g) || []).filter(function (x) { return /[A-Za-z0-9]/.test(x); }).length; }
  function readable(el) {
    var c = el.cloneNode(true);
    c.querySelectorAll('.sx-fit,svg,[role=img],.tm-ui').forEach(function (x) { x.remove(); });
    return words(c.textContent);
  }

  // Sections: the highlights block plus every top-level section with an id.
  var secs = [].slice.call(art.querySelectorAll('div.hl[id], section[id]')).filter(function (s) {
    return !s.parentElement.closest('section[id]') && s.id !== 'next';
  });
  art.querySelectorAll('details').forEach(function (d) { d.open = true; });

  var SEL = 'figure, p, ul, ol, blockquote, table, dl, h3, .stats';
  var state = {};
  try { state = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) {}
  var units = []; // {id, el, sec, n}
  secs.forEach(function (s) {
    var i = 0;
    [].slice.call(s.querySelectorAll(SEL)).forEach(function (el) {
      if (el.parentElement.closest(SEL) && el.parentElement.closest(SEL) !== el) return;
      if (el.closest('nav,.toc,summary,.ch,.notes-head')) return;
      var n = el.tagName === 'FIGURE' ? readable(el) : words(el.textContent);
      if (!n) return;
      units.push({ id: s.id + ':' + (i++), el: el, sec: s, n: n });
    });
  });

  var css = document.createElement('style');
  css.textContent = [
    '.tm-on{outline:1px dashed transparent;outline-offset:6px;border-radius:4px;position:relative;transition:opacity .2s ease,outline-color .2s ease}',
    '.tm-on:hover{outline-color:#a9bdd3}',
    '.tm-cut{opacity:.22}',
    '.tm-cut:hover{opacity:.5}',
    '.tm-sec-cut{opacity:.22}',
    '.tm-grp-cut{opacity:.22}',
    '.tm-hint{margin-top:10px!important;font-size:11.5px!important}',
    '.tm-secrow{margin-top:6px;font-weight:500}',
    '.tm-sub{padding-left:20px!important;font-size:12.5px;color:#55544f}',
    '.tm-row.dim{opacity:.5}',
    '.tm-btn{position:absolute;top:-10px;right:-10px;z-index:30;font:500 12px/1 Geist,Arial,sans-serif;padding:6px 10px;border-radius:99px;border:0;cursor:pointer;background:#fff;color:#234a73;box-shadow:0 0 0 1px #a9bdd3,0 2px 8px rgb(0 0 0/.12);opacity:0;transition:opacity .15s ease}',
    '.tm-on:hover>.tm-btn,.tm-cut>.tm-btn{opacity:1}',
    '.tm-cut>.tm-btn{background:#d31510;color:#fff;box-shadow:none}',
    '.tm-pan{position:fixed;right:16px;top:16px;bottom:16px;width:300px;z-index:1000;display:flex;flex-direction:column;background:rgb(255 255 255/.94);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border-radius:16px;box-shadow:0 0 0 1px rgb(0 0 0/.08),0 20px 40px -16px rgb(0 0 0/.25);font:13px/1.45 Geist,Arial,sans-serif;color:#1d1c1b;overflow:hidden}',
    '.tm-pan.min{bottom:auto}.tm-pan.min .tm-list,.tm-pan.min .tm-foot{display:none}',
    '.tm-top{padding:16px 16px 14px;border-bottom:1px solid #eee}',
    '.tm-top p{margin:0;font-size:12px;color:#77766f;display:flex;justify-content:space-between;align-items:center}',
    '.tm-top p button{all:unset;cursor:pointer;color:#3b6ea5;font-size:12px}',
    '.tm-n{font-size:32px;font-weight:500;letter-spacing:-.02em;font-variant-numeric:tabular-nums;margin:4px 0 2px}',
    '.tm-n small{font-size:13px;font-weight:400;color:#77766f;letter-spacing:0;margin-left:6px}',
    '.tm-bar{height:6px;border-radius:3px;background:#e7eef6;overflow:hidden;margin-top:8px;position:relative}',
    '.tm-bar i{position:absolute;left:0;top:0;bottom:0;background:#3b6ea5;border-radius:3px;transition:width .3s ease,background-color .3s ease}',
    '.tm-bar b{position:absolute;top:-2px;bottom:-2px;width:2px;background:#1d1c1b}',
    '.tm-list{flex:1;overflow:auto;padding:6px 8px}',
    '.tm-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:10px;align-items:center;padding:7px 8px;border-radius:9px;cursor:pointer}',
    '@media (hover:hover){.tm-row:hover{background:#f3f3f1}}',
    '.tm-row span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.tm-row em{font-style:normal;font-size:11px;color:#b36200}',
    '.tm-row small{font-variant-numeric:tabular-nums;color:#77766f;font-size:12px}',
    '.tm-row.off span,.tm-row.off small{text-decoration:line-through;color:#b9b8b3}',
    '.tm-tg{width:28px;height:16px;border-radius:99px;background:#3b6ea5;position:relative;transition:background-color .2s ease}',
    '.tm-tg::after{content:"";position:absolute;top:2px;left:14px;width:12px;height:12px;border-radius:50%;background:#fff;transition:left .2s ease}',
    '.tm-row.off .tm-tg{background:#d6d5d0}.tm-row.off .tm-tg::after{left:2px}',
    '.tm-foot{display:flex;gap:8px;padding:12px 16px;border-top:1px solid #eee}',
    '.tm-foot button{flex:1;font:500 12.5px Geist,Arial,sans-serif;height:32px;border-radius:9px;border:0;cursor:pointer;background:#e7eef6;color:#234a73}',
    '.tm-foot button.pri{background:#1d1c1b;color:#fff}',
    '.tm-foot button:active,.tm-btn:active{scale:.97}',
    '@media (max-width:900px){.tm-pan{top:auto;left:8px;right:8px;width:auto;height:44vh}}'
  ].join('\n');
  document.head.appendChild(css);

  // Subsections: each titled block (.tc, .sub, .chal) and everything after it, up to the next one.
  var groups = [];
  secs.forEach(function (s) {
    var cur = null, gi = 0;
    [].slice.call(s.children).forEach(function (c) {
      if (c.matches('.tc, .sub, .chal')) {
        var t = c.matches('.chal') ? { textContent: 'The challenge' } : c.querySelector('h3, h4, b, strong');
        cur = { key: 'sub:' + s.id + ':' + (gi++), sec: s, els: [], title: (t ? t.textContent : c.textContent).replace(/\s+/g, ' ').trim().slice(0, 44) };
        groups.push(cur);
      }
      if (cur) cur.els.push(c);
    });
  });
  units.forEach(function (u) {
    u.g = groups.filter(function (g) { return g.sec === u.sec && g.els.some(function (e) { return e === u.el || e.contains(u.el); }); })[0];
  });

  units.forEach(function (u) {
    u.el.classList.add('tm-on');
    var b = document.createElement('button');
    b.className = 'tm-btn tm-ui'; b.type = 'button';
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); state[u.id] = !state[u.id]; render(); });
    u.el.appendChild(b); u.btn = b;
  });

  var pan = document.createElement('aside');
  pan.className = 'tm-pan tm-ui';
  pan.innerHTML = '<div class="tm-top"><p><span>Escher, readable words</span><button type="button" data-a="min">Hide</button></p><div class="tm-n"></div><div class="tm-bar"><i></i><b></b></div><p class="tm-hint">Tap a row to cut it · double-tap to jump there</p></div><div class="tm-list"></div>' +
    '<div class="tm-foot"><button type="button" data-a="sug">Use suggestions</button><button type="button" data-a="reset">Reset</button></div>';
  document.body.appendChild(pan);
  var list = pan.querySelector('.tm-list');
  var total = units.reduce(function (a, u) { return a + u.n; }, 0);

  function row(key, name, sug, cls, target) {
    var r = document.createElement('div');
    r.className = 'tm-row ' + cls; r.dataset.key = key;
    r.innerHTML = '<span></span>' + (sug ? '<em>suggested</em>' : '<em></em>') + '<small></small><i class="tm-tg"></i>';
    r.querySelector('span').textContent = name;
    r.addEventListener('click', function () { state[key] = !state[key]; render(); });
    r.addEventListener('dblclick', function () { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    list.appendChild(r);
  }
  secs.forEach(function (s) {
    var h = s.querySelector('h2'), lab = document.querySelector('.toc a[href="#' + s.id + '"]');
    var name = s.id === 'highlights' ? 'Highlights' : ((lab && lab.textContent.trim()) || (h && h.textContent.trim()) || s.id);
    row('sec:' + s.id, name.split('\n')[0].slice(0, 40), SUGGEST[s.id], 'tm-secrow', s);
    groups.filter(function (g) { return g.sec === s; }).forEach(function (g) { row(g.key, g.title, false, 'tm-sub', g.els[0]); });
  });

  pan.addEventListener('click', function (e) {
    var a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'min') { pan.classList.toggle('min'); a.textContent = pan.classList.contains('min') ? 'Show' : 'Hide'; return; }
    if (a.dataset.a === 'reset') state = {};
    if (a.dataset.a === 'sug') Object.keys(SUGGEST).forEach(function (k) { state['sec:' + k] = true; });
    render();
  });

  function render() {
    var kept = 0, per = {};
    function add(k, n, on) { per[k] = per[k] || { k: 0, t: 0 }; per[k].t += n; if (on) per[k].k += n; }
    units.forEach(function (u) {
      var secCut = !!state['sec:' + u.sec.id], subCut = !!(u.g && state[u.g.key]);
      var cover = secCut || subCut, cut = cover || !!state[u.id];
      u.el.classList.toggle('tm-cut', !!state[u.id] && !cover);
      u.btn.textContent = state[u.id] ? 'Cut · ' + u.n + ' words' : 'Cut';
      u.btn.style.display = cover ? 'none' : '';
      add('sec:' + u.sec.id, u.n, !cut);
      if (u.g) add(u.g.key, u.n, !cut);
      if (!cut) kept += u.n;
    });
    secs.forEach(function (s) { s.classList.toggle('tm-sec-cut', !!state['sec:' + s.id]); });
    groups.forEach(function (g) {
      var on = !!state[g.key] && !state['sec:' + g.sec.id];
      g.els.forEach(function (e) { e.classList.toggle('tm-grp-cut', on); });
    });
    list.querySelectorAll('.tm-row').forEach(function (r) {
      var k = r.dataset.key, p = per[k] || { k: 0, t: 0 };
      var parentOff = r.classList.contains('tm-sub') && state['sec:' + k.split(':')[1]];
      var off = !!state[k] || !!parentOff;
      r.classList.toggle('off', off);
      r.classList.toggle('dim', !!parentOff);
      r.querySelector('small').textContent = off ? p.t : (p.k === p.t ? p.t : p.k + ' / ' + p.t);
    });
    pan.querySelector('.tm-n').innerHTML = kept.toLocaleString() + '<small>of ' + total.toLocaleString() + ' · target ' + TARGET.toLocaleString() + '</small>';
    var bar = pan.querySelector('.tm-bar i'), max = Math.max(total, TARGET);
    bar.style.width = (kept / max * 100) + '%';
    bar.style.backgroundColor = kept <= TARGET * 1.05 ? '#007c0f' : '#3b6ea5';
    pan.querySelector('.tm-bar b').style.left = (TARGET / max * 100) + '%';
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
    // A readable summary for Claude to pick up.
    window.escherTrim = {
      kept: kept, total: total,
      sections: secs.filter(function (s) { return state['sec:' + s.id]; }).map(function (s) { return s.id; }),
      subsections: groups.filter(function (g) { return state[g.key] && !state['sec:' + g.sec.id]; }).map(function (g) { return { key: g.key, title: g.title }; }),
      blocks: units.filter(function (u) { return state[u.id] && !state['sec:' + u.sec.id] && !(u.g && state[u.g.key]); }).map(function (u) { return { id: u.id, words: u.n, start: u.el.textContent.replace(/\s+/g, ' ').replace(/Cut( · \d+ words)?$/, '').trim().slice(0, 90) }; })
    };
  }
  render();
})();
