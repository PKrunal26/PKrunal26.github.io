// Fluid simulations, the 3D cases. One scene per case, not one viewer per render:
//   city  – the windAroundBuildings run: wind pressure on the walls and streamlines through the blocks, as layers of
//           the same scene, from the case's own geometry (.glb) and sidecars (.json).
//   room  – the hotRoom run: the temperature field as a real volume, ray-marched from the solver's grid.
// Loaded only when a scene comes near the viewport.
import * as THREE from '../vendor/three.module.min.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const minus = (s) => s.replace('-', '−');
const num = (v, dp = 0, signed = false) => minus((signed && v > 0 ? '+' : '') + v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }));

// Ramps arrive two ways: the .glb sidecars carry {t, rgb_linear}; ramps.json carries [t, [r,g,b]]. Normalise.
const norm = (stops) => stops.map((s) => (Array.isArray(s) ? { t: s[0], c: s[1] } : { t: s.t, c: s.rgb_linear }));
function rampAt(stops, t) {
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < stops.length; i++) if (t <= stops[i].t) {
    const a = stops[i - 1], b = stops[i], f = (t - a.t) / Math.max(b.t - a.t, 1e-6);
    return a.c.map((v, k) => v + (b.c[k] - v) * f);
  }
  return stops[stops.length - 1].c;
}
const css = (lin) => `rgb(${lin.map((c) => Math.round(enc(c) * 255)).join(' ')})`;
function rampTexture(stops) {
  const d = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) { const c = rampAt(stops, i / 255); for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.round(enc(Math.min(1, Math.max(0, c[k]))) * 255); d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, 256, 1, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
// The ramp texture holds sRGB bytes (8-bit linear would band in the darks); ramp() hands back linear light.
const GLSL = `
  uniform sampler2D uRamp;
  vec3 ramp(float t) { vec3 s = texture2D(uRamp, vec2(clamp(t, 0.0, 1.0) * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).rgb; return mix(s / 12.92, pow((s + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), s)); }
  vec3 encode(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }`;

export function legend(el, { stops, lo, hi, label, units, lowArrow, highArrow, dp = 0, signed = false, note, ends }) {
  const s = norm(stops), g = [];
  for (let i = 0; i <= 24; i++) g.push(`${css(rampAt(s, i / 24))} ${(i / 24 * 100).toFixed(1)}%`);
  el.innerHTML = `
    <p class="lg-h">${label} <span>${units}</span></p>
    <div class="lg-bar">
      <i class="lg-a lo"${lowArrow ? ` style="--c:${css(rampAt(s, 0))}"` : ' data-off'}></i>
      <span class="lg-g" style="background:linear-gradient(90deg,${g.join(',')})"></span>
      <i class="lg-a hi"${highArrow ? ` style="--c:${css(rampAt(s, 1))}"` : ' data-off'}></i>
    </div>
    <div class="lg-t">${[0, 0.25, 0.5, 0.75, 1].map((f) => `<span>${num(lo + f * (hi - lo), dp, signed)}</span>`).join('')}</div>
    ${ends ? `<div class="lg-e"><span>← ${ends[0]}</span><span>${ends[1]} →</span></div>` : ''}
    ${note ? `<p class="lg-n">${note}</p>` : ''}`;
}

// ── .glb reader (one buffer, no strides: checked against both files) ─────────────────────────────────────────────
async function readGLB(url) {
  const buf = await (await fetch(url)).arrayBuffer();
  const dv = new DataView(buf);
  const jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
  const bin = 20 + jl + 8;
  const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }, W = { SCALAR: 1, VEC2: 2, VEC3: 3 };
  const acc = (i) => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], C = T[a.componentType]; const s = bin + (v.byteOffset || 0) + (a.byteOffset || 0); return new C(buf.slice(s, s + a.count * W[a.type] * C.BYTES_PER_ELEMENT)); };
  return (name) => { const p = json.meshes.find((m) => m.name === name).primitives[0]; const at = {}; for (const [k, i] of Object.entries(p.attributes)) at[k] = acc(i); return { at, index: acc(p.indices) }; };
}

