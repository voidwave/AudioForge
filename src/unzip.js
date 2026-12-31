// Unpacks ordinary zip files, such as the ones the MOSS engine comes in. No dependencies, and a file of any size is never held in memory.
import { closeSync, createReadStream, createWriteStream, fstatSync, mkdirSync, openSync, readSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import * as zlib from 'node:zlib';

const TABLE = Uint32Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
/** Carries a checksum on over more bytes. Start with 0. */
export const crc32 = zlib.crc32 ? (b, c = 0) => zlib.crc32(b, c) : (b, c = 0) => { c = ~c >>> 0; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const bad = (text) => Object.assign(new Error(text), { code: 'EZIP' });

/** What a zip file holds: [{ name, size, packed, method, crc, at, folder }]. */
export function zipList(file) {
  const fd = openSync(file, 'r');
  try {
    const all = fstatSync(fd).size, tail = Buffer.alloc(Math.min(all, 65557)); readSync(fd, tail, 0, tail.length, all - tail.length);
    const e = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (e < 0 || e + 22 > tail.length) throw bad('This is not a zip file.');
    const count = tail.readUInt16LE(e + 10), size = tail.readUInt32LE(e + 12), from = tail.readUInt32LE(e + 16); if (count === 0xffff || size === 0xffffffff || from === 0xffffffff) throw bad('This kind of zip file (zip64) is not supported.');
    if (from + size > all) throw bad('The zip file is cut off.'); const dir = Buffer.alloc(size); readSync(fd, dir, 0, size, from); const out = []; let o = 0;
    for (let i = 0; i < count; i++) {
      if (o + 46 > size || dir.readUInt32LE(o) !== 0x02014b50) throw bad('The zip file is damaged.');
      const flags = dir.readUInt16LE(o + 8), n = dir.readUInt16LE(o + 28), name = dir.toString('utf8', o + 46, o + 46 + n); if (flags & 1) throw bad('The zip file is locked with a password.');
      out.push({ name, size: dir.readUInt32LE(o + 24), packed: dir.readUInt32LE(o + 20), method: dir.readUInt16LE(o + 10), crc: dir.readUInt32LE(o + 16), at: dir.readUInt32LE(o + 42), folder: /[\\/]$/.test(name) }); o += 46 + n + dir.readUInt16LE(o + 30) + dir.readUInt16LE(o + 32);
    }
    return out;
  } finally { closeSync(fd); }
}

/**
 * Unpacks a zip file into a folder. keep(name) says which files are wanted. progress(bytes) is told how much is written so far. signal stops it.
 * A name that would leave the folder is refused, and so is a file that does not match its checksum. Returns the names that were written.
 */
export async function unzip(file, dir, { keep = () => true, progress = () => {}, signal } = {}) {
  const root = resolve(dir), list = zipList(file), fd = openSync(file, 'r'), head = Buffer.alloc(30), made = []; let done = 0;
  try {
    for (const e of list) {
      const parts = e.name.split(/[\\/]/).filter((p, i, a) => p || i < a.length - 1), target = resolve(root, ...parts);
      if (!parts.length || parts.some((p) => !p || p === '.' || p === '..' || /[:*?"<>|\0]/.test(p)) || !target.startsWith(root + sep)) throw bad(`The zip file holds a name that is not allowed: ${e.name}`);
      if (!keep(parts.join('/'))) continue; if (e.folder) { mkdirSync(target, { recursive: true }); continue; }
      if (e.method !== 0 && e.method !== 8) throw bad(`${e.name} is packed in a way that is not supported.`);
      if (readSync(fd, head, 0, 30, e.at) !== 30 || head.readUInt32LE(0) !== 0x04034b50) throw bad('The zip file is damaged.');
      const start = e.at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28); let crc = 0, size = 0;
      const count = new Transform({ transform(chunk, _, next) { crc = crc32(chunk, crc); size += chunk.length; done += chunk.length; progress(done); next(null, chunk); } });
      mkdirSync(dirname(target), { recursive: true });
      const source = e.packed ? [createReadStream(file, { start, end: start + e.packed - 1 })] : [async function* nothing() { /* an empty file */ }];
      await pipeline(...source, ...(e.method === 8 && e.packed ? [zlib.createInflateRaw()] : []), count, createWriteStream(target), { signal });
      if (size !== e.size || crc !== e.crc) throw bad(`${e.name} in the zip file is damaged.`); made.push(parts.join('/'));
    }
  } finally { closeSync(fd); }
  return made;
}
