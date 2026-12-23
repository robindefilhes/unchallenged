// Unchallenged — milestone review deck. Slides on a 1920 × 1080 stage, live engravings mounted per slide.
import { BanknoteEngraving, DEFAULT_PARAMS, DEFAULT_MOTION, PRESETS } from '../engraving-live/banknote-engraving.js';
import { IMAGES, skySource, mixHex, span, smooth } from '../site/shared/site.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const json = (s) => { try { return s ? JSON.parse(s) : {}; } catch { return {}; } };

const stage = $('#stage');
const chrome = $('#chrome');
const slides = $$('.slide', stage);
const N = slides.length;

/* ─────────────────────────── stage scale ─────────────────────────── */
let k = 1;
function fit() {
  k = Math.min(innerWidth / 1920, innerHeight / 1080);
  document.documentElement.style.setProperty('--k', k.toFixed(5));
  for (const fx of live()) { fx.maxDpr = dprFor(fx.canvas); fx.resize(); }
}
addEventListener('resize', fit);

/* ─────────────────────────── generated content ─────────────────────────── */
const AEGEAN = [
  ['crossing', 'A', 'Crossing'], ['watch', 'B', 'Watch'], ['vault', 'C', 'Vault'],
  ['measure', 'D', 'Measure'], ['passage', 'E', 'Passage'], ['array', 'F', 'Array'],
];
const fmt = (n) => String(n).replace('.', ',');
if ($('#plates6')) $('#plates6').innerHTML = AEGEAN.map(([id, l, name]) => {
  const p = PRESETS[id];
  return `<figure data-a><div class="cmp cmp--mini" data-cmp>
      <canvas data-plate="aegean-${id}" data-preset="${id}" data-dpr="2"></canvas>
      <div class="cmp__src"><img src="../site/assets/img/aegean-${id}.png" alt=""></div><span class="cmp__bar"></span></div>
    <figcaption><span class="mono mono--s ac">${l}</span><span class="h4">${name}</span>
      <span class="mono mono--s">Espacement ${fmt(p.spacing)} · angle ${p.angle}° · guilloché ${p.guilloche}</span></figcaption></figure>`;
}).join('');

/* letters of the animated lockup */
for (const w of $$('[data-letters]')) {
  w.innerHTML = [...w.textContent].map((c, i) => `<span class="ch" style="--c:${i}">${c}</span>`).join('');
}

/* every [data-a] of a slide arrives in turn; pins count on their own */
for (const s of slides) {
  $$('[data-a]', s).forEach((n, i) => n.style.setProperty('--i', i));
  $$('.pin', s).forEach((n, i) => n.style.setProperty('--i', i));
}

/* ─────────────────────────── contrast ─────────────────────────── */
const rgb = (h) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const ratioText = (r) => `${r.toFixed(1).replace('.', ',')} : 1`;
const level = (r) => (r >= 7 ? ['AAA', 'is-aaa'] : r >= 4.5 ? ['AA', ''] : r >= 3 ? ['AA grand texte', 'is-low'] : ['Décor seul', 'is-low']);

for (const fig of $$('[data-pair]')) {
  const st = getComputedStyle(fig);
  const r = ratio(st.getPropertyValue('--c').trim(), st.getPropertyValue('--bg').trim());
  $('[data-ratio]', fig).textContent = ratioText(r);
}
for (const b of $$('[data-cr]')) { const [a, c] = b.dataset.cr.split(','); b.textContent = ratioText(ratio(a, c)); }

