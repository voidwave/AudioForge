// Draws the app's icon, five bars for the layers of a sound, and writes icon.png and icon.ico. Run it after changing the picture: node app/icon.js
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { crc } from './zip.js';

const BARS = [[0.26, '#f2b640'], [0.5, '#5aa8f5'], [0.72, '#ff5a4d'], [0.42, '#5fd3b2'], [0.2, '#ab9bf7']], rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), clamp = (x) => Math.min(1, Math.max(0, x));
/** How much of the pixel at x, y lies in a box with round corners. */
const inside = (x, y, cx, cy, w, h, r) => { const a = Math.abs(x - cx) - w / 2 + r, b = Math.abs(y - cy) - h / 2 + r; return clamp(0.5 - (Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r)); };
/** The icon as RGBA pixels. Bars sit on whole pixels, so small sizes stay sharp. */
function draw(S) {
  const px = Buffer.alloc(S * S * 4), w = Math.max(2, Math.round(S * 0.1)), gap = Math.max(1, Math.round(S * 0.055)), x0 = Math.round((S - 5 * w - 4 * gap) / 2), even = S % 2, small = S < 40;
  const bars = BARS.map(([h, c], i) => { const n = Math.round(S * h * (small ? 1.08 : 1)); return { x: x0 + i * (w + gap) + w / 2, h: n % 2 === even ? n : n + 1, c: rgb(c) }; });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = x + 0.5, Y = y + 0.5, t = Y / S, edge = small ? 0 : S * 0.02, back = inside(X, Y, S / 2, S / 2, S - 2 * edge, S - 2 * edge, S * 0.21); let c = [0x33 - 0x17 * t, 0x39 - 0x1a * t, 0x3f - 0x1c * t];
    for (const b of bars) { const a = inside(X, Y, b.x, S / 2, w, b.h, w / 2 * (small ? 0.6 : 1)); c = c.map((v, i) => v + (b.c[i] - v) * a); }
    px.set([...c.map(Math.round), Math.round(back * 255)], (y * S + x) * 4);
  }
  return px;
}
function png(S) {
  const px = draw(S), raw = Buffer.alloc((S * 4 + 1) * S), head = Buffer.alloc(13); for (let y = 0; y < S; y++) px.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4);
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; }; head.writeUInt32BE(S); head.writeUInt32BE(S, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/** The older format inside .ico files, which every part of Windows reads: rows from the bottom up, then a mask of what is empty. */
function bitmap(S) {
  const px = draw(S), row = Math.ceil(S / 32) * 4, o = Buffer.alloc(40 + S * S * 4 + row * S); o.writeUInt32LE(40); o.writeInt32LE(S, 4); o.writeInt32LE(S * 2, 8); o.writeUInt16LE(1, 12); o.writeUInt16LE(32, 14); o.writeUInt32LE(S * S * 4 + row * S, 20);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, k = 40 + ((S - 1 - y) * S + x) * 4; o[k] = px[i + 2]; o[k + 1] = px[i + 1]; o[k + 2] = px[i]; o[k + 3] = px[i + 3]; if (!px[i + 3]) o[40 + S * S * 4 + (S - 1 - y) * row + (x >> 3)] |= 0x80 >> (x & 7); }
  return o;
}
function ico(sizes) {
  const all = sizes.map((S) => (S > 64 ? png(S) : bitmap(S))), head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
  sizes.forEach((S, i) => { const k = 6 + i * 16; head[k] = head[k + 1] = S & 255; head.writeUInt16LE(1, k + 4); head.writeUInt16LE(32, k + 6); head.writeUInt32LE(all[i].length, k + 8); head.writeUInt32LE(at, k + 12); at += all[i].length; }); return Buffer.concat([head, ...all]);
}
/** The picture at the side of the installer, as a plain bitmap of 164 by 314, the size it has there. */
export function side() {
  const W = 164, H = 314, row = Math.ceil(W * 3 / 4) * 4, o = Buffer.alloc(54 + row * H), w = 14, gap = 8; o.write('BM'); o.writeUInt32LE(o.length, 2); o.writeUInt32LE(54, 10); o.writeUInt32LE(40, 14); o.writeInt32LE(W, 18); o.writeInt32LE(H, 22); o.writeUInt16LE(1, 26); o.writeUInt16LE(24, 28); o.writeUInt32LE(row * H, 34);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = y / H; let c = [0x33 - 0x17 * t, 0x39 - 0x1a * t, 0x3f - 0x1c * t];
    BARS.forEach(([h, col], i) => { const a = inside(x + 0.5, y + 0.5, W / 2 + (i - 2) * (w + gap), H / 2, w, Math.round(h * 90) * 2, w / 2); c = c.map((v, k) => v + (rgb(col)[k] - v) * a); }); o.set([c[2], c[1], c[0]].map(Math.round), 54 + (H - 1 - y) * row + x * 3);
  }
  return o;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { writeFileSync(new URL('icon.png', import.meta.url), png(512)); writeFileSync(new URL('icon.ico', import.meta.url), ico([16, 20, 24, 32, 40, 48, 64, 128, 256])); }
