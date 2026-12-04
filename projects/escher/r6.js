// Escher case study, round 6: the report figure (tabs and source toggle) and the waste bar reveal.
(function () {
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };

  // Report: Rendered or OpenUI Lang, and three chart tabs.
  $$('.cs .rp').forEach(function (fig) {
    $$('.seg button', fig).forEach(function (b) {
      b.addEventListener('click', function () {
        fig.setAttribute('data-view', b.getAttribute('data-view'));
        $$('.seg button', fig).forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      });
    });
    var tabs = $$('.rp-tabs [role=tab]', fig);
    function pick(t) {
      var k = t.getAttribute('data-tab');
      tabs.forEach(function (o) { o.setAttribute('aria-selected', o === t ? 'true' : 'false'); o.tabIndex = o === t ? 0 : -1; });
      $$('.rp-p', fig).forEach(function (p) { p.classList.toggle('on', p.getAttribute('data-tab') === k); });
    }
    tabs.forEach(function (t, i) {
      t.tabIndex = i ? -1 : 0;
      t.addEventListener('click', function () { pick(t); });
      t.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        var n = tabs[(i + d + tabs.length) % tabs.length]; pick(n); n.focus();
      });
    });
  });

  // Tab sets: the question picker and the finding lifecycle. Auto-cycle in view until touched.
  function tabset(fig, tabSel, panelSel, auto) {
    var tabs = $$(tabSel, fig), panels = $$(panelSel, fig), timer = null, idx = 0;
    function pick(i) {
      idx = i; var k = tabs[i].getAttribute('data-k');
      tabs.forEach(function (o, n) { o.setAttribute('aria-selected', n === i ? 'true' : 'false'); o.tabIndex = n === i ? 0 : -1; });
      panels.forEach(function (p) { p.classList.toggle('on', p.getAttribute('data-k') === k); });
    }
    function stop() { if (timer) { clearInterval(timer); timer = null; } auto = false; }
    tabs.forEach(function (t, i) {
      t.tabIndex = i ? -1 : 0;
      t.addEventListener('click', function () { stop(); pick(i); });
      t.addEventListener('keydown', function (e) {
        var d = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : (e.key === 'ArrowUp' || e.key === 'ArrowLeft') ? -1 : 0;
        if (!d) return; e.preventDefault(); stop();
        var n = (i + d + tabs.length) % tabs.length; pick(n); tabs[n].focus();
      });
    });
    fig.addEventListener('pointerdown', stop);
    if (auto && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting && auto && !timer) timer = setInterval(function () { pick((idx + 1) % tabs.length); }, 3200);
          else if (!e.isIntersecting && timer) { clearInterval(timer); timer = null; }
        });
      }, { threshold: .5 }).observe(fig);
    }
  }
  $$('.cs .qp').forEach(function (f) {
    tabset(f, '.qp-list [role=tab]', '.qp-card', true);
    $$('.qp-opts button', f).forEach(function (o) {
      o.addEventListener('click', function () { $$('button', o.parentNode).forEach(function (x) { x.setAttribute('aria-checked', x === o ? 'true' : 'false'); }); });
    });
  });
  $$('.cs .fl').forEach(function (f) { tabset(f, '.fl-track [role=tab]', '.fl-card', true); });

  // Highlights: screens move through one painted stage. Auto-plays in view, pauses on hover, stops once touched.
  $$('.cs .hs').forEach(function (f) {
    var view = f.querySelector('.hs-view'), track = f.querySelector('.hs-track');
    var slides = $$('.hs-slide', f), tabs = $$('.hs-nav [role=tab]', f), caps = $$('.hs-cap', f);
    var nodes = $$('.hs-route [data-n]', f), wires = $$('.hs-wire', f);
    var DUR = 5000, i = 0, auto = true;
    var timer = null, start = 0, remain = DUR, inView = false, hover = false;
    slides.forEach(function (s) { s.removeAttribute('inert'); });
    function place() {
      var s = slides[i];
      track.style.transform = 'translateX(' + (view.clientWidth / 2 - s.offsetLeft - s.offsetWidth / 2) + 'px)';
    }
    function go(n) {
      i = (n + slides.length) % slides.length;
      slides.forEach(function (s, k) { s.classList.toggle('on', k === i); s.setAttribute('aria-hidden', k === i ? 'false' : 'true'); });
      tabs.forEach(function (t, k) { t.setAttribute('aria-selected', k === i ? 'true' : 'false'); t.tabIndex = k === i ? 0 : -1; });
      caps.forEach(function (c, k) { c.classList.toggle('on', k === i); });
      var where = slides[i].getAttribute('data-where').split(' '), wire = slides[i].getAttribute('data-wire') || '';
      nodes.forEach(function (n) { n.classList.toggle('on', where.indexOf(n.getAttribute('data-n')) > -1); });
      wires.forEach(function (w) {
        var on = wire.charAt(0) === w.getAttribute('data-w');
        w.classList.toggle('on', on); w.classList.toggle('rev', on && wire.charAt(1) === '<');
      });
      var p = tabs[i].querySelector('.hs-prog'); p.style.animation = 'none'; void p.offsetWidth; p.style.animation = '';
      place();
      typeIn(slides[i]);
      countUp(slides[i]);
    }
    // The scan's bucket count climbs while the graph fills in.
    var counting = null;
    function countUp(sl) {
      var cs = $$('[data-count]', sl);
      cancelAnimationFrame(counting);
      if (!cs.length) return;
      var t0 = performance.now(), dur = 2400;
      (function step(now) {
        var p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        cs.forEach(function (c) { c.textContent = Math.round(+c.getAttribute('data-count') * e); });
        if (p < 1) counting = requestAnimationFrame(step);
      })(t0);
    }
    // The composer types its question each time the Ask screen comes round.
    var typing = null;
    function typeIn(sl) {
      var t = sl.querySelector('.hs-typed');
      clearInterval(typing);
      if (!t) return;
      var full = t.getAttribute('data-text'), n = 0;
      t.textContent = '';
      typing = setInterval(function () { n++; t.textContent = full.slice(0, n); if (n >= full.length) clearInterval(typing); }, 38);
    }
    function schedule(ms) {
      clearTimeout(timer); start = Date.now(); remain = ms;
      timer = setTimeout(function () { timer = null; go(i + 1); schedule(DUR); }, ms);
    }
    function pause() { if (timer) { clearTimeout(timer); timer = null; remain -= Date.now() - start; } f.classList.add('paused'); }
    function resume() { if (!auto || !inView || hover) return; f.classList.remove('paused'); if (!timer) schedule(remain > 200 ? remain : DUR); }
    function stop() { auto = false; clearTimeout(timer); timer = null; f.classList.remove('auto', 'paused'); }
    tabs.forEach(function (t, k) {
      t.addEventListener('click', function () { stop(); go(k); });
      t.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return; e.preventDefault(); stop(); go(i + d); tabs[i].focus();
      });
    });
    slides.forEach(function (s, k) { s.addEventListener('click', function () { if (k !== i) { stop(); go(k); } }); });
    var x0 = null;
    view.addEventListener('pointerdown', function (e) { x0 = e.clientX; });
    view.addEventListener('pointerup', function (e) {
      if (x0 === null) return; var dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) { stop(); go(i + (dx < 0 ? 1 : -1)); }
    });
    window.addEventListener('resize', function () { track.classList.add('now'); place(); requestAnimationFrame(function () { track.classList.remove('now'); }); });
    if (auto) f.classList.add('auto', 'paused');
    track.classList.add('now'); go(0); requestAnimationFrame(function () { track.classList.remove('now'); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { track.classList.add('now'); place(); requestAnimationFrame(function () { track.classList.remove('now'); }); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) { inView = e.isIntersecting; if (inView) resume(); else if (auto) pause(); });
      }, { threshold: .2 }).observe(f);
    }
  });

  // Waste bar grows when it scrolls into view (only when reveals are on).
  var wst = $$('.cs .wst');
  if (document.documentElement.classList.contains('reveal') && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -20% 0px' });
    wst.forEach(function (el) { io.observe(el); });
  } else wst.forEach(function (el) { el.classList.add('in'); });
})();