const PAIRS = [
  ['#0B2236', '#FBF4E9', 'Encre', 'Chalk', 'Texte courant, titres'],
  ['#093252', '#F9E6CF', 'Prusse', 'Ivoire', 'Titres, logo'],
  ['#496279', '#FBF4E9', 'Slate', 'Chalk', 'Texte secondaire'],
  ['#904722', '#FBF4E9', 'Clay', 'Chalk', 'Accent en texte, étiquettes'],
  ['#C57848', '#FBF4E9', 'Cuivre', 'Chalk', 'Filets, numéros de 24 px et plus'],
  ['#F3E9D7', '#093252', 'Papier', 'Prusse', 'Texte sur Prusse, footer'],
  ['#F3E9D7', '#101112', 'Papier', 'Carbone', 'Texte sur carbone'],
  ['#FFCCA2', '#101112', 'Cuivre clair', 'Carbone', 'Accent sur sombre'],
  ['#FFCCA2', '#093252', 'Cuivre clair', 'Prusse', 'Accent sur Prusse'],
];
if ($('#pairs')) $('#pairs').innerHTML = PAIRS.map(([f, b, fn, bn, use]) => {
  const r = ratio(f, b); const [lv, cls] = level(r);
  return `<div class="pair" data-a><span class="pair__chip" style="background:${b};color:${f}">Aa</span>
    <span class="pair__name">${fn} <span class="muted">sur</span> ${bn}</span><span class="mono mono--s">${f} / ${b}</span>
    <span class="pair__ratio">${ratioText(r)}</span><span class="mono mono--s pair__lvl ${cls}">${lv}</span><span class="pair__use">${use}</span></div>`;
}).join('');
$$('#pairs [data-a]').forEach((n, i) => n.style.setProperty('--i', i + 2));

/* ─────────────────────────── colour wheel ─────────────────────────── */
{
  const svg = $('#wheel');
  const pt = (deg, r) => { const a = ((deg - 90) * Math.PI) / 180; return [r * Math.cos(a), r * Math.sin(a)]; };
  let s = '';
  for (let h = 0; h < 360; h += 4) {
    const [x1, y1] = pt(h, 270), [x2, y2] = pt(h + 4.4, 270), [x3, y3] = pt(h + 4.4, 252), [x4, y4] = pt(h, 252);
    s += `<path d="M${x1} ${y1}L${x2} ${y2}L${x3} ${y3}L${x4} ${y4}Z" fill="hsl(${h} 42% 64%)"/>`;
  }
  s += `<circle r="236" fill="none" stroke="rgba(0,0,0,.12)"/><circle r="150" fill="none" stroke="rgba(0,0,0,.09)" stroke-dasharray="3 4"/>`;
  const [ax, ay] = pt(207, 286), [bx, by] = pt(27, 286);
  s += `<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#4A4A4A" stroke-width="1.25" stroke-dasharray="6 6"/>`;
  const [fx, fy] = pt(207, 300), [wx, wy] = pt(27, 300);
  s += `<text x="${fx}" y="${fy + 16}" text-anchor="middle" fill="#161616">Froid · 207°</text><text x="${wx}" y="${wy - 6}" text-anchor="middle" fill="#161616">Chaud · 23–37°</text>`;
  // the palette sits on the axis itself: cold family toward 207°, warm family toward 27°, darkest nearest the centre
  const along = (deg, d) => pt(deg, d);
  const side = (deg, d, off) => { const [x, y] = pt(deg, d); const a = ((deg - 90 + 90) * Math.PI) / 180; return [x + off * Math.cos(a), y + off * Math.sin(a)]; };
  const COLD = [['Carbone', '#101112', '210°'], ['Nuit', '#0A141D', '208°'], ['Prusse', '#093252', '206°'], ['Slate', '#496279', '209°']];
  const WARM = [['Clay', '#904722', '20°'], ['Cuivre', '#C57848', '23°'], ['Cuivre clair', '#FFCCA2', '27°'], ['Ivoire', '#F9E6CF', '33°'], ['Chalk', '#FBF4E9', '37°']];
  const row = (list, deg, flip) => list.forEach(([name, hex, h], i) => {
    const d = 52 + i * 46; const [x, y] = along(deg, d);
    s += `<circle cx="${x}" cy="${y}" r="17" fill="${hex}" stroke="rgba(0,0,0,.28)"/>`;
    const [tx, ty] = side(deg, d, flip * 30);
    s += `<text x="${tx}" y="${ty + 4.5}" text-anchor="end" fill="#4A4A4A">${name} · ${h}</text>`;
  });
  row(COLD, 207, 1);
  row(WARM, 27, -1);
  s += `<circle r="4" fill="#161616"/>`;
  svg.innerHTML = s;
}

