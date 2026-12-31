// MOSS in the app: gets the engine and the model, runs the engine on this computer and has it make sounds. No dependencies.
// The engine is audio.cpp (github.com/0xShug0/audio.cpp, Apache 2.0), which runs the model MOSS-SoundEffect v2 (Apache 2.0) on a graphics
// card or on the processor. Both are fetched once, only when the person asks for it, checked against the sizes and checksums written
// here, and kept in one folder. The prompt only ever goes to the engine on this computer.
import { execFile, spawn } from 'node:child_process';
import { createHash, randomInt } from 'node:crypto';
import { once } from 'node:events';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as https from 'node:https';
import { createServer } from 'node:net';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { put } from './library.js';
import { AI } from './schema.js';
import { appData } from './settings.js';
import { unzip } from './unzip.js';

const oops = (code, text, more) => Object.assign(new Error(text), { code }, more), wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sizeOf = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
const windows = process.platform === 'win32', engines = new Set();
process.on('exit', () => { for (const c of engines) try { c.kill(); } catch { /* gone */ } }); // an engine never outlives the program that started it

/** Where the engine and the model are kept. They are large and can be fetched again, so on Windows they stay out of the roaming profile: %LOCALAPPDATA%\AudioForge\AI. */
export const aiHome = () => process.env.AUDIOFORGE_AI || (process.env.AUDIOFORGE_DATA ? join(process.env.AUDIOFORGE_DATA, 'AI') : windows && process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'AudioForge', 'AI') : join(appData(), 'AI'));

const RELEASE = 'https://github.com/0xShug0/audio.cpp/releases/download/v0.9.9/audio-v0.9.9-', HUB = 'https://huggingface.co/audio-cpp/audio.cpp-gguf/resolve/260c7cdefe0c7508190235869deae079782dd5e4/MOSS-SoundEffect-v2-GGUF/';
const pack = (name, size, sha256, unpacked) => ({ name: `${name}.zip`, url: `${RELEASE}${name}.zip`, size, sha256, unpacked });
/** What is fetched, from where, and what it must be: one build of the engine for each kind of graphics card, and the model in two precisions. */
export const CATALOG = {
  version: '0.9.9',
  engines: {
    'cuda12.4': { label: 'NVIDIA card', note: 'GTX 10 to RTX 40', backend: 'cuda', files: [pack('bin-windows-x64-cuda12.4', 479185945, '76410953f6097e766d4d2c7898839da9de444da4ce47e0853f9caeca9c512645', 1252.4e6), pack('cudart-windows-x64-cuda12.4', 607273675, 'e395a4bbbb25222abc8af420d5cc29f8dedd0795a23ee3bd675c737572338dc4', 865.9e6)] },
    'cuda13.3': { label: 'NVIDIA card', note: 'RTX 50', backend: 'cuda', files: [pack('bin-windows-x64-cuda13.3', 289479192, 'fa125a53e4218e71927d7aaa2e879e0c619fa911a4f56adf2c680632992cd3f0', 364.4e6), pack('cudart-windows-x64-cuda13.3', 575457454, 'a93baa4b3807e32eac5aa7024fbaff2a7a4091d1b65cfac15b84e91382375c89', 768.8e6)] },
    vulkan: { label: 'Any graphics card', note: 'AMD, Intel and others', backend: 'vulkan', files: [pack('bin-windows-x64-vulkan', 92304926, '5e85e515f4d0e61bc4ed531633ace5c424e9ff502e826f8a1d202cba3dd91d2b', 270.5e6)] },
    cpu: { label: 'Processor only', note: 'works everywhere, many times slower', backend: 'cpu', files: [pack('bin-windows-x64-cpu', 40423811, 'a1c073ad7432b6be30cea5c0067faeb474f53464fcc0bbc9a615c4bb1debfd52', 97.5e6)] },
  },
  models: {
    q8_0: { label: 'Standard', file: 'moss-soundeffect-v2-q8_0.gguf', url: `${HUB}moss-soundeffect-v2-q8_0.gguf`, size: 4001175520, sha256: '99feab80176e5fdd178aa005fa5e4079f8f6a8c45e576b8c4b48f26981ce63a1', memory: 5.5 },
    bf16: { label: 'Full precision', file: 'moss-soundeffect-v2-bf16.gguf', url: `${HUB}moss-soundeffect-v2-bf16.gguf`, size: 6627551200, sha256: '28804478da9867f70ba85385580e597d2279ee4550aff0624d0032dd28dfa706', memory: 8 },
  },
};
const GUESS = { cuda: 0.35, vulkan: 0.45, cpu: 20 }; // seconds for one step, until this computer has made a sound

