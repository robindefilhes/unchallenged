// Unchallenged — shared runtime for the homepage prototypes. No dependencies.
// Live engraving (lazy), scroll progress variables, reveals, scroll-filled text.
import { BanknoteEngraving, DEFAULT_PARAMS } from '../../engraving-live/banknote-engraving.js';

const here = new URL('.', import.meta.url);
const asset = (p) => new URL(`../assets/${p}`, here).href;

/* Source images exported from the Figma file (pages 03, 24 and 27); `gate` was supplied separately. */
export const IMAGES = {
  'aegean-measure': asset('img/aegean-measure.png'),
  'aegean-watch': asset('img/aegean-watch.png'),
  'aegean-crossing': asset('img/aegean-crossing.png'),
  'aegean-array': asset('img/aegean-array.png'),
  'aegean-passage': asset('img/aegean-passage.png'),
  'aegean-vault': asset('img/aegean-vault.png'),
  'training-hall': asset('img/training-hall.jpg') + '?v=3', // the hall with the hanging machine taken out…
  'training-tube': asset('img/training-tube.jpg') + '?v=1', // …and the machine's own plane (cut out by training-tube-alpha.png)
  'lab-gate': asset('img/lab-gate.jpg') + '?v=1', // the plate pinned under the lab's squared sheet
  cerberus: asset('img/cerberus.jpg'),
  aperture: asset('img/aperture.jpg'),
  gate: asset('img/gate.jpg') + '?v=9',
  'gate-sky': asset('img/gate-sky.jpg') + '?v=10',
  'gate-mid': asset('img/gate-mid.jpg') + '?v=6',
  'gate-fore': asset('img/gate-fore.jpg') + '?v=10',
};

export const INKS = {
  prussian: '#093252', slate: '#496279', copper: '#C57848', clay: '#904722',
  ivory: '#F9E6CF', chalk: '#FBF4E9', carbon: '#101112', night: '#0A141D',
};

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ─────────────────────────── engraving ─────────────────────────── */

/* A flat, softly lit sheet: fed to the shader with placement "all" it prints as
   pure guilloché — used for skies behind cut-out planes. */
export function skySource({ top = 0.9, bottom = 0.72, width = 64, height = 512 } = {}) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, height);
  const v = (x) => { const n = Math.round(x * 255); return `rgb(${n},${n},${n})`; };
  grad.addColorStop(0, v(top));
  grad.addColorStop(1, v(bottom));
  g.fillStyle = grad;
  g.fillRect(0, 0, width, height);
  return c;
}

const engravings = new WeakMap(); // canvas → Promise<BanknoteEngraving>
const resolvers = new WeakMap();

/* Resolves with the BanknoteEngraving instance once the canvas has been mounted
   (canvases are mounted lazily, when they come near the viewport). */
export function engravingOf(canvas) {
  if (!engravings.has(canvas)) {
    engravings.set(canvas, new Promise((res) => resolvers.set(canvas, res)));
  }
  return engravings.get(canvas);
}

function mount(canvas) {
  if (canvas._fx) return;
  const d = canvas.dataset;
  const key = d.engrave;
  const json = (s) => { try { return s ? JSON.parse(s) : {}; } catch { return {}; } };
  let src = IMAGES[key] || key;
  let params = { ...json(d.params) };
  if (key === 'sky') {
    src = skySource(json(d.sky));
    params = { placement: 'all', flow: 0, detail: 0, crosshatch: 0, stipple: 0, wear: 0, preserveHue: false, ...params };
  }
  try {
    const fx = new BanknoteEngraving(canvas, {
      src,
      params,
      motion: json(d.motion),
      pitch: d.pitch ? Number(d.pitch) : 1.05, // one line pitch across the page
      maxDpr: d.dpr ? Number(d.dpr) : 2,
    });
    canvas._fx = fx;
    engravingOf(canvas); // make sure a resolver exists
    fx.ready.then(() => { canvas.classList.add('is-engraved'); resolvers.get(canvas)(fx); });
  } catch (err) {
    // No WebGL2: fall back to the untreated image so the layout still reads.
    console.warn('[engraving] WebGL2 unavailable, showing source image', err);
    if (typeof src === 'string') {
      canvas.style.background = `center / cover no-repeat url("${src}")`;
      canvas.style.filter = 'sepia(0.5) saturate(0.7)';
    }
  }
}

export function initEngravings(root = document) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); mount(e.target); }
  }, { rootMargin: '80% 0px' });
  root.querySelectorAll('canvas[data-engrave]').forEach((c) => { engravingOf(c); io.observe(c); });
}

/* ─────────────────────────── colour helpers ─────────────────────────── */
const hexToRgb = (h) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
/* progress of x through [a, b], clamped */
export const span = (x, a, b) => clamp01((x - a) / (b - a));

/* ─────────────────────────── scroll progress ───────────────────────────
   [data-view]  → --v : 0 when the element's top reaches the bottom of the
                        viewport, 1 when its bottom leaves the top.
   [data-pin]   → --p : 0→1 over the scroll distance of a tall wrapper whose
                        child is position:sticky (wrapper height − viewport).
   onProgress(el, fn) : same values handed to JS (fn(p, el)).            */
