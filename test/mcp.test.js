import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as AF from '../src/index.js';
import { change } from '../src/edit.js';
import { references } from '../scripts/skill.js';

const root = fileURLToPath(new URL('..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'af-mcp-')), K = 'io.modelcontextprotocol/';
const started = [];
function connect(folder = dir) {
  const p = spawn(process.execPath, [join(root, 'mcp/index.js'), '--folder', folder], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, AUDIOFORGE_DATA: join(dir, 'none'), AUDIOFORGE_LINK: `af-none-${process.pid}` } }), wait = new Map(), notes = [], ended = new Promise((r) => { p.on('exit', r); }); let id = 0; started.push(p);
  createInterface({ input: p.stdout }).on('line', (l) => { const m = JSON.parse(l); if (wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } else notes.push(m); });
  const rpc = (method, params) => new Promise((ok) => { wait.set(++id, ok); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  return { rpc, notes, ended, get last() { return id; }, send: (m) => p.stdin.write(`${typeof m === 'string' ? m : JSON.stringify(m)}\n`), stop: () => { p.stdin.end(); return ended; }, call: async (name, args, meta) => { const r = await rpc('tools/call', { name, arguments: args, ...(meta && { _meta: meta }) }); return { ...r.result, text: r.result?.content?.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), rpcError: r.error }; } };
}
after(() => { for (const p of started) p.kill(); });
const now = { [`${K}protocolVersion`]: '2026-07-28', [`${K}clientCapabilities`]: {}, [`${K}clientInfo`]: { name: 't', version: '1' } };

test('both generations of the protocol are served, and nothing else is printed', async () => {
  const c = connect(), old = (await c.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } })).result; assert.equal(old.protocolVersion, '2025-06-18'); assert.equal(old.serverInfo.name, 'audioforge'); assert.ok(old.instructions.length < 2048 && old.capabilities.tools && !old.resultType); assert.equal((await c.rpc('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, '2025-11-25');
  assert.deepEqual((await c.rpc('ping')).result, {}); assert.equal((await c.rpc('server/discover')).error.code, -32601); assert.equal((await c.rpc('constructor')).error.code, -32601); assert.equal((await c.rpc('resources/read', { uri: 'skill://x' })).error.code, -32002);
  const d = (await c.rpc('server/discover', { _meta: now })).result; assert.deepEqual([d.supportedVersions, d.resultType, d.cacheScope, d._meta[`${K}serverInfo`].name], [['2026-07-28'], 'complete', 'private', 'audioforge']); assert.ok(d.ttlMs >= 0 && d.capabilities.extensions[`${K}skills`]);
  const e = (await c.rpc('tools/list', { _meta: { ...now, [`${K}protocolVersion`]: '2030-01-01' } })).error; assert.equal(e.code, -32022); assert.deepEqual(e.data, { supported: ['2026-07-28'], requested: '2030-01-01' }); assert.equal((await c.rpc('tools/list', { _meta: { [`${K}protocolVersion`]: '2026-07-28' } })).error.code, -32602);
  const { tools } = (await c.rpc('tools/list', {})).result; assert.ok(tools.length === 11 && tools.every((t) => t.description && t.inputSchema.type === 'object' && t.annotations && !t.run)); assert.equal((await c.rpc('tools/call', { name: 'nope', _meta: now })).error.code, -32602);
  c.send('not json'); c.send({ jsonrpc: '2.0', method: 'notifications/initialized' }); c.send([{ jsonrpc: '2.0', id: 'batch', method: 'ping' }]); assert.deepEqual((await c.rpc('ping')).result, {}); assert.deepEqual(c.notes, [{ jsonrpc: '2.0', id: 'batch', result: {} }]); assert.equal(await c.stop(), 0);
});
test('the skill can be listed, read and checked', async () => {
  const c = connect(), { skills } = (await c.rpc('skills/list', { _meta: now })).result, s = skills[0]; assert.equal(s.frontmatter.name, 'audioforge'); assert.match(s.frontmatter.description, /sound effect/); assert.ok(s.frontmatter.description.length <= 1024); assert.deepEqual((await c.rpc('skills/get', { uri: s.uri })).result.skill, s); assert.ok((await c.rpc('skills/get', { uri: 'skill://x/SKILL.md' })).error);
  for (const r of s.resources) { const { text } = (await c.rpc('resources/read', { uri: r.uri })).result.contents[0]; assert.equal(`sha256:${createHash('sha256').update(text).digest('hex')}`, r.digest); assert.equal(Buffer.byteLength(text), r.size); }
  const main = readFileSync(join(root, 'skills/audioforge/SKILL.md'), 'utf8'); for (const [, f] of main.matchAll(/\]\((references\/[^)]+)\)/g)) assert.ok(s.resources.some((r) => r.uri.endsWith(f)), f); for (const k of Object.keys({ ...AF.PARTS, ...AF.METHODS })) assert.ok(main.includes(`\`${k}\``), `${k} is not in SKILL.md`);
  for (const [k, text] of Object.entries(references())) assert.equal(readFileSync(join(root, `skills/audioforge/references/${k}.md`), 'utf8'), text, `references/${k}.md is out of date: run node scripts/skill.js`);
  const guide = (await c.call('guide', {})).text; assert.match(guide, /The way of working/); for (const [t, want] of [['impact', /striker/], ['fm', /ratio2/], ['reverb', /predelay/], ['space', /cathedral/], ['door slam', /latch/], ['cookbook', /teleport/], ['Teleport', /"layers"/], ['laser_zap', /beam/], ['recipe.md', /Envelope/], ['zzz', /Topics: /]]) assert.match((await c.call('guide', { topics: [t] })).text, want, t);
  await c.stop();
});
test('every entry of the cookbook makes a sound without faults', () => {
  const text = readFileSync(join(root, 'skills/audioforge/references/cookbook.md'), 'utf8'), all = [...text.matchAll(/### (.+)\n[\s\S]*?```json\n([\s\S]*?)```/g)]; assert.ok(all.length >= 15);
  for (const [, name, json] of all) { const { recipe, warnings } = change(AF.createRecipe('x'), JSON.parse(json)), s = AF.render(recipe); assert.deepEqual([...warnings, ...s.warnings].filter((w) => !/no layers/.test(w)), [], name); assert.deepEqual(AF.findProblems(recipe, s).map((p) => p.id).filter((p) => !(name === 'Heartbeat' && p === 'small-speakers')), [], name); }
});
test('Claude can make, change, tune, measure, multiply and export a sound', async () => {
  const c = connect(), at = (n) => JSON.parse(readFileSync(join(dir, `${n}.json`), 'utf8')), ok = async (...a) => { const r = await c.call(...a); assert.ok(!r.isError && !r.rpcError, `${a[0]}: ${r.text || JSON.stringify(r.rpcError)}`); return r; }, no = async (why, ...a) => { const r = await c.call(...a); assert.ok(r.isError, a[0]); assert.match(r.text, why); };
  const made = await ok('make_sound', { name: 'gate', preset: 'door_slam', blocks: [{ kind: 'creak', material: 'metal', length: 0.3 }], set: '{"space.place":"cave","door.material":"stone"}', description: 'Old gate' }); assert.match(made.text, /Made "gate"[\s\S]+brightness/); assert.equal(made.content[1].mimeType, 'image/png'); assert.equal(Buffer.from(made.content[1].data, 'base64').subarray(1, 4).toString(), 'PNG');
  assert.deepEqual([at('gate').space.place, at('gate').parts.length, at('gate').name], ['cave', 4, 'gate']); await no(/already/, 'make_sound', { name: 'gate', preset: 'punch' }); await no(/Give a preset/, 'make_sound', { name: 'x' }); await no(/"name" is missing/, 'make_sound', {}); await no(/There is no "sound"/, 'get_sound', { sound: 'gate' }); await no(/list_sounds shows/, 'get_sound', { name: 'zzz' });
  const r = at('gate'); r.layers.find((l) => l.id === 'door_ring').locked = true; writeFileSync(join(dir, 'gate.json'), JSON.stringify(r)); await no(/locked/, 'change_sound', { name: 'gate', set: { 'door_ring.gain': -3 } }); assert.match((await ok('get_sound', { name: 'gate' })).text, /don't change: door_ring/); const kept = JSON.stringify(at('gate').layers.find((l) => l.locked));
  assert.match((await ok('change_sound', { name: 'gate', set: { 'door.size': 0.9 }, remove: ['creak'], summary: 'Bigger', image: false })).text, /was and is: /); const tuned = await ok('tune_sound', { name: 'gate', words: ['darker'], image: false }, { progressToken: 'p' }); assert.match(tuned.text, /of the way/); assert.ok(c.notes.every((n, i) => n.params.progressToken === 'p' && (!i || n.params.progress > c.notes[i - 1].params.progress)));
  assert.deepEqual(AF.fillRecipe(at('gate')).layers.find((l) => l.locked), AF.fillRecipe({ layers: [JSON.parse(kept)] }).layers[0]); const list = (await ok('organize_sound', { action: 'versions', name: 'gate' })).text; assert.match(list, /you, Bigger/); const first = list.trim().split('\n').at(-1).match(/- (\d+)/)[1]; await ok('organize_sound', { action: 'restore', name: 'gate', version: first }); assert.equal(at('gate').parts.length, 4);
  await ok('change_sound', { name: 'gate', set: { 'latch.size': 0.1 }, save_as: 'gate2', image: false }); assert.match((await ok('measure_sound', { name: 'gate', compare_with: 'gate2', image: false })).text, /loudnessLUFS/); await ok('measure_sound', { name: 'gate', layers: ['door_ring'], image: false }); await no(/No layer/, 'measure_sound', { name: 'gate', layers: ['x'] });
  await ok('make_sound', { name: 'step', preset: 'footstep', image: false }); assert.match((await ok('make_family', { name: 'step', options: ['snow', 'wood'] })).text, /step_wood/); await no(/exist already/, 'make_family', { name: 'step', options: ['snow'] }); await ok('make_family', { name: 'step', options: ['snow'], replace: true });
  const out = join(dir, 'game'); await ok('export_wav', { names: ['step', 'step_snow'], takes: 2, folder: out, mono: true }); assert.deepEqual(readdirSync(out).sort(), ['step.wav', 'step_01.wav', 'step_02.wav', 'step_snow.wav', 'step_snow_01.wav', 'step_snow_02.wav']); writeFileSync(join(out, 'gate.wav'), 'mine'); await no(/not made by AudioForge/, 'export_wav', { names: ['gate'], folder: out }); await no(/full path/, 'export_wav', { names: ['gate'], folder: 'x' });
  await ok('organize_sound', { action: 'rename', name: 'gate2', new_name: 'gate3' }); await ok('organize_sound', { action: 'delete', name: 'gate3' }); assert.ok(!existsSync(join(dir, 'gate3.json'))); await ok('organize_sound', { action: 'restore', name: 'gate3' }); assert.match((await ok('list_sounds', { search: 'gate' })).text, /gate: Old gate[\s\S]*1 locked/); await no(/not running/, 'open_in_app', { name: 'gate' });
  assert.equal(await c.stop(), 0);
});
test('a cancelled call stops and is not answered', async () => {
  const c = connect(); await c.call('make_sound', { name: 'big', preset: 'boulder', image: false }); let answered = false; c.rpc('tools/call', { name: 'tune_sound', arguments: { name: 'big', goals: { brightness: 9000, length: 0.4, noise: 1 } } }).then(() => { answered = true; });
  const id = c.last, before = readFileSync(join(dir, 'big.json'), 'utf8'); await new Promise((r) => { setTimeout(r, 700); }); c.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: id } }); await c.rpc('ping'); await new Promise((r) => { setTimeout(r, 300); }); await c.rpc('ping'); assert.ok(!answered); assert.equal(readFileSync(join(dir, 'big.json'), 'utf8'), before); await c.stop();
});
