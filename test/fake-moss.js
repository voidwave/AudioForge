// A stand-in for the MOSS engine (audiocpp_server of audio.cpp 0.9.9), for tests and for trying the app without a graphics card.
// It takes the same commands and answers in the same shapes, read from the engine's source, and makes a tone instead of running a model.
// The word 'three' in a prompt makes three sounds with pauses, 'late' starts with silence, 'slow' takes 20 times as long,
// 'out of memory' fails like a full graphics card and 'crash' ends the engine. FAKE_MOSS_STEP_MS: how long one step takes (2). FAKE_MOSS_LOAD_MS: how long the model takes to load at the first sound (30).
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, isAbsolute, join } from 'node:path';
import { encodeWav } from '../src/wav.js';

const args = process.argv.slice(2), arg = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; }, wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
if (args.includes('--list-devices')) {
  process.stdout.write(`${JSON.stringify({ schema_version: 1, devices: [{ backend: 'cuda', registry: 'CUDA', index: 0, name: 'CUDA0', description: 'Stand-in RTX 4070', type: 'gpu', pci_bus_id: null, memory: { free_bytes: 11811160064, total_bytes: 12884901888 }, caps: { async: true, host_buffer: false, buffer_from_host_ptr: false, events: true } }, { backend: 'cpu', registry: 'CPU', index: 0, name: 'CPU', description: 'Stand-in processor', type: 'cpu', pci_bus_id: null, memory: null, caps: { async: false, host_buffer: true, buffer_from_host_ptr: true, events: false } }] })}\n`); process.exit(0);
}
const fail = (text) => { process.stderr.write(`audiocpp_server failed: ${text}\n`); process.exit(1); };
if (!arg('--config')) fail('provide --config, --model with --family, or --ui for the native WebUI');
let config; try { config = JSON.parse(readFileSync(arg('--config'), 'utf8')); } catch (e) { fail(`could not read ${arg('--config')}: ${e.message}`); }
const model = config.models?.[0], path = model && (isAbsolute(model.path) ? model.path : join(dirname(arg('--config')), model.path)); if (!model || !existsSync(path)) fail(`model path does not exist: ${model?.path}`);
if (readFileSync(path, 'utf8').startsWith('broken')) fail('CUDA error: no CUDA-capable device is detected');
const logFile = arg('--log-file'), log = (name, value) => { if (logFile) appendFileSync(logFile, `[TIMING ts=20261231-060000] ${name} ${value}\n`); }, STEP = +(process.env.FAKE_MOSS_STEP_MS ?? 2), LOAD = +(process.env.FAKE_MOSS_LOAD_MS ?? 30);
const send = (res, status, body) => { const data = JSON.stringify(body); res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }); res.end(data); }, wrong = (res, status, message, type = 'invalid_request_error') => send(res, status, { error: { message, type } });
let loaded = false, busy = false;

createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c); const text = Buffer.concat(chunks).toString('utf8'), url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { status: 'ok', backend: config.backend || 'cuda', models: 1, ui: false, ui_management: false, version: '0.9.9-stand-in', git: '', git_date: '' });
  if (req.method === 'GET' && url.pathname === '/v1/models') return send(res, 200, { object: 'list', data: [{ id: model.id, family: model.family, loaded }] });
  if (req.method === 'POST' && url.pathname === '/v1/tasks/unload_all_models') { loaded = false; return send(res, 200, { unloaded: [model.id] }); }
  if (req.method !== 'POST' || url.pathname !== '/v1/tasks/run') return wrong(res, 404, `unknown endpoint: ${url.pathname}`, 'not_found');
  let body; try { body = JSON.parse(text); } catch { return wrong(res, 400, 'request body must be JSON'); } if (body.model !== model.id) return wrong(res, 400, `unknown model id: ${body.model}`);
  const r = body.request || body, o = r.options || {}; for (const [k, v] of Object.entries(o)) if (!['duration_sec', 'num_steps', 'guidance_scale', 'sigma_shift', 'seed', 'negative_prompt', 'append_duration_suffix'].includes(k)) return wrong(res, 400, `MOSS-SoundEffect v2 does not accept request option '${k}'`); else if (typeof v === 'object') return wrong(res, 400, 'MOSS-SoundEffect v2 does not accept list-valued request options');
  if (typeof r.text !== 'string' || !r.text) return wrong(res, 400, 'MOSS-SoundEffect v2 requires a text prompt');
  const seconds = +(+(o.duration_sec ?? 10)).toFixed(1), steps = +(o.num_steps ?? 100), guidance = +(o.guidance_scale ?? 4), seed = +(o.seed ?? 0);
  if (!(seconds >= 0.1 && seconds <= 30)) return wrong(res, 400, 'MOSS-SoundEffect v2 duration_sec must be between 0.1 and 30'); if (!Number.isInteger(steps) || steps < 1) return wrong(res, 400, 'MOSS-SoundEffect v2 num_steps must be positive'); if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return wrong(res, 400, 'seed must be an integer from 0 to 4294967295');
  if (!['true', 'false', true, false, undefined].includes(o.append_duration_suffix)) return wrong(res, 400, 'append_duration_suffix must be a boolean'); if (busy) return wrong(res, 503, 'model is busy', 'server_busy');
  busy = true; const t0 = Date.now();
  try {
    if (!loaded) { await wait(LOAD); loaded = true; } if (/out of memory/i.test(r.text)) return wrong(res, 500, 'CUDA error: out of memory', 'server_error'); if (/crash/i.test(r.text)) process.exit(3);
    log('moss_soundeffect.text.total_ms', 12.5); const s0 = Date.now(); await wait(steps * STEP * (guidance === 1 ? 0.5 : 1) * (/slow/i.test(r.text) ? 20 : 1)); log('moss_soundeffect.dit.sample_ms', Date.now() - s0);
    const sr = 48000, n = Math.round(seconds * sr), hz = 180 + (seed % 900), hits = /three/i.test(r.text) ? 3 : 1, late = /late/i.test(r.text) ? Math.round(n * 0.2) : 0, each = Math.floor((n - late) / hits), ring = Math.round(each * (hits > 1 ? 0.45 : 1)); // 'three' in the prompt makes three sounds with pauses, 'late' starts with silence
    const left = Float32Array.from({ length: n }, (_, i) => { const j = (i - late) % each; return i < late || j >= ring ? 0 : 0.7 * Math.exp((-3 * j) / ring) * Math.sin((2 * Math.PI * hz * j) / sr) * Math.min(1, j / 200); });
    log('session.wall_ms', Date.now() - t0); return send(res, 200, { audio: Buffer.from(encodeWav({ left, sampleRate: sr }, { mono: true })).toString('base64'), sample_rate: sr, channels: 1, timing: { wall_ms: Date.now() - t0, audio_duration_ms: seconds * 1000 } });
  } finally { busy = false; }
}).listen(config.port, config.host || '127.0.0.1', () => { process.stdout.write(`audiocpp_server listening on http://${config.host || '127.0.0.1'}:${config.port}\n`); });