// ── Shared: renderer, orbit, render-on-demand ────────────────────────────────────────────────────────────────────
function stage(host, { target, home, rMin, rMax, fov = 30, spin = 0, fit = null }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  host.prepend(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, rMin * 0.02, rMax * 20);
  const cam = { ...home };
  const clampPh = (p) => Math.min(1.5, Math.max(0.1, p));
  const clampR = (r) => Math.min(rMax, Math.max(rMin, r));
  let raf = 0, dirty = true, live = false, touched = false, lastT = 0, W = 1, H = 1, dpr = 1;
  const hooks = { frame: null, size: null };
  const animating = () => (!reduce && !touched && spin) || (hooks.animating && hooks.animating());
  const kick = () => { dirty = true; if (!raf && live) raf = requestAnimationFrame(loop); };
  function loop(now) {
    raf = 0;
    if (!live) return;
    const dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0; lastT = now;
    if (!reduce && !touched && spin) cam.th += spin * dt;
    if (hooks.frame) hooks.frame(now / 1000, dt);
    if (dirty || animating()) {
      const sp = Math.sin(cam.ph);
      camera.position.set(target.x + cam.r * sp * Math.sin(cam.th), target.y + cam.r * Math.cos(cam.ph), target.z + cam.r * sp * Math.cos(cam.th));
      camera.lookAt(target);
      renderer.render(scene, camera);
      if (hooks.after) hooks.after();
      dirty = false;
    }
    if (animating()) { if (!raf) raf = requestAnimationFrame(loop); } else lastT = 0;
  }
  function size() {
    W = Math.max(1, host.clientWidth); H = Math.max(1, host.clientHeight);
    dpr = Math.min(devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    if (fit) {
      // Re-fit the framing to this screen's shape; a turned or zoomed view keeps its own distance.
      const r = fit(W / H); home.r = r; rMin = r * 0.4; rMax = r * 1.8;
      if (!touched) cam.r = r;
    }
    if (hooks.size) hooks.size(W * dpr, H * dpr, dpr, W);
    kick();
  }
  // Input: drag to turn; on touch screens only sideways drags turn (touch-action: pan-y keeps page scroll), two
  // fingers pinch. Zoom on desktop is ⌘/Ctrl + scroll so a plain scroll wheel still scrolls the page.
  canvas.tabIndex = 0;
  const used = () => { touched = true; host.classList.add('used'); };
  const ptrs = new Map(); let pinch0 = 0, r0 = 0;
  canvas.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    host.classList.add('grab');
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); r0 = cam.r; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const [px, py] = ptrs.get(e.pointerId);
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 1) { cam.th -= (e.clientX - px) * 0.008; if (e.pointerType !== 'touch') cam.ph = clampPh(cam.ph - (e.clientY - py) * 0.006); }
    else if (ptrs.size === 2 && pinch0) { const [a, b] = [...ptrs.values()]; cam.r = clampR(r0 * pinch0 / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1]))); }
    used(); kick();
  });
  const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0; if (!ptrs.size) host.classList.remove('grab'); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); cam.r = clampR(cam.r * Math.exp(e.deltaY * 0.01)); used(); kick(); }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (e.key === '0') { Object.assign(cam, home); used(); kick(); e.preventDefault(); return; }
    const m = { ArrowLeft: [0.12, 0, 1], ArrowRight: [-0.12, 0, 1], ArrowUp: [0, -0.08, 1], ArrowDown: [0, 0.08, 1], '+': [0, 0, 0.9], '=': [0, 0, 0.9], '-': [0, 0, 1.1] }[e.key];
    if (!m) return; e.preventDefault();
    cam.th += m[0]; cam.ph = clampPh(cam.ph + m[1]); cam.r = clampR(cam.r * m[2]); used(); kick();
  });
  new ResizeObserver(size).observe(host);
  new IntersectionObserver(([en]) => { live = en.isIntersecting; lastT = 0; if (live) kick(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } }, { threshold: 0.02 }).observe(host);
  return { renderer, scene, camera, canvas, kick, hooks, size, get W() { return W; }, get H() { return H; } };
}

// Camera distance that fits a box from a direction (binary search on the projected corners).
function fitDistance(camera, center, dir, box, aspect, margin = 0.92) {
  camera.aspect = aspect; camera.updateProjectionMatrix();
  const corners = [];
  for (let i = 0; i < 8; i++) corners.push(new THREE.Vector3(i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]));
  let lo = 1e-3, hi = 1e5;
  for (let i = 0; i < 40; i++) {
    const r = Math.sqrt(lo * hi);
    camera.position.copy(center).addScaledVector(dir, r); camera.lookAt(center); camera.updateMatrixWorld();
    const ok = corners.every((c) => { const p = c.clone().project(camera); return p.z < 1 && Math.abs(p.x) < margin && Math.abs(p.y) < margin; });
    if (ok) hi = r; else lo = r;
  }
  return hi;
}

