// Theme: follows the system until the visitor picks one, then remembers it.
// Loaded in <head> so the saved theme applies before the first paint.
(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch {}
  if (saved === 'dark' || saved === 'light') root.dataset.theme = saved;

  let fx = null;
  try { fx = localStorage.getItem('particles'); } catch {}
  if (fx === 'off') root.dataset.particles = 'off';

  const current = () => root.dataset.theme || (system.matches ? 'dark' : 'light');

  // The switch itself is a fluid that wells out of the corner (theme-flood.js).
  if (!still.matches) {
    const flood = document.createElement('script');
    flood.src = new URL('theme-flood.js', document.currentScript.src).href;
    flood.defer = true;
    document.head.append(flood);
  }

  // Site bar, top right: two links, then two icon switches, particles and dark mode. The theme switch sits in the
  // corner, because the theme flood wells out of that corner. Its icon shows the current mode and crossfades on change.
  const site = new URL('.', document.currentScript.src);
  const ICON = {
    fx: '<path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.6 6.6l2 2M15.4 15.4l2 2M6.6 17.4l2-2M15.4 8.6l2-2"/>',
    sun: '<circle cx="12" cy="12" r="3.6"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6"/>',
    moon: '<path d="M19.5 14.2A7.5 7.5 0 0 1 9.8 4.5a7.5 7.5 0 1 0 9.7 9.7z"/>',
  };
  const svg = (k) => `<svg class="sw-ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
  const makeSwitch = (cls, title) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sw ' + cls;
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-label', title);
    b.title = title;
    return b;
  };

  addEventListener('DOMContentLoaded', () => {
    const button = makeSwitch('theme-toggle', 'Dark mode');
    const label = () => {
      const dark = current() === 'dark';
      button.setAttribute('aria-checked', String(dark));
    };
    const apply = () => {
      const next = current() === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('theme', next); } catch {}
      label();
    };

    // Particles: off removes the cursor water and the theme flood animation.
    button.innerHTML = `<span class="sw-stack">${svg('sun').replace('sw-ic', 'sw-ic sw-sun')}${svg('moon').replace('sw-ic', 'sw-ic sw-moon')}</span>`;
    const fxButton = makeSwitch('fx-toggle', 'Particles');
    fxButton.innerHTML = svg('fx');
    const fxLabel = () => { fxButton.setAttribute('aria-checked', String(root.dataset.particles !== 'off')); };
    fxButton.addEventListener('click', () => {
      const off = root.dataset.particles !== 'off';
      if (off) root.dataset.particles = 'off'; else delete root.dataset.particles;
      try { localStorage.setItem('particles', off ? 'off' : 'on'); } catch {}
      near = false;
      if (off) window.themeFlood?.peek(false);
      fxLabel();
    });
    fxLabel();

    // Nearing the toggle starts the corner breathing out the other theme;
    // it only winds down once the cursor is clearly away again.
    const NEAR = 110, FAR = 180;
    let near = false, armed = true;
    if (matchMedia('(pointer: fine)').matches) {
      addEventListener('pointermove', e => {
        const b = button.getBoundingClientRect();
        const d = Math.hypot(e.clientX - (b.left + b.width / 2), e.clientY - (b.top + b.height / 2));
        // After a switch, wait for the cursor to leave before peeking again.
        if (!armed) { if (d > FAR) armed = true; return; }
        if (root.dataset.particles === 'off') return;
        if (!near && d < NEAR) { near = true; window.themeFlood?.peek(true); }
        else if (near && d > FAR) { near = false; window.themeFlood?.peek(false); }
      }, { passive: true });
      // Leaving the window counts as moving away.
      root.addEventListener('pointerleave', () => {
        if (near) { near = false; window.themeFlood?.peek(false); }
      });
    }

    button.addEventListener('click', () => {
      near = false;
      armed = false;
      if (window.themeFlood && !still.matches && root.dataset.particles !== 'off') window.themeFlood.flood(apply);
      else apply();
    });
    system.addEventListener('change', label);
    label();
    const bar = document.createElement('nav');
    bar.className = 'site-bar';
    bar.setAttribute('aria-label', 'Site');
    const here = location.pathname;
    for (const [text, path] of [['Experiments', 'experiments/'], ['About me', 'cv/']]) {
      const a = document.createElement('a');
      a.className = 'sb-link';
      a.href = new URL(path, site).href;
      a.textContent = text;
      if (here.startsWith(new URL(path, site).pathname)) a.setAttribute('aria-current', 'page');
      bar.append(a);
    }
    bar.append(fxButton, button);
    document.body.append(bar);
  });
})();
