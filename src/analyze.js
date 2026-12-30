import { TAU, fft, biquad, gainToDb, peakOf } from './dsp.js';

const BANDS = [['sub', 20, 60], ['bass', 60, 250], ['lowMid', 250, 1000], ['mid', 1000, 4000], ['high', 4000, 10000], ['air', 10000, 24000]];

function kWeight(x, sr) { // ITU-R BS.1770 weighting, for any sample rate
  let K = Math.tan(Math.PI * 1681.974450955533 / sr), Q = 0.7071752369554196; const Vh = Math.pow(10, 3.999843853973347 / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const y = biquad(x, [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]);
  K = Math.tan(Math.PI * 38.13547087602444 / sr); Q = 0.5003270373238773; a0 = 1 + K / Q + K * K;
  return biquad(y, [1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]);
}
export function loudness(l, r, sr) {
  const a = kWeight(l, sr), b = kWeight(r, sr), W = Math.round(0.4 * sr), n = l.length; let sum = 0, best = 0, total = 0;
  for (let i = 0; i < n; i++) { const e = a[i] * a[i] + b[i] * b[i]; total += e; sum += e; if (i >= W) sum -= a[i - W] * a[i - W] + b[i - W] * b[i - W]; if (sum > best) best = sum; }
  const lufs = (e) => (e > 1e-12 ? -0.691 + 10 * Math.log10(e) : -120);
  return { momentaryMax: lufs(best / W), average: lufs(total / Math.max(n, W)) };
}

export function spectrogram(x, sr, { size = 2048, frames = 200 } = {}) {
  const w = new Float32Array(size), out = []; for (let i = 0; i < size; i++) w[i] = 0.5 - 0.5 * Math.cos(TAU * i / size);
  for (let f = 0; f < frames; f++) {
    const c = Math.round((f + 0.5) / frames * x.length) - size / 2, re = new Float32Array(size), im = new Float32Array(size);
    for (let i = 0; i < size; i++) { const k = c + i; if (k >= 0 && k < x.length) re[i] = x[k] * w[i]; }
    fft(re, im); const m = new Float32Array(size / 2); for (let i = 0; i < size / 2; i++) m[i] = Math.hypot(re[i], im[i]) / (size / 4); out.push(m);
  }
  return { frames: out, binHz: sr / size };
}

/** A layer's spectrum as a smooth line for drawing: dB below its strongest point, at `points` even musical steps between two frequencies. */
export function spectrumLine(l, r, sr, { points = 160, from = 30, to = 18000, size = 4096 } = {}) {
  const m = l === r ? l : l.map((x, i) => (x + r[i]) / 2), pk = peakOf(m), out = new Float32Array(points).fill(-120);
  if (!(pk > 1e-9)) return out;
  let a = 0, b = m.length; while (Math.abs(m[a]) < pk * 0.002) a++; while (Math.abs(m[b - 1]) < pk * 0.002) b--;
  const part = m.subarray(a, b), sp = spectrogram(part, sr, { size, frames: Math.max(1, Math.min(12, Math.ceil(part.length / size * 2))) }), p = new Float64Array(size / 2 + 1);
  for (const f of sp.frames) for (let i = 0; i < f.length; i++) p[i] += f[i] * f[i];
  const at = (f) => { const x = Math.min(size / 2 - 1, f / sp.binHz), i = Math.floor(x); return p[i] + (p[i + 1] - p[i]) * (x - i); }, step = Math.pow(to / from, 1 / (points - 1));
  for (let k = 0; k < points; k++) { const lo = from * Math.pow(step, k - 0.5), hi = lo * step, n = Math.max(3, Math.ceil((hi - lo) / sp.binHz * 2)); let e = 0; for (let i = 0; i <= n; i++) e = Math.max(e, at(lo + (hi - lo) * i / n)); out[k] = 10 * Math.log10(e + 1e-20); }
  const soft = out.map((v, i) => (out[Math.max(0, i - 1)] + 2 * v + out[Math.min(points - 1, i + 1)]) / 4), top = Math.max(...soft);
  return soft.map((v) => Math.max(-120, v - top));
}

function spectrumStats(frames, binHz) {
  const n = frames[0].length, p = new Float64Array(n); for (const f of frames) for (let i = 0; i < n; i++) p[i] += f[i] * f[i];
  let tot = 0, cen = 0, amp = 0, best = 0, bi = 0, logs = 0, lin = 0, cnt = 0;
  const lo = Math.max(1, Math.ceil(20 / binHz));
  for (let i = lo; i < n; i++) { const a = Math.sqrt(p[i]), f = i * binHz; tot += p[i]; amp += a; cen += a * f; if (p[i] > best) { best = p[i]; bi = i; } if (f > 50 && f < 16000) { logs += Math.log(p[i] + 1e-20); lin += p[i]; cnt++; } }
  const [a, b, c] = [p[bi - 1] || 0, p[bi], p[bi + 1] || 0].map(Math.sqrt), off = a + c < 2 * b ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / (a - 2 * b + c))) : 0;
  const bands = Object.fromEntries(BANDS.map(([k, x, y]) => { let s = 0; for (let i = lo; i < n; i++) if (i * binHz >= x && i * binHz < y) s += p[i]; return [k, tot > 0 ? s / tot : 0]; }));
  return { centroid: amp > 0 ? cen / amp : 0, dominant: tot > 0 ? (bi + off) * binHz : 0, noisiness: lin > 0 ? Math.exp(logs / cnt) / (lin / cnt) : 0, bands };
}