// ── Labels pinned to 3D points ─────────────────────────────────────────────────────────────────────────────────
// An SVG over the canvas; after every render each label is re-projected, so it stays on its point as the view turns.
//   { arrow: [a, b], text }  a line from a to b with a head, text beside b
//   { pin: p, text, dx, dy } a dot at p and a leader to text placed dx, dy pixels away
function annotate(S, host, items) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'sc-ann'); svg.setAttribute('aria-hidden', 'true');
  host.append(svg);
  const mk = (tag, cls) => { const e = document.createElementNS(NS, tag); if (cls) e.setAttribute('class', cls); svg.append(e); return e; };
  const parts = items.map((it) => {
    const p = { it, line: mk('path', 'a-line'), dot: it.pin ? mk('circle', 'a-dot') : null, text: mk('text', 'a-text') };
    if (it.icon && window.FS_ICONS) {
      p.badge = mk('g', 'a-badge');
      const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', 11); p.badge.append(c);
      const ic = document.createElementNS(NS, 'path'); ic.setAttribute('d', window.FS_ICONS[it.icon]); ic.setAttribute('transform', 'translate(-7.2 -7.2) scale(.6)'); p.badge.append(ic);
    }
    return p;
  });
  parts.forEach((p) => { p.text.textContent = p.it.text; });
  const v = new THREE.Vector3();
  const scr = (q) => { v.set(...q).project(S.camera); return [(v.x + 1) / 2 * S.W, (1 - v.y) / 2 * S.H, v.z < 1]; };
  return () => {
    svg.setAttribute('viewBox', `0 0 ${S.W} ${S.H}`);
    const boxes = [];
    for (const p of parts) {
      const { it } = p;
      if (it.arrow) {
        const [ax, ay, ok1] = scr(it.arrow[0]), [bx, by, ok2] = scr(it.arrow[1]);
        const ang = Math.atan2(by - ay, bx - ax), h = 8;
        p.line.setAttribute('d', ok1 && ok2 ? `M${ax},${ay}L${bx},${by}M${bx - h * Math.cos(ang - 0.45)},${by - h * Math.sin(ang - 0.45)}L${bx},${by}L${bx - h * Math.cos(ang + 0.45)},${by - h * Math.sin(ang + 0.45)}` : '');
        const right = Math.cos(ang) >= 0;
        p.text.setAttribute('x', right ? Math.min(bx + 10, S.W - 8) : Math.max(bx - 10, 8));
        p.text.setAttribute('y', by + 4);
        p.text.setAttribute('text-anchor', right ? 'start' : 'end');
      } else {
        const [x, y, ok] = scr(it.pin);
        const tx = Math.max(8, Math.min(S.W - 8, x + it.dx)), ty = Math.max(44, Math.min(S.H - 10, y + it.dy));
        p.dot.setAttribute('cx', x); p.dot.setAttribute('cy', y); p.dot.setAttribute('r', ok ? 3 : 0);
        p.line.setAttribute('d', ok ? `M${x},${y}L${tx - Math.sign(it.dx) * 4},${ty - 4}` : '');
        p.text.setAttribute('x', tx); p.text.setAttribute('y', ty);
        p.text.setAttribute('text-anchor', it.dx >= 0 ? 'start' : 'end');
      }
      p.text.style.display = p.line.getAttribute('d') ? '' : 'none';
      // Keep the whole label inside the view: shift it in if it would run off either edge.
      const len = p.text.getComputedTextLength(), anc = p.text.getAttribute('text-anchor');
      let x = +p.text.getAttribute('x');
      const left = anc === 'end' ? x - len : x;
      if (left + len > S.W - 8) x -= left + len - (S.W - 8);
      if (left < 8) x += 8 - left;
      if (p.badge) {
        // Badge sits before the text; make room for it on whichever side is free.
        const l0 = anc === 'end' ? x - len : x;
        let bx = l0 - 15;
        if (bx < 12) { x += 12 - bx; bx = 12; }
        p.badge.setAttribute('transform', `translate(${bx} ${+p.text.getAttribute('y') - 4})`);
        p.badge.style.display = p.text.style.display;
      }
      p.text.setAttribute('x', x);
      // Earlier labels win: one that would overlap a label already placed is hidden, with its leader.
      if (p.text.style.display !== 'none') {
        const y0 = +p.text.getAttribute('y') - 12, l0 = (p.text.getAttribute('text-anchor') === 'end' ? x - len : x) - (p.badge ? 26 : 0);
        const bb = [l0 - 4, y0 - 4, l0 + len + (p.badge ? 26 : 0) + 4, y0 + 20];
        const hit = boxes.some((q) => bb[0] < q[2] && q[0] < bb[2] && bb[1] < q[3] && q[1] < bb[3]);
        const vis = hit ? 'none' : '';
        p.text.style.display = vis; p.line.style.display = vis; if (p.dot) p.dot.style.display = vis; if (p.badge) p.badge.style.display = vis;
        if (!hit) boxes.push(bb);
      }
    }
  };
}

