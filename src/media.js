// Recordings that layers play, such as the sounds MOSS makes. Each has an id that names its content, so one id is always the same
// sound and may be kept for as long as there is room. The folder of sounds fills this in (library.js), and so does the editor's page.

const KEEP = 24, kept = new Map(), sources = new Set();

/** Takes the offset below about 18 Hz out of a recording, in place. */
function steady(x, sr) { const k = 1 - 113 / sr; let y = 0, z = 0; for (let i = 0; i < x.length; i++) { const v = x[i]; y = v - z + k * y; z = v; x[i] = y; } }

export const media = {
  /** Keeps a recording under its id: { left, right, sampleRate }. The samples are copied, cleaned of offset and measured once. */
  put(id, { left, right, sampleRate }) {
    const l = Float32Array.from(left), r = right && right !== left ? Float32Array.from(right) : l; steady(l, sampleRate); if (r !== l) steady(r, sampleRate);
    let peak = 0; for (const x of r === l ? [l] : [l, r]) for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
    const m = { left: l, right: r, sampleRate, peak: Number.isFinite(peak) ? peak : 0, seconds: l.length / sampleRate };
    kept.delete(id); kept.set(id, m); while (kept.size > KEEP) kept.delete(kept.keys().next().value); return m;
  },
  /** The recording with this id, or null. One that is not here yet is asked for from the sources. */
  get(id) {
    if (!id) return null; const m = kept.get(id); if (m) { kept.delete(id); kept.set(id, m); return m; } // the ones used last stay
    for (const find of sources) { let a = null; try { a = find(id); } catch { /* not there, or not readable */ } if (a) return media.put(id, a); }
    return null;
  },
  has: (id) => kept.has(id),
  drop(id) { kept.delete(id); },
  /** Adds a place to look for recordings that are not here yet. find(id) gives { left, right, sampleRate } or null. Returns how to take it away again. */
  source(find) { sources.add(find); return () => sources.delete(find); },
};

// ---------- playing a recording at another speed
const TAPS = 32, PHASES = 512, rows = new Map(); // 32 samples around each place keep everything up to about 19 kHz as it is
/** Weights for reading between samples: one row for each of PHASES places between two of them. c below 1 also keeps out what would be too high after speeding up. */
function weights(c) {
  const key = Math.round(c * 4096); if (rows.has(key)) return rows.get(key);
  const half = Math.ceil(TAPS / 2 / c), w = 2 * half, t = new Float32Array((PHASES + 1) * w);
  for (let p = 0; p <= PHASES; p++) {
    let sum = 0;
    for (let j = 0; j < w; j++) { const x = (j - half + 1 - p / PHASES) * c, a = Math.abs(x) / (TAPS / 2), v = a >= 1 ? 0 : (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * (0.42 + 0.5 * Math.cos(Math.PI * a) + 0.08 * Math.cos(2 * Math.PI * a)); t[p * w + j] = v; sum += v; }
    for (let j = 0; j < w; j++) t[p * w + j] /= sum;
  }
  const out = { t, w, half }; if (rows.size > 12) rows.delete(rows.keys().next().value); rows.set(key, out); return out;
}
/** Reads n samples out of x, starting at sample `from` and moving on by `step` samples each time. Both may lie between samples. Beyond the ends of x there is silence. */
export function tape(x, from, step, n) {
  const o = new Float32Array(n), N = x.length;
  if (step === 1 && Number.isInteger(from)) { const a = Math.max(0, from), b = Math.min(N, from + n); if (b > a) o.set(x.subarray(a, b), a - from); return o; }
  const { t, w, half } = weights(Math.min(1, 1 / step));
  for (let i = 0; i < n; i++) {
    const p = from + i * step, i0 = Math.floor(p), row = Math.round((p - i0) * PHASES) * w, a = i0 - half + 1; let s = 0;
    if (a >= 0 && a + w <= N) for (let j = 0; j < w; j++) s += x[a + j] * t[row + j];
    else if (a < N && a + w > 0) for (let j = Math.max(0, -a); j < w && a + j < N; j++) s += x[a + j] * t[row + j];
    o[i] = s;
  }
  return o;
}
