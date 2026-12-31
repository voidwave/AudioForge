// Tries a packed or installed app the way it is used: the window opens, and Claude's tools make a sound that shows up in it.
// node smoke.js <folder of AudioForge.exe> [--real]   --real uses the real folders of this user, as on a fresh PC (only for test machines)
import { execFileSync, spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2), real = args.includes('--real'), folder = resolve(args.find((a) => !a.startsWith('--')) || '../dist/windows'), windows = process.platform === 'win32', base = mkdtempSync(join(tmpdir(), 'audioforge-'));
if (!real) Object.assign(process.env, { AUDIOFORGE_DATA: join(base, 'data'), AUDIOFORGE_FOLDER: join(base, 'sounds'), AUDIOFORGE_LINK: `audioforge-smoke-${process.pid}` });
const { ask } = await import('../src/link.js'), { soundFolder, readSettings } = await import('../src/settings.js');
const exe = process.env.APP_EXE || join(folder, windows ? 'AudioForge.exe' : 'electron'), more = process.env.APP_ARGS ? JSON.parse(process.env.APP_ARGS) : [], root = process.env.APP_ROOT || join(folder, 'resources', 'app'), wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const say = (t) => console.log(process.env.GITHUB_ACTIONS ? `::notice title=Smoke test::${t.replaceAll('\n', '%0A')}` : t), until = async (what, test, ms = 60000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(250)) { const x = await test(); if (x) return [x, Date.now() - t0]; } throw new Error(`Waited too long for ${what}.`); };
const running = () => windows && execFileSync('tasklist', ['/NH', '/FI', 'IMAGENAME eq AudioForge.exe'], { encoding: 'utf8' }).includes('AudioForge.exe');

const app = spawn(exe, more, { stdio: 'ignore' }); app.on('exit', (c) => { if (c) say(`The app ended with ${c}.`); });
const [state, ms] = await until('the window', async () => { const s = await ask({ do: 'state' }); return s?.name && s; }); say(`The app opened in ${ms} ms and shows "${state.name}". Sounds are in ${soundFolder()}, ${readdirSync(soundFolder()).filter((f) => f.endsWith('.json')).length} of them.`); assert.equal(readSettings().app.exe, exe);

// The tools, started the way Claude Code starts them.
const server = spawn(exe, [join(root, 'mcp', 'index.js')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'pipe', 'inherit'] }), waiting = new Map(), over = new Promise((r) => { server.on('exit', r); }); let id = 0;
createInterface({ input: server.stdout }).on('line', (l) => { const m = JSON.parse(l); waiting.get(m.id)?.(m); });
const rpc = (method, params) => new Promise((ok, no) => { waiting.set(++id, ok); setTimeout(() => no(new Error(`${method} got no answer.`)), 60000).unref(); server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
const call = async (name, a) => { const { result, error } = await rpc('tools/call', { name, arguments: a }), text = result?.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'); assert.ok(result && !result.isError, `${name}: ${text || error?.message}`); return text; };
const hello = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'claude-code', version: '0' } }); server.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
const { tools } = (await rpc('tools/list')).result; assert.equal(tools.length, 11); assert.match(await call('guide', {}), /way of working/); assert.match(await call('list_sounds', {}), new RegExp(`Open in the app: ${state.name}`));
await call('make_sound', { name: 'smoke_gate', preset: 'door_slam', set: { 'space.place': 'cave' } }); await call('open_in_app', { name: 'smoke_gate', play: true }); assert.equal((await ask({ do: 'state' })).name, 'smoke_gate'); await call('change_sound', { name: 'smoke_gate', set: { 'door.size': 0.95 }, summary: 'Bigger' });
const out = join(base, 'game'); await call('export_wav', { names: ['smoke_gate'], takes: 2, folder: out }); assert.deepEqual(readdirSync(out).sort(), ['smoke_gate.wav', 'smoke_gate_01.wav', 'smoke_gate_02.wav']); assert.equal(readFileSync(join(out, 'smoke_gate.wav')).toString('latin1', 0, 4), 'RIFF');
say(`Claude's tools ${hello.result.serverInfo.version} made a sound, opened it in the app, changed it and exported it.`);

if (windows && real) { // closing saves and ends the app, and a tool can start it again
  try { execFileSync('taskkill', ['/IM', 'AudioForge.exe'], { stdio: 'ignore' }); } catch { /* the tools have no window to close, which it calls an error */ } await until('the app to close', async () => !(await ask({ do: 'state' })), 15000); await call('open_in_app', { name: 'smoke_gate' }); say('The app closed when asked to, and open_in_app started it again.');
}
const versions = await call('organize_sound', { action: 'versions', name: 'smoke_gate' }); assert.match(versions, /Bigger/); await call('organize_sound', { action: 'delete', name: 'smoke_gate' }); server.stdin.end(); assert.equal(await over, 0);
if (args.includes('--stay')) { say('Left open.'); process.exit(0); } if (windows) { try { execFileSync('taskkill', ['/F', '/IM', 'AudioForge.exe'], { stdio: 'ignore' }); } catch { /* gone already */ } await until('the app to end', () => !running(), 15000); } else app.kill(); assert.ok(existsSync(out)); process.exit(0);