// ── City block ───────────────────────────────────────────────────────────────────────────────────────────────────
export async function city(root) {
  const host = root.querySelector('.sc-stage');
  const [cpSide, lnSide, cpMesh, lnMesh] = await Promise.all([
    fetch('models/wab_surface_cp.json').then((r) => r.json()),
    fetch('models/wab_streamlines_u.json').then((r) => r.json()),
    readGLB('models/wab_surface_cp.glb'),
    readGLB('models/wab_streamlines_u.glb'),
  ]);
  const cpStops = norm(cpSide.ramp.stops), lnStops = norm(lnSide.ramp.stops);

  // Frame the buildings plus the stretch of wake the lines show, from the published still's side.
  const box = { min: [-120, 0, -75], max: [120, 76, 75] };
  const center = new THREE.Vector3(0, 30, 0);
  const dir = new THREE.Vector3(...cpSide.camera_hint.position).sub(new THREE.Vector3(...cpSide.camera_hint.target)).normalize();
  const probeCam = new THREE.PerspectiveCamera(30, 16 / 9, 0.01, 1e7);
  const fitR = (asp) => fitDistance(probeCam, center, dir, box, asp);
  const r = fitR(16 / 9);
  const home = { th: Math.atan2(dir.x, dir.z), ph: Math.acos(dir.y), r };
  const S = stage(host, { target: center, home, rMin: r * 0.35, rMax: r * 1.7, spin: 0.05, fit: fitR });

  // Buildings: one mesh; uMix fades between plain grey and the Cp colours.
  const m = cpMesh('buildings_Cp');
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.at.POSITION, 3));
  g.setAttribute('cp', new THREE.BufferAttribute(m.at._CP, 1));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  const bMat = new THREE.ShaderMaterial({
    uniforms: { uRamp: { value: rampTexture(cpStops) }, uClip: { value: new THREE.Vector2(...cpSide.clip) }, uMix: { value: 1 } },
    vertexShader: `attribute float cp; varying float vCp; varying vec3 vW;
      void main() { vCp = cp; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec2 uClip; uniform float uMix; varying float vCp; varying vec3 vW; ${GLSL}
      void main() {
        vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
        float shade = 0.6 + 0.3 * max(dot(n, normalize(vec3(-0.45, 0.8, 0.35))), 0.0) + 0.1 * n.y;
        vec3 c = mix(vec3(0.27), ramp((vCp - uClip.x) / (uClip.y - uClip.x)), uMix);
        gl_FragColor = vec4(encode(c * shade), 1.0);
      }`,
  });
  const buildings = new THREE.Mesh(g, bMat);
  S.scene.add(buildings);

  // Ground that fades into the plate.
  const gg = new THREE.PlaneGeometry(900, 900); gg.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(gg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 v; void main(){ vec4 w = modelMatrix*vec4(position,1.0); v = w.xz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'varying vec2 v; void main(){ float f = 1.0 - smoothstep(60.0, 260.0, length(v)); gl_FragColor = vec4(vec3(0.24,0.245,0.255), 0.85*f); }',
  }));
  ground.position.y = -0.05; ground.renderOrder = -1;
  S.scene.add(ground);

  // Streamlines as screen-space ribbons; light pulses travel along them in the direction the air goes.
  const l = lnMesh('streamlines_U');
  const pos = l.at.POSITION, speed = l.at._SPEED, sfr = l.at._S, index = l.index;
  const segs = index.length / 2;
  const A = new Float32Array(segs * 12), B = new Float32Array(segs * 12), P = new Float32Array(segs * 12);
  const SIDE = new Float32Array(segs * 4), END = new Float32Array(segs * 4), SP = new Float32Array(segs * 4), SF = new Float32Array(segs * 4);
  const idx = new Uint32Array(segs * 6);
  for (let k = 0; k < segs; k++) {
    const i0 = index[2 * k], i1 = index[2 * k + 1];
    for (let v = 0; v < 4; v++) {
      const e = v >> 1, j = e ? i1 : i0, o = (4 * k + v) * 3;
      for (let c = 0; c < 3; c++) { A[o + c] = pos[3 * i0 + c]; B[o + c] = pos[3 * i1 + c]; P[o + c] = pos[3 * j + c]; }
      SIDE[4 * k + v] = v & 1 ? 1 : -1; END[4 * k + v] = e; SP[4 * k + v] = speed[j]; SF[4 * k + v] = sfr[j];
    }
    idx.set([4 * k, 4 * k + 1, 4 * k + 2, 4 * k + 2, 4 * k + 1, 4 * k + 3], 6 * k);
  }
  const lg = new THREE.BufferGeometry();
  for (const [n, a, w] of [['position', P, 3], ['pa', A, 3], ['pb', B, 3], ['side', SIDE, 1], ['endF', END, 1], ['speed', SP, 1], ['sfrac', SF, 1]]) lg.setAttribute(n, new THREE.BufferAttribute(a, w));
  lg.setIndex(new THREE.BufferAttribute(idx, 1));
  const lMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uRamp: { value: rampTexture(lnStops) }, uClip: { value: new THREE.Vector2(...lnSide.clip) }, uRes: { value: new THREE.Vector2(1, 1) }, uWidth: { value: 3 }, uTime: { value: 0 }, uPulse: { value: reduce ? 0 : 1 } },
    vertexShader: `attribute vec3 pa; attribute vec3 pb; attribute float side; attribute float endF; attribute float speed; attribute float sfrac;
      uniform vec2 uRes; uniform float uWidth; varying float vSp; varying float vS;
      void main() {
        vSp = speed; vS = sfrac;
        mat4 m = projectionMatrix * modelViewMatrix;
        vec4 ca = m * vec4(pa, 1.0), cb = m * vec4(pb, 1.0), c = endF > 0.5 ? cb : ca;
        vec2 d = (cb.xy / max(cb.w, 1e-4) - ca.xy / max(ca.w, 1e-4)) * uRes;
        d = length(d) > 1e-6 ? normalize(d) : vec2(1.0, 0.0);
        c.xy += vec2(-d.y, d.x) * side * uWidth / uRes * c.w;
        gl_Position = c;
      }`,
    fragmentShader: `uniform vec2 uClip; uniform float uTime; uniform float uPulse; varying float vSp; varying float vS; ${GLSL}
      void main() {
        vec3 c = ramp((vSp - uClip.x) / (uClip.y - uClip.x));
        float p = fract(vS * 5.0 - uTime * 0.18);
        float glow = 1.0 + uPulse * 0.55 * smoothstep(0.86, 1.0, p);
        gl_FragColor = vec4(encode(c * glow), 1.0);
      }`,
  });
  const lines = new THREE.Mesh(lg, lMat);
  lines.frustumCulled = false;
  S.scene.add(lines);

  // Wind arrow: from where the lines start, pointing the way they run.
  const seed = [0, 0, 0], tail = [0, 0, 0]; let ns = 0, nt = 0;
  for (let i = 0; i < sfr.length; i++) {
    if (sfr[i] < 0.02) { for (let c = 0; c < 3; c++) seed[c] += pos[3 * i + c]; ns++; }
    if (sfr[i] > 0.98) { for (let c = 0; c < 3; c++) tail[c] += pos[3 * i + c]; nt++; }
  }
  for (let c = 0; c < 3; c++) { seed[c] /= ns; tail[c] /= nt; }
  const wd = new THREE.Vector3(tail[0] - seed[0], 0, tail[2] - seed[2]).normalize();
  let up = Infinity, ux = 0, uz = 0;
  for (let i = 0; i < pos.length; i += 3) { const d = pos[i] * wd.x + pos[i + 2] * wd.z; if (d < up) { up = d; ux = pos[i]; uz = pos[i + 2]; } }
  const w0 = [ux, 92, uz], w1 = [ux + wd.x * 55, 92, uz + wd.z * 55];
  const ann = annotate(S, host, [
    { arrow: [w0, w1], text: 'wind, 10 m/s', icon: 'wind' },
    { pin: [wd.x * 70, 18, wd.z * 70], text: 'slow, tangled air behind the towers', dx: 40, dy: 70, icon: 'cw' },
  ]);
  S.hooks.after = ann;
  S.hooks.size = (w, h, dpr, cssW) => { lMat.uniforms.uRes.value.set(w, h); lMat.uniforms.uWidth.value = (cssW < 600 ? 1.8 : 2.4) * dpr; };
  S.hooks.frame = (t) => { lMat.uniforms.uTime.value = t; };
  S.hooks.animating = () => lines.visible && !reduce;

  // Layers
  const lgP = root.querySelector('.sc-legend.cp'), lgL = root.querySelector('.sc-legend.u');
  legend(lgP, { stops: cpSide.ramp.stops, lo: cpSide.clip[0], hi: cpSide.clip[1], label: 'Wind pressure on the walls, Cp', units: '', dp: 1, signed: true, ends: ['pulls', 'pushes'], lowArrow: true, highArrow: true, note: `+1 is wind brought to a stop. ${Math.round(cpSide.area_fraction_above_clip * 100)}% of the wall area reads higher: the solve was stopped at 400 iterations.` });
  legend(lgL, { stops: lnSide.ramp.stops, lo: lnSide.clip[0], hi: lnSide.clip[1], label: 'Wind speed along the lines', units: 'm/s', highArrow: true, ends: ['slow', 'fast'], note: `Fastest air ${num(lnSide.range_true.max, 1)} m/s.` });
  const setMode = (mode) => {
    bMat.uniforms.uMix.value = mode === 'u' ? 0 : 1;
    lines.visible = mode !== 'cp';
    lgP.hidden = mode === 'u'; lgL.hidden = mode === 'cp';
    root.querySelectorAll('.sc-mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    S.kick();
  };
  root.querySelectorAll('.sc-mode button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  setMode('both');

  // Hover a wall to read its pressure: ray hit, then the Cp interpolated across the triangle.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), read = root.querySelector('.sc-read');
  const cpA = m.at._CP;
  let pending = 0;
  S.canvas.addEventListener('pointermove', (e) => {
    if (e.buttons || bMat.uniforms.uMix.value < 0.5) { read.hidden = true; return; }
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const rc = S.canvas.getBoundingClientRect();
      ndc.set((e.clientX - rc.left) / rc.width * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(ndc, S.camera);
      const hit = ray.intersectObject(buildings, false)[0];
      if (!hit) { read.hidden = true; return; }
      const { a, b, c } = hit.face, w = hit.barycoord || new THREE.Vector3(1 / 3, 1 / 3, 1 / 3);
      const v = cpA[a] * w.x + cpA[b] * w.y + cpA[c] * w.z;
      read.innerHTML = `Cp <b>${num(v, 2, true)}</b> <span>${v > 0.05 ? 'wind pushes on this wall' : v < -0.05 ? 'wind pulls on this wall' : 'about neutral'}</span>`;
      read.hidden = false;
      const x = e.clientX - rc.left, y = e.clientY - rc.top;
      read.style.transform = `translate(${Math.min(x + 14, rc.width - read.offsetWidth - 8)}px, ${Math.min(y + 14, rc.height - read.offsetHeight - 8)}px)`;
    });
  });
  S.canvas.addEventListener('pointerleave', () => { read.hidden = true; });
  root.classList.add('ready');
}

