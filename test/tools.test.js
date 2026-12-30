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
test('bad input exits with an error', () => { writeFileSync(join(dir, 'bad.json'), '{'); writeFileSync(join(dir, 'typo.json'), '{"layers":[{"method":"osc","params":{"wave":"swa"}}]}'); for (const a of [['check', 'bad.json'], ['render', 'typo.json'], ['nope'], ['render'], ['render', 'zap.json', '--bits', '12'], ['methods', 'zzz']]) assert.equal(spawnSync('node', [bin, ...a], { cwd: dir }).status, 1, a.join(' ')); });
test('editor server saves safely', async () => {
  const s = serve(dir, 0, () => {}); await new Promise((r) => s.once('listening', r)); const port = s.address().port;
  const call = (method, path, body, headers = {}) => new Promise((ok) => { const q = request({ port, host: '127.0.0.1', method, path, headers }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, text: t })); }); q.end(body); });
  try {
    assert.match((await call('GET', '/')).text, /AudioForge/); const f = JSON.parse((await call('GET', '/api/recipe?name=zap')).text), body = readFileSync(join(ex, 'laser_zap.json'));
    assert.equal((await call('PUT', '/api/recipe?name=zap&base=1', body)).status, 409); assert.equal((await call('PUT', `/api/recipe?name=zap&base=${f.version}`, body)).status, 200); assert.equal((await call('PUT', '/api/recipe?name=new1&base=', body)).status, 200); assert.ok(existsSync(join(dir, 'new1.json')));
    for (const n of ['..%2Fevil', '%2Fetc%2Fx', '.hid']) assert.equal((await call('PUT', `/api/recipe?name=${n}&base=`, body)).status, 400); assert.equal((await call('PUT', '/api/export?file=../x.wav', 'x')).status, 400);
    assert.equal((await call('GET', '/api/files', null, { host: 'evil.com' })).status, 403); assert.equal((await call('GET', '/api/files', null, { origin: 'http://evil.com' })).status, 403); assert.equal((await call('PUT', '/api/recipe?name=q&base=', '{')).status, 400);
  } finally { s.closeAllConnections(); s.close(); }
});