/* ─────────────────────────── construction guides ─────────────────────────── */
function drawConstruction() {
  const box = $('.construct'); const svg = $('svg', box);
  const R = box.getBoundingClientRect(); if (!R.width) return;
  const q = (r) => ({ l: (r.left - R.left) / k, r: (r.right - R.left) / k, t: (r.top - R.top) / k, b: (r.bottom - R.top) / k });
  const m = q($('.lk__mark', box).getBoundingClientRect());
  const w = q($('.lk__word', box).getBoundingClientRect());
  const base = q($('.bl', box).getBoundingClientRect()).t;
  const size = parseFloat(getComputedStyle($('.lk__word', box)).fontSize);
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `400 ${size}px 'ABC Arizona Flare'`;
  const cap = base - ctx.measureText('U').actualBoundingBoxAscent;
  const xh = base - ctx.measureText('x').actualBoundingBoxAscent;
  const mid = (m.t + m.b) / 2; const W = R.width / k; const H = R.height / k;
  const L = (x1, y1, x2, y2, c = '') => `<line class="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  const T = (x, y, t, a = 'middle') => `<text x="${x}" y="${y}" text-anchor="${a}">${t}</text>`;
  let s = '';
  s += `<rect x="${m.l}" y="${m.t}" width="${m.r - m.l}" height="${m.b - m.t}"/>`;
  s += `<rect x="${m.r}" y="${m.t}" width="${w.l - m.r}" height="${m.b - m.t}" style="fill: rgba(0,0,0,.1)"/>`;
  s += L(m.l, 20, m.l, H - 20, 'g') + L(m.r, 20, m.r, H - 20, 'g') + L(w.l, 20, w.l, H - 20, 'g');
  s += L(40, mid, W - 40, mid, 'g') + T(40, mid - 12, 'Axe', 'start');
  s += L(40, cap, W - 40, cap, 'b') + T(40, cap - 10, 'Capitale', 'start');
  s += L(40, base, W - 40, base, 'b') + T(40, base + 24, 'Ligne de base', 'start');
  const top = 40;
  s += L(m.l, top, m.r, top) + L(m.l, top - 8, m.l, top + 8) + L(m.r, top - 8, m.r, top + 8) + T((m.l + m.r) / 2, top - 14, 'M');
  s += L(m.r, top, w.l, top) + L(w.l, top - 8, w.l, top + 8) + T((m.r + w.l) / 2, top - 14, '0,26 M');
  const by = H - 40;
  s += L(m.l, by, m.r, by) + T((m.l + m.r) / 2, by + 26, '86 : 73');
  s += L(w.l, by, w.r, by) + L(w.r, by - 8, w.r, by + 8) + L(w.l, by - 8, w.l, by + 8) + T((w.l + w.r) / 2, by + 26, 'Nom · corps 0,68 M · approche −1,8 %');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = s;
}

/* ─────────────────────────── live plates ─────────────────────────── */
const mounted = new Map(); // slide → [fx]
const live = () => [...mounted.values()].flat();
const dprFor = (canvas) => Math.max(0.5, Math.min(Number(canvas.dataset.dpr || 2), devicePixelRatio || 1) * k);

const GATE = { spacing: 3.7, lineWeight: 84, angle: 4, guilloche: 96, flow: 68, detail: 0.94, crosshatch: 48, patternScale: 62, patternExtent: 61, curvature: 98, exposure: -0.18, contrast: 1.08, gamma: 0.92, minSaturation: 15, placement: 'all', guillocheAngle: 90 };
const SITE_MOTION = { speed: 3.6, undulation: 2.6, drift: 0.055, sway: 0.7, guillocheTravel: 0.5, breath: 1 };
const MOTION_SETS = { site: SITE_MOTION, calm: { ...DEFAULT_MOTION }, still: { ...DEFAULT_MOTION, speed: 0 } };
let motionSet = 'site';

function optionsFor(canvas) {
  const d = canvas.dataset;
  const key = d.plate;
  let src = IMAGES[key] || key;
  let params = { ...(d.preset ? PRESETS[d.preset] : {}), ...json(d.params) };
  let motion = json(d.motion);
  if (key === 'sky') {
    src = skySource(json(d.sky));
    params = { placement: 'all', flow: 0, detail: 0, crosshatch: 0, stipple: 0, wear: 0, preserveHue: false, ...params };
  }
  if ('gen' in d) { src = GEN.src(); params = { ...GEN.params }; motion = { ...GEN.motion }; }
  if ('motionSet' in d) motion = { ...MOTION_SETS[motionSet] };
  return { src, params, motion, pitch: d.pitch ? Number(d.pitch) : 1.05, maxDpr: dprFor(canvas) };
}

function mount(slide) {
  if (mounted.has(slide)) return;
  const list = [];
  for (const old of $$('canvas[data-plate]', slide)) {
    const canvas = old.cloneNode(false); // a lost context cannot be reused: always start from a fresh canvas
    old.replaceWith(canvas);
    try {
      const fx = new BanknoteEngraving(canvas, optionsFor(canvas));
      if (reduced) fx.pause();
      canvas._fx = fx;
      fx.ready.then(() => canvas.classList.add('is-engraved'), () => {});
      list.push(fx);
    } catch (err) {
      console.warn('[deck] engraving unavailable', err);
    }
  }
  mounted.set(slide, list);
  liveOpen(slide);
  slide.dispatchEvent(new CustomEvent('mounted'));
}
function unmount(slide) {
  liveClose(slide);
  const list = mounted.get(slide); if (!list) return;
  for (const fx of list) { const gl = fx.gl; fx.destroy(); gl?.getExtension('WEBGL_lose_context')?.loseContext(); fx.canvas.classList.remove('is-engraved'); }
  mounted.delete(slide);
}

/* live site sections: a card on a slide can hold a section of the site itself, scrolled inside the card.
   The page loads at its desktop width, scaled down to the card; its scroll is held within the one section,
   its nav is hidden, its links are inert, and the deck's keys still reach the deck. Loaded on arrival, emptied on leave. */
function liveOpen(slide) {
  for (const box of $$('[data-live]', slide)) {
    if (box.firstChild) continue;
    const W = Number(box.dataset.liveW) || 1440;
    const f = document.createElement('iframe');
    f.title = 'Section du site'; f.tabIndex = -1;
    f.style.width = `${W}px`;
    const fit = () => { const k = box.clientWidth / W; f.style.height = `${box.clientHeight / k}px`; f.style.transform = `scale(${k})`; };
    fit(); new ResizeObserver(fit).observe(box);
    f.addEventListener('load', () => {
      const w = f.contentWindow, d = w.document;
      const st = d.createElement('style');
      st.textContent = 'html{scroll-behavior:auto!important;scrollbar-width:none}html::-webkit-scrollbar{display:none}.nav,.menu,.skip,.proto-bar{display:none!important}';
      d.head.append(st);
      const sec = d.getElementById(box.dataset.liveSection);
      if (!sec) return;
      const range = () => { const top = sec.getBoundingClientRect().top + w.scrollY; return [top, Math.max(top, top + sec.offsetHeight - w.innerHeight)]; };
      const clampTo = (y) => { const [a, b] = range(); w.scrollTo(0, Math.min(b, Math.max(a, y))); };
      clampTo(0);
      w.addEventListener('wheel', (e) => { e.preventDefault(); clampTo(w.scrollY + e.deltaY); box.parentElement.classList.add('is-used'); }, { passive: false });
      w.addEventListener('scroll', () => { const [a, b] = range(); if (w.scrollY < a - 1 || w.scrollY > b + 1) clampTo(w.scrollY); }, { passive: true });
      d.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); }, true);
      w.addEventListener('keydown', (e) => document.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true })));
      box.classList.add('is-ready');
    });
    f.src = box.dataset.live;
    box.append(f);
  }
}
function liveClose(slide) {
  for (const box of $$('[data-live]', slide)) { box.classList.remove('is-ready'); box.textContent = ''; box.parentElement.classList.remove('is-used'); }
}

/* warm the next slide's images so its plates appear at once */
const warmed = new Set();
function warm(slide) {
  if (!slide) return;
  for (const c of $$('canvas[data-plate]', slide)) {
    const src = IMAGES[c.dataset.plate] || c.dataset.plate;
    if (src && !warmed.has(src)) { warmed.add(src); const i = new Image(); i.src = src; }
  }
}

/* ─────────────────────────── compare ─────────────────────────── */
for (const cmp of $$('[data-cmp]')) {
  const mini = cmp.classList.contains('cmp--mini');
  if (mini) cmp.style.setProperty('--x', '0%');
  const at = (e) => { const r = cmp.getBoundingClientRect(); return Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)); };
  let drag = false;
  cmp.addEventListener('pointerdown', (e) => { drag = true; cmp.classList.remove('is-sweep'); cmp.style.setProperty('--x', `${at(e)}%`); cmp.setPointerCapture(e.pointerId); });
  cmp.addEventListener('pointerup', () => { drag = false; });
  cmp.addEventListener('pointermove', (e) => {
    if (!mini && !drag) return;
    cmp.classList.remove('is-sweep'); cmp.style.setProperty('--x', `${at(e)}%`);
  });
  if (mini) cmp.addEventListener('pointerleave', () => { drag = false; cmp.classList.add('is-sweep'); cmp.style.setProperty('--x', '0%'); });
}
function sweep(slide) {
  for (const cmp of $$('[data-sweep]', slide)) {
    cmp.classList.remove('is-sweep'); cmp.style.setProperty('--x', '100%');
    if (reduced) { cmp.style.setProperty('--x', '50%'); continue; }
    requestAnimationFrame(() => requestAnimationFrame(() => { cmp.classList.add('is-sweep'); cmp.style.setProperty('--x', '50%'); }));
  }
}

/* ─────────────────────────── generator ─────────────────────────── */
/* The rules of the engraving tool (engraving-live): every image gets the tool's default plate, the same for all.
   No ink or paper choice: every image is printed in the house ink on the house paper. */
const GEN_SOURCES = [
  ['assets/img/anneau.jpg', 'L’anneau', {}],
  ['assets/img/crossing-2.jpg', 'A — Crossing', {}],
  ['assets/img/digue.jpg', 'B — La digue', {}],
  ['aegean-vault', 'C — Vault', {}],
  ['assets/img/dome-2.jpg', 'Le dôme', {}],
  ['lab-gate', 'Le pont', {}],
  ['training-hall', 'La nef', {}],
];
const SLIDERS = [
  ['spacing', 'Espacement', 1.5, 10, 0.1],
  ['lineWeight', 'Épaisseur', 40, 160, 1],
  ['angle', 'Angle', -90, 90, 1],
  ['flow', 'Suivi des formes', 0, 150, 1],
  ['crosshatch', 'Contre-tailles', 0, 100, 1],
  ['guilloche', 'Guilloché', 0, 100, 1],
  ['patternScale', 'Taille du guilloché', 40, 250, 1],
  ['exposure', 'Exposition', -1, 1, 0.01],
  ['contrast', 'Contraste', 0.5, 2, 0.01],
  ['accentStrength', 'Accent cuivre', 0, 100, 1],
  ['speed', 'Vitesse', 0, 4, 0.05, 'motion'],
];
const GEN = {
  i: 0, playing: true, params: {}, motion: { ...DEFAULT_MOTION },
  src() { const k = GEN_SOURCES[this.i][0]; return IMAGES[k] || k; },
  base() { return { ...DEFAULT_PARAMS, ...GEN_SOURCES[this.i][2] }; },
  fx() { return $('#gen-plate canvas')?._fx; },
};
GEN.params = GEN.base();
{
  const srcs = $('#gen-srcs');
  srcs.innerHTML = GEN_SOURCES.map(([key, label], i) => `<button type="button" aria-pressed="${i === GEN.i}" title="${label}" data-i="${i}"><img src="${IMAGES[key] || key}" alt="${label}" loading="lazy"></button>`).join('');

  const box = $('#gen-sliders');
  box.innerHTML = SLIDERS.map(([key, label, a, b, step]) => `<label class="sl"><span>${label}</span><input type="range" min="${a}" max="${b}" step="${step}" data-k="${key}"><output></output></label>`).join('');
  const sync = () => {
    for (const input of $$('input', box)) {
      const key = input.dataset.k; const isMotion = SLIDERS.find((s) => s[0] === key)[5];
      const v = isMotion ? GEN.motion[key] : GEN.params[key];
      input.value = v; input.nextElementSibling.textContent = String(+Number(v).toFixed(2)).replace('.', ',');
    }
  };
  box.addEventListener('input', (e) => {
    const input = e.target; const key = input.dataset.k; const v = Number(input.value);
    const isMotion = SLIDERS.find((s) => s[0] === key)[5];
    if (isMotion) { GEN.motion[key] = v; GEN.fx()?.setMotion({ [key]: v }); } else { GEN.params[key] = v; GEN.fx()?.set({ [key]: v }); }
    input.nextElementSibling.textContent = String(+v.toFixed(2)).replace('.', ',');
  });
  sync();

  srcs.addEventListener('click', async (e) => {
    const btn = e.target.closest('button'); if (!btn) return;
    GEN.i = Number(btn.dataset.i);
    $$('button', srcs).forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
    GEN.params = GEN.base(); sync();
    $('#gen-tag').textContent = GEN_SOURCES[GEN.i][1];
    $('#gen-plate img').src = GEN.src();
    const fx = GEN.fx(); if (!fx) return;
    fx.set({ ...GEN.params });
    await fx.setSource(GEN.src());
  });
  const play = $('#gen-play');
  play.addEventListener('click', () => {
    const fx = GEN.fx(); GEN.playing = !GEN.playing;
    if (fx) GEN.playing ? fx.play() : fx.pause();
    play.textContent = GEN.playing ? 'Pause' : 'Lecture';
  });
  const orig = $('#gen-orig'); const plate = $('#gen-plate');
  const on = () => plate.classList.add('is-orig'); const off = () => plate.classList.remove('is-orig');
  orig.addEventListener('pointerdown', on); orig.addEventListener('pointerup', off); orig.addEventListener('pointerleave', off);
  orig.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); on(); } });
  orig.addEventListener('keyup', off);
  $('#gen-reset').addEventListener('click', () => {
    GEN.motion = { ...DEFAULT_MOTION };
    GEN.params = GEN.base(); sync();
    GEN.fx()?.set({ ...GEN.params }).setMotion({ ...GEN.motion });
  });
}

/* ─────────────────────────── motion slide ─────────────────────────── */
const MOTION_ROWS = [
  ['speed', 'Vitesse', 'Échelle de temps générale. 0 fige la planche.'],
  ['undulation', 'Ondulation', 'Une houle lente qui traverse les traits.'],
  ['drift', 'Glissement', 'Les traits glissent doucement sur la planche.'],
  ['sway', 'Balancement', 'Le suivi des formes respire autour des volumes.'],
  ['guillocheTravel', 'Guilloché', 'Les ondes du guilloché voyagent.'],
  ['breath', 'Respiration', 'L’épaisseur des traits suit la lumière.'],
];
function showMotion() {
  const m = MOTION_SETS[motionSet];
  $('#mspecs').innerHTML = MOTION_ROWS.map(([key, label, text]) => `<div><dt class="mono mono--s">${label}</dt><dd>${text}</dd><span class="v">${String(+m[key].toFixed(3)).replace('.', ',')}</span></div>`).join('');
}
showMotion();
for (const b of $$('[data-mset]')) {
  b.addEventListener('click', () => {
    motionSet = b.dataset.mset;
    $$('[data-mset]').forEach((x) => { const on = x === b; x.setAttribute('aria-pressed', String(on)); x.classList.toggle('btn--solid', on); });
    showMotion();
    const fx = $('[data-motion-set]')?._fx;
    if (fx) { fx.setMotion({ ...MOTION_SETS[motionSet] }); if (!reduced) fx.play(); }
  });
}

/* ─────────────────────────── footer scene ─────────────────────────── */
const scene = $('#scene');
const SPEEDS = [['.scene__sky', -0.22], ['.scene__mid', -0.07], ['.scene__fore', 0.12]];
let sceneRaf = 0; let sceneT0 = 0; let py = 0; let pyT = 0;
scene.addEventListener('pointermove', (e) => { const r = scene.getBoundingClientRect(); pyT = ((e.clientY - r.top) / r.height) * 2 - 1; });
scene.addEventListener('pointerleave', () => { pyT = 0; });
function sceneLoop(now) {
  if (!sceneT0) sceneT0 = now;
  const t = reduced ? 1 : ease((now - sceneT0) / 5200);
  py += (pyT - py) * 0.06;
  for (const [sel, kk] of SPEEDS) {
    let o = kk * (1 - t) + kk * py * 0.9;
    if (sel === '.scene__fore') o = Math.max(0, o); // the ground is locked: the foreground may sink below the frame, never lift above its bottom edge
    $(sel, scene).style.setProperty('--o', o.toFixed(4));
  }
  sceneRaf = requestAnimationFrame(sceneLoop);
}
function sceneStart() { scene.style.setProperty('--W', `${scene.clientWidth}px`); sceneT0 = 0; py = pyT = 0; cancelAnimationFrame(sceneRaf); sceneRaf = requestAnimationFrame(sceneLoop); }
function sceneStop() { cancelAnimationFrame(sceneRaf); sceneRaf = 0; }

/* ─────────────────────────── sky: day → dusk → night, scrolled ─────────────────────────── */
/* The same ground as the V4 cylinder: four stops, the same timing against the scroll, the same text hand-over. */
{
  const sky = $('#sky');
  if (sky) {
    const box = $('#sky-scroll', sky), list = $('.sky__list', sky), lis = [...list.children], N = lis.length, RAD = Math.PI / 180;
    const AT = [0, 0.3, 0.62, 1], PAPER = ['#F9E6CF', '#F2BE95', '#6B5A85', '#093252'];
    const via = (t) => { let i = 0; while (i < AT.length - 2 && t > AT[i + 1]) i++; return mixHex(PAPER[i], PAPER[i + 1], span(t, AT[i], AT[i + 1])); };
    const TURN = 0.03 + 0.94 * ((N / 2) / (N - 1)); // the dusk turn falls at the middle sentence, as on the site
    box.style.setProperty('--steps', String(N - 1));
    let R = 395, step = 20, on = -1;
    const draw = () => {
      const max = box.scrollHeight - box.clientHeight; const p = max > 0 ? box.scrollTop / max : 0;
      const n = 0.36 * smooth(span(p, 0.26, TURN - 0.03)) + 0.3 * smooth(span(p, TURN - 0.03, TURN + 0.03)) + 0.34 * smooth(span(p, TURN + 0.03, 0.9));
      box.style.setProperty('--sky-paper', via(n));
      box.style.setProperty('--sky-text', mixHex('#093252', '#F3E9D7', smooth(span(n, 0.45, 0.57))));
      sky.style.setProperty('--n', n.toFixed(4));
      const x = span(p, 0.03, 0.97) * (N - 1), i = Math.min(N - 2, Math.floor(x)), f = x - i;
      list.style.transform = `translateZ(${-R}px) rotateX(${((i + 0.35 * f + 0.65 * smooth(f)) * step).toFixed(3)}deg)`;
      const k = Math.round(x);
      if (k !== on) { on = k; lis.forEach((li, j) => li.classList.toggle('is-on', j === k)); }
      sky.classList.toggle('is-scrolled', p > 0.01);
    };
    const lay = () => {
      const vh = box.clientHeight; if (!vh) return;
      R = Math.round(Math.min(0.59 * vh, 660));
      const need = Math.max(...lis.map((li) => li.offsetHeight)) * 0.96 + 26;
      step = 12;
      while (step < 40 && (R * Math.sin(step * RAD) * 2.1) / (3.1 - Math.cos(step * RAD)) < need) step++;
      box.style.setProperty('--persp', `${Math.round(2.1 * R)}px`);
      lis.forEach((li, j) => { const w = j * step * RAD; li.style.transform = `translate(-50%, -50%) translate3d(0, ${(Math.sin(w) * R).toFixed(1)}px, ${(Math.cos(w) * R).toFixed(1)}px) rotateX(${-j * step}deg)`; });
      draw();
    };
    box.addEventListener('scroll', draw, { passive: true });
    const slide = sky.closest('.slide');
    slide.addEventListener('mounted', () => { box.scrollTop = 0; lay(); });
    document.fonts?.ready.then(lay);
    lay();
  }
}

/* ─────────────────────────── navigation ─────────────────────────── */
const count = $('#count');
const progress = $('#progress');
let cur = -1;
const leaving = new Map(); // slide → timer
const DARK = new Set(['carbon', 'prussian', 'night']);

function go(n, { instant = false } = {}) {
  n = Math.max(0, Math.min(N - 1, n));
  if (n === cur) return;
  const prev = slides[cur];
  // anything still on its way out is finished now: at most two slides hold plates at a time
  for (const [s, t] of leaving) { clearTimeout(t); s.classList.remove('is-leaving'); unmount(s); leaving.delete(s); }
  if (prev) {
    prev.classList.remove('is-on');
    prev.classList.add('is-leaving');
    if (prev.contains(scene)) sceneStop();
    leaving.set(prev, setTimeout(() => { prev.classList.remove('is-leaving'); unmount(prev); leaving.delete(prev); }, instant ? 0 : 900));
  }
  cur = n;
  const s = slides[n];
  s.classList.add('is-on');
  const tone = s.dataset.tone;
  chrome.dataset.ui = s.dataset.ui || (DARK.has(tone) ? 'dark' : 'light');
  count.textContent = `${String(n + 1).padStart(2, '0')} / ${N}`;
  progress.style.setProperty('--prog', ((n + 1) / N).toFixed(4));
  history.replaceState(null, '', `#${n + 1}`);
  $$('#index-list a').forEach((a, i) => a.setAttribute('aria-current', String(i === n)));
  setTimeout(() => { if (cur === n) { mount(s); warm(slides[n + 1]); } }, instant ? 0 : 140);
  if (s.querySelector('.construct')) document.fonts.ready.then(() => requestAnimationFrame(drawConstruction));
  sweep(s);
  if (s.contains(scene)) sceneStart();
  if (s.querySelector('[data-mset]')) showMotion();
}
const next = () => go(cur + 1);
const prev = () => go(cur - 1);

