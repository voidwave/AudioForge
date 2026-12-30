import { TAU, clamp, dbToGain, svf, biquad, eqCoefs, up2, down2, peakOf } from './dsp.js';

// fx(l, r, c) -> [l, r]. When l === r the sound is mono and one pass is enough.
const perChannel = (fn) => (l, r, c) => { const a = fn(l, c); return [a, l === r ? a : fn(r, c)]; };

function follow(l, r, sr, att, rel) { // peak envelope follower, times in seconds
  const o = new Float32Array(l.length), a = Math.exp(-1 / (att * sr)), b = Math.exp(-1 / (rel * sr)); let e = 0;
  for (let i = 0; i < l.length; i++) { const x = Math.max(Math.abs(l[i]), Math.abs(r[i])), k = x > e ? a : b; e = k * e + (1 - k) * x; o[i] = e; }
  return o;
}
const applyGain = (l, r, g) => { const f = (x) => { const o = new Float32Array(x.length); for (let i = 0; i < x.length; i++) o[i] = x[i] * g[i]; return o; }; const a = f(l); return [a, l === r ? a : f(r)]; };
function tap(buf, w, d) { const N = buf.length; let x = w - d; if (x < 0) x += N; const i = Math.floor(x), t = x - i; return buf[i % N] * (1 - t) + buf[(i + 1) % N] * t; }

const VOWELS = [[730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010], [570, 840, 2410], [300, 870, 2240]];
const FORMANT_LEVEL = [1, 0.6, 0.35];

