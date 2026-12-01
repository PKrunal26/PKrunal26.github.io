// Fluid simulations: the 2D runs play here from the solver's own fields, not from video.
//
// Each field is an 8-bit atlas (frames tiled in a grid) plus a JSON sidecar with the rule that turns a pixel back into
// a physical value. The GPU decodes and colours every frame with the same ramp the Blender renders used; the hover
// readout decodes the same pixel on the CPU. Built by fluid-sim-source/build_web.py from the raw exports.
(() => {
  const figs = [...document.querySelectorAll('.fp[data-sim]')];
  if (!figs.length) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NS = 'http://www.w3.org/2000/svg';
  const DATA = 'data/';
  let rampsP = null;
  const ramps = () => (rampsP ||= fetch(DATA + 'ramps.json').then((r) => r.json()));

  // ── Colour ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  function rampAt(stops, t) {
    t = Math.min(1, Math.max(0, t));
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const [ta, a] = stops[i - 1], [tb, b] = stops[i];
        const f = (t - ta) / Math.max(tb - ta, 1e-6);
        return a.map((v, k) => v + (b[k] - v) * f);
      }
    }
    return stops[stops.length - 1][1];
  }
  const rgb = (lin) => lin.map((c) => Math.round(Math.min(1, Math.max(0, enc(c))) * 255));
  const css = (lin) => `rgb(${rgb(lin).join(' ')})`;
  function rampBytes(stops) {
    const b = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) { b.set(rgb(rampAt(stops, i / 255)), i * 4); b[i * 4 + 3] = 255; }
    return b;
  }

  // ── Numbers ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const minus = (s) => s.replace('-', '−');
  const num = (v, dp = 0, signed = false) => minus((signed && v > 0 ? '+' : '') + v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }));
  function decode(d, q) {
    if (d.kind === 'asinh') return d.s * Math.sinh((q - 127.5) / 127.5 * d.k);
    if (d.kind === 'pw') { const u = q - 127.5, a = Math.abs(u); return Math.sign(u) * (a <= d.n1 ? a / d.n1 * d.C : d.C * Math.exp((a - d.n1) / d.n2 * d.L)); }
    if (d.kind === 'log') return d.lo + d.s * Math.expm1(q / 255 * Math.log1p((d.hi - d.lo) / d.s));
    return d.lo + (q / 255) * (d.hi - d.lo);
  }

  // ── Legend ──────────────────────────────────────────────────────────────────────────────────────────────────────
  function legend(el, { stops, lo, hi, units, label, lowArrow, highArrow, dp = 0, signed = false, note, ends }) {
    const g = [];
    for (let i = 0; i <= 24; i++) g.push(`${css(rampAt(stops, i / 24))} ${(i / 24 * 100).toFixed(1)}%`);
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => `<span>${num(lo + f * (hi - lo), dp, signed)}</span>`).join('');
    el.innerHTML = `
      <p class="lg-h">${label} <span>${units}</span></p>
      <div class="lg-bar">
        <i class="lg-a lo"${lowArrow ? ` style="--c:${css(rampAt(stops, 0))}"` : ' data-off'}></i>
        <span class="lg-g" style="background:linear-gradient(90deg,${g.join(',')})"></span>
        <i class="lg-a hi"${highArrow ? ` style="--c:${css(rampAt(stops, 1))}"` : ' data-off'}></i>
      </div>
      <div class="lg-t">${ticks}</div>
      ${ends ? `<div class="lg-e"><span>← ${ends[0]}</span><span>${ends[1]} →</span></div>` : ''}
      ${note ? `<p class="lg-n">${note}</p>` : ''}`;
  }

  // ── WebGL field renderer ────────────────────────────────────────────────────────────────────────────────────────
  const VS = `#version 300 es
    in vec2 p; out vec2 uv;
    void main() { uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;
  const FS = `#version 300 es
    precision highp float;
    in vec2 uv; out vec4 o;
    uniform sampler2D uAtlas, uRamp;
    uniform vec2 uTile, uAtlasPx, uOrgA, uOrgB, uGutter;
    uniform float uMix, uKind, uS, uK, uLo, uHi, uC0, uC1, uDiv;
    uniform vec3 uBg;
    float q(vec2 org) {
      vec2 px = clamp(uv * uTile, vec2(0.5), uTile - 0.5);
      return texture(uAtlas, (org + px) / uAtlasPx).r * 255.0;
    }
    float dec(float v) {
      if (uKind < 0.5) return uS * sinh((v - 127.5) / 127.5 * uK);
      if (uKind > 1.5) { float u = v - 127.5, a = abs(u); return sign(u) * (a <= uLo ? a / uLo * uS : uS * exp((a - uLo) / uHi * uK)); }
      return uLo + v / 255.0 * (uHi - uLo);
    }
    void main() {
      float y = uv.y * uTile.y;
      if (y > uGutter.x && y < uGutter.y) { o = vec4(uBg, 1.0); return; }
      float v = mix(dec(q(uOrgA)), dec(q(uOrgB)), uMix);
      float t = uDiv > 0.5 ? 0.5 + 0.5 * v / uC1 : (v - uC0) / (uC1 - uC0);
      o = vec4(texture(uRamp, vec2(clamp(t, 0.0, 1.0) * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).rgb, 1.0);
    }`;

  function glField(canvas, img, cfg, stops) {
    const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const tex = (unit, w, h, fmt, ifmt, data) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      if (data instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, gl.UNSIGNED_BYTE, data);
      else gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, fmt, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    tex(0, 0, 0, gl.RED, gl.R8, img);
    tex(1, 256, 1, gl.RGBA, gl.RGBA, rampBytes(stops));
    const U = (n) => gl.getUniformLocation(pr, n);
    const a = cfg.atlas, d = cfg.decode;
    gl.uniform1i(U('uAtlas'), 0); gl.uniform1i(U('uRamp'), 1);
    gl.uniform2f(U('uTile'), a.w, a.h);
    gl.uniform2f(U('uAtlasPx'), a.w * a.cols, a.h * a.rows);
    if (d.kind === 'pw') {
      gl.uniform1f(U('uKind'), 2); gl.uniform1f(U('uS'), d.C); gl.uniform1f(U('uK'), d.L);
      gl.uniform1f(U('uLo'), d.n1); gl.uniform1f(U('uHi'), d.n2);
    } else {
      gl.uniform1f(U('uKind'), d.kind === 'asinh' ? 0 : 1);
      gl.uniform1f(U('uS'), d.s || 0); gl.uniform1f(U('uK'), d.k || 0);
      gl.uniform1f(U('uLo'), d.lo ?? 0); gl.uniform1f(U('uHi'), d.hi ?? 1);
    }
    gl.uniform1f(U('uDiv'), cfg.diverging ? 1 : 0);
    const g = cfg.gutter ? [cfg.side_px[1], cfg.side_px[1] + cfg.gutter] : [-1, -1];
    gl.uniform2f(U('uGutter'), g[0], g[1]);
    gl.uniform3f(U('uBg'), 0.106, 0.106, 0.114);
    const org = (i) => [(i % a.cols) * a.w, Math.floor(i / a.cols) * a.h];
    let clip = cfg.diverging ? [-cfg.clipHi, cfg.clipHi] : cfg.clipRange;
    return {
      setClip(c) { clip = c; },
      draw(fa, fb, m) {
        const w = canvas.width, h = canvas.height;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(U('uOrgA'), ...org(fa)); gl.uniform2f(U('uOrgB'), ...org(fb));
        gl.uniform1f(U('uMix'), m);
        gl.uniform1f(U('uC0'), clip[0]); gl.uniform1f(U('uC1'), clip[1]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
    };
  }

  // ── SVG chart helpers ───────────────────────────────────────────────────────────────────────────────────────────
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };
  const txt = (parent, x, y, s, attrs = {}) => { const t = el('text', { x, y, ...attrs }, parent); t.textContent = s; return t; };
  function chartFrame(host, W, Hh) {
    const svg = el('svg', { viewBox: `0 0 ${W} ${Hh}`, class: 'ch', role: 'img' });
    host.appendChild(svg);
    return svg;
  }

  // ── One player per figure ───────────────────────────────────────────────────────────────────────────────────────
  const SIMS = {
    vortex: {
      fps: 30,              // one shedding period per second, as in the published loop
      length: (c) => c.tracers.frames,
      fieldAt: (c, t) => ((t + c.tracers.lag) % c.frames + c.frames) % c.frames,
      wrap: true,
      time: (c, t) => `phase ${(((t % c.frames) + c.frames) % c.frames / c.frames).toFixed(2)} T`,
      label: (c) => c.label,
      readout(c, v, x, y) {
        const D = c.D_m;
        return `<b>${num(v, 0, true)}</b> per second <span>x ${num(x / D, 1)} D, y ${num(y / D, 1, true)} D</span>`;
      },
      clip: (c) => ({ diverging: true, clipHi: c.clip }),
    },
    kh: {
      fps: 16, hold: 1.2,
      length: (c) => c.frames,
      fieldAt: (c, t) => Math.min(t, c.frames - 1),
      time: (c, t) => `t = ${num(interp(c.times, t), 3)} s`,
      readout: (c, v, x, y) => `<b>${num(v, 0)}</b> per second <span>x ${num(x * 1000, 1)} mm, y ${num(y * 1000, 1, true)} mm</span>`,
      clip: (c) => ({ diverging: false, clipRange: c.clip }),
    },
    rb: {
      fps: 12, hold: 0.6,
      length: (c) => c.frames,
      fieldAt: (c, t) => Math.min(t, c.frames - 1),
      time: (c, t) => `t = ${num(interp(c.times, t), 1)} s`,
      readout: (c, v, x, y, part) => `<b>${num(300 + v, 2)}</b> K <span>${part}</span>`,
      clip: (c) => ({ diverging: true, clipHi: c.clip[1] }),
    },
  };
  const interp = (arr, t) => { const i = Math.floor(t), f = t - i; return i >= arr.length - 1 ? arr[arr.length - 1] : arr[i] + (arr[i + 1] - arr[i]) * f; };

  async function setup(fig) {
    const id = fig.dataset.sim, S = SIMS[id];
    const stage = fig.querySelector('.fp-stage');
    const status = fig.querySelector('.fp-status');
    const [cfg, R] = await Promise.all([fetch(DATA + id + '.json').then((r) => r.json()), ramps()]);
    const img = new Image();
    img.src = DATA + cfg.atlas.src;
    await img.decode();
    let tracers = null;
    if (cfg.tracers) tracers = new Uint8Array(await (await fetch(DATA + cfg.tracers.src)).arrayBuffer());

    const stops = R[cfg.ramp];
    Object.assign(cfg, S.clip(cfg));
    const canvas = stage.querySelector('.fp-gl');
    const ov = stage.querySelector('.fp-ov');
    const ctx = ov.getContext('2d');
    const field = glField(canvas, img, cfg, stops);
    if (!field) { status.textContent = 'This needs WebGL 2, which this browser does not have.'; return; }

    // CPU sampler for the readout: one pixel at a time from the decoded atlas.
    const probe = document.createElement('canvas'); probe.width = probe.height = 1;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    const sample = (frame, px, py) => {
      const a = cfg.atlas;
      const sx = (frame % a.cols) * a.w + Math.min(a.w - 1, Math.max(0, Math.floor(px)));
      const sy = Math.floor(frame / a.cols) * a.h + Math.min(a.h - 1, Math.max(0, Math.floor(py)));
      pctx.clearRect(0, 0, 1, 1); pctx.drawImage(img, sx, sy, 1, 1, 0, 0, 1, 1);
      return pctx.getImageData(0, 0, 1, 1).data[0];
    };

    // Legend
    const lg = fig.querySelector('.fp-legend');
    const drawLegend = () => {
      if (id === 'vortex') legend(lg, { stops, lo: -cfg.clipHi, hi: cfg.clipHi, units: 'per second', label: 'How fast the air spins', ends: ['clockwise', 'anticlockwise'], lowArrow: cfg.clipHi < -cfg.true[0], highArrow: cfg.clipHi < cfg.true[1], signed: true, note: `Field runs ${num(cfg.true[0])} to ${num(cfg.true[1], 0, true)} per second.` });
      if (id === 'kh') legend(lg, { stops, lo: cfg.clip[0], hi: cfg.clip[1], units: 'per second', label: 'How fast the fluid spins, clockwise', ends: ['still', 'spinning fast'], lowArrow: cfg.true[0] < cfg.clip[0], highArrow: false, note: `Field runs ${num(cfg.true[0], 1)} to ${num(cfg.true[1])} per second.` });
      if (id === 'rb') legend(lg, { stops, lo: 295, hi: 305, units: 'K', label: 'Temperature', dp: 1, ends: ['colder', 'warmer'], note: 'Ends of the bar are the wall temperatures. Nothing in the box goes past them.' });
    };
    drawLegend();

    // Guides: what to watch, in words, under the picture; markers and labels drawn on it. A toggle hides the markers.
    let guides = true, steps = null;
    const gd = document.createElement('div'); gd.className = 'fp-guide';
    stage.after(gd);
    const GUIDE = {
      vortex: '<span class="g-k"><i class="ic ic-cw"></i>clockwise swirl</span><span class="g-k"><i class="ic ic-ccw"></i>anticlockwise swirl</span><span class="g-t">Swirls leave the cylinder from the top and bottom in turn, 410 times a second, and drift right with the air. The white streaks are particles carried by the flow.</span>',
      kh: '<ol class="g-steps"><li><button type="button" data-t="0"><b>1</b> Ripples on the boundary grow</button></li><li><button type="button" data-t="0.045"><b>2</b> They curl over into spirals</button></li><li><button type="button" data-t="0.095"><b>3</b> Spirals circle each other and merge: four become two</button></li></ol>',
      rb: '<span class="g-k"><i class="ic ic-up"></i>warm fluid rising</span><span class="g-k"><i class="ic ic-down"></i>cool fluid sinking</span><span class="g-t">Top: the box cut down the middle, seen from the side. Bottom: the same moment cut halfway up, seen from above.</span>',
    };
    gd.innerHTML = `<div class="g-body">${GUIDE[id]}</div><button class="g-tog" type="button" aria-pressed="true">Markers on</button>`;
    const tog = gd.querySelector('.g-tog');
    tog.addEventListener('click', () => { guides = !guides; tog.setAttribute('aria-pressed', String(guides)); tog.textContent = guides ? 'Markers on' : 'Markers off'; fig.classList.toggle('bare', !guides); dirty = true; kick(); });
    if (id === 'kh') {
      const bs = [...gd.querySelectorAll('.g-steps button')];
      const starts = bs.map((b) => { const tt = +b.dataset.t; return cfg.times.reduce((bi, v, i) => (Math.abs(v - tt) < Math.abs(cfg.times[bi] - tt) ? i : bi), 0); });
      bs.forEach((b, i) => b.addEventListener('click', () => seek(starts[i])));
      steps = (tt) => { let cur = 0; starts.forEach((st, i) => { if (tt >= st - 0.01) cur = i; }); bs.forEach((b, i) => b.classList.toggle('on', i === cur)); };
    }

    // Layout: canvas backing size follows the stage.
    let W = 1, Hh = 1, dpr = 1;
    const size = () => {
      const r = stage.getBoundingClientRect();
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = r.width; Hh = r.height;
      for (const c of [canvas, ov]) { c.width = Math.round(W * dpr); c.height = Math.round(Hh * dpr); }
      dirty = true; kick();
    };

    // Clock
    const N = S.length(cfg);
    let t = 0, playing = !reduce, last = 0, raf = 0, dirty = true, visible = false, holdLeft = 0;
    const play = fig.querySelector('.fp-play');
    const scrub = fig.querySelector('.fp-scrub');
    const time = fig.querySelector('.fp-time');
    scrub.max = S.wrap ? N : N - 1; scrub.step = 0.01;
    const setPlaying = (p) => { playing = p; fig.classList.toggle('on', p); play.setAttribute('aria-label', p ? 'Pause' : 'Play'); last = 0; kick(); };
    play.addEventListener('click', () => {
      if (!playing && !S.wrap && t >= N - 1) t = 0;
      setPlaying(!playing);
    });
    scrub.addEventListener('input', () => { t = +scrub.value; setPlaying(false); dirty = true; kick(); });

    // Charts tied to the clock
    const chart = fig.parentElement.querySelector('.fp-chart');
    const seek = (to) => { t = to; setPlaying(false); dirty = true; kick(); };
    const chartUpdate = chart ? buildChart(id, chart, cfg, { img, stops, seek }) : () => {};
    chartUpdate(0, S.fieldAt(cfg, 0));

    function frame(now) {
      raf = 0;
      if (!visible) return;
      if (playing) {
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        last = now;
        if (holdLeft > 0) { holdLeft -= dt; if (holdLeft <= 0) t = 0; }
        else {
          t += dt * S.fps;
          if (S.wrap) t %= N;
          else if (t >= N - 1) { t = N - 1; holdLeft = S.hold; }
        }
        dirty = true;
      }
      if (dirty) { render(); dirty = false; }
      if (playing) raf = requestAnimationFrame(frame);
    }
    const kick = () => { if (!raf && visible) raf = requestAnimationFrame(frame); };

    function render() {
      const ft = S.fieldAt(cfg, t);
      const fa = Math.floor(ft), m = ft - fa;
      const fb = S.wrap ? (fa + 1) % cfg.frames : Math.min(fa + 1, cfg.frames - 1);
      field.draw(fa, fb, m);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, Hh);
      if (id === 'vortex') drawVortex(ctx, cfg, tracers, t, W, Hh);
      cfg.dimTracers = guides;
      if (guides) drawGuides(ctx, id, cfg, fa, fb, m, t / S.fps, W, Hh);
      if (steps) steps(t);
      scrub.value = t;
      time.textContent = S.time(cfg, t);
      chartUpdate(t, ft);
      if (hover) showReadout();
    }

    // Hover readout
    const read = stage.querySelector('.fp-read');
    let hover = null;
    const showReadout = () => {
      const fx = hover.x / W, fy = hover.y / Hh;
      const a = cfg.atlas, ft = Math.round(S.fieldAt(cfg, t)) % cfg.frames;
      const px = fx * a.w, py = fy * a.h;
      let html;
      if (id === 'vortex') {
        const [x0, x1, y0, y1] = cfg.view_m;
        const x = x0 + fx * (x1 - x0), y = y1 - fy * (y1 - y0);
        html = Math.hypot(x, y) < cfg.D_m / 2 ? 'Cylinder, 1 mm across' : S.readout(cfg, decode(cfg.decode, sample(ft, px, py)), x, y);
      } else if (id === 'kh') {
        const [x0, x1, y0, y1] = cfg.view_m;
        html = S.readout(cfg, decode(cfg.decode, sample(ft, px, py)), x0 + fx * (x1 - x0), y1 - fy * (y1 - y0));
      } else {
        const sh = cfg.side_px[1], gt = cfg.gutter;
        if (py > sh && py < sh + gt) { read.hidden = true; return; }
        const v = decode(cfg.decode, sample(ft, px, py));
        const xmm = fx * cfg.L_m * 1000;
        const part = py <= sh ? `side section · x ${num(xmm)} mm, height ${num((1 - py / sh) * cfg.H_m * 1000)} mm`
          : `plan at mid-height · x ${num(xmm)} mm, y ${num((1 - (py - sh - gt) / cfg.plan_px[1]) * cfg.Wd_m * 1000)} mm`;
        html = S.readout(cfg, v, 0, 0, part);
      }
      read.innerHTML = html;
      read.hidden = false;
      const rw = read.offsetWidth, rh = read.offsetHeight;
      let lx = hover.x + 14, ly = hover.y + 14;
      if (lx + rw > W - 8) lx = hover.x - rw - 14;
      if (ly + rh > Hh - 8) ly = hover.y - rh - 14;
      read.style.transform = `translate(${Math.max(8, lx)}px, ${Math.max(8, ly)}px)`;
    };
    stage.addEventListener('pointermove', (e) => {
      const r = stage.getBoundingClientRect();
      hover = { x: e.clientX - r.left, y: e.clientY - r.top };
      showReadout();
    });
    stage.addEventListener('pointerleave', () => { hover = null; read.hidden = true; });
    stage.addEventListener('click', (e) => { if (e.pointerType !== 'touch') setPlaying(!playing); });

    // Vortex: the colour scale slider (log), to show what the clip does.
    const scale = fig.querySelector('.fp-scale input');
    if (scale) {
      const out = fig.querySelector('.fp-scale output');
      const lo = Math.log(500), hi = Math.log(Math.abs(cfg.true[0]));
      const def = cfg.clip;
      const defIdx = Math.round((Math.log(def) - lo) / (hi - lo) * 1000);
      scale.min = 0; scale.max = 1000; scale.value = defIdx;
      const apply = () => {
        cfg.clipHi = +scale.value === defIdx ? def : Math.exp(lo + (hi - lo) * scale.value / 1000);
        out.textContent = `±${num(cfg.clipHi)}`;
        field.setClip([-cfg.clipHi, cfg.clipHi]); drawLegend(); dirty = true; kick();
      };
      scale.addEventListener('input', apply);
      fig.querySelector('.fp-scale button').addEventListener('click', () => { scale.value = defIdx; apply(); });
      apply();
    }

    new ResizeObserver(size).observe(stage);
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = 0; if (visible) kick(); }, { threshold: 0.05 }).observe(stage);
    fig.classList.add('ready');
    status.textContent = '';
    setPlaying(playing);
  }

  // ── Guides drawn on the field ──────────────────────────────────────────────────────────────────────────────────
  // Spin markers sit on the swirl cores found in the data (build_web.py) and turn the way the fluid turns. Between two
  // frames each core is matched to its nearest same-sign core in the next frame and slid across; unmatched ones fade.
  function halo(ctx, draw, w = 1.6, a = 0.9) {
    ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = w + 2.4; draw(); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = w; draw(); ctx.stroke();
  }
  function label(ctx, s, x, y, align = 'left', icon) {
    ctx.font = '500 12px InterVariable, Inter, Arial, sans-serif';
    if (icon && window.FS_ICONS) {
      // A small dark badge with the icon, placed before the text; the text shifts to make room.
      const w = ctx.measureText(s).width, bx = align === 'right' ? x - w - 13 : x + 9;
      ctx.fillStyle = 'rgba(15,15,17,.72)'; ctx.beginPath(); ctx.arc(bx, y, 10, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.translate(bx - 6.6, y - 6.6); ctx.scale(0.55, 0.55);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke(new Path2D(window.FS_ICONS[icon])); ctx.restore();
      if (align !== 'right') x += 24;
    }
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(15,15,17,.75)'; ctx.strokeText(s, x, y);
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillText(s, x, y);
  }
  function arrow(ctx, x0, y0, x1, y1, w = 1.6) {
    const a = Math.atan2(y1 - y0, x1 - x0), h = 7;
    halo(ctx, () => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.moveTo(x1 - h * Math.cos(a - 0.45), y1 - h * Math.sin(a - 0.45)); ctx.lineTo(x1, y1); ctx.lineTo(x1 - h * Math.cos(a + 0.45), y1 - h * Math.sin(a + 0.45)); }, w);
  }
  function spin(ctx, x, y, r, sign, ang, alpha) {
    // sign +1 = anticlockwise on screen. Canvas y points down, so anticlockwise means decreasing angle.
    const a0 = -sign * ang, a1 = a0 - sign * 1.45 * Math.PI;
    const tx = sign > 0 ? Math.sin(a1) : -Math.sin(a1), ty = sign > 0 ? -Math.cos(a1) : Math.cos(a1);
    const ex = x + r * Math.cos(a1), ey = y + r * Math.sin(a1), h = Math.max(5, r * 0.45);
    ctx.globalAlpha = alpha;
    halo(ctx, () => {
      ctx.beginPath(); ctx.arc(x, y, r, a0, a1, sign > 0);
      ctx.moveTo(ex - h * (tx + ty * 0.6), ey - h * (ty - tx * 0.6)); ctx.lineTo(ex, ey); ctx.lineTo(ex - h * (tx - ty * 0.6), ey - h * (ty + tx * 0.6));
    }, 1.7);
    ctx.globalAlpha = 1;
  }
  function track(A, B, m, sx, d) {
    // A, B: core lists of two frames; returns [x, y, sign, strength, alpha] in 0..1 units, slid from A toward B.
    const out = [], used = new Set();
    for (const p of A) {
      let best = -1, bd = d * d;
      B.forEach((q, j) => { if (q[sx] !== p[sx] || used.has(j)) return; const dd = (q[0] - p[0]) ** 2 + (sx === 2 ? (q[1] - p[1]) ** 2 : 0); if (dd < bd) { bd = dd; best = j; } });
      if (best >= 0) { used.add(best); const q = B[best]; out.push(p.map((v, k) => (k === sx ? v : v + (q[k] - v) * m)).concat(1)); }
      else out.push(p.concat(1 - m));
    }
    B.forEach((q, j) => { if (!used.has(j)) out.push(q.concat(m)); });
    return out;
  }
  function drawGuides(ctx, id, cfg, fa, fb, m, secs, W, Hh) {
    if (id === 'vortex') {
      const [x0, x1, y0, y1] = cfg.view_m, pxD = cfg.D_m / (x1 - x0) * W;
      for (const [x, y, sg, st, al] of track(cfg.cores[fa], cfg.cores[fb], m, 2, 0.09)) {
        if (al < 0.05 || (x * W - (-x0) / (x1 - x0) * W) < 1.9 * pxD) continue;
        spin(ctx, x * W, y * Hh, Math.max(9, pxD * 0.34), sg, secs * 2.4, al * (0.45 + 0.55 * st));
      }
      arrow(ctx, W * 0.025, Hh * 0.1, W * 0.085, Hh * 0.1);
      label(ctx, 'air flows in', W * 0.095, Hh * 0.1, 'left', 'wind');
      const bx = W * 0.025, by = Hh * 0.9;
      halo(ctx, () => { ctx.beginPath(); ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by); ctx.lineTo(bx + pxD, by); ctx.lineTo(bx + pxD, by - 4); });
      label(ctx, '1 mm', bx + pxD + 8, by - 1);
    } else if (id === 'kh') {
      for (const [x, y, sg, st, al] of track(cfg.cores[fa] || [], cfg.cores[fb] || [], m, 2, 0.12)) {
        if (al < 0.05) continue;
        spin(ctx, x * W, y * Hh, Math.max(10, W * 0.028), sg, secs * 2.4, al * 0.95);
      }
      arrow(ctx, W * 0.03, Hh * 0.08, W * 0.1, Hh * 0.08); label(ctx, 'upper layer moves right', W * 0.11, Hh * 0.08);
      arrow(ctx, W * 0.97, Hh * 0.92, W * 0.9, Hh * 0.92); label(ctx, 'lower layer moves left', W * 0.89, Hh * 0.92, 'right');
    } else if (id === 'rb') {
      const side = cfg.side_px[1] / cfg.atlas.h * Hh;
      label(ctx, 'cold lid, 295 K', W - 10, 13, 'right', 'snow');
      label(ctx, 'hot floor, 305 K', W - 10, side - 13, 'right', 'flame');
      for (const [x, sg, st, al] of track(cfg.plumes[fa], cfg.plumes[fb], m, 1, 0.06)) {
        if (al < 0.05) continue;
        const cx = x * W, len = side * 0.28;
        ctx.globalAlpha = al;
        if (sg > 0) arrow(ctx, cx, side * 0.66, cx, side * 0.66 - len, 2); else arrow(ctx, cx, side * 0.34, cx, side * 0.34 + len, 2);
        ctx.globalAlpha = 1;
      }
    }
  }

  // Vortex street overlay: the cylinder and tracers that ride the flow. A trail is the tracer's last six positions.
  function drawVortex(ctx, cfg, B, t, W, Hh) {
    const [x0, x1, y0, y1] = cfg.view_m;
    const X = (x) => (x - x0) / (x1 - x0) * W, Y = (y) => (y1 - y) / (y1 - y0) * Hh;
    const n = cfg.tracers.n, F = cfg.tracers.frames;
    if (B) {
      const u16 = new Uint16Array(B.buffer, 0, F * n * 2);
      const br = new Uint8Array(B.buffer, F * n * 4, F * n);
      const fx = (q) => (q / 65535 * 1.4 - 0.2) * W, fy = (q) => (q / 65535 * 1.4 - 0.2) * Hh;
      const f0 = Math.floor(t) % F, m = t - Math.floor(t), f1 = (f0 + 1) % F;
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      const lw = Math.max(1, W / 900);
      const every = W < 560 ? 3 : W < 800 ? 2 : 1;
      for (let i = 0; i < n; i += every) {
        const head = (f) => [fx(u16[(f * n + i) * 2]), fy(u16[(f * n + i) * 2 + 1])];
        const a = head(f0), b = head(f1);
        let p = Math.hypot(b[0] - a[0], b[1] - a[1]) < W * 0.05 ? [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m] : a;
        const bright = br[f0 * n + i] / 255;
        if (bright < 0.18) continue;
        const al = (cfg.dimTracers ? 0.55 : 0.9) * Math.pow(bright, 2);
        for (let k = 0; k < 6; k++) {
          const q = head((f0 - k + F) % F);
          if (Math.hypot(q[0] - p[0], q[1] - p[1]) > W * 0.05) break;
          ctx.strokeStyle = `rgba(255,237,209,${(al * (1 - k / 6)).toFixed(3)})`;
          ctx.lineWidth = lw * (1.4 - k * 0.15);
          ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
          p = q;
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    const cx = X(0), cy = Y(0), r = cfg.D_m / 2 / (x1 - x0) * W;
    const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, '#6d6e74'); g.addColorStop(1, '#2c2d31');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }

  // ── Charts ──────────────────────────────────────────────────────────────────────────────────────────────────────
  // Marks are SVG; every sentence is HTML, so words wrap at any width instead of running off an edge.
  function buildChart(id, host, cfg, ctx) {
    host.innerHTML = '';
    if (id === 'vortex') return vortexCharts(host, cfg, ctx);
    if (id === 'kh') return khChart(host, cfg, ctx);
    return rbChart(host, cfg, ctx);
  }
  const div = (host, cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; host.appendChild(d); return d; };
  const head = (host, title, sub) => div(host, 'ch-head', `<p class="ch-title">${title}</p>${sub ? `<p class="ch-sub">${sub}</p>` : ''}`);
  const keyList = (host, items) => div(host, 'ch-key', items.map(([cls, label]) => `<span><i class="${cls}"></i>${label}</span>`).join(''));
  const pathOf = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  // Colour a grey 8-bit field image through a ramp: q -> physical value -> ramp position.
  function paint(canvas, gray, toT, stops) {
    const lut = rampBytes(stops), c = canvas.getContext('2d');
    const im = c.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < gray.length; i++) {
      const k = Math.round(Math.min(1, Math.max(0, toT(gray[i]))) * 255) * 4;
      im.data[i * 4] = lut[k]; im.data[i * 4 + 1] = lut[k + 1]; im.data[i * 4 + 2] = lut[k + 2]; im.data[i * 4 + 3] = 255;
    }
    c.putImageData(im, 0, 0);
  }
  function grayFrom(img, sx, sy, sw, sh, w, h) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    const d = c.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = d[i * 4];
    return g;
  }

  // Vortex street: the lift trace, then lift against drag.
  function vortexCharts(host, cfg, { stops }) {
    const warm = css(rampAt(stops, 0.86)), cool = css(rampAt(stops, 0.14));
    head(host, 'Force on the cylinder', 'Each swirl that lets go pushes the cylinder sideways. The shaded period is the one playing.');
    const W = 440, H = 150, L = 34, R = 8, T = 8, B = 22;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ch', role: 'img', 'aria-label': 'Lift coefficient over four shedding periods, swinging between −0.44 and +0.44.' }, host);
    const x = (v) => L + (v + 3) / 4 * (W - L - R), y = (v) => T + (0.5 - v) / 1.0 * (H - T - B);
    const id = 'c' + Math.random().toString(36).slice(2, 7);
    const defs = el('defs', {}, svg);
    const cu = el('clipPath', { id: id + 'u' }, defs); el('rect', { x: 0, y: 0, width: W, height: y(0) }, cu);
    const cd = el('clipPath', { id: id + 'd' }, defs); el('rect', { x: 0, y: y(0), width: W, height: H }, cd);
    el('rect', { x: x(0), y: T, width: x(1) - x(0), height: H - T - B, class: 'ch-band' }, svg);
    for (const v of [-0.4, 0.4]) el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'ch-grid' }, svg);
    for (const v of [-0.4, 0, 0.4]) txt(svg, L - 7, y(v) + 4, num(v, 1, true), { class: 'ch-tick', 'text-anchor': 'end' });
    for (const v of [-3, -2, -1, 0, 1]) txt(svg, x(v), H - 6, v === 0 ? '0' : `${v < 0 ? '−' : ''}${Math.abs(v)}T`, { class: 'ch-tick', 'text-anchor': 'middle' });
    const pts = cfg.cl.map(([t, c]) => [x(t), y(c)]);
    const area = pathOf(pts) + `L${x(cfg.cl.at(-1)[0])},${y(0)}L${x(cfg.cl[0][0])},${y(0)}Z`;
    el('path', { d: area, fill: warm, 'fill-opacity': 0.32, 'clip-path': `url(#${id}u)` }, svg);
    el('path', { d: area, fill: cool, 'fill-opacity': 0.32, 'clip-path': `url(#${id}d)` }, svg);
    el('line', { x1: L, x2: W - R, y1: y(0), y2: y(0), class: 'ch-axis' }, svg);
    el('path', { d: pathOf(pts), class: 'ch-line' }, svg);
    const cur = el('line', { y1: T, y2: H - B, class: 'ch-cur' }, svg);
    const dot = el('circle', { r: 4, class: 'ch-dot' }, svg);

    // Lift against drag over the period on screen: drag peaks twice per lift cycle, so it draws a figure eight.
    const row = div(host, 'ch-row');
    const S = 170, P = 26;
    const per = cfg.cl.filter(([t]) => t >= 0 && t <= 1);
    const cls = per.map((r) => r[1]), cds = per.map((r) => r[2]);
    const c0 = Math.min(...cds), c1 = Math.max(...cds), pad = (c1 - c0) * 0.12;
    const lx = (v) => P + (v + 0.5) / 1.0 * (S - P - 6), ly = (v) => 8 + (c1 + pad - v) / (c1 - c0 + 2 * pad) * (S - 8 - P);
    const sv2 = el('svg', { viewBox: `0 0 ${S} ${S}`, class: 'ch ch-sq', role: 'img', 'aria-label': 'Lift against drag for one period: a loop with two lobes.' }, row);
    el('line', { x1: lx(0), x2: lx(0), y1: 8, y2: S - P, class: 'ch-grid' }, sv2);
    el('path', { d: pathOf(per.map((r) => [lx(r[1]), ly(r[2])])) + 'Z', class: 'ch-line thin' }, sv2);
    txt(sv2, lx(0), S - 8, 'lift', { class: 'ch-tick', 'text-anchor': 'middle' });
    txt(sv2, 10, (S - P) / 2 + 4, 'drag', { class: 'ch-tick', 'text-anchor': 'middle', transform: `rotate(-90 10 ${(S - P) / 2 + 4})` });
    const trail = el('path', { class: 'ch-trail' }, sv2);
    const dot2 = el('circle', { r: 4.5, class: 'ch-dot' }, sv2);
    const note = div(row, 'ch-note-html', `<p>Drag peaks each time a swirl lets go, twice for every swing of lift, so lift against drag closes into a loop with two lobes.</p><p class="ch-live"></p>`);
    const live = note.querySelector('.ch-live');
    const at = (ph) => {
      ph = ((ph % 1) + 1) % 1;
      let j = cfg.cl.findIndex(([tt]) => tt >= ph); if (j < 0) j = cfg.cl.length - 1; if (j < 1) j = 1;
      const a = cfg.cl[j - 1], b = cfg.cl[j], f = (ph - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    };
    return (t, ft) => {
      const ph = ft / cfg.frames;
      const [l, d] = at(ph);
      cur.setAttribute('x1', x(ph)); cur.setAttribute('x2', x(ph));
      dot.setAttribute('cx', x(ph)); dot.setAttribute('cy', y(l));
      dot2.setAttribute('cx', lx(l)); dot2.setAttribute('cy', ly(d));
      const tr = []; for (let k = 12; k >= 0; k--) { const [a, b] = at(ph - k * 0.012); tr.push([lx(a), ly(b)]); }
      trail.setAttribute('d', pathOf(tr));
      live.innerHTML = `Lift <b>${num(l, 2, true)}</b> &nbsp; Drag <b>${num(d, 3)}</b>`;
    };
  }

  // Kelvin–Helmholtz: growth on a log scale, its three phases, and the field itself at four moments.
  function khChart(host, cfg, { img, stops, seek }) {
    head(host, 'How the wave grows', 'Largest up-and-down speed in the layer, on a log scale. Click a frame to jump to it.');
    const picks = [0.03, 0.07, 0.12, 0.25].map((tt) => cfg.times.reduce((bi, v, i) => (Math.abs(v - tt) < Math.abs(cfg.times[bi] - tt) ? i : bi), 0));
    const strip = div(host, 'kh-thumbs');
    const a = cfg.atlas, tw = 136, th = Math.round(136 * a.h / a.w);
    const thumbs = picks.map((f) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'kh-thumb';
      const cv = document.createElement('canvas'); cv.width = tw; cv.height = th;
      paint(cv, grayFrom(img, (f % a.cols) * a.w, Math.floor(f / a.cols) * a.h, a.w, a.h, tw, th), (q) => (q / 255 * cfg.decode.hi) / cfg.clip[1], stops);
      b.append(cv); b.insertAdjacentHTML('beforeend', `<span>${num(cfg.times[f], 2)} s</span>`);
      b.setAttribute('aria-label', `Jump to t = ${num(cfg.times[f], 2)} s`);
      b.addEventListener('click', () => seek(f));
      strip.append(b);
      return [f, b];
    });
    const W = 440, H = 190, L = 40, R = 8, T = 22, B = 22;
    const L0 = Math.log10(0.004), L1 = Math.log10(1.2), T1 = 0.32;
    const x = (t) => L + t / T1 * (W - L - R), y = (v) => T + (L1 - Math.log10(Math.max(v, 0.004))) / (L1 - L0) * (H - T - B);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ch', role: 'img', 'aria-label': 'Growth of the wave on a log scale: a straight rise until 0.045 s, a plateau while it rolls up, a second step as the spirals pair.' }, host);
    const gid = 'g' + Math.random().toString(36).slice(2, 7);
    const lg = el('linearGradient', { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 }, el('defs', {}, svg));
    el('stop', { offset: 0, 'stop-color': css(rampAt(stops, 0.78)), 'stop-opacity': 0.55 }, lg);
    el('stop', { offset: 1, 'stop-color': css(rampAt(stops, 0.3)), 'stop-opacity': 0.06 }, lg);
    const phases = [[0.004, 0.045, 'grows'], [0.045, 0.095, 'rolls up'], [0.095, 0.32, 'spirals pair']];
    phases.forEach(([t0, t1, label], i) => {
      el('rect', { x: x(t0), y: T, width: x(t1) - x(t0), height: H - T - B, class: i % 2 ? 'ch-band alt' : 'ch-band' }, svg);
      txt(svg, x(t0) + 4, T - 7, label, { class: 'ch-phase' });
    });
    for (const v of [0.01, 0.1, 1]) { el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'ch-grid' }, svg); txt(svg, L - 7, y(v) + 4, `${v}`, { class: 'ch-tick', 'text-anchor': 'end' }); }
    for (const t of [0, 0.1, 0.2, 0.3]) txt(svg, x(t), H - 6, t ? `${t} s` : '0', { class: 'ch-tick', 'text-anchor': 'middle' });
    const g = cfg.growth, pts = g.map(([t, v]) => [x(t), y(v)]);
    el('path', { d: pathOf(pts) + `L${x(g.at(-1)[0])},${H - B}L${x(g[0][0])},${H - B}Z`, fill: `url(#${gid})` }, svg);
    const f = cfg.fit, at = (s, tt) => Math.exp(f.c + f.sigma * 0.014 + s * (tt - 0.014));
    el('path', { d: `M${x(0.006)},${y(at(cfg.sigma_theory, 0.006))}L${x(0.05)},${y(at(cfg.sigma_theory, 0.05))}`, class: 'ch-ref ch-muted' }, svg);
    el('path', { d: `M${x(0.006)},${y(at(f.sigma, 0.006))}L${x(0.056)},${y(at(f.sigma, 0.056))}`, class: 'ch-ref' }, svg);
    el('path', { d: pathOf(pts), class: 'ch-line' }, svg);
    const cur = el('line', { y1: T, y2: H - B, class: 'ch-cur' }, svg);
    const dot = el('circle', { r: 4, class: 'ch-dot' }, svg);
    keyList(host, [['k-ref', `Straight-line fit: <b>${Math.round(f.sigma)}</b> per second`], ['k-ref muted', `Theory without friction: ${Math.round(cfg.sigma_theory)}`]]);
    return (t) => {
      const tt = interp(cfg.times, t);
      let j = g.findIndex(([q]) => q >= tt); if (j < 1) j = 1;
      const v = g[j - 1][1] + (g[j][1] - g[j - 1][1]) * (tt - g[j - 1][0]) / Math.max(1e-9, g[j][0] - g[j - 1][0]);
      cur.setAttribute('x1', x(tt)); cur.setAttribute('x2', x(tt));
      dot.setAttribute('cx', x(tt)); dot.setAttribute('cy', y(v));
      let best = 0; thumbs.forEach(([fr], i) => { if (Math.abs(fr - t) < Math.abs(thumbs[best][0] - t)) best = i; });
      thumbs.forEach(([, b], i) => b.classList.toggle('on', i === best && Math.abs(thumbs[i][0] - t) < 6));
    };
  }

  // Rayleigh–Bénard: a space-time map (temperature along one line, every frame) and this frame's pattern sizes.
  function rbChart(host, cfg, { img, stops, seek }) {
    head(host, 'Plumes over six seconds', 'Temperature along a line at mid-height in the side cut. Each row is one frame; time runs down. Click to jump.');
    const a = cfg.atlas, w = a.w, n = cfg.frames, row = Math.round(cfg.side_px[1] / 2);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = n;
    const c = cv.getContext('2d', { willReadFrequently: true });
    for (let f = 0; f < n; f++) c.drawImage(img, (f % a.cols) * a.w, Math.floor(f / a.cols) * a.h + row, w, 1, 0, f, w, 1);
    const d = c.getImageData(0, 0, w, n).data, gray = new Uint8Array(w * n);
    for (let i = 0; i < gray.length; i++) gray[i] = d[i * 4];
    paint(cv, gray, (q) => 0.5 + 0.5 * (cfg.decode.lo + q / 255 * (cfg.decode.hi - cfg.decode.lo)) / cfg.clip[1], stops);
    const box = div(host, 'hov');
    const plot = div(box, 'hov-plot');
    plot.append(cv);
    const line = div(plot, 'hov-cur');
    div(box, 'hov-y', `<span>${num(cfg.times[0], 0)} s</span><span>${num(cfg.times.at(-1), 0)} s</span>`);
    div(box, 'hov-x', '<span>0</span><span>15 cm</span><span>30 cm</span>');
    plot.addEventListener('click', (e) => { const r = plot.getBoundingClientRect(); seek(Math.max(0, Math.min(n - 1, (e.clientY - r.top) / r.height * (n - 1)))); });

    head(host, 'Pattern sizes in this frame', 'Strength of each wavelength across the 30 cm box.').classList.add('second');
    const K = cfg.spectrum[0].length, W = 440, H = 120, L = 8, R = 8, T = 8, B = 24;
    const max = Math.max(...cfg.spectrum.flat()) * 1.05, bw = (W - L - R) / K;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ch', role: 'img', 'aria-label': 'Bar chart: the 15 cm pattern is the tallest bar in every frame.' }, host);
    const y = (v) => H - B - v / max * (H - T - B);
    el('line', { x1: L, x2: W - R, y1: H - B, y2: H - B, class: 'ch-axis' }, svg);
    const bars = [];
    for (let k = 0; k < K; k++) {
      bars.push(el('rect', { x: L + k * bw + bw * 0.16, width: bw * 0.68, rx: 2, class: k === 1 ? 'ch-bar on' : 'ch-bar' }, svg));
      const cm = 30 / (k + 1);
      txt(svg, L + (k + 0.5) * bw, H - 7, `${cm % 1 ? cm.toFixed(1) : cm} cm`, { class: k === 1 ? 'ch-tick strong' : 'ch-tick', 'text-anchor': 'middle' });
    }
    return (t) => {
      const i = Math.min(n - 1, Math.round(t));
      cfg.spectrum[i].forEach((v, k) => { bars[k].setAttribute('y', y(v)); bars[k].setAttribute('height', Math.max(0, H - B - y(v))); });
      line.style.top = `${(t / (n - 1)) * 100}%`;
    };
  }

  // Load each player a little before it scrolls into view.
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) {
      io.unobserve(e.target);
      setup(e.target).catch((err) => { e.target.querySelector('.fp-status').textContent = 'Could not load this simulation.'; console.error(err); });
    }
  }, { rootMargin: '600px 0px' });
  figs.forEach((f) => io.observe(f));
})();
