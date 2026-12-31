import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../src/server.js';

const bin = fileURLToPath(new URL('../bin/audioforge.js', import.meta.url)), ex = fileURLToPath(new URL('../examples/', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'af-')), run = (...a) => execFileSync('node', [bin, ...a], { cwd: dir, encoding: 'utf8' });
test('new, check, render with layers, takes and image', () => {
  run('new', 'zap.json', 'fm', 'noise', 'fm'); assert.match(run('check', 'zap.json'), /ok/); run('render', 'zap.json', '-v', '2', '--layers', '--image', '--bits', '24');
  assert.deepEqual(readdirSync(join(dir, 'out')).sort(), ['zap.png', 'zap.wav', 'zap_01.wav', 'zap_02.wav', 'zap_layers']); assert.deepEqual(readdirSync(join(dir, 'out/zap_layers')).sort(), ['fm.wav', 'fm2.wav', 'noise.wav']);
  assert.equal(JSON.parse(run('analyze', 'out/zap.wav', '--json')).sampleRate, 48000); assert.match(run('compare', 'zap.json', 'out/zap_01.wav'), /brightnessHz/); assert.match(run('render', 'zap.json', '--only', 'noise'), /noise/); run('mutate', 'zap.json', '--count', '2'); assert.match(run('check', 'zap_m1.json', 'zap_m2.json'), /zap_m2/);
});
test('events: make, set, family', () => {
  assert.match(run('events'), /impact[\s\S]+door_slam/); assert.match(run('events', 'impact'), /hollow wood/);
  run('make', 'slam.json', 'door_slam'); const read = () => JSON.parse(readFileSync(join(dir, 'slam.json'))), was = read(); was.layers[3].gain = -9; was.layers[3].locked = true; writeFileSync(join(dir, 'slam.json'), JSON.stringify(was));
  run('set', 'slam.json', 'door.size=0.9', 'latch.material=wood', 'perform.force=.8', 'space.place=cave', 'space.distance=12'); const now = read();
  assert.deepEqual([now.parts[1].size, now.parts[0].material, now.perform.force, now.space.place, now.space.distance], [0.9, 'wood', 0.8, 'cave', 12]); assert.deepEqual(now.layers.find((l) => l.locked), was.layers[3]); assert.match(run('render', 'slam.json'), /problem: |brightness/);
  run('set', 'slam.json', '--part', 'break material=wood', '--part', 'impact', '--remove', 'frame'); assert.deepEqual(read().parts.map((p) => p.id), ['latch', 'door', 'break', 'impact']); assert.deepEqual(read().layers.find((l) => l.locked), was.layers[3]);
  run('make', 'pot.json', '--part', 'break material=ceramic size=0.3', '--part', 'rattle material=sheet metal start=0.1'); assert.deepEqual(JSON.parse(readFileSync(join(dir, 'pot.json'))).parts.map((p) => p.material), ['ceramic', 'sheet metal']);
  run('family', 'pot.json', 'glass,stone', '-o', 'fam', '-v', '2'); assert.deepEqual(readdirSync(join(dir, 'fam')).sort(), ['pot_glass_01.wav', 'pot_glass_02.wav', 'pot_stone_01.wav', 'pot_stone_02.wav']);
});
test('steering: tune, problems, taste', () => {
  run('make', 'step.json', 'footstep'); assert.match(run('tune', 'step.json'), /Words: darker/); assert.match(run('tune', 'step.json', 'darker', '--goal', 'length=0.15', '--tries', '40', '-o', 'step2.json'), /% of the way[\s\S]+Saved step2.json/); assert.match(run('check', 'step2.json'), /ok/);
  writeFileSync(join(dir, 'hiss.json'), '{"layers":[{"method":"noise","params":{"color":"white","filter":"none"},"env":{"decay":0.6}}]}'); assert.match(run('render', 'hiss.json'), /problem: Harsh/); assert.match(run('problems', 'hiss.json', '--fix'), /fixed: Harsh/); assert.doesNotMatch(run('problems', 'hiss.json'), /Harsh/);
  assert.match(run('taste'), /No picks yet/);
});
test('bad input exits with an error', () => { writeFileSync(join(dir, 'bad.json'), '{'); writeFileSync(join(dir, 'typo.json'), '{"layers":[{"method":"osc","params":{"wave":"swa"}}]}'); for (const a of [['check', 'bad.json'], ['render', 'typo.json'], ['nope'], ['render'], ['make', 'x.json', 'dor_slam'], ['make', 'x.json', '--part', 'impact material=chese'], ['set', 'slam.json', 'door.sise=1'], ['set', 'slam.json', '--remove', 'wall'], ['set', 'slam.json'], ['tune', 'slam.json', 'purple'], ['family', 'zap.json', 'all'], ['render', 'zap.json', '--bits', '12'], ['methods', 'zzz']]) assert.equal(spawnSync('node', [bin, ...a], { cwd: dir }).status, 1, a.join(' ')); });
test('editor server saves safely', async () => {
  const s = serve(dir, 0, () => {}); await new Promise((r) => s.once('listening', r)); const port = s.address().port;
  const call = (method, path, body, headers = {}) => new Promise((ok) => { const q = request({ port, host: '127.0.0.1', method, path, headers }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, text: t })); }); q.end(body); });
  try {
    assert.match((await call('GET', '/')).text, /AudioForge/); const f = JSON.parse((await call('GET', '/api/recipe?name=zap')).text), body = readFileSync(join(ex, 'laser_zap.json'));
    assert.equal((await call('PUT', '/api/recipe?name=zap&base=1', body)).status, 409); assert.equal((await call('PUT', `/api/recipe?name=zap&base=${f.version}`, body)).status, 200); assert.equal((await call('PUT', '/api/recipe?name=new1&base=', body)).status, 200); assert.ok(existsSync(join(dir, 'new1.json')));
    for (const n of ['..%2Fevil', '%2Fetc%2Fx', '.hid']) assert.equal((await call('PUT', `/api/recipe?name=${n}&base=`, body)).status, 400); assert.equal((await call('PUT', '/api/export?file=../x.wav', 'x')).status, 400);
    assert.equal(JSON.parse((await call('GET', '/api/taste')).text), null); assert.equal((await call('PUT', '/api/taste', '{"picks":4,"lean":{"brightness":-1.2}}')).status, 200); assert.equal((await call('PUT', '/api/taste', '{"picks":"x"}')).status, 400); assert.match(run('taste'), /4 pick.+darker/);
    assert.equal((await call('DELETE', '/api/recipe?name=new1')).status, 200); assert.ok(!existsSync(join(dir, 'new1.json'))); assert.equal(readdirSync(join(dir, '.audioforge/deleted')).filter((f) => f.startsWith('new1') && f.endsWith('.json')).length, 1); assert.equal((await call('DELETE', '/api/recipe?name=..%2Fzap')).status, 400);
    assert.equal((await call('GET', '/api/files', null, { host: 'evil.com' })).status, 403); assert.equal((await call('GET', '/api/files', null, { origin: 'http://evil.com' })).status, 403); assert.equal((await call('PUT', '/api/recipe?name=q&base=', '{')).status, 400);
  } finally { s.closeAllConnections(); s.close(); }
});