export const FX = {
  filter: perChannel((x, c) => svf(x, c.p.mode, c.a('cutoff'), c.a('resonance'), c.sr, c.p.slope)),
  eq: perChannel((x, c) => biquad(x, eqCoefs(c.p.shape, c.p.freq, c.p.gain, c.p.q, c.sr))),
  drive: perChannel((x, c) => {
    const u = up2(x), am = c.a('amount'), sh = c.p.shape;
    for (let i = 0; i < u.length; i++) {
      const db = am[i >> 1], v = u[i] * Math.pow(10, db / 20);
      const y = sh === 'hard' ? clamp(v, -1, 1) : sh === 'fold' ? Math.sin(v * 1.5) : Math.tanh(v);
      u[i] = y;
    }
    return down2(u);
  }),
  crush: perChannel((x, c) => {
    const o = new Float32Array(x.length), b = c.a('bits'), r = c.a('rate'); let acc = 1, h = 0;
    for (let i = 0; i < x.length; i++) { acc += r[i] / c.sr; if (acc >= 1) { acc -= Math.floor(acc); const q = Math.pow(2, b[i] - 1); h = Math.round(x[i] * q) / q; } o[i] = h; }
    return o;
  }),
  ring: perChannel((x, c) => {
    const o = new Float32Array(x.length), f = c.a('freq'); let ph = 0;
    for (let i = 0; i < x.length; i++) { o[i] = x[i] * Math.sin(TAU * ph); ph += f[i] / c.sr; ph -= Math.floor(ph); }
    return o;
  }),
  tremolo(l, r, c) {
    const n = l.length, rate = c.a('rate'), d = c.a('depth'), a = new Float32Array(n), b = new Float32Array(n), pan = c.p.mode === 'pan'; let ph = 0;
    for (let i = 0; i < n; i++) {
      const s = Math.sin(TAU * ph); ph += rate[i] / c.sr; ph -= Math.floor(ph);
      if (pan) { a[i] = l[i] * (1 - d[i] * Math.max(0, s)); b[i] = r[i] * (1 - d[i] * Math.max(0, -s)); } else { const g = 1 - d[i] * (0.5 - 0.5 * s); a[i] = l[i] * g; b[i] = r[i] * g; }
    }
    return !pan && l === r ? [a, a] : [a, b];
  },
  chorus(l, r, c) {
    const run = (x, off) => {
      const n = x.length, o = new Float32Array(n), N = Math.ceil(c.sr * 0.05), buf = new Float32Array(N);
      for (let i = 0; i < n; i++) {
        buf[i % N] = x[i]; let s = 0;
        for (let v = 0; v < 3; v++) s += tap(buf, i % N, (12 + c.p.depth * Math.sin(TAU * (c.p.rate * (1 + v * 0.13) * i / c.sr + v / 3 + off))) / 1000 * c.sr);
        o[i] = s * 0.6;
      }
      return o;
    };
    return [run(l, 0), run(r, 0.25)];
  },
  flanger: perChannel((x, c) => {
    const n = x.length, o = new Float32Array(n), N = Math.ceil(c.sr * 0.04), buf = new Float32Array(N), d = c.a('delay');
    for (let i = 0; i < n; i++) {
      const y = tap(buf, i % N, Math.max(1.5, d[i] / 1000 * c.sr * (1 + c.p.depth * 0.95 * Math.sin(TAU * c.p.rate * i / c.sr))));
      buf[i % N] = x[i] + y * c.p.feedback; o[i] = y;
    }
    return o;
  }),
  phaser: perChannel((x, c) => {
    const n = x.length, o = new Float32Array(n), ce = c.a('center'), z = new Float64Array(6); let fb = 0, k = 0;
    for (let i = 0; i < n; i++) {
      if (i % 16 === 0) { const t = Math.tan(Math.PI * clamp(ce[i] * Math.pow(2, c.p.depth * Math.sin(TAU * c.p.rate * i / c.sr)), 20, c.sr * 0.45) / c.sr); k = (t - 1) / (t + 1); }
      let v = x[i] + fb * c.p.feedback; for (let s = 0; s < 6; s++) { const y = k * v + z[s]; z[s] = v - k * y; v = y; }
      fb = v; o[i] = v;
    }
    return o;
  }),
  formant: perChannel((x, c) => {
    const n = x.length, o = new Float32Array(n), v = c.a('vowel'), s = c.a('size'), res = new Float32Array(n).fill(0.93);
    for (let k = 0; k < 3; k++) {
      const f = new Float32Array(n);
      for (let i = 0; i < n; i++) { const a = Math.min(3, Math.floor(v[i])), t = v[i] - a; f[i] = VOWELS[a][k] * Math.pow(VOWELS[a + 1][k] / VOWELS[a][k], t) / s[i]; }
      const y = svf(x, 'bandpass', f, res, c.sr); for (let i = 0; i < n; i++) o[i] += y[i] * FORMANT_LEVEL[k] * 3;
    }
    return o;
  }),
  transient(l, r, c) {
    const fast = follow(l, r, c.sr, 0.0005, 0.05), slow = follow(l, r, c.sr, 0.025, 0.05), g = new Float32Array(l.length); let s = 1;
    for (let i = 0; i < g.length; i++) { const hit = clamp((fast[i] - slow[i]) / (fast[i] + 1e-6), 0, 1); s += 0.01 * (Math.pow(10, (c.p.attack * hit + c.p.sustain * (1 - hit)) / 20) - s); g[i] = s; }
    return applyGain(l, r, g);
  },
  compress(l, r, c) {
    const p = c.p, e = follow(l, r, c.sr, p.attack / 1000, p.release / 1000), g = new Float32Array(l.length);
    for (let i = 0; i < g.length; i++) { const over = 20 * Math.log10(e[i] + 1e-9) - p.threshold; g[i] = Math.pow(10, ((over > 0 ? -over * (1 - 1 / p.ratio) : 0) + p.makeup) / 20); }
    return applyGain(l, r, g);
  },
  delay(l, r, c) {
    const p = c.p, n = l.length, N = Math.max(1, Math.round(p.time * c.sr)), a = new Float32Array(n), b = new Float32Array(n), k = 1 - Math.exp(-TAU * p.tone / c.sr); let za = 0, zb = 0;
    for (let i = N; i < n; i++) {
      const j = i - N;
      if (p.pingpong) { za += k * ((l[j] + r[j]) / 2 + b[j] * p.feedback - za); zb += k * (a[j] * p.feedback - zb); if (i >= N) { a[i] = za; b[i] = zb; } }
      else { za += k * (l[j] + a[j] * p.feedback - za); a[i] = za; zb += k * (r[j] + b[j] * p.feedback - zb); b[i] = zb; }
    }
    return [a, b];
  },
  reverb(l, r, c) {
    const p = c.p, n = l.length, sr = c.sr, S = 0.25 + p.size * 1.35, a = new Float32Array(n), b = new Float32Array(n);
    const len = [29.7, 37.1, 41.1, 43.7, 50.3, 56.9, 62.3, 68.9].map((m) => Math.round(m / 1000 * sr * S)), buf = len.map((m) => new Float32Array(m));
    const g = len.map((m) => Math.pow(0.001, m / sr / p.decay)), z = new Float64Array(8), v = new Float64Array(8), k = 1 - Math.exp(-TAU * p.damping / sr);
    const ap = [4.7, 3.6, 12.7, 9.3].map((m) => Math.round(m / 1000 * sr * Math.min(1, S))), apL = ap.map((m) => new Float32Array(m)), apR = ap.map((m) => new Float32Array(m + 23)), pre = Math.round(p.predelay / 1000 * sr);
    const diffuse = (x, lines, i) => { for (const q of lines) { const m = i % q.length, d = q[m], y = d - 0.65 * x; q[m] = x + 0.65 * y; x = y; } return x; };
    for (let i = 0; i < n; i++) {
      const xl = diffuse(i >= pre ? l[i - pre] : 0, apL, i), xr = diffuse(i >= pre ? r[i - pre] : 0, apR, i); let sum = 0;
      for (let j = 0; j < 8; j++) { z[j] += k * (buf[j][i % len[j]] - z[j]); v[j] = z[j]; sum += v[j]; }
      a[i] = (v[0] + v[2] - v[4] + v[6]) * 0.6; b[i] = (v[1] + v[3] - v[5] + v[7]) * 0.6;
      for (let j = 0; j < 8; j++) buf[j][i % len[j]] = (v[j] - sum / 4) * g[j] + (j % 2 ? xr : xl) * 0.6;
    }
    return [a, b];
  },
  limiter(l, r, c) { return limit(l, r, c.sr, dbToGain(c.p.boost), dbToGain(c.p.ceiling), c.p.release / 1000); },
};

