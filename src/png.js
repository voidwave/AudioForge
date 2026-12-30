// Draws waveform + spectrogram as a PNG (Node only), so an AI that can view images can "see" a sound.
import { deflateSync } from 'node:zlib';
import { spectrogram } from './analyze.js';

const GLYPH = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 1, 1], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7], '.': [0, 0, 0, 0, 2], k: [4, 5, 6, 5, 5], s: [3, 4, 2, 1, 6], H: [5, 5, 7, 5, 5], z: [0, 7, 1, 2, 7] };

export function soundImage({ left, right, sampleRate: sr }, { width = 900, waveH = 140, specH = 320 } = {}) {
  const W = width + 60, H = waveH + specH + 40, px = new Uint8Array(W * H * 3).fill(16), X0 = 50, n = left.length;
  const set = (x, y, r, g, b) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 3; px[i] = r; px[i + 1] = g; px[i + 2] = b; };
  const text = (s, x, y) => { for (const c of s) { (GLYPH[c] || []).forEach((row, j) => { for (let i = 0; i < 3; i++) if (row & (4 >> i)) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) set(x + i * 2 + a, y + j * 2 + b, 190, 200, 205); }); x += 8; } };
  for (let x = 0; x < width; x++) {
    const a = Math.floor(x / width * n), b = Math.max(a + 1, Math.floor((x + 1) / width * n)); let lo = 0, hi = 0;
    for (let i = a; i < b && i < n; i++) { const v = (left[i] + right[i]) / 2; if (v < lo) lo = v; if (v > hi) hi = v; }
    const m = waveH / 2; for (let y = Math.round(m - hi * m * 0.95); y <= Math.round(m - lo * m * 0.95); y++) set(X0 + x, y + 4, 240, 170, 70);
  }
  const mono = new Float32Array(n); for (let i = 0; i < n; i++) mono[i] = (left[i] + right[i]) / 2;
  const sp = spectrogram(mono, sr, { frames: width / 2 }), top = waveH + 14, fMin = 40, fMax = Math.min(20000, sr / 2), yOf = (f) => top + specH - 1 - Math.round(Math.log(f / fMin) / Math.log(fMax / fMin) * (specH - 1));
  let max = 1e-9; for (const f of sp.frames) for (const v of f) if (v > max) max = v;
  for (let y = 0; y < specH; y++) {
    const f0 = fMin * Math.pow(fMax / fMin, (specH - 1 - y) / specH) / sp.binHz, f1 = fMin * Math.pow(fMax / fMin, (specH - y) / specH) / sp.binHz;
    for (let x = 0; x < width; x++) {
      const f = sp.frames[x >> 1]; let v = 0; if (f1 - f0 < 1) { const i = Math.floor(f0), t = f0 - i; v = f[i] * (1 - t) + (f[i + 1] || 0) * t; } else for (let i = Math.floor(f0); i <= f1 && i < f.length; i++) v = Math.max(v, f[i]);
      const u = Math.max(0, 1 + 20 * Math.log10(v / max + 1e-9) / 75); set(X0 + x, top + y, Math.min(255, u * u * 330), Math.max(0, Math.min(255, (u - 0.35) * 330)), Math.min(255, u < 0.5 ? u * 260 : 130 - (u - 0.5) * 160 + Math.max(0, u - 0.85) * 900));
    }
  }
  for (const [f, s] of [[50, '50'], [100, '100'], [200, '200'], [500, '500'], [1000, '1k'], [2000, '2k'], [5000, '5k'], [10000, '10k']]) if (f < fMax) { const y = yOf(f); text(s, X0 - 8 - s.length * 8, y - 5); for (let x = 0; x < width; x += 6) set(X0 + x, y, 90, 100, 110); }
  const dur = n / sr, step = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].find((s) => dur / s <= 10) || 20;
  for (let t = 0; t <= dur; t += step) { const x = X0 + Math.round(t / dur * width); for (let y = 0; y < 5; y++) set(x, top + specH + y, 190, 200, 205); if (x < W - 40) text(`${+t.toFixed(2)}s`, x + 3, top + specH + 8); }
  return png(px, W, H);
}
function png(rgb, w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  const tab = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); let c = 0xffffffff; for (const x of b) c = tab[(c ^ x) & 255] ^ (c >>> 8); const o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length + 4); return o; };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w); hd.writeUInt32BE(h, 4); hd.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