const tracked = [];
const callbacks = new WeakMap();
export function onProgress(el, fn) {
  if (!callbacks.has(el)) callbacks.set(el, []);
  callbacks.get(el).push(fn);
  if (!tracked.some((t) => t.el === el)) tracked.push({ el, type: el.hasAttribute('data-pin') ? 'pin' : 'view', last: -1 });
  requestTick();
}

let ticking = false;
function requestTick() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
function update() {
  ticking = false;
  const vh = window.innerHeight;
  for (const t of tracked) {
    const r = t.el.getBoundingClientRect();
    let p;
    if (t.type === 'pin') p = clamp01(-r.top / Math.max(1, r.height - vh));
    else p = clamp01((vh - r.top) / (vh + r.height));
    if (Math.abs(p - t.last) < 0.0004) continue;
    t.last = p;
    t.el.style.setProperty(t.type === 'pin' ? '--p' : '--v', p.toFixed(4));
    const fns = callbacks.get(t.el);
    if (fns) for (const fn of fns) fn(p, t.el);
  }
  document.documentElement.style.setProperty('--scroll', String(Math.round(window.scrollY)));
}

export function initScroll(root = document) {
  root.querySelectorAll('[data-pin]').forEach((el) => { if (!tracked.some((t) => t.el === el)) tracked.push({ el, type: 'pin', last: -1 }); });
  root.querySelectorAll('[data-view]').forEach((el) => { if (!tracked.some((t) => t.el === el)) tracked.push({ el, type: 'view', last: -1 }); });
  addEventListener('scroll', requestTick, { passive: true });
  addEventListener('resize', requestTick);
  requestTick();
}

/* ─────────────────────────── reveals ─────────────────────────── */
export function initReveal(root = document) {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
  root.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
}

/* Wrap each word in <span class="w" style="--i:n"> and set --n on the element.
   Keeps existing inline elements (em, br) intact. */
export function splitWords(el) {
  let i = 0;
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        for (const part of child.textContent.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.append(' '); continue; }
          const s = document.createElement('span');
          s.className = 'w'; s.style.setProperty('--i', i++); s.textContent = part;
          frag.append(s);
        }
        child.replaceWith(frag);
      } else if (child.nodeType === 1 && child.tagName !== 'BR') walk(child);
    }
  };
  walk(el);
  el.style.setProperty('--n', i);
  return i;
}

/* .fill — text that inks in word by word while it crosses the viewport.
   data-fill="0.25,0.6" sets the part of the view progress used (start,end). */
export function initFillText(root = document) {
  root.querySelectorAll('.fill').forEach((el) => {
    splitWords(el);
    if (reduced) return;
    const [a, b] = (el.dataset.fill || '0.18,0.55').split(',').map(Number);
    if (!el.hasAttribute('data-view')) el.setAttribute('data-view', '');
    onProgress(el, (v) => el.style.setProperty('--fill', span(v, a, b).toFixed(4)));
  });
}

/* Pointer parallax: sets --mx / --my (−1…1, eased) on the element. */
export function pointerParallax(el) {
  if (reduced || matchMedia('(hover: none)').matches) return;
  let tx = 0, ty = 0, x = 0, y = 0, raf = 0;
  const step = () => {
    x += (tx - x) * 0.06; y += (ty - y) * 0.06;
    el.style.setProperty('--mx', x.toFixed(4)); el.style.setProperty('--my', y.toFixed(4));
    raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.001 ? requestAnimationFrame(step) : 0;
  };
  addEventListener('pointermove', (e) => {
    tx = (e.clientX / innerWidth) * 2 - 1; ty = (e.clientY / innerHeight) * 2 - 1;
    if (!raf) raf = requestAnimationFrame(step);
  }, { passive: true });
}

/* The little switcher between prototypes, injected on every page. */
export function protoBar(current) {
  const items = [
    ['../', 'Index', ''],
    ['../v1-the-watch/', 'V1', 'The watch'],
    ['../v2-the-doctrine/', 'V2', 'The doctrine'],
    ['../v3-the-storm/', 'V3', 'The storm'],
    ['../v4-the-name/', 'V4', 'The name'],
  ];
  const nav = document.createElement('nav');
  nav.className = 'proto-bar'; nav.setAttribute('aria-label', 'Prototype variants');
  for (const [href, short, long] of items) {
    const a = document.createElement('a');
    a.href = href; a.innerHTML = long ? `${short} <span>· ${long}</span>` : short;
    if (short === current) a.setAttribute('aria-current', 'page');
    nav.append(a);
  }
  document.body.append(nav);
}

export function boot({ variant } = {}) {
  initEngravings();
  initFillText();
  initScroll();
  initReveal();
  if (variant) protoBar(variant);
  document.documentElement.dataset.ready = '1';
}

export { DEFAULT_PARAMS, reduced };