// ── Hot room: ray-marched temperature volume ─────────────────────────────────────────────────────────────────────
export async function room(root) {
  const host = root.querySelector('.sc-stage');
  const [cfg, ramps] = await Promise.all([fetch('data/hotroom.json').then((r) => r.json()), fetch('data/ramps.json').then((r) => r.json())]);
  const img = new Image(); img.src = 'data/' + cfg.atlas.src; await img.decode();
  const a = cfg.atlas, [nx, ny, nz] = cfg.dims;
  const cv = document.createElement('canvas'); cv.width = a.w * a.cols; cv.height = a.h * a.rows;
  const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, cv.width, cv.height).data;
  const vol = new Uint8Array(nx * ny * nz);
  for (let j = 0; j < ny; j++) {
    const ox = (j % a.cols) * a.w, oy = Math.floor(j / a.cols) * a.h;
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) vol[i + nx * (j + ny * k)] = px[((oy + k) * cv.width + ox + i) * 4];
  }
  const tex = new THREE.Data3DTexture(vol, nx, ny, nz);
  tex.format = THREE.RedFormat; tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;

  const [Lx, Ly, Lz] = cfg.size_m;
  const center = new THREE.Vector3(Lx / 2, Ly / 2 - 0.3, Lz / 2);
  const dir = new THREE.Vector3(0.75, 0.55, 1).normalize();
  const probeCam = new THREE.PerspectiveCamera(30, 16 / 9, 0.01, 1e7);
  const fitR = (asp) => fitDistance(probeCam, center, dir, { min: [0, 0, 0], max: [Lx, Ly, Lz] }, asp, 0.86);
  const r = fitR(16 / 9);
  const S = stage(host, { target: center, home: { th: Math.atan2(dir.x, dir.z), ph: Math.acos(dir.y), r }, rMin: r * 0.4, rMax: r * 1.8, spin: 0.08, fit: fitR });

  const d = cfg.decode, qOf = (T) => Math.log1p((T - d.lo) / d.s) / Math.log1p((d.hi - d.lo) / d.s);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide,
    uniforms: {
      uVol: { value: tex }, uRamp: { value: rampTexture(norm(ramps.magma)) }, uSize: { value: new THREE.Vector3(Lx, Ly, Lz) },
      uLo: { value: cfg.clip[0] }, uHi: { value: cfg.clip[1] }, uS: { value: d.s }, uTlo: { value: d.lo }, uK: { value: Math.log1p((d.hi - d.lo) / d.s) },
      uCamM: { value: new THREE.Vector3() },
    },
    vertexShader: `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float; precision highp sampler3D;
      uniform sampler3D uVol; uniform vec3 uSize, uCamM; uniform float uLo, uHi, uS, uTlo, uK; varying vec3 vP; ${GLSL}
      vec3 rampL(float t) { vec3 s = textureLod(uRamp, vec2(clamp(t, 0.0, 1.0) * 255.0 / 256.0 + 0.5 / 256.0, 0.5), 0.0).rgb; return mix(s / 12.92, pow((s + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), s)); }
      vec2 hitBox(vec3 o, vec3 d) {
        vec3 inv = 1.0 / d, t0 = (vec3(0.0) - o) * inv, t1 = (uSize - o) * inv;
        vec3 mn = min(t0, t1), mx = max(t0, t1);
        return vec2(max(max(mn.x, mn.y), max(mn.z, 0.0)), min(min(mx.x, mx.y), mx.z));
      }
      void main() {
        vec3 d = normalize(vP - uCamM);
        vec2 h = hitBox(uCamM, d);
        if (h.x >= h.y) discard;
        const int N = 180;
        float dl = (h.y - h.x) / float(N);
        float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 col = vec3(0.0); float tr = 1.0;
        for (int i = 0; i < N; i++) {
          vec3 p = uCamM + d * (h.x + (float(i) + jit) * dl);
          float q = textureLod(uVol, p / uSize, 0.0).r;
          float T = uTlo + uS * (exp(q * uK) - 1.0);
          float t = (T - uLo) / (uHi - uLo);
          if (t > 0.0) {
            float tc = min(t, 1.0);
            float a = 1.0 - exp(-dl * 0.9 * pow(min(t, 5.0), 1.35));
            col += tr * a * rampL(0.12 + 0.88 * tc) * 1.25;
            tr *= 1.0 - a;
            if (tr < 0.01) break;
          }
        }
        gl_FragColor = vec4(encode(col / max(1.0 - tr, 1e-3)), 1.0 - tr);
      }`,
  });
  const boxG = new THREE.BoxGeometry(Lx, Ly, Lz); boxG.translate(Lx / 2, Ly / 2, Lz / 2);
  const volume = new THREE.Mesh(boxG, mat);
  S.scene.add(volume);

  // The room: floor, edges, and the hot patch. Without the box the plume floats in black and reads as nothing.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(Lx, Lz).rotateX(-Math.PI / 2).translate(Lx / 2, 0, Lz / 2), new THREE.MeshBasicMaterial({ color: 0x232428 }));
  floor.renderOrder = -2; S.scene.add(floor);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(boxG), new THREE.LineBasicMaterial({ color: 0x55575e }));
  S.scene.add(edges);
  const p0 = (Lx - cfg.patch_m) / 2;
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(cfg.patch_m, cfg.patch_m).rotateX(-Math.PI / 2).translate(p0 + 0.5, 0.01, p0 + 0.5), new THREE.MeshBasicMaterial({ color: 0xd9763c }));
  patch.renderOrder = -1; S.scene.add(patch);
  volume.renderOrder = 1;
  S.hooks.frame = () => { mat.uniforms.uCamM.value.copy(S.camera.position); };
  S.hooks.after = annotate(S, host, [
    { pin: [Lx / 2, 0, Lz / 2], text: 'hot patch, 600 K', dx: 70, dy: 60, icon: 'flame' },
    { pin: [Lx / 2, Ly * 0.45, Lz / 2], text: 'warm air rises', dx: -90, dy: 10, icon: 'up' },
    { pin: [Lx * 0.78, Ly * 0.93, Lz / 2], text: 'and spreads under the ceiling', dx: 50, dy: -36, icon: 'layers' },
  ]);
  // The camera moves inside render(); copy its position just before drawing.
  volume.onBeforeRender = (rnd, sc, cam) => { mat.uniforms.uCamM.value.copy(cam.position); };

  const lg = root.querySelector('.sc-legend');
  const drawLegend = () => legend(lg, { stops: ramps.magma, lo: mat.uniforms.uLo.value, hi: cfg.clip[1], label: 'Air temperature', units: 'K', dp: 2, highArrow: true, ends: ['cooler', 'warmer'], note: `Air cooler than the left end is not drawn. Hottest air ${num(cfg.true[1], 1)} K, just above the patch.` });
  drawLegend();
  const sl = root.querySelector('.sc-thr input'), out = root.querySelector('.sc-thr output');
  sl.min = 300.07; sl.max = 300.3; sl.step = 0.005; sl.value = cfg.clip[0];
  const apply = () => { mat.uniforms.uLo.value = +sl.value; out.textContent = `${num(+sl.value, 2)} K`; drawLegend(); S.kick(); };
  sl.addEventListener('input', apply); apply();
  root.classList.add('ready');
}