$('#next').addEventListener('click', next);
$('#prev').addEventListener('click', prev);

/* index */
const index = $('#index');
$('#index-list').innerHTML = slides.map((s, i) => `<li><a href="#${i + 1}" data-n="${i}" class="${'div' in s.dataset ? 'is-div' : ''}"><span class="mono">${String(i + 1).padStart(2, '0')}</span><span>${s.dataset.title}</span></a></li>`).join('');
const toggleIndex = (open = !index.classList.contains('is-open')) => index.classList.toggle('is-open', open);
$('#open-index').addEventListener('click', () => toggleIndex(true));
index.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-n]'); if (!a) { if (e.target === index) toggleIndex(false); return; }
  e.preventDefault(); toggleIndex(false); go(Number(a.dataset.n));
});

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const inField = e.target.closest?.('input, select, textarea');
  if (e.key === 'Escape') { toggleIndex(false); return; }
  if (e.key === 'g' || e.key === 'G') { toggleIndex(); return; }
  if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); return; }
  if (index.classList.contains('is-open')) return;
  if (inField && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
  if (['ArrowRight', 'PageDown', ' ', 'ArrowDown'].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(e.key)) { e.preventDefault(); prev(); }
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(N - 1);
});

/* symbol before / after: each note toggles its own marks on the plate (click, or keys 1–4) */
const SD = $('.s-symdiff');
function sdSet(n, on) {
  const btn = $(`.sd-t[data-note="${n}"]`, SD); const g = $(`.sd-g[data-note="${n}"]`, SD);
  on = on ?? btn.getAttribute('aria-pressed') !== 'true';
  btn.setAttribute('aria-pressed', String(on)); g?.classList.toggle('is-on', on);
}
if (SD) {
  $$('.sd-t', SD).forEach((b) => b.addEventListener('click', () => sdSet(b.dataset.note)));
  // the marks are on by default each time the slide opens; the buttons then hide or show them one by one
  SD.addEventListener('mounted', () => { for (const n of [1, 2, 3, 4]) sdSet(n, true); });
  for (const n of [1, 2, 3, 4]) sdSet(n, true);
  addEventListener('keydown', (e) => {
    if (slides[cur] !== SD || e.metaKey || e.ctrlKey || e.altKey || index.classList.contains('is-open')) return;
    if (/^[1-4]$/.test(e.key)) sdSet(e.key);
  });
}

/* swipe, outside the interactive pieces */
let sx = null;
stage.addEventListener('pointerdown', (e) => { sx = e.target.closest('[data-cmp], .gen, .scene, button, input') ? null : [e.clientX, e.clientY]; });
stage.addEventListener('pointerup', (e) => {
  if (!sx) return;
  const dx = e.clientX - sx[0]; const dy = e.clientY - sx[1]; sx = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) (dx < 0 ? next : prev)();
});

addEventListener('hashchange', () => { const n = parseInt(location.hash.slice(1), 10); if (n) go(n - 1); });

fit();
const start = parseInt(location.hash.slice(1), 10);
go(Number.isFinite(start) && start > 0 ? start - 1 : 0, { instant: true });
document.fonts.ready.then(() => { if (slides[cur].querySelector('.construct')) drawConstruction(); });
