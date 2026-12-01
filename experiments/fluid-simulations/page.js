// Fluid simulations: wide figures scroll sideways on phones with a visible bar, and the 3D scenes load (three.js
// plus their data) only as they come near the viewport.
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

function hscroll(box) {
  const bar = document.createElement('div');
  bar.className = 'hs-bar';
  bar.setAttribute('aria-hidden', 'true');
  const thumb = document.createElement('i');
  bar.append(thumb);
  box.after(bar);
  const sync = () => {
    const over = box.scrollWidth - box.clientWidth;
    box.classList.toggle('wide', over > 1);
    if (over <= 1) return;
    const r = box.clientWidth / box.scrollWidth, p = box.scrollLeft / over;
    thumb.style.width = `${r * 100}%`;
    thumb.style.transform = `translateX(${(p * (1 - r) / r) * 100}%)`;
    box.classList.toggle('at-start', p < 0.01);
    box.classList.toggle('at-end', p > 0.99);
  };
  box.addEventListener('scroll', sync, { passive: true });
  new ResizeObserver(sync).observe(box);
  bar.addEventListener('pointerdown', (e) => {
    const rect = bar.getBoundingClientRect();
    const over = box.scrollWidth - box.clientWidth, tw = rect.width * (box.clientWidth / box.scrollWidth);
    const left = (box.scrollLeft / over) * (rect.width - tw);
    let grab = e.clientX - rect.left - left;
    if (grab < 0 || grab > tw) grab = tw / 2;
    const move = (ev) => { box.scrollLeft = ((ev.clientX - rect.left - grab) / (rect.width - tw)) * over; };
    move(e);
    bar.setPointerCapture(e.pointerId);
    bar.onpointermove = move;
    bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = null; };
  });
}
$$('.diagram > svg').forEach((svg) => {
  const box = document.createElement('div');
  box.className = 'hs';
  svg.before(box);
  box.append(svg);
  hscroll(box);
});

let mod = null;
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) {
    io.unobserve(e.target);
    const fig = e.target, status = fig.querySelector('.sc-status');
    (mod ||= import('./scene3d.js' + new URL(import.meta.url).search))
      .then((m) => m[fig.dataset.scene](fig))
      .then(() => { status.textContent = ''; })
      .catch((err) => { status.textContent = 'Could not load this scene. It needs WebGL 2.'; console.error(err); });
  }
}, { rootMargin: '500px 0px' });
$$('.sc[data-scene]').forEach((f) => io.observe(f));