const NVIDIA = /nvidia|geforce|quadro|\brtx\b|\bgtx\b|titan/i, UNREAL = /basic (display|render)|remote|virtual|mirror|parsec|citrix|vmware|hyper-v|displaylink|\bidd\b|spacedesk/i;
/** Which build of the engine fits these graphics cards: [{ name }]. The first NVIDIA card decides, then any other real card, then the processor. */
export function pickEngine(cards) {
  const names = cards.map((c) => `${c?.name || ''}`).filter((n) => n && !UNREAL.test(n)), n = names.find((x) => NVIDIA.test(x));
  if (n && /\brtx\s*50[5-9]0|blackwell/i.test(n)) return 'cuda13.3';
  if (n && /\brtx\b|\bgtx\s*1[06]\d\d|titan|tesla|quadro\s+[pt]\d/i.test(n)) return 'cuda12.4';
  return names.length ? 'vulkan' : 'cpu'; // an older NVIDIA card too: Vulkan asks less of it
}
/** The graphics cards of this computer: [{ name, memory }], memory in bytes or 0 when it is not known. Only looks on Windows. */
export async function findCards() {
  if (!windows) return [];
  const run = (cmd, args) => new Promise((ok) => { execFile(cmd, args, { windowsHide: true, timeout: 15000, encoding: 'utf8' }, (e, out) => ok(e ? '' : `${out}`)); });
  const cards = (await run('nvidia-smi', ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits'])).split(/\r?\n/).map((l) => l.split(',').map((s) => s.trim())).filter(([name, mb]) => name && +mb > 0).map(([name, mb, driver]) => ({ name, memory: +mb * 1048576, driver: driver || '' }));
  const shell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), seen = await run(shell, ['-NoProfile', '-NonInteractive', '-Command', "Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name + '|' + $_.AdapterRAM }"]);
  for (const line of seen.split(/\r?\n/)) { const [name, ram] = line.split('|').map((s) => s.trim()); if (name && !UNREAL.test(name) && !cards.some((c) => c.name === name)) cards.push({ name, memory: +ram > 0 && +ram < 4e9 ? +ram : 0, driver: '' }); } // Windows counts no further than 4 GB here
  return cards;
}

/** Turns what went wrong into something a person can act on. tail: the last the engine wrote. */
function explain(e, tail = '') {
  const t = `${e?.message || e}`.trim(), all = `${t}\n${tail}`;
  if (/out of memory|insufficient_memory|failed to allocate|bad_alloc|OutOfDeviceMemory|not enough memory|ENOMEM/i.test(all)) return 'The graphics card ran out of memory. Close other programs that use it and try again, or pick another way to run MOSS in AI settings.';
  if (e?.code === 'ENOSPC' || /ENOSPC|no space left/i.test(t)) return 'The drive is full. Free some room, or pick another folder in AI settings.';
  if (e?.code === 'ESTART') return /cuda|nvidia/i.test(all) ? `${t} Updating the driver of the graphics card often fixes this.` : /vulkan/i.test(all) ? `${t} Updating the driver of the graphics card often fixes this, or pick the processor in AI settings.` : t;
  if (/ECONNRESET|ECONNREFUSED|socket hang up|EPIPE|aborted/i.test(t)) return 'MOSS stopped before the sound was ready.';
  return t || 'Something went wrong.';
}
const fetchProblem = (e) => (e?.code === 'ESUM' || e?.code === 'ECUT' || e?.code === 'EZIP' || e?.code === 'EHTTP' ? e.message : e?.code === 'ENOSPC' ? 'The drive is full. Free some room, or pick another folder in AI settings.' : ['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY'].includes(e?.code) ? 'A file of MOSS could not be put in place, because another program holds it. That is often a virus scanner. Try again in a moment.' : `The download stopped: ${`${e?.cause?.message || e?.message || e}`.replace(/\.$/, '')}. Check the connection and continue.`);

const OURS = ['engine', 'models', 'downloads', 'engine.json', 'engine.log'];
/** Takes the engine and the model off the drive, and their folder if nothing else is in it. For the uninstaller. */
export function forgetAi(home = aiHome()) {
  if (!home || !fs.existsSync(home)) return; for (const n of [...OURS, 'moss.json']) fs.rmSync(join(home, n), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  try { fs.rmdirSync(home); } catch { /* something else is in it, which is not ours to delete */ }
}
/** What the surroundings ask for: AUDIOFORGE_AI_SERVER is the address of an audio.cpp server to use as it is, AUDIOFORGE_AI_CATALOG a file to read instead of CATALOG (for trying things out). */
export const aiOptions = () => ({ server: process.env.AUDIOFORGE_AI_SERVER || '', ...(process.env.AUDIOFORGE_AI_CATALOG && { catalog: JSON.parse(fs.readFileSync(process.env.AUDIOFORGE_AI_CATALOG, 'utf8')) }) });

/**
 * MOSS for one folder of sounds. lib() gives the open folder, where the sounds go.
 * opt: home (folder for engine and model), catalog (instead of CATALOG), server (address of an audio.cpp server that runs already, so nothing is fetched or started),
 * fetch, cards (instead of looking for the graphics cards).
 */
export function createAi(lib, opt = {}) {
  const catalog = opt.catalog || CATALOG, remote = opt.server || '', doFetch = opt.fetch || ((...a) => fetch(...a)); let home = opt.home || aiHome();
  const can = !!remote || !!catalog.anywhere || (windows && process.arch === 'x64'), why = can ? '' : 'MOSS makes sounds in AudioForge on a Windows PC.';
  const P = { engine: (k) => join(home, 'engine', `${k}-${catalog.version}`), model: (m) => join(home, 'models', catalog.models[m].file), part: (f) => join(home, 'downloads', `${f.name}.part`), conf: () => join(home, 'moss.json'), log: () => join(home, 'engine.log'), config: () => join(home, 'engine.json') };
  const read = () => { try { const c = JSON.parse(fs.readFileSync(P.conf(), 'utf8')); return c && typeof c === 'object' ? c : {}; } catch { return {}; } };
  let conf = { engine: '', device: -1, model: '', unload: 5, speed: {}, load: {}, tail: {}, ...read() }, cards = null, looking = null, devices = {}, setup = null, job = null, last = null, proc = null, idle = null, count = 0;
  const save = () => { try { put(P.conf(), JSON.stringify(conf, null, 2)); } catch { /* it is only what was learned */ } };

  // ---------- what is chosen, and what is there
  const look = () => (looking ||= Promise.resolve(opt.cards ? opt.cards : findCards()).then((c) => { cards = c; }, () => { cards = []; }));
  const engineKey = () => { if (Object.hasOwn(catalog.engines, conf.engine)) return conf.engine; const k = pickEngine(cards || []); return Object.hasOwn(catalog.engines, k) ? k : Object.keys(catalog.engines)[0]; };
  const modelKey = () => (Object.hasOwn(catalog.models, conf.model) ? conf.model : Object.keys(catalog.models)[0]);
  const hasEngine = (k = engineKey()) => !!remote || fs.existsSync(join(P.engine(k), 'ok.json')), hasModel = (m = modelKey()) => !!remote || (fs.existsSync(P.model(m)) && fs.existsSync(`${P.model(m)}.ok`));
  const command = (k) => catalog.engines[k].run || [join(P.engine(k), 'audiocpp_server.exe')];
  /** What still has to be fetched: the packs of the engine that are not unpacked yet, and the model. */
  const todo = (k = engineKey(), m = modelKey()) => (remote ? [] : [...(hasEngine(k) ? [] : catalog.engines[k].files.filter((f) => !fs.existsSync(join(`${P.engine(k)}.part`, `${f.name}.ok`))).map((f) => ({ ...f, kind: 'engine' }))), ...(hasModel(m) ? [] : [{ ...catalog.models[m], name: catalog.models[m].file, kind: 'model' }])]);
  const free = () => { if (!fs.statfsSync) return null; for (let d = home; ;) { try { const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch { const up = dirname(d); if (up === d) return null; d = up; } } };
  const need = () => { const list = todo(), got = list.reduce((n, f) => n + Math.min(f.size, sizeOf(P.part(f))), 0), bytes = list.reduce((n, f) => n + f.size, 0); return { bytes: bytes - got, room: bytes - got + list.reduce((n, f) => n + (f.unpacked || 0), 0), free: list.length ? free() : null }; };
  async function listDevices(k = engineKey()) {
    if (remote || !hasEngine(k)) return []; if (devices[k]) return devices[k]; const [cmd, ...args] = command(k);
    const out = await new Promise((ok) => { execFile(cmd, [...args, '--list-devices', '--json'], { cwd: P.engine(k), windowsHide: true, timeout: 40000, encoding: 'utf8', maxBuffer: 1 << 22 }, (e, text) => ok(`${text || ''}`)); });
    try { devices[k] = JSON.parse(out.slice(out.indexOf('{"schema_version"'))).devices.map((d) => ({ backend: d.backend, index: d.index, name: d.description || d.name || `${d.backend} ${d.index}`, type: d.type || '', memory: d.memory?.total_bytes || 0 })); } catch { devices[k] = []; }
    return devices[k];
  }
  /** The card the engine will work on, or null: the chosen one, else the real card with the most memory. */
  const device = (k = engineKey()) => { const b = catalog.engines[k].backend, all = (devices[k] || []).filter((d) => d.backend === b); return b === 'cpu' ? null : all.find((d) => d.index === conf.device) || [...all].sort((x, y) => (y.type === 'gpu') - (x.type === 'gpu') || y.memory - x.memory)[0] || null; };

  // ---------- fetching
  const hashFile = async (file, hash, signal) => { for await (const c of fs.createReadStream(file, { highWaterMark: 1 << 20 })) { if (signal.aborted) throw oops('ABORT', 'Stopped.'); hash.update(c); } };
  const nap = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(done, ms); function done() { signal?.removeEventListener('abort', stop); ok(); } function stop() { clearTimeout(t); no(oops('ABORT', 'Stopped.')); } signal?.addEventListener('abort', stop, { once: true }); });
  const move = async (a, b) => { for (let i = 1; ; i++) try { fs.renameSync(a, b); return; } catch (e) { if (i > 30 || !['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e; await nap(60 * i); } }; // a virus scanner may hold what was just written, for up to half a minute
  /** Fetches one file to `part`, going on where an earlier try left off, and checks it. progress(bytes so far), phase('check' or 'fetch'). */
  async function download(f, part, progress, phase, signal) {
    fs.mkdirSync(dirname(part), { recursive: true });
    for (let tries = 0; ; tries++) {
      let have = sizeOf(part), hash = createHash('sha256'); if (have > f.size) { fs.rmSync(part, { force: true }); have = 0; } const start = have;
      try {
        if (have) { phase('check'); await hashFile(part, hash, signal); } progress(have);
        if (have < f.size) {
          phase('fetch'); const res = await doFetch(f.url, { headers: have ? { range: `bytes=${have}-` } : {}, redirect: 'follow', cache: 'no-store', signal }); // no-store: a browser's cache must not keep a second copy of 4 GB
          if (res.status === 200 && have) { have = 0; hash = createHash('sha256'); } else if (res.status !== 200 && res.status !== 206) { try { await res.body?.cancel(); } catch { /* it is closed */ } throw oops('EHTTP', `The download server answered ${res.status}.`, { status: res.status }); }
          const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' }); let failed = null; out.on('error', (e) => { failed = e; });
          try { for await (const chunk of res.body) { if (failed) throw failed; hash.update(chunk); have += chunk.length; progress(have); if (have > f.size) throw oops('ECUT', 'More arrived than the file should have.'); if (!out.write(chunk)) await once(out, 'drain'); } } finally { await new Promise((r) => { out.end(r); }); } if (failed) throw failed;
        }
        if (have !== f.size) throw oops('ECUT', 'The download was cut off.');
        if (hash.digest('hex') !== f.sha256) { fs.rmSync(part, { force: true }); throw oops('ESUM', `${f.name} did not arrive as it should (its checksum is wrong).`); }
        return;
      } catch (e) {
        if (signal.aborted) throw oops('ABORT', 'Stopped.'); if (have - start > 1e6) tries = 0; // it got somewhere, so the line is only shaky
        if (e.code === 'ENOSPC' || tries >= 5 || (e.code === 'ESUM' && tries >= 1) || (e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429)) throw e;
        await nap([2, 4, 8, 15, 30][tries] * (opt.patience ?? 1000), signal);
      }
    }
  }
  /** Once every pack of an engine is unpacked, it becomes the engine. */
  async function settle(k) {
    const part = `${P.engine(k)}.part`, e = catalog.engines[k]; if (hasEngine(k) || !e.files.every((f) => fs.existsSync(join(part, `${f.name}.ok`)))) return;
    if (!e.run && !fs.existsSync(join(part, 'audiocpp_server.exe'))) throw oops('EZIP', 'The engine is not in what was fetched.');
    fs.writeFileSync(join(part, 'ok.json'), JSON.stringify({ engine: k, version: catalog.version, at: Date.now() })); fs.rmSync(P.engine(k), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); await move(part, P.engine(k));
  }
  async function runSetup(s) {
    try {
      await look(); const k = engineKey(), m = modelKey(), list = todo(k, m); s.total = list.reduce((n, f) => n + f.size, 0); const got = Object.fromEntries(list.map((f) => [f.name, Math.min(f.size, sizeOf(P.part(f)))]));
      const tell = () => { s.done = Object.values(got).reduce((a, b) => a + b, 0); const now = Date.now(); if (now - s.t > 1000) { const r = (s.done - s.b) / ((now - s.t) / 1000); s.rate = s.rate ? 0.6 * s.rate + 0.4 * r : r; s.t = now; s.b = s.done; } }; tell(); s.b = s.done; await settle(k);
      for (const f of list) {
        s.file = f.kind; await download(f, P.part(f), (n) => { got[f.name] = n; tell(); }, (p) => { if (s.phase !== p) { s.phase = p; s.t = Date.now(); s.b = s.done; s.rate = 0; } }, s.stop.signal);
        if (f.kind === 'engine') { s.phase = 'unpack'; await unzip(P.part(f), `${P.engine(k)}.part`, { keep: (n) => n !== 'tools' && !n.startsWith('tools/'), signal: s.stop.signal }); fs.writeFileSync(join(`${P.engine(k)}.part`, `${f.name}.ok`), ''); fs.rmSync(P.part(f), { force: true }); await settle(k); } else { fs.mkdirSync(dirname(P.model(m)), { recursive: true }); await move(P.part(f), P.model(m)); fs.writeFileSync(`${P.model(m)}.ok`, f.sha256); }
      }
      s.phase = 'check'; delete devices[k]; await listDevices(k); if (setup === s) setup = null;
    } catch (e) { s.paused = true; s.rate = 0; if (!s.stop.signal.aborted) s.error = fetchProblem(e); }
  }

  // ---------- the engine
  const freePort = () => new Promise((ok, no) => { const s = createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
  /** Asks the engine. body: sent as JSON with POST. Returns { status, json }. */
  const call = (url, path, body, signal) => new Promise((ok, no) => {
    const u = new URL(path, url), data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = (u.protocol === 'https:' ? https : http).request(u, { method: data ? 'POST' : 'GET', headers: data ? { 'content-type': 'application/json', 'content-length': data.length } : {}, signal }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('error', no); res.on('end', () => { let json = null; try { json = JSON.parse(Buffer.concat(c).toString('utf8')); } catch { /* not JSON */ } ok({ status: res.statusCode, json }); }); });
    req.on('error', no); req.end(data || undefined);
  });
  async function stopEngine() {
    const p = proc; proc = null; clearTimeout(idle); if (!p || p.gone) return; try { p.child.kill(); } catch { /* gone */ } let hard, giveUp;
    await Promise.race([p.exit, new Promise((r) => { hard = setTimeout(() => { try { p.child.kill('SIGKILL'); } catch { /* gone */ } }, 2500); giveUp = setTimeout(r, 6000); })]); clearTimeout(hard); clearTimeout(giveUp);
  }
  /** Starts the engine if it is not running, and gives its address. It listens on this computer only. */
  async function start(j) {
    if (remote) return remote; if (proc && !proc.gone) return proc.url; const k = engineKey(), m = modelKey(), e = catalog.engines[k]; await listDevices(k); const d = device(k), port = await freePort(), [cmd, ...args] = command(k);
    // Paths are given from the folder it runs in, so a user name with other letters than the engine's own reading of paths knows cannot break them.
    put(P.config(), JSON.stringify({ host: '127.0.0.1', port, backend: e.backend, ...(d && { device: d.index }), ...(e.backend === 'cpu' && { threads: clamp(Math.floor(cpus().length / 2), 4, 16) }), lazy_load: true, max_loaded_models: 1, models: [{ id: 'moss', family: 'moss_soundeffect', path: `models/${catalog.models[m].file}`, task: 'gen', mode: 'offline' }] }, null, 2)); fs.rmSync(P.log(), { force: true });
    if (j?.stopping) throw oops('ESTART', 'Stopped.'); // asked to stop while it looked at the graphics cards
    const child = spawn(cmd, [...args, '--config', 'engine.json', '--no-ui', '--log-file', 'engine.log'], { cwd: home, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }), p = { child, url: `http://127.0.0.1:${port}`, key: k, model: m, tail: '', gone: false, fresh: true };
    const note = (b) => { p.tail = (p.tail + b.toString('utf8')).slice(-6000); }; child.stdout.on('data', note); child.stderr.on('data', note);
    p.exit = new Promise((r) => { const over = () => { p.gone = true; engines.delete(child); r(); }; child.on('exit', (code) => { p.code = code; over(); }); child.on('error', (err) => { note(Buffer.from(`\n${err.message}`)); over(); }); }); engines.add(child); proc = p;
    for (const t0 = Date.now(); ; await wait(120)) {
      if (p.gone || proc !== p) { if (proc === p) proc = null; const said = p.tail.match(/audiocpp_server failed: (.+)/)?.[1]?.trim(); throw oops('ESTART', j?.stopping ? 'Stopped.' : `MOSS could not start${said ? `: ${said.replace(/\.$/, '')}.` : p.code === 3221225781 ? ': a file it needs is missing. Remove MOSS in AI settings and set it up again.' : '.'}`, { tail: p.tail }); }
      try { const r = await call(p.url, '/health'); if (r.status === 200) return p.url; } catch { /* not listening yet */ }
      if (Date.now() - t0 > 120000) { await stopEngine(); throw oops('ESTART', 'MOSS did not start within two minutes.', { tail: p.tail }); }
    }
  }
  const logFrom = (at) => { try { const fd = fs.openSync(P.log(), 'r'); try { const n = fs.fstatSync(fd).size - at; if (n <= 0) return ''; const b = Buffer.alloc(Math.min(n, 1 << 20)); fs.readSync(fd, b, 0, b.length, at + n - b.length); return b.toString('utf8'); } finally { fs.closeSync(fd); } } catch { return ''; } };
  const speedKey = (p) => (p ? `${p.key}/${p.model}` : 'own'), branches = (g) => (g === 1 ? 0.5 : 1), ema = (old, x) => (old > 0 ? 0.5 * old + 0.5 * x : x);
  /** Seconds for one step with both the prompt and the negative prompt, as measured here, else a guess. */
  const perStep = (key = remote ? 'own' : `${engineKey()}/${modelKey()}`) => conf.speed[key] || 0, guess = () => (remote ? GUESS.cuda : GUESS[catalog.engines[engineKey()].backend] || 1);
  const oneTry = (steps, g, key) => steps * (perStep(key) || guess()) * branches(g) + (conf.tail[key] ?? 1.5), loadTime = (key) => conf.load[key] ?? 12;
  function learn(j, p, took, first, log) {
    const key = speedKey(p), ms = +`${log.match(/moss_soundeffect\.dit\.sample_ms\s+\S+/g)?.at(-1) || ''}`.split(/\s+/)[1], per = (s) => s / j.steps / branches(j.guidance);
    if (ms > 0) { conf.speed[key] = ema(conf.speed[key], per(ms / 1000)); const rest = Math.max(0, took - ms / 1000); if (first) conf.load[key] = ema(conf.load[key], rest); else conf.tail[key] = ema(conf.tail[key], rest); } else if (!first) conf.speed[key] = ema(conf.speed[key], per(Math.max(0.05, took - (conf.tail[key] ?? 1.5)))); else if (!conf.speed[key]) conf.speed[key] = per(took);
    save();
  }
  async function work(j) {
    let p = null;
    try {
      const url = await start(j); p = remote ? null : proc;
      for (; j.k < j.tries && !j.stopping; j.k++) {
        const seed = j.seed ? ((j.seed - 1 + j.k) % 2147483647) + 1 : randomInt(1, 2147483647), first = !!p?.fresh, mark = sizeOf(P.log()); j.phase = first ? 'load' : 'make'; j.tryAt = j.makeAt = Date.now(); j.abort = new AbortController();
        const watch = setInterval(() => { if (j.phase === 'load' && /moss_soundeffect\.text\.total_ms/.test(logFrom(mark))) { j.phase = 'make'; j.makeAt = Date.now(); } }, 300); let r;
        try { r = await call(url, '/v1/tasks/run', { model: opt.modelId || 'moss', request: { text: j.prompt, options: { duration_sec: j.seconds.toFixed(1), num_steps: `${j.steps}`, guidance_scale: `${j.guidance}`, sigma_shift: `${j.shift}`, seed: `${seed}`, negative_prompt: j.negative, append_duration_suffix: j.suffix ? 'true' : 'false' } } }, j.abort.signal); } finally { clearInterval(watch); }
        if (r.status !== 200 || typeof r.json?.audio !== 'string') throw oops('ETASK', r.json?.error?.message || `MOSS answered ${r.status}.`);
        const took = (Date.now() - j.tryAt) / 1000, m = lib().media.put(Buffer.from(r.json.audio, 'base64'));
        lib().addTry(j.shelf, { id: m.id, seconds: m.seconds, prompt: j.prompt, negative: j.negative, steps: j.steps, guidance: j.guidance, shift: j.shift, seed, suffix: j.suffix, took: Math.round(took * 10) / 10, engine: p?.key || 'own', model: p?.model || '' });
        j.made.push(m.id); learn(j, p, took, first, logFrom(mark)); if (p) p.fresh = false;
      }
    } catch (e) { if (!j.stopping) { const tail = `${e.tail || p?.tail || ''}`; j.error = explain(e, tail); j.details = [`${e.message}`, tail.trim() && `The engine wrote:\n${tail.trim().slice(-2500)}`, logFrom(0).trim() && `Its log ends with:\n${logFrom(0).trim().split(/\r?\n/).slice(-25).join('\n')}`].filter(Boolean).join('\n\n'); } }
    if (j.stopping && !remote) await stopEngine(); // also when Stop came while the engine was starting
    last = { id: j.id, shelf: j.shelf, made: j.made, tries: j.tries, error: j.error, details: j.details || '', stopped: j.stopping, at: Date.now() }; job = null;
    if (proc && !proc.gone && conf.unload > 0) { clearTimeout(idle); idle = setTimeout(() => { if (!job) stopEngine(); }, conf.unload * 60000); idle.unref?.(); }
  }

  const ai = {
    /** Everything the page shows about MOSS, as plain data. */
    state() {
      if (!cards && can && !remote) look(); const k = engineKey(), m = modelKey(), ready = can && hasEngine(k) && hasModel(m), e = catalog.engines[k], d = ready ? device(k) : null, found = (cards || []).find((c) => !UNREAL.test(c.name) && (e.backend !== 'cuda' || NVIDIA.test(c.name))) || null;
      const card = d ? { name: d.name, memory: d.memory } : found && e.backend !== 'cpu' ? { name: found.name, memory: found.memory } : null, wants = catalog.models[m].memory || 0, key = remote ? 'own' : `${k}/${m}`, now = Date.now();
      let doing = null; if (job) { const j = job, one = oneTry(j.steps, j.guidance, key), span = (j.phase === 'make' ? 0 : loadTime(key)) + one, cur = j.phase === 'start' ? span + 2 : Math.max(1, span - (now - (j.phase === 'make' ? j.makeAt : j.tryAt)) / 1000), left = cur + (j.tries - j.k - 1) * one, all = j.tries * one + (j.loads ? loadTime(key) : 0); doing = { id: j.id, shelf: j.shelf, tries: j.tries, k: Math.min(j.k, j.tries - 1), made: j.made, steps: j.steps, phase: j.phase, left: Math.round(left), part: clamp(1 - left / Math.max(1, all), 0.02, 0.98), stopping: j.stopping }; }
      return {
        can, why, ready, own: !!remote, looking: can && !remote && !cards, engine: k, model: m, card, version: catalog.version, home,
        warn: !remote && e.backend === 'cpu' ? 'Without a graphics card MOSS is many times slower: one sound can take many minutes.' : card?.memory && wants && card.memory < wants * 1073741824 * 0.93 ? `This card has ${Math.round(card.memory / 1073741824)} GB of memory and MOSS wants about ${wants} GB, so it may be slow or stop.` : ready && e.backend !== 'cpu' && devices[k] && !d ? 'MOSS finds no graphics card it can work on. Updating the driver may help, or pick another way in AI settings.' : '',
        need: need(), setup: setup && { phase: setup.phase, file: setup.file, done: setup.done, total: setup.total, rate: Math.round(setup.rate), paused: setup.paused, error: setup.error },
        running: !!proc && !proc.gone, job: doing, last, perStep: perStep(key) || guess(), guess: !perStep(key), loads: loadTime(key), tail: conf.tail[key] ?? 1.5,
        settings: { engine: Object.hasOwn(catalog.engines, conf.engine) ? conf.engine : '', device: conf.device, model: m, unload: conf.unload },
        options: {
          engines: Object.entries(catalog.engines).map(([key2, x]) => ({ key: key2, label: x.label, note: x.note || '', bytes: x.files.reduce((n, f) => n + f.size, 0), here: hasEngine(key2), auto: key2 === (Object.hasOwn(catalog.engines, pickEngine(cards || [])) ? pickEngine(cards || []) : Object.keys(catalog.engines)[0]) })),
          models: Object.entries(catalog.models).map(([key2, x]) => ({ key: key2, label: x.label, bytes: x.size, memory: x.memory || 0, here: hasModel(key2) })),
          devices: (devices[k] || []).filter((x) => x.backend === e.backend && e.backend !== 'cpu').map((x) => ({ index: x.index, name: x.name, memory: x.memory })),
        },
      };
    },
    /** Fetches what is missing and sets it up, or goes on where it stopped. Returns at once: state() tells how far it is. */
    setup() {
      if (!can) throw oops(400, why); if (remote || (setup && !setup.paused)) return {}; if (job) throw oops(409, 'MOSS is making a sound. Wait for it or stop it first.');
      if (cards) { const n = need(); if (!todo().length) { setup = null; return {}; } if (n.free !== null && n.free < n.room * 1.02) throw oops(409, `There is not enough room on the drive: ${(n.room / 1e9).toFixed(1)} GB are needed and ${(n.free / 1e9).toFixed(1)} GB are free. Free some room, or pick another folder in AI settings.`); }
      const s = setup = { phase: 'fetch', file: '', done: setup?.done || 0, total: setup?.total || 0, rate: 0, paused: false, error: '', stop: new AbortController(), t: Date.now(), b: 0 }; s.over = runSetup(s); return {};
    },
    /** Stops fetching. What arrived stays, and setup() goes on from there. */
    async pause() { const s = setup; if (s && !s.paused) { s.stop.abort(); await s.over; } return {}; },
    /** Changes how MOSS runs: { engine ('' picks by itself), device (-1 picks by itself), model, unload (minutes without work until the engine is closed, 0 never) }. */
    async configure(c = {}) {
      if (job || (setup && !setup.paused)) throw oops(409, 'Wait until MOSS has finished what it is doing.');
      if ('engine' in c) { if (c.engine !== '' && !Object.hasOwn(catalog.engines, c.engine)) throw oops(400, 'There is no such way to run MOSS.'); conf.engine = c.engine; conf.device = -1; }
      if ('model' in c) { if (!Object.hasOwn(catalog.models, c.model)) throw oops(400, 'There is no such model.'); conf.model = c.model; }
      if ('device' in c) conf.device = Number.isInteger(c.device) && c.device >= 0 ? c.device : -1; if ('unload' in c) conf.unload = clamp(Math.round(+c.unload) || 0, 0, 600);
      save(); setup = null; await stopEngine(); await listDevices(); return {};
    },
    /** Makes sounds from a prompt and puts them among the tries of a layer (its shelf). Returns { job } at once: state() tells how far it is, and the tries are on the shelf. */
    generate(q = {}) {
      if (!can) throw oops(400, why); if (!hasEngine() || !hasModel()) throw oops(409, 'MOSS is not set up yet.'); if (job) throw oops(409, 'MOSS is making another sound. Wait for it or stop it first.'); lib().tries(q.shelf);
      const prompt = `${q.prompt ?? ''}`.trim(), n = (k) => clamp(Number.isFinite(+q[k]) && q[k] !== '' && q[k] !== null ? +q[k] : AI[k].def, AI[k].min, AI[k].max); if (!prompt) throw oops(400, 'Write a prompt first: what makes the sound, how and where.'); if (prompt.length > AI.prompt.max) throw oops(400, `The prompt is too long. It can have ${AI.prompt.max} letters.`);
      const j = job = { id: ++count, shelf: q.shelf, prompt, negative: `${q.negative ?? ''}`.trim().slice(0, AI.negative.max), seconds: Math.round(n('seconds') * 10) / 10, steps: Math.round(n('steps')), guidance: Math.round(n('guidance') * 100) / 100, shift: Math.round(n('shift') * 100) / 100, seed: Math.round(n('seed')), tries: Math.round(n('tries')), suffix: q.suffix !== false, made: [], k: 0, phase: 'start', tryAt: Date.now(), makeAt: Date.now(), loads: !remote && !(proc && !proc.gone && !proc.fresh), stopping: false, error: '' };
      clearTimeout(idle); last = null; j.over = work(j); return { job: j.id };
    },
    /** Stops the sound that is being made. The tries that are ready stay. This release of the engine can only stop by being closed, so it starts again for the next sound. */
    async stop() { const j = job; if (!j) return {}; j.stopping = true; j.abort?.abort(); if (!remote) await stopEngine(); await j.over; return {}; },
    /** Closes the engine, which gives the memory of the graphics card back. It starts again by itself for the next sound. */
    async free() { if (job) throw oops(409, 'MOSS is making a sound. Stop it first.'); await stopEngine(); return {}; },
    /** Takes the engine, the model and what was fetched off this computer. Sounds that were made stay. */
    async remove() { await ai.pause(); await ai.stop(); await stopEngine(); setup = null; devices = {}; for (const n of OURS) fs.rmSync(join(home, n), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); return {}; },
    /** Uses another folder for engine and model. What is in the old one stays there. */
    async move(dir) { if (job || (setup && !setup.paused)) throw oops(409, 'Wait until MOSS has finished what it is doing.'); await stopEngine(); home = dir; setup = null; devices = {}; conf = { ...conf, ...read() }; await listDevices(); return {}; },
    /** Ends everything that runs, for when the app closes. */
    async close() { await ai.pause(); await ai.stop(); await stopEngine(); },
    get home() { return home; },
  };
  return ai;
}