const r1 = (x) => Math.round(x * 10) / 10, r3 = (x) => Math.round(x * 1000) / 1000;

/** Measures audio in terms an AI can act on. */
export function analyze({ left: l, right: r = l, sampleRate: sr, loop = false, layers = [] }) {
  const n = l.length, m = new Float32Array(n); let ss = 0, dl = 0, lr = 0, ll = 0, rr = 0;
  for (let i = 0; i < n; i++) { m[i] = (l[i] + r[i]) / 2; ss += (l[i] * l[i] + r[i] * r[i]) / 2; dl += m[i]; lr += l[i] * r[i]; ll += l[i] * l[i]; rr += r[i] * r[i]; }
  const pk = Math.max(peakOf(l), peakOf(r)), W = Math.max(1, Math.round(sr * 0.003)), env = [];
  for (let i = 0; i < n; i += W) { let p = 0; for (let j = i; j < Math.min(n, i + W); j++) p = Math.max(p, Math.abs(l[j]), Math.abs(r[j])); env.push(p); }
  const pi = env.indexOf(Math.max(...env)), lastAbove = (db) => { const t = pk * Math.pow(10, db / 20); let i = env.length - 1; while (i > 0 && env[i] < t) i--; return Math.min(n, (i + 1) * W) / sr; };
  let head = 0; while (head < env.length - 1 && env[head] < pk * 0.003) head++;
  const sp = spectrogram(m, sr, { frames: Math.max(8, Math.min(400, Math.ceil(n / 512))) }), S = spectrumStats(sp.frames, sp.binHz), lu = loudness(l, r, sr), F = sp.frames.length;
  const report = {
    duration: r3(n / sr), sampleRate: sr, peakDb: r1(gainToDb(pk)), rmsDb: r1(gainToDb(Math.sqrt(ss / Math.max(1, n)))), loudnessLUFS: r1(lu.momentaryMax),
    timeToPeak: r3(pi * W / sr), fadesBelow20dB: r3(lastAbove(-20)), fadesBelow40dB: r3(lastAbove(-40)),
    brightnessHz: Math.round(S.centroid), dominantHz: r1(S.dominant), noisiness: r3(S.noisiness),
    bandPercent: Object.fromEntries(Object.entries(S.bands).map(([k, v]) => [k, r1(v * 100)])),
    stereoCorrelation: ll > 0 && rr > 0 ? r3(lr / Math.sqrt(ll * rr)) : 1,
    overTime: [0, 1, 2, 3, 4].map((k) => { const a = Math.floor(k * F / 5), s = spectrumStats(sp.frames.slice(a, Math.max(a + 1, Math.floor((k + 1) * F / 5))), sp.binHz), i0 = Math.floor(k * env.length / 5), i1 = Math.max(i0 + 1, Math.floor((k + 1) * env.length / 5)); return { from: r3(k / 5 * n / sr), peakDb: r1(gainToDb(Math.max(0, ...env.slice(i0, i1)))), brightnessHz: Math.round(s.centroid), dominantHz: r1(s.dominant) }; }),
  };
  const notes = [];
  if (pk < 1e-6) return { ...report, notes: ['The sound is silent.'] };
  const small = S.bands.mid + S.bands.high + S.bands.air + S.bands.lowMid;
  if (pk >= 0.9999) notes.push('Peaks reach full scale and may clip.');
  if (Math.abs(dl / n) > 0.02) notes.push('The waveform is off centre (DC offset). A highpass at 25 Hz fixes it.');
  if (!loop && head * W / sr > 0.03) notes.push(`Starts with ${Math.round(head * W / sr * 1000)} ms of near silence, which feels like lag in a game.`);
  if (!loop && env.length > 4 && Math.max(...env.slice(-5, -2)) > pk * 0.05) notes.push('Still loud at the end, so it is cut off. Lengthen the decay or the master duration.');
  if (small < 0.05) notes.push('Almost all energy is below 250 Hz, so phones and laptops will barely play it. Add a layer between 300 Hz and 3 kHz.');
  if (S.bands.high + S.bands.air > 0.7) notes.push('Mostly above 4 kHz, which can sound thin or tiring.');
  if (ll > 0 && rr > 0 && lr / Math.sqrt(ll * rr) < -0.2) notes.push('Left and right are partly opposite, so it gets quieter in mono.');
  if (loop) { const j = Math.max(Math.abs(l[0] - l[n - 1]), Math.abs(r[0] - r[n - 1])); let d = 0; for (let i = 1; i < n; i++) d = Math.max(d, Math.abs(l[i] - l[i - 1])); report.loopJump = r3(j); if (j > d * 1.2) notes.push('The loop point may click.'); }
  if (layers.length) report.layers = layers.map((y) => {
    const s = y.stem(), k = loudness(s.left, s.right, sr).momentaryMax, d = k - lu.momentaryMax, q = Math.max(peakOf(s.left), peakOf(s.right));
    if (layers.length > 1 && d < -30) notes.push(`Layer "${y.id}" is ${Math.round(-d)} dB quieter than the mix, so it is probably inaudible.`);
    const f = spectrogram(s.left, sr, { frames: 40 }), t = spectrumStats(f.frames, f.binHz);
    return { id: y.id, start: r3(y.start), peakDb: r1(gainToDb(q)), relativeLoudness: r1(d), brightnessHz: Math.round(t.centroid), dominantHz: r1(t.dominant) };
  });
  return { ...report, notes };
}
