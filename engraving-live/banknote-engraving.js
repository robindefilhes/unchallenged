/**
 * Banknote Engraving — live
 * ---------------------------------------------------------------------------
 * A WebGL2 reconstruction of the "Banknote Engraving" Figma effect used in the
 * Unchallenged image studio, with a slow, living motion layered on top.
 *
 * The engraving is procedural: nothing is redrawn, the source image only
 * drives line weight, contour flow and the colour accent. Parameter names and
 * units are the ones of the Figma effect, so values can be copied across.
 *
 *   import { BanknoteEngraving } from './banknote-engraving.js';
 *   const fx = new BanknoteEngraving(canvas, { src: 'img/passage.png' });
 *   fx.set({ spacing: 3.5, angle: 12 });
 *   fx.setMotion({ speed: 1 });
 *
 * Zero dependencies. The source can be an image URL, <img>, <video> or <canvas>.
 */

/* ── Parameters of the Figma effect (same names, same units) ─────────────── */
export const DEFAULT_PARAMS = {
  ink: '#093252', // Main ink
  paper: '#F9E6CF', // Paper colour
  preserveHue: true, // Preserve selected hue
  hue: 29, // Selected hue (deg)
  tolerance: 40, // Hue tolerance (deg)
  feather: 26, // Hue feather (deg)
  minSaturation: 15, // Minimum saturation (%)
  accentStrength: 90, // Accent strength (%)
  shadowProtection: 64, // Keep shadows in main ink (%)
  accentMode: 'custom', // 'custom' (accent ink below) | 'printed' (ink mixed from the image's own hue) | 'original'
  accent: '#C57848', // Custom accent ink
  maskPreview: false, // Preview selected hue mask
  spacing: 3.5, // Engraving spacing (1/1000 of the frame height)
  lineWeight: 99, // Line weight (%)
  angle: 12, // Engraving angle (deg)
  flow: 44, // Contour flow (%)
  detail: 1.16, // Local detail
  crosshatch: 48, // Shadow crosshatch (%)
  stipple: 30, // Highlight stipple (%)
  guilloche: 100, // Guilloche strength (%)
  placement: 'upper', // 'upper' (upper smooth regions) | 'smooth' | 'all'
  patternExtent: 72, // Upper region extent (%)
  patternScale: 86, // Guilloche scale
  curvature: 132, // Guilloche curvature
  guillocheAngle: -8, // Guilloche rotation (deg) — not a Figma control; -8 is the tilt measured in the Figma render
  exposure: -0.1,
  contrast: 1.08,
  gamma: 0.88,
  grain: 20, // Paper grain (%)
  wear: 8, // Ink wear (%)
  amount: 100, // Effect amount (%)
};

/* ── Motion: what makes the plate "alive". All values are gentle by design ─ */
export const DEFAULT_MOTION = {
  speed: 1, // Global time scale. 0 freezes the plate.
  undulation: 0.55, // Slow swell travelling through the lines (in line periods)
  drift: 0.012, // Lines sliding across the plate (periods per second)
  sway: 0.14, // Contour flow breathing around the forms (0–1)
  guillocheTravel: 0.1, // Guilloche waves travelling (radians per second)
  breath: 0.35, // Line weight breathing with the light (0–1)
};

