// MOSS in the app: where its sounds are kept, how the engine is fetched and run, and what the page can ask for. The engine here is a stand-in (fake-moss.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as AF from '../src/index.js';
import { openLibrary } from '../src/library.js';

const fresh = () => openLibrary(mkdtempSync(join(tmpdir(), 'af-moss-'))), text = (r) => AF.recipeToText(r);
const tone = (hz, seconds = 0.5, sr = 48000) => Float32Array.from({ length: Math.round(seconds * sr) }, (_, i) => 0.8 * Math.sin((2 * Math.PI * hz * i) / sr));
const wav = (hz, seconds) => Buffer.from(AF.encodeWav({ left: tone(hz, seconds), sampleRate: 48000 }, { mono: true }));
const peak = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test('recordings are kept by their content and found when a sound is rendered', () => {
  const l = fresh(), a = l.media.put(wav(440)), b = l.media.put(wav(880, 0.25)); assert.match(a.id, /^[a-f0-9]{32}$/); assert.deepEqual([a.seconds, a.sampleRate, b.seconds], [0.5, 48000, 0.25]); assert.notEqual(a.id, b.id);
  assert.equal(l.media.put(wav(440)).id, a.id); assert.deepEqual(readdirSync(join(l.dir, '.audioforge', 'media')).sort(), [`${a.id}.wav`, `${b.id}.wav`].sort()); assert.ok(l.media.read(a.id).equals(wav(440)));
  for (const bad of [Buffer.from('no'), wav(440, 0)]) assert.throws(() => l.media.put(bad), { code: 400 }); for (const id of ['', '../x', 'abc', `${a.id.slice(0, 31)}g`, undefined]) { assert.equal(l.media.has(id), false, String(id)); assert.throws(() => l.media.read(id), { code: 404 }); }
  const r = { layers: [{ id: 'ai', method: 'recording', params: { file: a.id, seconds: a.seconds }, ai: { prompt: 'a tone' } }] }, out = AF.render(r); assert.deepEqual(out.warnings, []); assert.ok(peak(out.left) > 0.8 && Math.abs(out.left.length / out.sampleRate - 0.5) < 0.01);
  const other = fresh(); assert.equal(other.media.has(a.id), false); AF.media.drop(a.id); assert.ok(peak(AF.render(r).left) > 0.8, 'any open folder is asked');
});
test('the tries of a layer are kept on its shelf, and a recording goes only when nothing plays it', () => {
  const l = fresh(), a = l.media.put(wav(300)), b = l.media.put(wav(500)), c = l.media.put(wav(700)), at = (id) => join(l.dir, '.audioforge', 'media', `${id}.wav`), aside = (id) => join(l.dir, '.audioforge', 'media', 'aside', `${id}.wav`);
  assert.deepEqual(l.tries('shelf1'), []); l.addTry('shelf1', { id: a.id, prompt: 'door', seed: 4, steps: 50 }); l.addTry('shelf1', { id: b.id, prompt: 'door', seed: 5 }); l.addTry('shelf1', { id: a.id, prompt: 'door again', seed: 4 }); l.addTry('other22', { id: c.id });
  assert.deepEqual(l.tries('shelf1').map((t) => [t.id, t.prompt, t.seed]), [[b.id, 'door', 5], [a.id, 'door again', 4]]); assert.ok(l.tries('shelf1').every((t) => t.at > 1e12));
  for (const s of ['', 'ab', '../x', 'UPPER1', 'a/b/c/d', undefined]) { assert.throws(() => l.tries(s), { code: 400 }, String(s)); assert.throws(() => l.addTry(s, { id: a.id }), { code: 400 }); } assert.throws(() => l.addTry('shelf1', { id: 'f'.repeat(32) }), { code: 400 }); assert.throws(() => l.removeTry('shelf1', c.id), { code: 404 });
  const r = (id) => text({ layers: [{ id: 'ai', method: 'recording', params: { file: id, seconds: 0.5 }, ai: { prompt: 'door', shelf: 'shelf1' } }] });
  l.write('door', r(a.id)); l.removeTry('shelf1', a.id); assert.ok(existsSync(at(a.id)), 'the sound plays it'); assert.deepEqual(l.tries('shelf1').map((t) => t.id), [b.id]);
  l.addTry('other22', { id: b.id }); l.removeTry('shelf1', b.id); assert.ok(existsSync(at(b.id)), 'another shelf has it'); l.removeTry('other22', b.id); assert.ok(!existsSync(at(b.id)) && existsSync(aside(b.id))); assert.ok(l.media.has(b.id) && l.media.read(b.id).length > 44, 'still there for an undo');
  l.write('door', r(b.id)); assert.ok(existsSync(at(b.id)) && !existsSync(aside(b.id)), 'saving a sound that plays it brings it back');
  l.write('door', r(c.id)); l.remove('door'); l.removeTry('other22', c.id); assert.ok(existsSync(at(c.id)), 'a deleted sound and earlier versions still count'); assert.ok(existsSync(at(a.id)) && existsSync(at(b.id)));
  const d = l.media.put(wav(900)); l.addTry('shelf1', { id: d.id }); l.removeTry('shelf1', d.id); assert.equal(l.tidy(), 0); assert.ok(l.media.has(d.id)); const old = new Date(Date.now() - 8 * 864e5); utimesSync(aside(d.id), old, old); assert.equal(l.tidy(), 1); assert.ok(!l.media.has(d.id)); assert.equal(l.tidy(), 0);
  const e = l.media.put(wav(1100)); l.addTry('shelf1', { id: e.id }); l.removeTry('shelf1', e.id); utimesSync(aside(e.id), old, old); writeFileSync(join(l.dir, 'by hand.json'), r(e.id)); assert.equal(l.tidy(), 0); assert.ok(existsSync(at(e.id)), 'a file someone wrote by hand keeps it too');
  assert.equal(l.media.put(wav(900)).id, d.id); assert.ok(existsSync(at(d.id)));
});

