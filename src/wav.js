/** Encodes audio as WAV. bits: 16, 24 or 32 (float). Loops get a sampler chunk many engines read. */
export function encodeWav({ left, right, sampleRate, loop = false }, { bits = 16, mono = false } = {}) {
  if (![16, 24, 32].includes(bits)) throw new Error('bits must be 16, 24 or 32.');
  const n = left.length, ch = mono || !right ? 1 : 2, B = bits / 8, data = n * ch * B, pad = data & 1, smpl = loop ? 68 : 0, fact = bits === 32 ? 12 : 0;
  const buf = new ArrayBuffer(44 + fact + data + pad + smpl), v = new DataView(buf); let o = 0;
  const str = (s) => { for (const c of s) v.setUint8(o++, c.charCodeAt(0)); }, u32 = (x) => { v.setUint32(o, x, true); o += 4; }, u16 = (x) => { v.setUint16(o, x, true); o += 2; };
  str('RIFF'); u32(buf.byteLength - 8); str('WAVE'); str('fmt '); u32(16); u16(bits === 32 ? 3 : 1); u16(ch); u32(sampleRate); u32(sampleRate * ch * B); u16(ch * B); u16(bits);
  if (fact) { str('fact'); u32(4); u32(n); }
  str('data'); u32(data);
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    let x = ch === 1 && right ? (left[i] + right[i]) / 2 : c ? right[i] : left[i];
    if (bits === 32) { v.setFloat32(o, x, true); o += 4; continue; }
    x = x > 1 ? 1 : x < -1 ? -1 : x;
    if (bits === 16) { v.setInt16(o, Math.round(x * 32767), true); o += 2; } else { const q = Math.round(x * 8388607); v.setUint8(o++, q & 255); v.setUint8(o++, (q >> 8) & 255); v.setUint8(o++, (q >> 16) & 255); }
  }
  o += pad;
  if (loop) { str('smpl'); u32(60); u32(0); u32(0); u32(Math.round(1e9 / sampleRate)); u32(60); u32(0); u32(0); u32(0); u32(1); u32(0); u32(0); u32(0); u32(0); u32(n - 1); u32(0); u32(0); }
  return new Uint8Array(buf);
}

/** Reads PCM 8/16/24/32 and float WAV files. */
export function decodeWav(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), id = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (v.byteLength < 12 || id(0) !== 'RIFF' || id(8) !== 'WAVE') throw new Error('Not a WAV file.');
  let o = 12, f = null, d = null, loop = false;
  while (o + 8 <= v.byteLength) {
    const k = id(o), s = v.getUint32(o + 4, true), p = o + 8;
    if (k === 'fmt ') { f = { tag: v.getUint16(p, true), ch: v.getUint16(p + 2, true), sr: v.getUint32(p + 4, true), bits: v.getUint16(p + 14, true) }; if (f.tag === 0xfffe && s >= 26) f.tag = v.getUint16(p + 24, true); }
    if (k === 'data') d = [p, Math.min(s, v.byteLength - p)]; if (k === 'smpl' && s >= 36) loop = v.getUint32(p + 28, true) > 0; o = p + s + (s & 1);
  }
  if (!f || !d || !f.ch || ![1, 3].includes(f.tag)) throw new Error('Unsupported WAV file.');
  const B = f.bits / 8, n = Math.floor(d[1] / (B * f.ch)), get = f.tag === 3 ? (f.bits === 64 ? (p) => v.getFloat64(p, true) : (p) => v.getFloat32(p, true)) : { 8: (p) => (v.getUint8(p) - 128) / 128, 16: (p) => v.getInt16(p, true) / 32768, 24: (p) => (v.getUint8(p) | (v.getUint8(p + 1) << 8) | (v.getInt8(p + 2) << 16)) / 8388608, 32: (p) => v.getInt32(p, true) / 2147483648 }[f.bits];
  if (!get) throw new Error('Unsupported WAV bit depth.');
  const read = (c) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = get(d[0] + (i * f.ch + c) * B); return x; };
  const left = read(0); return { left, right: f.ch > 1 ? read(1) : left, sampleRate: f.sr, loop };
}