// ── Rayleigh–Bénard in 3D: the whole box, its plumes, the rolls and where the two cuts are ─────────────────────────
export async function convection(root) {
  const host = root.querySelector('.sc-stage');
  const [cfg, ramps] = await Promise.all([fetch('data/rb3d.json').then((r) => r.json()), fetch('data/ramps.json').then((r) => r.json())]);
  const img = new Image(); img.src = 'data/' + cfg.atlas.src; await img.decode();
  const a = cfg.atlas, [nx, ny, nz] = cfg.dims, [SC] = cfg.slices;
  const cv = document.createElement('canvas'); cv.width = a.w * a.cols; cv.height = a.h * a.rows;
  const c2 = cv.getContext('2d', { willReadFrequently: true }); c2.drawImage(img, 0, 0);
  const px = c2.getImageData(0, 0, cv.width, cv.height).data;
  // Frames as 3D arrays, x fastest, then height, then depth: three.js axes are x = length, y = up, z = depth.
  const frames = [];
  for (let f = 0; f < cfg.frames; f++) {
    const ox = (f % a.cols) * a.w, oy = Math.floor(f / a.cols) * a.h, v = new Uint8Array(nx * ny * nz);
    for (let z = 0; z < nz; z++) {
      const sx = ox + (z % SC) * nx, sy = oy + Math.floor(z / SC) * ny;
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) v[x + nx * (z + nz * y)] = px[((sy + y) * cv.width + sx + x) * 4];
    }
    frames.push(v);
  }
  const mkTex = (data) => { const t = new THREE.Data3DTexture(data, nx, nz, ny); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  const texA = mkTex(new Uint8Array(frames[0])), texB = mkTex(new Uint8Array(frames[1]));

  // Scene units: 1 = 10 cm, so the box is 3 long, 0.5 high, 1 deep.
  const K = 10, Lx = cfg.size_m[0] * K, Ly = cfg.size_m[2] * K, Lz = cfg.size_m[1] * K;
  const center = new THREE.Vector3(Lx / 2, Ly / 2 - 0.05, Lz / 2);
  const dir = new THREE.Vector3(0.22, 0.42, 1).normalize();
  const probe = new THREE.PerspectiveCamera(30, 16 / 9, 0.01, 1e7);
  const fitR = (asp) => fitDistance(probe, center, dir, { min: [0, 0, 0], max: [Lx, Ly, Lz] }, asp, asp < 1.5 ? 0.94 : 0.86);
  const r = fitR(16 / 7);
  const S = stage(host, { target: center, home: { th: Math.atan2(dir.x, dir.z), ph: Math.acos(dir.y), r }, rMin: r * 0.4, rMax: r * 1.8, spin: 0, fit: fitR });

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide,
    uniforms: { uA: { value: texA }, uB: { value: texB }, uMix: { value: 0 }, uRamp: { value: rampTexture(norm(ramps.vort)) }, uSize: { value: new THREE.Vector3(Lx, Ly, Lz) }, uThr: { value: 1.2 }, uCamM: { value: new THREE.Vector3() }, uOn: { value: 1 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; precision highp sampler3D;
      uniform sampler3D uA, uB; uniform vec3 uSize, uCamM; uniform float uMix, uThr, uOn; varying vec3 vP; ${GLSL}
      vec3 rampL(float t) { vec3 s = textureLod(uRamp, vec2(clamp(t, 0.0, 1.0) * 255.0 / 256.0 + 0.5 / 256.0, 0.5), 0.0).rgb; return mix(s / 12.92, pow((s + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), s)); }
      void main() {
        if (uOn < 0.5) discard;
        vec3 d = normalize(vP - uCamM), inv = 1.0 / d;
        vec3 t0 = -uCamM * inv, t1 = (uSize - uCamM) * inv, mn = min(t0, t1), mx = max(t0, t1);
        float h0 = max(max(mn.x, mn.y), max(mn.z, 0.0)), h1 = min(min(mx.x, mx.y), mx.z);
        if (h0 >= h1) discard;
        const int N = 140; float dl = (h1 - h0) / float(N);
        float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 col = vec3(0.0); float tr = 1.0;
        for (int i = 0; i < N; i++) {
          vec3 p = (uCamM + d * (h0 + (float(i) + jit) * dl)) / uSize;
          float T = mix(textureLod(uA, p, 0.0).r, textureLod(uB, p, 0.0).r, uMix) * 10.0 - 5.0;
          // Leave out the thin layers that hug the floor and lid, so the plumes between them stand alone.
          float w = smoothstep(uThr, 4.2, abs(T)) * smoothstep(0.05, 0.16, p.y) * smoothstep(0.05, 0.16, 1.0 - p.y);
          if (w > 0.0) {
            float al = 1.0 - exp(-dl * 9.0 * w);
            col += tr * al * rampL(0.5 + 0.5 * T / 5.0) * 2.1;
            tr *= 1.0 - al;
            if (tr < 0.02) break;
          }
        }
        gl_FragColor = vec4(encode(col / max(1.0 - tr, 1e-3)), 1.0 - tr);
      }`,
  });
  const boxG = new THREE.BoxGeometry(Lx, Ly, Lz); boxG.translate(Lx / 2, Ly / 2, Lz / 2);
  const vol = new THREE.Mesh(boxG, mat); vol.renderOrder = 2;
  vol.onBeforeRender = (rnd, sc, cam) => { mat.uniforms.uCamM.value.copy(cam.position); };
  S.scene.add(vol);
  S.scene.add(new THREE.LineSegments(new THREE.EdgesGeometry(boxG), new THREE.LineBasicMaterial({ color: 0x6a6c73 })));
  // Hot floor and cold lid.
  const plate = (y, color, op) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(Lx, Lz).rotateX(-Math.PI / 2).translate(Lx / 2, y, Lz / 2), new THREE.MeshBasicMaterial({ color, transparent: op < 1, opacity: op, depthWrite: false, side: THREE.DoubleSide })); S.scene.add(m); return m; };
  plate(0, 0x6e3a20, 1).renderOrder = -2;
  plate(Ly, 0x4a9ee0, 0.18).renderOrder = 3;
  // Where the 2D player's two cuts are.
  const cutMat = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.06, gapSize: 0.05, transparent: true, opacity: 0.75 });
  const rect = (pts) => { const g = new THREE.BufferGeometry().setFromPoints(pts.map((q) => new THREE.Vector3(...q))); const l = new THREE.LineLoop(g, cutMat); l.computeLineDistances(); l.renderOrder = 4; S.scene.add(l); return l; };
  const zc = cfg.arrows.y * Lz, yc = Ly * 26 / 50;
  const cuts = [rect([[0, 0, zc], [Lx, 0, zc], [Lx, Ly, zc], [0, Ly, zc]]), rect([[0, yc, 0], [Lx, yc, 0], [Lx, yc, Lz], [0, yc, Lz]])];

  // Flow arrows on the side cut: the rolls, from the solver's own velocity.
  // Every other column and row of the exported arrows: enough to read the rolls without a carpet.
  const XI = cfg.arrows.x.map((_, i) => i).filter((i) => i % 2 === 1), ZI = cfg.arrows.z.map((_, k) => k).filter((k) => k % 2 === 1);
  const AX = XI.map((i) => cfg.arrows.x[i]), AZ = ZI.map((k) => cfg.arrows.z[k]), NX = cfg.arrows.x.length, nA = AX.length * AZ.length;
  const aPos = new Float32Array(nA * 6 * 3);
  const aGeo = new THREE.BufferGeometry(); aGeo.setAttribute('position', new THREE.BufferAttribute(aPos, 3));
  const arrows = new THREE.LineSegments(aGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false }));
  arrows.renderOrder = 5; arrows.frustumCulled = false; S.scene.add(arrows);
  const len = 0.5 / (cfg.u_max / cfg.arrows.scale);    // longest arrow 0.5 units (5 cm)
  const setArrows = (fa, fb, m) => {
    const A = cfg.arrows.uw[fa], B = cfg.arrows.uw[fb];
    let o = 0;
    for (let k = 0; k < AZ.length; k++) for (let i = 0; i < AX.length; i++) {
      const j = (ZI[k] * NX + XI[i]) * 2;
      const u = (A[j] + (B[j] - A[j]) * m) * len, w = (A[j + 1] + (B[j + 1] - A[j + 1]) * m) * len;
      const x0 = AX[i] * Lx - u / 2, y0 = AZ[k] * Ly - w / 2, x1 = x0 + u, y1 = y0 + w, L = Math.hypot(u, w), h = Math.min(0.06, L * 0.4);
      const ang = Math.atan2(w, u);
      const seg = [[x0, y0, x1, y1], [x1, y1, x1 - h * Math.cos(ang - 0.5), y1 - h * Math.sin(ang - 0.5)], [x1, y1, x1 - h * Math.cos(ang + 0.5), y1 - h * Math.sin(ang + 0.5)]];
      for (const [p0, q0, p1, q1] of seg) { aPos.set([p0, q0, zc, p1, q1, zc], o); o += 6; }
    }
    aGeo.attributes.position.needsUpdate = true;
  };

  S.hooks.after = annotate(S, host, [
    { pin: [Lx * 0.1, 0, Lz * 0.9], text: 'hot floor, 305 K', dx: -30, dy: 46, icon: 'flame' },
    { pin: [Lx * 0.9, Ly, Lz * 0.15], text: 'cold lid, 295 K', dx: 20, dy: -40, icon: 'snow' },
    { pin: [Lx * 0.62, Ly * 0.75, zc], text: 'side view cut', dx: 60, dy: -64, icon: 'cut' },
    { pin: [Lx * 0.2, yc, Lz * 0.2], text: 'top view cut', dx: -40, dy: -70, icon: 'cut' },
  ]);

  // Clock, controls and toggles.
  const play = root.querySelector('.fp-play'), scrub = root.querySelector('.fp-scrub'), time = root.querySelector('.fp-time');
  const N = cfg.frames; scrub.max = N - 1; scrub.step = 0.01;
  let t = 0, playing = !reduce, last = 0, shownA = 0, shownB = 1;
  const setPlaying = (p) => { playing = p; root.classList.toggle('on', p); play.setAttribute('aria-label', p ? 'Pause' : 'Play'); last = 0; S.kick(); };
  play.addEventListener('click', () => setPlaying(!playing));
  scrub.addEventListener('input', () => { t = +scrub.value; setPlaying(false); apply(); });
  const apply = (fromLoop) => {
    const fa = Math.floor(t), fb = Math.min(fa + 1, N - 1), m = t - fa;
    if (fa !== shownA) { texA.image.data.set(frames[fa]); texA.needsUpdate = true; shownA = fa; }
    if (fb !== shownB) { texB.image.data.set(frames[fb]); texB.needsUpdate = true; shownB = fb; }
    mat.uniforms.uMix.value = m;
    setArrows(fa, fb, m);
    scrub.value = t;
    time.textContent = `t = ${num(cfg.times[fa] + (cfg.times[fb] - cfg.times[fa]) * m, 1)} s`;
    if (!fromLoop) S.kick();
  };
  S.hooks.frame = (now, dt) => { if (!playing) return; t += dt * 10; if (t >= N - 1) t = 0; apply(true); };
  S.hooks.animating = () => playing;
  for (const b of root.querySelectorAll('.sc-layers button')) {
    b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on));
      if (b.dataset.layer === 'plumes') mat.uniforms.uOn.value = on ? 1 : 0;
      if (b.dataset.layer === 'arrows') arrows.visible = on;
      if (b.dataset.layer === 'cuts') cuts.forEach((c) => { c.visible = on; });
      S.kick();
    });
  }
  legend(root.querySelector('.sc-legend'), { stops: ramps.vort, lo: 295, hi: 305, label: 'Temperature', units: 'K', dp: 1, ends: ['colder', 'warmer'], note: 'Only fluid more than 1.2 K from the middle, 300 K, is drawn, and the thin layers on the floor and lid are left out, so the plumes show.' });
  apply(); setPlaying(playing);
  root.classList.add('ready');
}