// ---------- fetching and unpacking
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { createAi, pickEngine } from '../src/ai.js';
import { editorApi } from '../src/api.js';
import { crc32, unzip, zipList } from '../src/unzip.js';

const tmp = (name = 'af-ai-') => mkdtempSync(join(tmpdir(), name)), sha = (b) => createHash('sha256').update(b).digest('hex'), sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (what, test, ms = 20000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(15)) { const x = await test(); if (x) return x; } throw new Error(`Waited too long for ${what}.`); };
/** A zip file of [name, bytes, { store, crc }]. A name that ends in / is a folder. */
function zipOf(entries) {
  const parts = [], list = []; let at = 0;
  for (const [name, data, o = {}] of entries) {
    const n = Buffer.from(name), raw = Buffer.from(data ?? ""), body = o.store || !raw.length ? raw : deflateRawSync(raw), head = Buffer.alloc(30), c = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(body === raw ? 0 : 8, 8); head.writeUInt32LE(o.crc ?? crc32(raw), 14); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); head.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42); list.push(c, n); parts.push(head, n, body); at += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16); return Buffer.concat([...parts, dir, end]);
}

test('zip files are unpacked whole, checked, and kept inside their folder', async () => {
  const dir = tmp(), z = join(dir, 'a.zip'), big = Buffer.alloc(700000); for (let i = 0; i < big.length; i++) big[i] = (i * 31 + (i >> 8)) & 255; let seen = 0;
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926); assert.equal(crc32(Buffer.from('6789'), crc32(Buffer.from('12345'))), 0xcbf43926);
  writeFileSync(z, zipOf([['model_specs/', null], ['audiocpp_server.exe', 'MZ stand-in'], ['model_specs/moss_soundeffect.json', '{"a":1}', { store: true }], ['tools/gguf/convert.py', 'print()'], ['big.bin', big], ['empty.txt', '']]));
  assert.deepEqual(zipList(z).map((e) => [e.name, e.size, e.method, e.folder]), [['model_specs/', 0, 0, true], ['audiocpp_server.exe', 11, 8, false], ['model_specs/moss_soundeffect.json', 7, 0, false], ['tools/gguf/convert.py', 7, 8, false], ['big.bin', 700000, 8, false], ['empty.txt', 0, 0, false]]);
  const out = join(dir, 'out'), made = await unzip(z, out, { keep: (n) => !n.startsWith('tools/'), progress: (n) => { seen = n; } }); assert.deepEqual(made, ['audiocpp_server.exe', 'model_specs/moss_soundeffect.json', 'big.bin', 'empty.txt']); assert.equal(seen, 11 + 7 + 700000);
  assert.ok(readFileSync(join(out, 'big.bin')).equals(big)); assert.equal(readFileSync(join(out, 'model_specs', 'moss_soundeffect.json'), 'utf8'), '{"a":1}'); assert.equal(statSync(join(out, 'empty.txt')).size, 0); assert.ok(!existsSync(join(out, 'tools')));
  for (const name of ['../evil.txt', '/abs.txt', 'a/../../b.txt', 'C:/x.txt', 'x\\..\\..\\y.txt', 'a//b.txt', 'con:x']) { writeFileSync(z, zipOf([['ok.txt', 'fine'], [name, 'x']])); await assert.rejects(unzip(z, join(dir, 'out2')), /not allowed/, name); } assert.deepEqual(readdirSync(dir).sort(), ['a.zip', 'out', 'out2']); assert.deepEqual(readdirSync(join(dir, 'out2')), ['ok.txt']);
  writeFileSync(z, zipOf([['a.txt', 'hello hello hello', { crc: 7 }]])); await assert.rejects(unzip(z, join(dir, 'out3')), /a\.txt in the zip file is damaged/); writeFileSync(z, 'hello, not a zip'); assert.throws(() => zipList(z), /not a zip file/); writeFileSync(z, zipOf([['a.txt', 'x']]).subarray(10)); await assert.rejects(unzip(z, join(dir, 'out4')), /damaged|cut off/);
  const stop = new AbortController(); writeFileSync(z, zipOf([['big.bin', big]])); stop.abort(); await assert.rejects(unzip(z, join(dir, 'out5'), { signal: stop.signal }), { name: 'AbortError' });
});