export function limit(l, r, sr, boost, ceil, rel) {
  const n = l.length, look = Math.round(0.002 * sr), need = new Float32Array(n + look), k = Math.exp(-1 / (rel * sr)), g = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = Math.max(Math.abs(l[i]), Math.abs(r[i])) * boost; need[i] = p > ceil ? ceil / p : 1; }
  need.fill(1, n);
  // smallest gain needed within the look-ahead window, then a moving average of it: never lets a peak through
  const q = []; let h = 0, rec = 1, sum = look; const ring = new Float32Array(look).fill(1);
  for (let i = 0; i < n + look; i++) {
    while (q.length > h && need[q[q.length - 1]] >= need[i]) q.pop(); q.push(i); if (q[h] <= i - look) h++;
    const m = need[q[h]]; rec = Math.min(m, 1 - (1 - rec) * k); sum += rec - ring[i % look]; ring[i % look] = rec;
    if (i >= look - 1 && i - look + 1 < n) g[i - look + 1] = Math.min(1, sum / look) * boost;
  }
  return applyGain(l, r, g);
}

export function fxTail(type, p) { // extra seconds an effect rings after its input ends
  if (type === 'reverb') return Math.min(12, p.decay * 1.1 + p.predelay / 1000);
  if (type === 'delay') return Math.min(12, p.time * (p.feedback > 0.01 ? Math.min(60, Math.log(0.001) / Math.log(p.feedback)) + 1 : 1.1));
  return { filter: 0.05, eq: 0.03, chorus: 0.03, flanger: 0.15, phaser: 0.05, formant: 0.05 }[type] || 0;
}
export { peakOf };
