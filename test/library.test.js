import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readFileSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as AF from '../src/index.js';
import { editorApi } from '../src/api.js';
import { change } from '../src/edit.js';
import { cleanName, nameProblem, openLibrary } from '../src/library.js';
import { ask, listen } from '../src/link.js';

const slam = () => { const p = AF.EVENT_PRESETS.door_slam; return AF.makeEvent('slam', p.parts, p); }, layer = (r, id) => r.layers.find((l) => l.id === id), text = (r) => AF.recipeToText(r);
const fresh = () => openLibrary(mkdtempSync(join(tmpdir(), 'af-lib-')));

test('changes by name reach blocks, layers, effects and the whole sound', () => {
  const { recipe: r } = change(slam(), { set: { 'door.size': 0.9, space: { place: 'cave', distance: 12 }, 'perform.force': 0.8, 'master.effects': [{ type: 'reverb', mix: 0.1 }], 'door_ring.gain': -4, 'door_ring.damping': 1.5, 'door_body.effects.drive.amount': 9, 'door_ring.env': { hold: 0.2 }, 'door_body.freq': { curve: 'exp', points: [[0, 90], [0.1, 40]] }, 'latch_ring.mute': true }, blocks: [{ kind: 'impact' }], layers: [{ method: 'fm', name: 'My Zing!' }], remove: ['frame', 'latch_contact'] });
  assert.deepEqual([r.parts.map((p) => p.id), r.parts[1].size, r.space.place, r.space.distance, r.perform.force, r.master.effects[0].mix], [['latch', 'door', 'impact'], 0.9, 'cave', 12, 0.8, 0.1]);
  assert.deepEqual([layer(r, 'door_ring').gain, layer(r, 'door_ring').params.damping, layer(r, 'door_ring').env.hold, layer(r, 'door_body').effects[0].amount, layer(r, 'door_body').params.freq.points[0][1], layer(r, 'latch_ring').mute], [-4, 1.5, 0.2, 9, 90, true]);
  assert.ok(layer(r, 'my_zing_')); assert.ok(!layer(r, 'latch_contact') && !r.layers.some((l) => l.part === 'frame')); assert.deepEqual(AF.validateRecipe(r).errors, []); const once = change(slam(), { set: { 'master.effects': [{ type: 'drive' }] } }).recipe; assert.equal(change(once, { set: { 'master.effects.0.amount': 3 } }).recipe.master.effects[0].amount, 3);
});
test('a wrong name is explained, and locked layers refuse every change', () => {
  const bad = (o, why) => assert.throws(() => change(slam(), o), why); bad({ set: { 'door.sise': 1 } }, /no control "sise"\. Known: material/); bad({ set: { 'dor.size': 1 } }, /Nothing called "dor"\. Blocks: latch, door, frame/); bad({ set: { 'door.material': 'chese' } }, /not an option/); bad({ set: { door: 3 } }, /like "door\.size"/); bad({ set: { 'door_ring.env.decy': 1 } }, /has: attack, hold/); bad({ set: { 'door_ring.decay': 1 } }, /door_ring\.params\.decay or door_ring\.env\.decay/);
  bad({ set: { 'door_ring.effects.reverb.mix': 1 } }, /has no reverb/); bad({ set: { 'door_ring.__proto__.x': 1 } }, /does not exist/); bad({ set: { 'door_ring.method': 'fm' , 'door_ring.gain.x': 1 } }, /single value/); bad({ blocks: [{ kind: 'impct' }] }, /Unknown block "impct"/); bad({ layers: [{ method: 'zing' }] }, /needs a method/); bad({ layers: [{ id: 'door_ring', method: 'fm' }] }, /already a layer/); bad({ remove: ['wall'] }, /No block or layer "wall"/);
  const r = AF.fillRecipe(slam()); layer(r, 'door_ring').locked = true; for (const o of [{ set: { 'door_ring.gain': 1 } }, { set: { 'door_ring.locked': false } }, { remove: ['door_ring'] }]) assert.throws(() => change(r, o), /is locked/); assert.deepEqual(layer(change(r, { set: { 'door.size': 0.1 }, remove: ['latch'] }).recipe, 'door_ring'), layer(r, 'door_ring'));
});
test('names that work everywhere', () => { for (const n of ['door', 'Door 2', 'صوت باب', 'été-1', '8bit', 'a.b']) assert.equal(nameProblem(n), '', n); for (const n of ['', '.x', '../x', 'a/b', 'a\\b', 'con', 'NUL.txt', 'x.', 'x ', 'a..b', 'a:b', 'x'.repeat(101), undefined]) assert.ok(nameProblem(n), String(n)); for (const n of ['../x?y', '  ', 'con', 'a..b', 'x.'.repeat(90)]) assert.equal(nameProblem(cleanName(n)), '', n); });
test('a folder of sounds keeps every version and never writes over a change it has not seen', () => {
  const l = fresh(), a = slam(), v1 = l.write('slam', text(a), { base: '' }); assert.throws(() => l.write('slam', text(a), { base: '' }), { code: 409 }); assert.throws(() => l.write('slam', '{"layers":[{"method":"x"}]}'), { code: 400 });
  const b = change(a, { set: { 'door.size': 0.1 } }).recipe, v2 = l.write('slam', text(b), { base: v1, by: 'claude', what: 'Tiny door' }); assert.throws(() => l.write('slam', text(a), { base: v1 }), { code: 409 }); assert.equal(l.write('slam', text(b), { base: v2 }), v2);
  writeFileSync(join(l.dir, 'slam.json'), text({ ...b, seed: 9 })); l.write('slam', text({ ...b, seed: 10 }), { by: 'app' }); l.write('slam', text({ ...b, seed: 11 }), { by: 'app' }); // edits in one sitting are one version
  const all = l.versions('slam'); assert.deepEqual(all.map((v) => [v.by, v.what, v.now]), [['app', '', true], ['file', '', false], ['claude', 'Tiny door', false], ['app', '', false]]);
  l.restore('slam', all[2].id, 'claude'); assert.equal(l.read('slam').text, text(b)); assert.equal(l.versions('slam').length, 5); assert.throws(() => l.restore('slam', 5), { code: 404 });
  l.rename('slam', 'bang'); assert.ok(!l.has('slam')); assert.equal(JSON.parse(l.read('bang').text).name, 'bang'); assert.ok(l.versions('bang').length >= 5); l.write('other', text(a)); assert.throws(() => l.rename('bang', 'other'), { code: 409 });
  l.remove('bang'); assert.ok(!l.has('bang')); l.write('bang', text(a)); assert.equal(l.versions('bang').length, 1); assert.throws(() => l.undelete('bang'), { code: 409 }); l.remove('bang'); l.undelete('bang'); assert.equal(l.read('bang').text, text(a)); assert.deepEqual(l.list().map((x) => x.name), ['bang', 'other']); assert.ok(!readdirSync(l.dir).some((f) => f.endsWith('.tmp')));
  for (let i = 0; i < 50; i++) l.write('other', text({ ...a, seed: i }), { by: 'claude' }); assert.equal(l.versions('other').length, 40);
});
test('a folder that is gone is explained', () => {
  const file = join(fresh().dir, 'a-file'); writeFileSync(file, ''); const lib = openLibrary(join(file, 'sounds')); assert.deepEqual(lib.list(), []); assert.throws(() => lib.write('slam', text(slam()), { base: '' }), /can't be reached. Connect its drive/);
});
test('exporting replaces only its own files', () => {
  const l = fresh(), wav = AF.encodeWav(AF.render({ layers: [{ method: 'osc' }] })), f = l.export('a.wav', wav); assert.equal(f, join(l.dir, 'wav', 'a.wav')); l.export('a.wav', wav); utimesSync(f, 1, 1); assert.throws(() => l.export('a.wav', wav), { code: 409 }); l.export('a.wav', wav, { replace: true });
  const game = mkdtempSync(join(tmpdir(), 'af-game-')); writeFileSync(join(game, 'door.wav'), 'mine'); assert.throws(() => l.export('door.wav', wav, { folder: game }), /not made by AudioForge/); assert.equal(readFileSync(join(game, 'door.wav'), 'utf8'), 'mine'); assert.ok(existsSync(l.export('door_layers/ring.wav', wav, { folder: game })));
  for (const n of ['../x.wav', 'x.exe', 'a/b/c.wav', '/x.wav', '.wav']) assert.throws(() => l.export(n, wav), { code: 400 }, n); assert.throws(() => l.export('x.wav', wav, { folder: 'relative' }), /full path/);
});
test('the app and Claude\'s tools reach each other', async () => {
  process.env.AUDIOFORGE_LINK = `af-test-${process.pid}`; assert.equal(await ask({ do: 'state' }), null); const s = listen(async (m) => { if (m.do === 'bad') throw new Error('No.'); return { got: m.name }; }); await new Promise((r) => { s.once('listening', r); });
  assert.deepEqual(await ask({ do: 'open', name: 'دور' }), { got: 'دور' }); assert.deepEqual(await ask({ do: 'bad' }), { error: 'No.' }); await new Promise((r) => { s.close(r); }); delete process.env.AUDIOFORGE_LINK;
});
test('the page gets what it asks for, in the app as with the server', async () => {
  const l = fresh(), asked = [], api = editorApi(() => l, { app: { open: (x) => { asked.push(x); return { ok: 1 }; } } }), go = async (method, url, body = '') => { const u = new URL(url, 'app://x'), r = await api({ method, path: u.pathname, query: u.searchParams, body: async () => Buffer.from(body) }); return { ...r, json: r.type === 'application/json' ? JSON.parse(r.data) : null }; };
  const page = await go('GET', '/'), nonce = page.policy.match(/'nonce-([^']+)'/)[1]; assert.equal(page.data.match(/<script[^>]*>/g).length, page.data.split(`<script nonce="${nonce}"`).length - 1); assert.ok(!page.data.includes('https://fonts') && /APP = true/.test(page.data)); assert.notEqual((await go('GET', '/')).policy, page.policy);
  for (const [, f] of page.data.matchAll(/url\((\/fonts\/[^)]+)\)/g)) assert.equal((await go('GET', f)).data.toString('latin1', 0, 4), 'wOF2', f); assert.equal((await go('GET', '/fonts/../../package.json')).status, 404); assert.equal((await go('GET', '/fonts/no.woff2')).status, 404);
  const { json: { version } } = await go('PUT', '/api/recipe?name=slam&base=', text(slam())); assert.equal((await go('PUT', '/api/recipe?name=slam&base=1', text(slam()))).status, 409); assert.equal((await go('GET', '/api/recipe?name=slam')).json.version, version); assert.equal((await go('PUT', '/api/recipe?name=a%2Fb&base=', '{}')).status, 400);
  assert.equal((await go('POST', '/api/rename?name=slam&to=bang')).status, 200); assert.equal((await go('GET', '/api/versions?name=bang')).json.length, 1); await go('DELETE', '/api/recipe?name=bang'); assert.deepEqual((await go('GET', '/api/files')).json.files, []); assert.equal((await go('POST', '/api/undelete?name=bang')).status, 200); assert.equal((await go('GET', '/api/files')).json.files[0].name, 'bang');
  assert.deepEqual((await go('POST', '/api/app/open', '{"a":1}')).json, { ok: 1 }); assert.deepEqual(asked, [{ a: 1 }]); for (const [m, u, b, s] of [['POST', '/api/app/constructor', '{}', 404], ['GET', '/api/app/open', '', 404], ['POST', '/api/app/open', '{', 400], ['GET', '/api/none', '', 404]]) assert.equal((await go(m, u, b)).status, s, u);
});