// ---------- the engine, with a stand-in
const FAKE = fileURLToPath(new URL('./fake-moss.js', import.meta.url));
/** Serves files like a download site: ranges, a redirect under /go/, and on request a line that drops or crawls. */
async function site(files) {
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
const MODEL = Buffer.alloc(400000); for (let i = 0; i < MODEL.length; i++) MODEL[i] = (i * 7 + (i >> 9)) & 255; MODEL.write('GGUF stand-in');
const PACKS = { 'engine.zip': zipOf([['audiocpp_server.exe', 'MZ stand-in'], ['model_specs/', null], ['model_specs/moss_soundeffect.json', '{}'], ['tools/x.py', 'print()']]), 'runtime.zip': zipOf([['cudart64_12.dll', Buffer.alloc(90000, 3)]]), 'tiny.gguf': MODEL, 'broken.gguf': Buffer.from('broken model') };
const catalogOf = (base, more = {}) => ({
  version: '0.0.1', anywhere: true,
  engines: { fake: { label: 'Stand-in card', note: 'for tests', backend: 'cuda', run: [process.execPath, FAKE], files: [{ name: 'engine.zip', url: `${base}/go/engine.zip`, size: PACKS['engine.zip'].length, sha256: sha(PACKS['engine.zip']), unpacked: 100 }, { name: 'runtime.zip', url: `${base}/runtime.zip`, size: PACKS['runtime.zip'].length, sha256: sha(PACKS['runtime.zip']), unpacked: 90000 }] }, slow: { label: 'Processor only', backend: 'cpu', run: [process.execPath, FAKE], files: [{ name: 'engine.zip', url: `${base}/engine.zip`, size: PACKS['engine.zip'].length, sha256: sha(PACKS['engine.zip']), unpacked: 100 }] } },
  models: { tiny: { label: 'Tiny', file: 'tiny.gguf', url: `${base}/tiny.gguf`, size: MODEL.length, sha256: sha(MODEL), memory: 1 }, broken: { label: 'Broken', file: 'broken.gguf', url: `${base}/broken.gguf`, size: 12, sha256: sha(PACKS['broken.gguf']), memory: 64 } }, ...more,
});
const settled = (ai) => until('MOSS to finish', () => { const s = ai.state(); return !s.job && (!s.setup || s.setup.paused) && s; });

test('MOSS is fetched in pieces that are checked, goes on after a dropped line, and can be paused', async (t) => {
  const s = await site(PACKS), lib = fresh(), home = join(tmp(), 'AI ö'), ai = createAi(() => lib, { home, catalog: catalogOf(s.base), cards: [{ name: 'NVIDIA GeForce RTX 4070', memory: 12 * 2 ** 30 }], patience: 3 }); t.after(async () => { await ai.close(); s.close(); });
  let st = ai.state(); assert.deepEqual([st.can, st.ready, st.engine, st.model, st.setup, st.job, st.running], [true, false, 'fake', 'tiny', null, null, false]); await until('the cards', () => !ai.state().looking); st = ai.state(); assert.equal(st.need.bytes, PACKS['engine.zip'].length + PACKS['runtime.zip'].length + MODEL.length); assert.equal(st.card.name, 'NVIDIA GeForce RTX 4070');
  assert.throws(() => ai.generate({ shelf: 'shelf1', prompt: 'a door' }), { code: 409, message: /not set up/ });
  s.drop = { 'tiny.gguf': 150000 }; ai.setup(); assert.equal(ai.state().setup.paused, false); st = await settled(ai); assert.equal(st.setup, null, st.setup?.error); assert.equal(st.ready, true); assert.equal(st.need.bytes, 0);
  assert.ok(s.hits.includes('go/engine.zip') && s.hits.some((h) => /^tiny\.gguf bytes=\d+-$/.test(h)), s.hits.join(', ')); assert.ok(readFileSync(join(home, 'models', 'tiny.gguf')).equals(MODEL)); assert.deepEqual(readdirSync(join(home, 'engine', 'fake-0.0.1')).sort(), ['audiocpp_server.exe', 'cudart64_12.dll', 'engine.zip.ok', 'model_specs', 'ok.json', 'runtime.zip.ok']); assert.deepEqual(readdirSync(join(home, 'downloads')), []);
  assert.deepEqual([st.card.name, st.card.memory, st.warn], ['Stand-in RTX 4070', 12884901888, '']); assert.deepEqual(st.options.devices, [{ index: 0, name: 'Stand-in RTX 4070', memory: 12884901888 }]); assert.deepEqual(st.options.engines.map((e) => [e.key, e.here]), [['fake', true], ['slow', false]]);
  const before = s.hits.length; ai.setup(); await settled(ai); assert.equal(s.hits.length, before, 'nothing is fetched twice');

  await ai.configure({ model: 'broken' }); st = ai.state(); assert.deepEqual([st.ready, st.model, st.need.bytes], [false, 'broken', 12]); await assert.rejects(ai.configure({ model: 'huge' }), { code: 400 }); await assert.rejects(ai.configure({ engine: 'warp' }), { code: 400 });
  await ai.configure({ model: 'tiny', engine: 'slow' }); st = ai.state(); assert.deepEqual([st.ready, st.engine, st.need.bytes], [false, 'slow', PACKS['engine.zip'].length]); assert.match(st.warn, /many times slower/);
  await ai.remove(); assert.deepEqual(readdirSync(home), ['moss.json']); await ai.configure({ engine: '' }); st = ai.state(); assert.equal(st.ready, false); assert.equal(st.need.bytes, PACKS['engine.zip'].length + PACKS['runtime.zip'].length + MODEL.length);
  s.crawl = true; ai.setup(); await until('some of it', () => ai.state().setup.done > 30000); await ai.pause(); st = ai.state(); assert.deepEqual([st.setup.paused, st.setup.error, st.ready], [true, '', false]); assert.ok(st.need.bytes < st.setup.total && st.need.bytes > 0);
  s.crawl = false; s.hits.length = 0; ai.setup(); st = await settled(ai); assert.equal(st.setup, null); assert.equal(st.ready, true); assert.ok(s.hits.some((h) => /bytes=\d+-$/.test(h)), s.hits.join(', ')); assert.ok(readFileSync(join(home, 'models', 'tiny.gguf')).equals(MODEL));
});
test('a download that is not what it should be is refused', async (t) => {
  const s = await site({ ...PACKS, 'tiny.gguf': Buffer.concat([MODEL.subarray(0, 1000), Buffer.from('X'), MODEL.subarray(1001)]) }), lib = fresh(), home = tmp(), ai = createAi(() => lib, { home, catalog: catalogOf(s.base), cards: [], patience: 1 }); t.after(async () => { await ai.close(); s.close(); });
  ai.setup(); let st = await settled(ai); assert.match(st.setup.error, /tiny\.gguf did not arrive as it should/); assert.equal(st.ready, false); assert.ok(!existsSync(join(home, 'models', 'tiny.gguf')) && !existsSync(join(home, 'downloads', 'tiny.gguf.part'))); assert.ok(existsSync(join(home, 'engine', 'fake-0.0.1', 'ok.json')), 'what was fine stays');
  const gone = createAi(() => lib, { home: tmp(), catalog: catalogOf(`${s.base}/nowhere`), cards: [], patience: 1 }); gone.setup(); st = await settled(gone); assert.match(st.setup.error, /server answered 404/);
  const dead = createAi(() => lib, { home: tmp(), catalog: catalogOf('http://127.0.0.1:9'), cards: [], patience: 1 }); dead.setup(); st = await settled(dead); assert.match(st.setup.error, /^The download stopped: .+\. Check the connection and continue\.$/); assert.equal(st.setup.paused, true);
  const plain = await site(PACKS); plain.plain = true; plain.drop = { 'tiny.gguf': 90000 }; const again = createAi(() => lib, { home: tmp(), catalog: catalogOf(plain.base), cards: [], patience: 1 }); again.setup(); st = await settled(again); assert.equal(st.setup, null, st.setup?.error); assert.equal(st.ready, true, 'a server without ranges sends it all again'); plain.close();
});
test('MOSS makes tries from a prompt, stops when asked, and says what went wrong', async (t) => {
  const s = await site(PACKS), lib = fresh(), home = tmp(), ai = createAi(() => lib, { home, catalog: catalogOf(s.base), cards: [], patience: 1 }); t.after(async () => { await ai.close(); s.close(); }); ai.setup(); await settled(ai);
  for (const [q, why] of [[{ shelf: 'shelf1', prompt: '  ' }, /Write a prompt first/], [{ shelf: 'no', prompt: 'x' }, /shelf/], [{ shelf: 'shelf1', prompt: 'x'.repeat(2001) }, /too long/]]) assert.throws(() => ai.generate(q), { code: 400, message: why });
  const { job } = ai.generate({ shelf: 'shelf1', prompt: ' A heavy wooden door slams ', negative: 'music', seconds: 0.64, steps: 6, tries: 3, guidance: 3.5 }); let st = ai.state(); assert.deepEqual([st.job.id, st.job.tries, st.job.made, st.job.stopping], [job, 3, [], false]); assert.ok(st.job.left > 0 && st.job.part > 0 && st.job.part < 1); assert.throws(() => ai.generate({ shelf: 'shelf1', prompt: 'x' }), { code: 409 }); await assert.rejects(ai.configure({ unload: 1 }), { code: 409 });
  st = await settled(ai); assert.deepEqual([st.last.error, st.last.stopped, st.last.made.length, st.running, st.guess], ['', false, 3, true, false]); assert.ok(st.perStep > 0 && st.perStep < 1);
  const made = lib.tries('shelf1'); assert.deepEqual(made.map((x) => x.id), st.last.made); assert.equal(new Set(made.map((x) => x.seed)).size, 3); assert.deepEqual(made.map((x) => [x.prompt, x.negative, x.seconds, x.steps, x.guidance, x.shift, x.suffix, x.engine, x.model]), Array(3).fill(['A heavy wooden door slams', 'music', 0.6, 6, 3.5, 5, true, 'fake', 'tiny']));
  const a = AF.decodeWav(lib.media.read(made[0].id)); assert.deepEqual([a.sampleRate, a.left.length], [48000, 28800]); assert.ok(peak(a.left) > 0.3); const r = { layers: [{ id: 'ai', method: 'recording', params: { file: made[0].id, seconds: 0.6 }, ai: { prompt: 'A heavy wooden door slams', shelf: 'shelf1' } }] }; assert.deepEqual(AF.render(r).warnings, []);
  ai.generate({ shelf: 'shelf2', prompt: 'beep', seconds: 0.2, steps: 2, tries: 2, seed: 7 }); await settled(ai); ai.generate({ shelf: 'shelf2', prompt: 'beep', seconds: 0.2, steps: 2, tries: 2, seed: 7 }); await settled(ai); assert.deepEqual(lib.tries('shelf2').map((x) => x.seed), [7, 8], 'the same seed gives the same sound, kept once');
  ai.generate({ shelf: 'shelf3', prompt: 'a slow storm', seconds: 1, steps: 60, tries: 4 }); await until('the first', () => ai.state().job?.made.length === 1, 30000); const t0 = Date.now(); await ai.stop(); st = ai.state(); assert.ok(Date.now() - t0 < 5000); assert.deepEqual([st.job, st.last.stopped, st.last.error, st.last.made.length, st.running], [null, true, '', 1, false]); assert.equal(lib.tries('shelf3').length, 1);
  ai.generate({ shelf: 'shelf3', prompt: 'out of memory please', steps: 2 }); st = await settled(ai); assert.match(st.last.error, /ran out of memory/); assert.match(st.last.details, /CUDA error: out of memory/); assert.equal(st.running, true, 'it started again by itself');
  ai.generate({ shelf: 'shelf3', prompt: 'crash now', steps: 2 }); st = await settled(ai); assert.match(st.last.error, /stopped before the sound was ready/); await until('it to end', () => !ai.state().running); ai.generate({ shelf: 'shelf3', prompt: 'fine again', steps: 2, seconds: 0.2, tries: 1 }); st = await settled(ai); assert.equal(st.last.error, ''); assert.equal(lib.tries('shelf3').length, 2);
  await ai.free(); assert.equal(ai.state().running, false); await ai.configure({ model: 'broken' }); ai.setup(); await settled(ai); ai.generate({ shelf: 'shelf3', prompt: 'x', steps: 2 }); st = await settled(ai); assert.match(st.last.error, /^MOSS could not start: CUDA error: no CUDA-capable device is detected\. Updating the driver/); assert.match(ai.state().warn, /has 12 GB of memory and MOSS wants about 64 GB/);
});
test('the page reaches recordings, tries and MOSS through the app', async (t) => {
  const s = await site(PACKS), lib = fresh(), ai = createAi(() => lib, { home: tmp(), catalog: catalogOf(s.base), cards: [], patience: 1 }), page = editorApi(() => lib, { ai }), bare = editorApi(() => lib); t.after(async () => { await ai.close(); s.close(); });
  const go = async (method, url, body, api = page) => { const u = new URL(url, 'http://x'), r = await api({ method, path: u.pathname, query: u.searchParams, body: async () => (Buffer.isBuffer(body) ? body : Buffer.from(body === undefined ? '' : JSON.stringify(body))) }); return [r.status, r.type === 'application/json' ? JSON.parse(r.data) : r.data, r.type]; };
  const state = async () => (await go('GET', '/api/ai'))[1], rest = () => until('MOSS to finish', async () => { const x = await state(); return !x.job && (!x.setup || x.setup.paused) && x; });
  let [code, st] = await go('GET', '/api/ai', undefined, bare); assert.deepEqual([code, st.can], [200, false]); assert.match(st.why, /Windows PC/); for (const what of ['setup', 'generate', 'stop', 'free', 'remove', 'pause']) assert.equal((await go('POST', `/api/ai/${what}`, {}, bare))[0], 404, what);
  st = await state(); assert.deepEqual([st.can, st.ready, st.job, st.setup, st.settings.model], [true, false, null, null, 'tiny']); assert.deepEqual(await go('POST', '/api/ai/generate', { shelf: 'shelf1', prompt: 'a door' }), [409, { error: 'MOSS is not set up yet.' }, 'application/json']);
  assert.equal((await go('POST', '/api/ai/setup'))[0], 200); st = await rest(); assert.deepEqual([st.ready, st.setup], [true, null]); assert.equal((await go('POST', '/api/ai/generate', 'not json'))[0], 400); assert.equal((await go('POST', '/api/ai/generate', { shelf: '../x', prompt: 'a door' }))[0], 400);
  [code, st] = await go('POST', '/api/ai/generate', { shelf: 'shelf1', prompt: 'a door slams', seconds: 0.3, steps: 3, tries: 2 }); assert.deepEqual([code, typeof st.job], [200, 'number']); st = await rest(); assert.deepEqual([st.last.id, st.last.error, st.last.made.length], [st.last.id, '', 2]);
  let list; [code, list] = await go('GET', '/api/tries?shelf=shelf1'); assert.deepEqual([code, list.map((x) => x.id), list[0].prompt, list[0].steps], [200, st.last.made, 'a door slams', 3]); assert.equal((await go('GET', '/api/tries?shelf=..'))[0], 400); assert.deepEqual((await go('GET', '/api/tries?shelf=empty1'))[1], []);
  const [c2, bytes, type] = await go('GET', `/api/media?id=${list[0].id}`); assert.deepEqual([c2, type], [200, 'audio/wav']); assert.equal(AF.decodeWav(bytes).left.length, 14400); assert.equal((await go('GET', `/api/media?id=${'0'.repeat(32)}`))[0], 404); assert.equal((await go('GET', '/api/media?id=../../etc/passwd'))[0], 404);
  // a try that was deleted comes back whole, and only what a try has is kept of what the page sends
  [code, list] = await go('DELETE', `/api/tries?shelf=shelf1&id=${st.last.made[0]}`); assert.deepEqual([code, list.map((x) => x.id)], [200, [st.last.made[1]]]); assert.equal((await go('DELETE', `/api/tries?shelf=shelf1&id=${st.last.made[0]}`))[0], 404);
  const gone = { ...(await go('GET', '/api/tries?shelf=shelf1'))[1][0], id: st.last.made[0], at: 5, prompt: 'p'.repeat(3000), extra: { deep: 1 }, steps: 'many' }; [code, list] = await go('PUT', '/api/tries?shelf=shelf1', { tries: [gone] });
  assert.deepEqual([code, list.map((x) => x.id)], [200, st.last.made], 'in the order they were made'); assert.deepEqual([list[0].prompt.length, list[0].extra, list[0].steps, list[0].at], [2000, undefined, undefined, 5]); assert.ok(existsSync(join(lib.dir, '.audioforge', 'media', `${gone.id}.wav`)), 'its recording is back in place');
  for (const bad of [{ tries: 'x' }, {}, { tries: Array(65).fill(gone) }, { tries: [{ id: 'f'.repeat(32) }] }]) assert.equal((await go('PUT', '/api/tries?shelf=shelf1', bad))[0], 400); assert.equal((await go('PUT', '/api/tries?shelf=shelf1', 'no'))[0], 400);
  // settings, stopping and giving the memory back
  [code, st] = await go('PUT', '/api/ai/settings', { unload: 15 }); assert.equal(code, 200); assert.equal((await state()).settings.unload, 15); assert.equal((await go('PUT', '/api/ai/settings', { engine: 'none' }))[0], 400);
  await go('POST', '/api/ai/generate', { shelf: 'shelf2', prompt: 'a slow storm', seconds: 1, steps: 60, tries: 3 }); assert.equal((await go('POST', '/api/ai/free'))[0], 409); assert.equal((await go('POST', '/api/ai/stop'))[0], 200); st = await state(); assert.deepEqual([st.job, st.last.stopped, st.running], [null, true, false]);
  assert.equal((await go('POST', '/api/ai/remove'))[0], 200); st = await state(); assert.deepEqual([st.ready, st.options.engines.some((e) => e.here)], [false, false]); assert.equal((await go('GET', '/api/tries?shelf=shelf1'))[1].length, 2, 'what it made stays');
});
test('graphics cards choose the build of the engine', () => {
  for (const [name, k] of [['NVIDIA GeForce RTX 5070 Ti', 'cuda13.3'], ['NVIDIA GeForce RTX 5090 D', 'cuda13.3'], ['NVIDIA RTX PRO 6000 Blackwell', 'cuda13.3'], ['NVIDIA GeForce RTX 4060 Laptop GPU', 'cuda12.4'], ['NVIDIA GeForce GTX 1660 SUPER', 'cuda12.4'], ['NVIDIA GeForce GTX 1050 Ti', 'cuda12.4'], ['NVIDIA RTX A4000', 'cuda12.4'], ['NVIDIA GeForce GTX 970', 'vulkan'], ['AMD Radeon RX 7800 XT', 'vulkan'], ['Intel(R) Arc(TM) A770 Graphics', 'vulkan'], ['Microsoft Basic Display Adapter', 'cpu'], ['', 'cpu']]) assert.equal(pickEngine([{ name }]), k, name);
  assert.equal(pickEngine([{ name: 'Intel(R) UHD Graphics 630' }, { name: 'NVIDIA GeForce RTX 3060' }]), 'cuda12.4'); assert.equal(pickEngine([]), 'cpu');
});
