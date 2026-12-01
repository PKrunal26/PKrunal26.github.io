// Fluid simulations: one icon set for the whole page. Paths are 24 × 24, drawn as 1.8 px strokes.
// HTML uses them as <i class="ic ic-name">, coloured by currentColor through a CSS mask (rules written below);
// the canvas guides and the 3D labels draw the same paths with Path2D or SVG.
window.FS_ICONS = {
  flame: 'M12 3c.8 3 4.5 4.6 4.5 9a4.5 4.5 0 0 1-9 0c0-2.2 1.1-3.6 2.3-4.6.1 1.7.9 2.8 2.2 2.8.1-3-1.1-4.6 0-7.2z',
  snow: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.6 4.6 12 7l2.4-2.4M9.6 19.4 12 17l2.4 2.4M3.6 11l3.3.9-.9 3.3M20.4 13l-3.3-.9.9-3.3',
  up: 'M12 20V4M6 10l6-6 6 6',
  down: 'M12 4v16M6 14l6 6 6-6',
  cw: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 3.5v4h-4',
  ccw: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 3.5v4h4',
  wind: 'M3 8.5h11.5a3 3 0 1 0-3-3M3 12.5h15a3 3 0 1 1-3 3M3 16.5h7',
  thermo: 'M10 14.2V5.5a2 2 0 1 1 4 0v8.7a4 4 0 1 1-4 0zM12 10v6.5',
  grid: 'M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  gauge: 'M4.5 16.5a7.5 7.5 0 1 1 15 0M12 16.5l3.5-4.5M3 19.5h18',
  wave: 'M3 12c2-4.5 4-4.5 6 0s4 4.5 6 0 4-4.5 6 0',
  box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9',
  shear: 'M4 7.5h14l-3-3M20 16.5H6l3 3',
  building: 'M5 21V6l6.5-2.5V21M11.5 9.5 19 12v9M3 21h18M8 8.5v.01M8 12.5v.01M8 16.5v.01M15 15v.01M15 18v.01',
  move: 'M12 3v18M3 12h18M9.5 5.5 12 3l2.5 2.5M9.5 18.5 12 21l2.5-2.5M5.5 9.5 3 12l2.5 2.5M18.5 9.5 21 12l-2.5 2.5',
  layers: 'M12 4 3 8.5l9 4.5 9-4.5zM3 13l9 4.5 9-4.5',
  cut: 'M4 4h16v16H4zM4 12h16',
  trend: 'M3 19 9.5 12.5l4 4L21 7M15 7h6v6',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8',
};
(() => {
  const svg = (d) => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='${d}'/></svg>`;
  const style = document.createElement('style');
  style.textContent = Object.entries(window.FS_ICONS).map(([k, d]) => `.ic-${k}{--i:url("data:image/svg+xml,${encodeURIComponent(svg(d))}")}`).join('\n');
  document.head.append(style);
})();
