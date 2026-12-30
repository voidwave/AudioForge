// Places: early echoes from the real geometry of a box or an open scene, then a matching tail.
import { TAU, clamp, svf, makeRng, dbToGain } from './dsp.js';
import { FX } from './effects.js';

// box: length, width, height in metres. soak: energy lost per bounce. late: level of the tail.
const PLACES = {
  none: null,
  closet: { box: [1.3, 1.1, 2.2], soak: 0.45, decay: 0.16, damping: 3500, size: 0.1, late: 0.3 },
  bathroom: { box: [2.6, 2, 2.4], soak: 0.12, decay: 1, damping: 9000, size: 0.18, late: 0.42 },
  room: { box: [5.2, 4.1, 2.7], soak: 0.35, decay: 0.45, damping: 5500, size: 0.3, late: 0.26 },
  hall: { box: [24, 15, 9], soak: 0.25, decay: 2, damping: 5000, size: 0.75, late: 0.28 },
  cathedral: { box: [55, 26, 24], soak: 0.18, decay: 5.5, damping: 3800, size: 1, late: 0.34 },
  tunnel: { box: [60, 4.2, 3.6], soak: 0.12, decay: 2.6, damping: 3200, size: 0.45, late: 0.4 },
  cave: { box: [17, 11, 6], soak: 0.2, decay: 2.8, damping: 2600, size: 0.7, late: 0.4 },
  // open scenes: [delay s, level, pan] echoes, or scattered ones
  street: { echoes: [[0.004, 0.45, 0], [0.043, 0.3, -0.8], [0.052, 0.27, 0.8], [0.11, 0.14, 0.5], [0.17, 0.1, -0.5]], decay: 0.9, damping: 3500, size: 0.8, late: 0.09 },
  forest: { scatter: [36, 0.02, 0.4, 0.13], decay: 1.1, damping: 2200, size: 0.9, late: 0.06 },
  field: { echoes: [[0.005, 0.4, 0]], decay: 0.4, damping: 2500, size: 0.8, late: 0.012 },
  canyon: { echoes: [[0.005, 0.35, 0], [0.42, 0.3, -0.7], [0.61, 0.24, 0.8], [0.97, 0.15, -0.3], [1.31, 0.09, 0.5]], decay: 3, damping: 2000, size: 1, late: 0.07 },
};
const idle = (s) => s.place === 'none' && !(s.distance > 1.5) && !(s.wall > 0);

function onePole(x, hz, sr) { const o = new Float32Array(x.length), k = 1 - Math.exp(-TAU * Math.min(hz, sr * 0.45) / sr); let y = 0; for (let i = 0; i < x.length; i++) { y += k * (x[i] - y); o[i] = y; } return o; }
// Air takes high frequencies first: about 0.1 dB per metre at 8 kHz.
const airCutoff = (metres) => { const a = Math.min(40, metres * 0.1); return a < 0.15 ? 40000 : 8000 / Math.sqrt(Math.pow(10, a / 10) - 1); };

function reflections(P, d) { // [delay s, gain, pan, bounces], next to a direct sound of level 1
  if (P.echoes) return P.echoes.map(([t, g, p], i) => [t * (i ? 1 : 1 / Math.sqrt(d)) + 0.0005, Math.min(0.8, g * Math.sqrt(Math.max(1, d / 10))), p, i ? 2 : 1]);
  if (P.scatter) { const [n, t0, t1, g] = P.scatter, r = makeRng(5); return Array.from({ length: n }, () => { const u = r(); return [t0 + (t1 - t0) * u * u, g * (1 - 0.8 * u) * (r() < 0.5 ? -1 : 1) * Math.sqrt(Math.max(1, d / 10)), r.bi(), 2]; }); }
  const [L, W, H] = P.box, dd = clamp(d, 0.4, L * 0.75), me = [L * 0.86, W * 0.44, H * 0.45], src = [me[0] - dd, W * 0.57, H * 0.36], out = [], direct = Math.hypot(dd, W * 0.13, H * 0.09);
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -1; z <= 1; z++) {
    const n = Math.abs(x) + Math.abs(y) + Math.abs(z); if (!n || n > 3) continue;
    const im = [[x, L, 0], [y, W, 1], [z, H, 2]].map(([k, S, i]) => k * S + (k % 2 ? S - src[i] : src[i]) - me[i]), r = Math.hypot(...im);
    out.push([(r - direct) / 343, Math.pow(1 - P.soak, n) * direct / r, clamp(im[1] / r, -1, 1), n]);
  }
  return out;
}

export function spaceTail(s) { if (idle(s)) return 0; const P = PLACES[s.place]; return P ? P.decay * 1.05 + 0.1 + (P.echoes ? P.echoes[P.echoes.length - 1][0] : 0) : 0.05; }

export function applySpace(l, r, s, sr) {
  if (idle(s)) return [l, r];
  const P = PLACES[s.place], n = l.length, d = clamp(s.distance, 1, 500), air = airCutoff(d), amount = clamp(s.amount, 0, 2);
  let a = air < 20000 ? onePole(l, air, sr) : l.slice(), b = air < 20000 ? onePole(r, air, sr) : r.slice();
  if (P && amount > 0) {
    const inL = a, inR = b, mono = new Float32Array(n); for (let i = 0; i < n; i++) mono[i] = (inL[i] + inR[i]) / 2;
    a = inL.slice(); b = inR.slice();
    const bus = [onePole(mono, 9000, sr), onePole(mono, 5000, sr), onePole(mono, 3000, sr)];
    for (const [t, g, pan, bounces] of reflections(P, d)) {
      const at = Math.round(t * sr), th = (pan * 0.85 + 1) * Math.PI / 4, x = bus[bounces - 1], gl = g * Math.cos(th) * Math.SQRT2 * amount * 0.8, gr = g * Math.sin(th) * Math.SQRT2 * amount * 0.8, late = Math.round(pan * 0.0003 * sr);
      for (let i = Math.max(at, at + late, at - late); i < n; i++) { a[i] += x[i - at - Math.max(0, late)] * gl; b[i] += x[i - at + Math.min(0, late)] * gr; }
    }
    const reach = P.box ? clamp(d / (Math.cbrt(P.box[0] * P.box[1] * P.box[2]) * 0.35), 0.35, 5) : clamp(d / 12, 0.4, 6); // the farther away, the more tail against direct sound
    const [x, y] = FX.reverb(inL, inR, { sr, p: { size: P.size, decay: P.decay, predelay: P.box ? Math.min(40, P.box[0] / 343 * 700) : 30, damping: P.damping } }), g = P.late * reach * amount * 1.6;
    for (let i = 0; i < n; i++) { a[i] += x[i] * g; b[i] += y[i] * g; }
  }
  if (s.wall > 0) {
    const w = clamp(s.wall, 0, 1), c = new Float32Array(n).fill(18000 * Math.pow(0.012, w)), q = new Float32Array(n), leak = dbToGain(-10 - 40 * w);
    const muffle = (x) => { const y = svf(x, 'lowpass', c, q, sr, w > 0.4 ? 24 : 12); for (let i = 0; i < n; i++) y[i] += x[i] * leak; return y; }; a = muffle(a); b = muffle(b);
  }
  return [a, b];
}
