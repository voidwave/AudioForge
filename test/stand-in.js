// What it takes to try MOSS without MOSS: a download site on this computer, packs for it to serve, and a catalog
// whose engine is test/fake-moss.js. The tests use it, and so does app/smoke.js to try the packed app.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { crc32 } from '../src/unzip.js';

export const sha = (b) => createHash('sha256').update(b).digest('hex');
/** A zip file of [name, text or bytes] pairs. A name that ends in / is a folder. */
export function zipOf(entries) {
  const parts = [], list = []; let at = 0;
  for (const [name, data, o = {}] of entries) {
    const n = Buffer.from(name), raw = Buffer.from(data ?? ""), body = o.store || !raw.length ? raw : deflateRawSync(raw), head = Buffer.alloc(30), c = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(body === raw ? 0 : 8, 8); head.writeUInt32LE(o.crc ?? crc32(raw), 14); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); head.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42); list.push(c, n); parts.push(head, n, body); at += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16); return Buffer.concat([...parts, dir, end]);
}

export const FAKE = fileURLToPath(new URL('./fake-moss.js', import.meta.url));
/** Serves files like a download site: ranges, a redirect under /go/, and on request a line that drops or crawls. */
export async function site(files) {
  const hits = [], s = createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1)); hits.push(`${name} ${req.headers.range || ''}`.trim()); if (name.startsWith('go/')) { res.writeHead(302, { location: `/${name.slice(3)}` }); return res.end(); }
    const data = files[name], m = /^bytes=(\d+)-$/.exec(req.headers.range || ''), from = m && !s.plain ? +m[1] : 0; if (!data) { res.writeHead(404); return res.end('no'); } if (from >= data.length) { res.writeHead(416); return res.end(); }
    res.writeHead(from ? 206 : 200, { 'content-length': data.length - from, ...(from && { 'content-range': `bytes ${from}-${data.length - 1}/${data.length}` }) });
    if (s.drop?.[name] > from) { const to = s.drop[name]; delete s.drop[name]; res.write(data.subarray(from, to), () => setTimeout(() => res.destroy(), 30)); return; }
    if (s.crawl) { let at = from; const t = setInterval(() => { if (res.destroyed || at >= data.length) { clearInterval(t); if (!res.destroyed) res.end(); return; } res.write(data.subarray(at, at += 4096)); }, 4); return; }
    res.end(data.subarray(from));
  });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); }); s.hits = hits; s.base = `http://127.0.0.1:${s.address().port}`; return s;
}
export const MODEL = Buffer.alloc(400000); for (let i = 0; i < MODEL.length; i++) MODEL[i] = (i * 7 + (i >> 9)) & 255; MODEL.write('GGUF stand-in');
export const PACKS = { 'engine.zip': zipOf([['audiocpp_server.exe', 'MZ stand-in'], ['model_specs/', null], ['model_specs/moss_soundeffect.json', '{}'], ['tools/x.py', 'print()']]), 'runtime.zip': zipOf([['cudart64_12.dll', Buffer.alloc(90000, 3)]]), 'tiny.gguf': MODEL, 'broken.gguf': Buffer.from('broken model') };
export const catalogOf = (base, more = {}) => ({
  version: '0.0.1', anywhere: true,
  engines: { fake: { label: 'Stand-in card', note: 'for tests', backend: 'cuda', run: [process.execPath, FAKE], files: [{ name: 'engine.zip', url: `${base}/go/engine.zip`, size: PACKS['engine.zip'].length, sha256: sha(PACKS['engine.zip']), unpacked: 100 }, { name: 'runtime.zip', url: `${base}/runtime.zip`, size: PACKS['runtime.zip'].length, sha256: sha(PACKS['runtime.zip']), unpacked: 90000 }] }, slow: { label: 'Processor only', backend: 'cpu', run: [process.execPath, FAKE], files: [{ name: 'engine.zip', url: `${base}/engine.zip`, size: PACKS['engine.zip'].length, sha256: sha(PACKS['engine.zip']), unpacked: 100 }] } },
  models: { tiny: { label: 'Tiny', file: 'tiny.gguf', url: `${base}/tiny.gguf`, size: MODEL.length, sha256: sha(MODEL), memory: 1 }, broken: { label: 'Broken', file: 'broken.gguf', url: `${base}/broken.gguf`, size: 12, sha256: sha(PACKS['broken.gguf']), memory: 64 } }, ...more,
});