/* ── The six studio plates, with the values set in Figma ─────────────────── */
export const PRESETS = {
  crossing: { spacing: 4.4, lineWeight: 101, angle: 12, guilloche: 72, flow: 58, detail: 0.94, crosshatch: 59, patternScale: 105, patternExtent: 61, curvature: 98, exposure: 0.43, contrast: 1.02, gamma: 0.74, minSaturation: 9 },
  watch: { spacing: 3.3, lineWeight: 93, angle: 11, guilloche: 72, flow: 75, detail: 1.32, crosshatch: 40, patternScale: 82, patternExtent: 61, curvature: 98, exposure: 0.12, contrast: 1.04, gamma: 0.71, minSaturation: 21 },
  vault: { spacing: 4.1, lineWeight: 100, angle: 8, guilloche: 60, flow: 58, detail: 0.94, crosshatch: 51, patternScale: 105, patternExtent: 61, curvature: 98, exposure: 0.35, contrast: 1.02, gamma: 0.74, minSaturation: 9 },
  measure: { spacing: 3.7, lineWeight: 104, angle: 4, guilloche: 96, flow: 68, detail: 0.94, crosshatch: 48, patternScale: 94, patternExtent: 61, curvature: 98, exposure: -0.18, contrast: 1.08, gamma: 0.92, minSaturation: 15 },
  passage: { spacing: 3.5, lineWeight: 99, angle: 12, guilloche: 100, flow: 44, detail: 1.16, crosshatch: 48, patternScale: 86, patternExtent: 72, curvature: 132, exposure: -0.1, contrast: 1.08, gamma: 0.88, minSaturation: 15 },
  array: { spacing: 3.9, lineWeight: 101, angle: 7, guilloche: 65, flow: 61, detail: 1.16, crosshatch: 48, patternScale: 86, patternExtent: 72, curvature: 132, exposure: 0.04, contrast: 1.08, gamma: 0.8, minSaturation: 9 },
};

/* ── Shaders ─────────────────────────────────────────────────────────────── */

const VERT = /* glsl */ `#version 300 es
void main() {
  // One oversized triangle covering the viewport.
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/* Pre-filter: builds the "soft" map the engraving reads its structure from.
   R = lightly blurred luminance (local detail reference)
   G = widely blurred luminance (contour flow field)
   B = local detail energy (where the image is smooth enough for guilloche) */
const PREP = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uSrc;
uniform vec2 uSize;
uniform vec2 uDir;      // blur step, in texels
uniform int uMode;      // 0 init from source, 1 blur, 2 detail energy
uniform vec3 uMask;     // channels the blur applies to
out vec4 o;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  if (uMode == 0) {
    float l = luma(textureLod(uSrc, uv, 1.0).rgb);
    o = vec4(l, l, 0.0, 1.0);
    return;
  }
  vec4 c = texture(uTex, uv);
  if (uMode == 2) {
    float l = luma(textureLod(uSrc, uv, 0.0).rgb);
    o = vec4(c.r, c.g, clamp(abs(l - c.g) * 4.0, 0.0, 1.0), 1.0);
    return;
  }
  // 17-tap Gaussian, sigma = 4 steps.
  vec3 acc = c.rgb * 0.0997;
  float w[8] = float[8](0.0966, 0.0880, 0.0753, 0.0605, 0.0456, 0.0323, 0.0215, 0.0134);
  float tot = 0.0997;
  for (int i = 0; i < 8; i++) {
    vec2 d = uDir * float(i + 1) / uSize;
    acc += (texture(uTex, uv + d).rgb + texture(uTex, uv - d).rgb) * w[i];
    tot += 2.0 * w[i];
  }
  acc /= tot;
  o = vec4(mix(c.rgb, acc, uMask), 1.0);
}`;

const FRAG = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D uImg;
uniform sampler2D uSoft;
uniform vec2 uRes;        // drawing buffer size (px)
uniform vec2 uCover;      // cover-fit scale of the image
uniform vec2 uCenter;     // point of the image at the centre of the canvas (0.5, 0.5 unless a view is set)
uniform float uUnit;      // device px per design unit (frame height = 1000 units)
uniform float uTime;

uniform vec3 uInk, uPaper, uAccent;
uniform float uPreserveHue, uHue, uTolerance, uFeather, uMinSat, uAccentStrength, uShadowProt;
uniform int uAccentMode;  // 0 custom, 1 printed, 2 original
uniform float uMaskPreview;
uniform float uSpacing, uLineWeight, uAngle, uFlow, uDetail, uCross, uStipple;
uniform float uGuilloche, uExtent, uPatternScale, uCurvature, uGuillocheAngle;
uniform int uPlacement;   // 0 upper smooth, 1 smooth, 2 all
uniform float uExposure, uContrast, uGamma, uGrain, uWear, uAmount;

uniform float uUndulation, uDrift, uSway, uTravel, uBreath;

