// Writes a zip file. No dependencies.
import { deflateRawSync } from 'node:zlib';

const TABLE = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** files: [[name, bytes]]. The date is always the same, so the same content gives the same file. */
export function zip(files) {
  const parts = [], list = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), body = deflateRawSync(data, { level: 9 }), head = Buffer.alloc(26); head.writeUInt16LE(20, 0); head.writeUInt16LE(0x800, 2); head.writeUInt16LE(8, 4); head.writeUInt16LE(33, 8); head.writeUInt32LE(crc(data), 10); head.writeUInt32LE(body.length, 14); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(n.length, 22);
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(20, 4); head.copy(entry, 6); entry.writeUInt32LE(at, 42); list.push(entry, n); parts.push(Buffer.from([0x50, 0x4b, 3, 4]), head, n, body); at += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16); return Buffer.concat([...parts, dir, end]);
}
