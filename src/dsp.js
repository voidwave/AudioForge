export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const dbToGain = (db) => Math.pow(10, db / 20);
export const gainToDb = (g) => (g > 1e-10 ? 20 * Math.log10(g) : -200);
export const semis = (s) => Math.pow(2, s / 12);

export function hashSeed(...parts) {
  let h = 2166136261;
  for (const c of parts.join('|')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}
// A repeatable random value (-1..1) for every whole number, remembered so it is only worked out once.
export function randomTrack(...parts) {
  const base = hashSeed(...parts), memo = [];
  return (i) => (memo[i] ??= (hashSeed(base, i) / 4294967296) * 2 - 1);
}
export function makeRng(seed) { // mulberry32
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.bi = () => r() * 2 - 1;
  return r;
}

// A parameter is a number, or {curve, points:[[seconds, value], ...]}.
export const isCurve = (v) => v !== null && typeof v === 'object' && Array.isArray(v.points);
export function curveAt(v, t) {
  if (!isCurve(v)) return v;
  const p = v.points;
  if (t <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) if (t < p[i][0]) return segment(p[i - 1], p[i], t, v.curve);
  return p[p.length - 1][1];
}
function segment(a, b, t, kind) {
  const x = (t - a[0]) / (b[0] - a[0] || 1e-9);
  if (kind === 'hold') return a[1];
  if (kind === 'smooth') return a[1] + (b[1] - a[1]) * x * x * (3 - 2 * x);
  if (kind === 'linear') return a[1] + (b[1] - a[1]) * x;
  // exp: equal ratios per second; falls back to a fast-then-slow bend when a value is 0 or signs differ
  if (a[1] > 0 && b[1] > 0) return a[1] * Math.pow(b[1] / a[1], x);
  const k = 5, e = (1 - Math.exp(-k * x)) / (1 - Math.exp(-k));
  return a[1] + (b[1] - a[1]) * e;
}

export function lfo(wave, phase, rnd) {
  const p = phase - Math.floor(phase);
  if (wave === 'square') return p < 0.5 ? 1 : -1;
  if (wave === 'saw') return 1 - 2 * p;
  if (wave === 'triangle') return 1 - 4 * Math.abs(p - 0.5);
  if (wave === 'random') {
    const i = Math.floor(phase), x = p * p * (3 - 2 * p);
    return rnd(i) * (1 - x) + rnd(i + 1) * x;
  }
  return Math.sin(TAU * p);
}

export function polyBlep(t, dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1; }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
  return 0;
}
export function oscSample(wave, p, dt, pw) {
  if (wave === 'sine') return Math.sin(TAU * p);
  if (wave === 'triangle') { const q = p + 0.25 - Math.floor(p + 0.25); return 1 - 4 * Math.abs(q - 0.5); }
  if (dt > 0.45) return 0;
  if (wave === 'saw') return 2 * p - 1 - polyBlep(p, dt);
  let q = p - pw; if (q < 0) q += 1;
  return (p < pw ? 1 : -1) + polyBlep(p, dt) - polyBlep(q, dt);
}

export function noiseArray(color, n, rng, density, sr) {
  const o = new Float32Array(n);
  if (color === 'pink') {
    let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0;
    for (let i = 0; i < n; i++) {
      const w = rng.bi();
      a = 0.99886 * a + w * 0.0555179; b = 0.99332 * b + w * 0.0750759; c = 0.969 * c + w * 0.153852;
      d = 0.8665 * d + w * 0.3104856; e = 0.55 * e + w * 0.5329522; f = -0.7616 * f - w * 0.016898;
      o[i] = (a + b + c + d + e + f + g + w * 0.5362) * 0.11; g = w * 0.115926;
    }
  } else if (color === 'brown') {
    let y = 0;
    for (let i = 0; i < n; i++) { y = 0.996 * y + rng.bi() * 0.06; o[i] = y; }
  } else if (color === 'crackle') {
    for (let i = 0; i < n; i++) if (rng() < density[i] / sr) o[i] = rng.bi() * (0.2 + 0.8 * rng() ** 2);
  } else for (let i = 0; i < n; i++) o[i] = rng.bi();
  return o;
}