out vec4 outColor;

const float TAU = 6.28318530718;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x),
             mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}

/* A slow swell: a handful of long waves with unrelated headings and tempos.
   Smooth everywhere, never repeats visibly, and costs almost nothing. */
float swell(vec2 q, float t) {
  float s = 0.0;
  s += sin(dot(q, vec2(0.0031, 0.0052)) + t * 0.110);
  s += sin(dot(q, vec2(-0.0047, 0.0026)) - t * 0.083 + 1.7) * 0.8;
  s += sin(dot(q, vec2(0.0019, -0.0071)) + t * 0.061 + 4.1) * 0.6;
  s += sin(dot(q, vec2(0.0083, 0.0034)) - t * 0.137 + 2.3) * 0.35;
  return s / 2.75;
}

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}

/* One family of engraved lines. v is the line phase (one line per unit),
   t the line thickness as a fraction of the period. Anti-aliased from the
   screen-space derivative, and resolved to flat tone when lines get too
   fine to draw (so it never aliases into moire). */
float engrave(float v, float t) {
  float w = fwidth(v);
  float d = abs(fract(v) - 0.5);
  float e = 0.5 * t;
  float a = 0.7 * w;
  float line = 1.0 - smoothstep(e - a, e + a, d);
  line *= smoothstep(0.0, 0.05, t);
  return mix(line, t, smoothstep(0.45, 0.8, w));
}

void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 suv = fc / uRes;
  vec2 uv = (suv - 0.5) * uCover + uCenter;
  vec2 q = fc / uUnit;                       // design units
  float t = uTime;

  vec3 src = texture(uImg, uv).rgb;
  vec3 soft = texture(uSoft, uv).rgb;        // detail ref, flow field, detail energy
  vec3 tint = textureLod(uImg, uv, 1.5).rgb; // calm colour, for the hue selection

  /* ── Tone ── */
  float L = luma(src);
  L += (L - soft.r) * uDetail;
  L *= exp2(uExposure);
  L = (L - 0.5) * uContrast + 0.5;
  L = pow(clamp(L, 0.0, 1.0), uGamma);
  float sw = swell(q, t);
  float sw2 = swell(q.yx * 1.31 + 517.0, t * 0.83 + 9.0);
  L = clamp(L + uBreath * 0.045 * sw2, 0.0, 1.0);
  float D = 1.0 - L;                          // darkness = ink demand
  D *= mix(0.90, 1.0, smoothstep(0.2, 0.6, D)); // highlights print a touch lighter (measured)

  /* ── Line fields ── */
  float a1 = radians(uAngle);
  float a2 = a1 + radians(61.5);              // crosshatch sits 61.5 deg off the main lines
  vec2 n1 = vec2(sin(a1), cos(a1));
  vec2 n2 = vec2(sin(a2), cos(a2));

  float flow = uFlow * 3.2 * (soft.g - 0.5) * (1.0 + uSway * sw2);
  float v1 = dot(q, n1) / uSpacing + flow + uUndulation * sw + t * uDrift;
  float v2 = dot(q, n2) / uSpacing + flow * 0.45 - uUndulation * 0.6 * sw2 - t * uDrift * 0.6;

  /* ── Where the guilloche lives: calm, light regions ── */
  float calm = 1.0 - smoothstep(0.05, 0.22, soft.b);
  float upper = 1.0 - smoothstep(0.22 * uExtent, 0.74 * uExtent, suv.y);
  float gMask = uGuilloche;
  if (uPlacement == 0) gMask *= calm * upper;
  else if (uPlacement == 1) gMask *= calm;
  gMask *= 1.0 - smoothstep(0.45, 0.75, D);

  /* ── Weights: crosshatch grows in the shadows, the main line takes the
        rest so that the printed tone equals the image tone. ── */
  float shade = smoothstep(0.30, 0.82, D);
  float t2 = uCross * mix(0.19, 0.66, shade);
  float o2 = mix(0.55, 1.0, shade);
  float c2 = t2 * o2;
  float c3 = 0.11 * 0.7 * gMask;             // what the guilloche already prints
  float need = 1.0 - (1.0 - D) / ((1.0 - c2) * (1.0 - c3));
  // Fine lines are bitten less deeply: they print lighter, so they are cut wider.
  float o1 = mix(0.42, 1.0, smoothstep(0.10, 0.50, need));
  float t1 = clamp(need / o1 * uLineWeight, 0.0, 0.9);
  // Hairlines survive in the highlights, as on a real plate.
  t1 = max(t1, 0.10 * uLineWeight * smoothstep(0.02, 0.12, D));
  // Stipple: highlights are beaded along the line rather than drawn solid.
  t1 *= 1.0 + uStipple * 0.9 * (1.0 - shade) * cos(TAU * v2);

  float ink1 = engrave(v1, t1) * o1;
  float ink2 = engrave(v2, t2) * o2;

  /* ── Guilloche: one family of interlaced waves ── */
  float ga = radians(uGuillocheAngle);
  vec2 gq = vec2(q.x * cos(ga) - q.y * sin(ga), q.x * sin(ga) + q.y * cos(ga));
  float gPeriod = uPatternScale * 0.083;
  float gLambda = uPatternScale * 0.78;
  float gAmp = uCurvature * 0.0125;
  float wph = TAU * gq.y / gLambda + 1.25 * sin(TAU * gq.x / (gLambda * 3.3) + 0.6) + t * uTravel;
  float v3 = gq.x / gPeriod + gAmp * sin(wph) + 0.22 * gAmp * sin(wph * 0.5 + 1.9 - t * uTravel * 0.37) + flow * 0.25;
  float ink3 = engrave(v3, 0.11) * 0.7 * gMask;

  float cov = 1.0 - (1.0 - ink1) * (1.0 - ink2) * (1.0 - ink3);

  /* ── Ink wear and paper grain (static: paper does not move) ── */
  float blotch = vnoise(q * 0.012) * 0.65 + vnoise(q * 0.045 + 31.0) * 0.35;
  cov *= 1.0 - uWear * 1.1 * smoothstep(0.50, 0.90, blotch);
  float fibre = hash12(floor(fc)) - 0.5;
  float tooth = vnoise(q * 0.6) - 0.5;

  /* ── Colour accent: keep one hue of the image as a second printed ink ── */
  vec3 hsv = rgb2hsv(tint);
  float dh = abs(mod(hsv.x * 360.0 - uHue + 180.0, 360.0) - 180.0);
  float sel = 1.0 - smoothstep(uTolerance, uTolerance + uFeather + 0.001, dh);
  sel *= smoothstep(uMinSat, uMinSat + 0.07, hsv.y);
  // Shadows stay in the main ink: the accent only takes the lit side of a form.
  float keep = smoothstep(0.06 * uShadowProt, 0.06 * uShadowProt + 0.30, L + 0.45 * (hsv.y - uMinSat));
  // Two plates, not a wash: push the selection towards one ink or the other.
  float acc = smoothstep(0.15, 0.70, sel * keep) * uPreserveHue * uAccentStrength;

  vec3 accentInk = uAccent;
  if (uAccentMode == 1) accentInk = hsv2rgb(vec3(hsv.x, 0.61, 0.76));
  else if (uAccentMode == 2) accentInk = tint;
  vec3 ink = mix(uInk, accentInk, acc);

  vec3 paper = uPaper * (1.0 + uGrain * (0.10 * fibre + 0.08 * tooth));
  vec3 col = mix(paper, ink, clamp(cov, 0.0, 1.0));
  col = mix(src, col, uAmount);
  col = mix(col, vec3(sel), uMaskPreview);

  outColor = vec4(col, 1.0);
}`;

/* ── Helpers ─────────────────────────────────────────────────────────────── */

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function compile(gl, type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`BanknoteEngraving: shader compile failed\n${log}`);
  }
  return s;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(`BanknoteEngraving: program link failed\n${gl.getProgramInfoLog(p)}`);
  }
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  return { p, u: uniforms };
}

const ACCENT_MODES = { custom: 0, printed: 1, original: 2 };
const PLACEMENTS = { upper: 0, smooth: 1, all: 2 };

/* ── The effect ──────────────────────────────────────────────────────────── */

export class BanknoteEngraving {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} [options]
   * @param {string|HTMLImageElement|HTMLVideoElement|HTMLCanvasElement} [options.src]
   * @param {object} [options.params]   Figma effect parameters (see DEFAULT_PARAMS)
   * @param {object} [options.motion]   Motion parameters (see DEFAULT_MOTION)
   * @param {number} [options.maxDpr=2] Device pixel ratio cap
   * @param {number} [options.minPitch=4.2] Finest line period allowed, in device px.
   *        Below this the plate is scaled up instead of turning to mush.
   * @param {number|null} [options.pitch=null] Fixed size of a design unit in CSS px.
   *        Leave null to scale with the element (1000 units = its height), as in Figma.
   * @param {boolean} [options.autoplay=true]
   * @param {boolean} [options.respectReducedMotion=true]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.params = { ...DEFAULT_PARAMS, ...(options.params || {}) };
    this.motion = { ...DEFAULT_MOTION, ...(options.motion || {}) };
    this.maxDpr = options.maxDpr ?? 2;
    this.minPitch = options.minPitch ?? 4.2;
    this.pitch = options.pitch ?? null;
    this.time = options.time ?? 0;
    this.view = options.view ?? null;
    this.playing = false;
    this._visible = true;
    this._ready = false;
    this._raf = 0;
    this._last = 0;
    this._imgSize = [1, 1];
    this._video = null;

    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: !!options.preserveDrawingBuffer,
    });
    if (!gl) throw new Error('BanknoteEngraving: WebGL2 is not available');
    this.gl = gl;

    this._main = program(gl, VERT, FRAG);
    this._prep = program(gl, VERT, PREP);
    this._vao = gl.createVertexArray();

    this._img = gl.createTexture();
    this._soft = [this._target(), this._target()];

    this._reduced =
      (options.respectReducedMotion ?? true) &&
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches;

    this._onResize = () => this.resize();
    this._ro = typeof ResizeObserver === 'function' ? new ResizeObserver(this._onResize) : null;
    this._ro?.observe(canvas);
    this._io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(([e]) => {
            this._visible = e.isIntersecting;
            if (this._visible && this.playing) this._kick();
          })
        : null;
    this._io?.observe(canvas);
    this._onVisibility = () => {
      if (!document.hidden && this.playing) this._kick();
    };
    document.addEventListener('visibilitychange', this._onVisibility);

    this._tick = this._tick.bind(this);
    this.resize();

    this.ready = options.src ? this.setSource(options.src) : Promise.resolve(this);
    if ((options.autoplay ?? true) && !this._reduced) this.play();
  }

  /* Update effect parameters. Accepts any subset of DEFAULT_PARAMS. */
  set(params) {
    Object.assign(this.params, params);
    this._invalidate();
    return this;
  }

  /* Update motion parameters. Accepts any subset of DEFAULT_MOTION. */
  setMotion(motion) {
    Object.assign(this.motion, motion);
    this._invalidate();
    return this;
  }

  /* Swap the source. Resolves once the first frame has been drawn. */
  async setSource(src) {
    let el = src;
    if (typeof src === 'string') {
      el = new Image();
      el.crossOrigin = 'anonymous';
      el.decoding = 'async';
      el.src = src;
      await el.decode();
    }
    this._video = typeof HTMLVideoElement !== 'undefined' && el instanceof HTMLVideoElement ? el : null;
    this._source = el;
    this._upload();
    this._ready = true;
    this.render();
    return this;
  }

  play() {
    if (this.playing) return this;
    this.playing = true;
    this._last = 0;
    this._kick();
    return this;
  }

  pause() {
    this.playing = false;
    cancelAnimationFrame(this._raf);
    this._raf = 0;
    return this;
  }

  /* Draw one frame at an explicit time (seconds) — for stills and exports. */
  renderAt(seconds) {
    this.time = seconds;
    this.render();
    return this;
  }

  /**
   * Show a chosen part of the image instead of cover-fitting it: `{ x, y, w, h }` in fractions of the image, x / y the
   * point at the centre of the canvas, w / h the width and height shown (keep w / h in the canvas's proportions).
   * `null` returns to cover-fit.
   */
  setView(view) {
    this.view = view || null;
    this._invalidate();
    return this;
  }

  resize() {
    const { canvas } = this;
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    this._dpr = dpr;
    this._invalidate();
  }

  destroy() {
    this.pause();
    this._ro?.disconnect();
    this._io?.disconnect();
    document.removeEventListener('visibilitychange', this._onVisibility);
    const { gl } = this;
    gl.deleteTexture(this._img);
    for (const t of this._soft) {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fbo);
    }
    gl.deleteProgram(this._main.p);
    gl.deleteProgram(this._prep.p);
    gl.deleteVertexArray(this._vao);
  }

  /* ── internals ── */

  _target() {
    const { gl } = this;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { tex, fbo: gl.createFramebuffer(), w: 0, h: 0 };
  }

  _upload() {
    const { gl } = this;
    const el = this._source;
    const w = el.videoWidth || el.naturalWidth || el.width;
    const h = el.videoHeight || el.naturalHeight || el.height;
    if (!w || !h) return;
    this._imgSize = [w, h];

    gl.bindTexture(gl.TEXTURE_2D, this._img);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, el);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);

    this._prefilter(w, h);
  }

  /* Builds the soft map (see PREP). Runs once per image, every frame for video. */
  _prefilter(w, h) {
    const { gl } = this;
    const { p, u } = this._prep;
    // Work at a fixed, resolution-independent size: 512 px on the short side.
    const k = 512 / Math.min(w, h);
    const sw = Math.max(2, Math.round(w * k));
    const sh = Math.max(2, Math.round(h * k));
    for (const t of this._soft) {
      if (t.w !== sw || t.h !== sh) {
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
        t.w = sw;
        t.h = sh;
      }
    }

    gl.useProgram(p);
    gl.bindVertexArray(this._vao);
    gl.viewport(0, 0, sw, sh);
    gl.uniform2f(u.uSize, sw, sh);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this._img);
    gl.uniform1i(u.uSrc, 1);
    gl.uniform1i(u.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);

    let read = 0;
    const pass = (mode, dir, mask) => {
      const write = 1 - read;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this._soft[write].fbo);
      gl.bindTexture(gl.TEXTURE_2D, this._soft[read].tex);
      gl.uniform1i(u.uMode, mode);
      gl.uniform2f(u.uDir, dir[0], dir[1]);
      gl.uniform3f(u.uMask, mask[0], mask[1], mask[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      read = write;
    };

    // Step sizes are in soft-map texels; sigma = 4 steps. 512 texels = short side.
    pass(0, [0, 0], [0, 0, 0]); //            R = G = luminance
    pass(1, [0.45, 0], [1, 1, 0]); //         both: sigma ~0.35 % of the short side
    pass(1, [0, 0.45], [1, 1, 0]);
    pass(1, [1.5, 0], [0, 1, 0]); //          G only: sigma ~1.2 % (contour flow)
    pass(1, [0, 1.5], [0, 1, 0]);
    pass(2, [0, 0], [0, 0, 0]); //            B = |luminance - G|
    pass(1, [2.4, 0], [0, 0, 1]); //          B only: sigma ~1.9 % (calm regions)
    pass(1, [0, 2.4], [0, 0, 1]);

    this._softRead = read;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _invalidate() {
    if (!this.playing || this._reduced) this._needsFrame = true;
    if (!this._raf) this._kick();
  }

  _kick() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(this._tick);
  }

  _tick(now) {
    this._raf = 0;
    const animating = this.playing && this._visible && !document.hidden;
    if (animating) {
      if (this._last) this.time += Math.min((now - this._last) / 1000, 0.1) * this.motion.speed;
      this._last = now;
    } else {
      this._last = 0;
    }
    if (animating || this._needsFrame) {
      this._needsFrame = false;
      this.render();
    }
    if (animating) this._kick();
  }

  render() {
    if (!this._ready) return;
    const { gl, canvas, params: P, motion: M } = this;
    if (this._video && this._video.readyState >= 2) this._upload();

    const W = canvas.width;
    const H = canvas.height;
    const { p, u } = this._main;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(p);
    gl.bindVertexArray(this._vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this._img);
    gl.uniform1i(u.uImg, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this._soft[this._softRead].tex);
    gl.uniform1i(u.uSoft, 1);

    // Cover-fit, as Figma's "Fill".
    const ca = W / H;
    const ia = this._imgSize[0] / this._imgSize[1];
    let cover = ca > ia ? [1, ia / ca] : [ca / ia, 1];
    let center = [0.5, 0.5];
    if (this.view) { cover = [this.view.w, this.view.h]; center = [this.view.x, this.view.y]; } // see setView

    // Size of a design unit. Figma's effect scales with the layer:
    // 1000 units = the layer's height. Never let the period fall under minPitch.
    let unit = this.pitch ? this.pitch * this._dpr : H / 1000;
    const period = unit * P.spacing;
    if (period < this.minPitch) unit *= this.minPitch / period;

    gl.uniform2f(u.uRes, W, H);
    gl.uniform2f(u.uCover, cover[0], cover[1]);
    gl.uniform2f(u.uCenter, center[0], center[1]);
    gl.uniform1f(u.uUnit, unit);
    gl.uniform1f(u.uTime, this.time);

    gl.uniform3fv(u.uInk, hexToRgb(P.ink));
    gl.uniform3fv(u.uPaper, hexToRgb(P.paper));
    gl.uniform3fv(u.uAccent, hexToRgb(P.accent));
    gl.uniform1f(u.uPreserveHue, P.preserveHue ? 1 : 0);
    gl.uniform1f(u.uHue, P.hue);
    gl.uniform1f(u.uTolerance, P.tolerance);
    gl.uniform1f(u.uFeather, P.feather);
    gl.uniform1f(u.uMinSat, P.minSaturation / 100);
    gl.uniform1f(u.uAccentStrength, P.accentStrength / 100);
    gl.uniform1f(u.uShadowProt, P.shadowProtection / 100);
    gl.uniform1i(u.uAccentMode, ACCENT_MODES[P.accentMode] ?? 0);
    gl.uniform1f(u.uMaskPreview, P.maskPreview ? 1 : 0);
    gl.uniform1f(u.uSpacing, P.spacing);
    gl.uniform1f(u.uLineWeight, P.lineWeight / 100);
    gl.uniform1f(u.uAngle, P.angle);
    gl.uniform1f(u.uFlow, P.flow / 100);
    gl.uniform1f(u.uDetail, P.detail);
    gl.uniform1f(u.uCross, P.crosshatch / 100);
    gl.uniform1f(u.uStipple, P.stipple / 100);
    gl.uniform1f(u.uGuilloche, P.guilloche / 100);
    gl.uniform1i(u.uPlacement, PLACEMENTS[P.placement] ?? 0);
    gl.uniform1f(u.uExtent, P.patternExtent / 100);
    gl.uniform1f(u.uPatternScale, P.patternScale);
    gl.uniform1f(u.uCurvature, P.curvature);
    gl.uniform1f(u.uGuillocheAngle, P.guillocheAngle);
    gl.uniform1f(u.uExposure, P.exposure);
    gl.uniform1f(u.uContrast, P.contrast);
    gl.uniform1f(u.uGamma, P.gamma);
    gl.uniform1f(u.uGrain, P.grain / 100);
    gl.uniform1f(u.uWear, P.wear / 100);
    gl.uniform1f(u.uAmount, P.amount / 100);

    gl.uniform1f(u.uUndulation, M.undulation);
    gl.uniform1f(u.uDrift, M.drift);
    gl.uniform1f(u.uSway, M.sway);
    gl.uniform1f(u.uTravel, M.guillocheTravel);
    gl.uniform1f(u.uBreath, M.breath);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