// State-variable filter (trapezoidal). Stays stable while the cutoff moves.
export function svf(x, mode, cutoff, res, sr, slope = 12) {
  const n = x.length, o = new Float32Array(n);
  let s1 = 0, s2 = 0, lastC = -1, lastR = -1, g = 0, k = 0, a1 = 0, a2 = 0, a3 = 0;
  for (let i = 0; i < n; i++) {
    const c = cutoff[i], r = res[i];
    if (c !== lastC || r !== lastR) {
      g = Math.tan(Math.PI * clamp(c, 10, sr * 0.49) / sr); k = 2 - 1.97 * clamp(r, 0, 1);
      a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; lastC = c; lastR = r;
    }
    const v0 = x[i], v3 = v0 - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    o[i] = mode === 'lowpass' ? v2 : mode === 'highpass' ? v0 - k * v1 - v2 : mode === 'bandpass' ? k * v1 : v0 - k * v1;
  }
  return slope == 24 ? svf(o, mode, cutoff, new Float32Array(n).fill(0.1), sr, 12) : o;
}

export function biquad(x, [b0, b1, b2, a1, a2]) {
  const o = new Float32Array(x.length); let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; o[i] = y; }
  return o;
}
export function eqCoefs(shape, f, dB, q, sr) {
  const A = Math.pow(10, dB / 40), w = TAU * Math.min(f, sr * 0.49) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b, a;
  if (shape === 'bell') { b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]; }
  else {
    const s = 2 * Math.sqrt(A) * al, h = shape === 'highshelf' ? -1 : 1;
    b = [A * (A + 1 - h * (A - 1) * c + s), h * 2 * A * (A - 1 - h * (A + 1) * c), A * (A + 1 - h * (A - 1) * c - s)];
    a = [A + 1 + h * (A - 1) * c + s, -h * 2 * (A - 1 + h * (A + 1) * c), A + 1 + h * (A - 1) * c - s];
  }
  return [b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0]];
}

// 2x oversampling for processes that create new high frequencies.
const HALF = (() => {
  const N = 47, m = (N - 1) / 2, h = new Float32Array(N); let s = 0;
  for (let i = 0; i < N; i++) {
    const x = i - m, w = 0.42 - 0.5 * Math.cos(TAU * i / (N - 1)) + 0.08 * Math.cos(2 * TAU * i / (N - 1));
    h[i] = (x === 0 ? 0.48 : Math.sin(Math.PI * 0.48 * x) / (Math.PI * x)) * w; s += h[i];
  }
  return h.map((v) => v / s);
})();
export function down2(x) {
  const n = x.length >> 1, o = new Float32Array(n), N = HALF.length, m = (N - 1) / 2;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < N; j++) { const k = 2 * i + j - m; if (k >= 0 && k < x.length) s += x[k] * HALF[j]; } o[i] = s; }
  return o;
}
export function up2(x) {
  const n = x.length * 2, o = new Float32Array(n), N = HALF.length, m = (N - 1) / 2;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = (i + m) % 2; j < N; j += 2) { const k = (i + j - m) / 2; if (k >= 0 && k < x.length) s += x[k] * HALF[j]; } o[i] = 2 * s; }
  return o;
}

export function peakOf(x) { let p = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; } return p; }

export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, a = -TAU / len;
    for (let k = 0; k < h; k++) {
      const wr = Math.cos(a * k), wi = Math.sin(a * k);
      for (let i = k; i < n; i += len) {
        const j = i + h, xr = re[j] * wr - im[j] * wi, xi = re[j] * wi + im[j] * wr;
        re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi;
      }
    }
  }
}
