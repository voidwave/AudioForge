import test from 'node:test';
import assert from 'node:assert/strict';
import * as AF from '../src/index.js';

const slam = (o = {}) => { const p = AF.EVENT_PRESETS.door_slam; return AF.makeEvent('slam', p.parts, { ...p, ...o }); };
const lock = (r, id) => { r.layers.find((l) => l.id === id).locked = true; return JSON.stringify(r.layers.find((l) => l.id === id)); };

test('tuning by words moves the right measurement and never touches a locked layer', () => {
  for (const [w, k, dir] of [['darker', 'brightness', -1], ['brighter', 'brightness', 1], ['shorter', 'length', -1], ['longer', 'length', 1], ['softer', 'attack', 1], ['grittier', 'noise', 1]]) {
    const r = slam(), kept = lock(r, 'latch_ring'), now = AF.measure(AF.render(r)), o = AF.autoTune(r, AF.wordGoals([w], now), { tries: 140 });
    assert.ok((o.after[k] - o.before[k]) * dir > 0, `${w}: ${o.before[k]} to ${o.after[k]}`); assert.ok(o.closeness > 0.3, `${w} only got ${o.closeness}`);
    assert.equal(JSON.stringify(o.recipe.layers.find((l) => l.id === 'latch_ring')), kept); assert.deepEqual(AF.validateRecipe(o.recipe).errors, []);
  }
});
test('tuning says so when the echo of the place is what makes it long', () => {
  const o = AF.autoTune({ ...slam(), space: { place: 'cathedral', distance: 60 } }, { length: 0.2 }, { tries: 25 }); assert.ok(o.closeness < 0.6 && o.echo, `${o.closeness}`);
  const same = AF.autoTune(slam(), { length: AF.measure(AF.render(slam())).length }, { tries: 5 }); assert.equal(same.changed, false); assert.equal(same.closeness, 1);
});
test('unknown words and goals are refused', () => { assert.throws(() => AF.wordGoals(['purple'], {}), /Known: darker/); assert.throws(() => AF.tuner(slam(), { nice: 1 }), /Unknown goal/); });
test('versions differ, stay valid and respect locks', () => {
  const r = slam(), kept = lock(r, 'door_ring'), g = AF.variants(r, { count: 6, seed: 4 }); let v, steps = 0; while (!(v = g.next()).done) { assert.ok(v.value > 0 && v.value <= 1); steps++; }
  assert.equal(v.value.length, 6); assert.ok(steps >= 6); assert.equal(new Set(v.value.map((x) => JSON.stringify(x.recipe.layers))).size, 6);
  for (const x of v.value) { assert.deepEqual(AF.validateRecipe(x.recipe).errors, []); assert.equal(JSON.stringify(x.recipe.layers.find((l) => l.id === 'door_ring')), kept); }
});
test('taste learns from choices and steers later versions', () => {
  let t = null; const dark = { brightness: 800, length: 0.5, attack: 0.002, low: 0.6, noise: 0.2, pitch: 100 }, bright = { ...dark, brightness: 5000, low: 0.2 };
  assert.deepEqual(AF.tasteWords(t), []); for (let i = 0; i < 5; i++) t = AF.learnTaste(t, dark, [bright, bright]); assert.equal(t.picks, 5); assert.ok(AF.tasteWords(t).includes('darker'));
  const mean = (taste) => { let s = 0; for (const seed of [1, 2, 3]) { const g = AF.variants(slam(), { count: 5, amount: 0.7, seed, taste }); let v; while (!(v = g.next()).done); s += v.value.reduce((a, x) => a + Math.log(x.measure.brightness), 0); } return s; };
  assert.ok(mean(t) < mean(null));
});

const bad = {
  harsh: { layers: [{ id: 'a', method: 'noise', params: { color: 'white', filter: 'none' }, env: { decay: 0.6 } }] },
  'harsh ': { layers: [{ id: 'a', method: 'noise', params: { filter: 'highpass', cutoff: 6000 }, env: { hold: 0.4 } }] },
  muddy: { layers: [{ id: 'a', method: 'osc', params: { wave: 'triangle', freq: 420 }, env: { hold: 0.3 } }, { id: 'b', method: 'noise', gain: -6, params: { filter: 'bandpass', cutoff: 500 }, env: { hold: 0.3 } }] },
  rumble: { layers: [{ id: 'a', method: 'osc', params: { wave: 'sine', freq: 38 }, env: { attack: 0.01, hold: 0.4 } }, { id: 'b', method: 'noise', gain: -9, params: { cutoff: 900 }, env: { hold: 0.3 } }] },
  'small-speakers': { layers: [{ id: 'a', method: 'osc', params: { wave: 'sine', freq: 90 }, env: { attack: 0.01, hold: 0.4 } }] },
  late: { layers: [{ id: 'a', method: 'fm', start: 0.4 }, { id: 'b', method: 'noise', start: 0.5 }] },
  'cut-off': { layers: [{ id: 'a', method: 'noise', env: { hold: 2 } }], master: { duration: 0.5 } },
  'quiet-b': { layers: [{ id: 'a', method: 'fm' }, { id: 'b', name: 'Faint', method: 'noise', gain: -45 }] },
  'mask-a-b': { layers: [{ id: 'a', method: 'modal' }, { id: 'b', method: 'modal', params: { freq: 402 } }] },
  'too-clean': { layers: [{ id: 'a', method: 'additive', params: { freq: 500 } }] },
  clipping: { layers: [{ id: 'a', method: 'osc', gain: 9 }], master: { normalize: 'none' } },
  'click-start': { layers: [{ id: 'a', method: 'osc', params: { wave: 'square', freq: 110 }, env: { attack: 0, hold: 0.3 } }] },
};
test('each problem is found, explained, and gone after its fix', () => {
  for (const [key, r] of Object.entries(bad)) {
    const id = key.trim(), p = AF.findProblems(r).find((x) => x.id === id); assert.ok(p, `${id} not found, got ${AF.findProblems(r).map((x) => x.id)}`); assert.ok(p.title && p.why && p.fix && p.recipe, `${id} has no fix`);
    assert.deepEqual(AF.validateRecipe(p.recipe).errors, []); assert.ok(!AF.findProblems(p.recipe).some((x) => x.id === id), `${id} is still there after "${p.fix}"`);
  }
});
test('fixes leave locked layers alone and silence is reported', () => {
  const r = AF.fillRecipe(bad['quiet-b']); r.layers[1].locked = true; assert.equal(AF.findProblems(r).find((x) => x.id === 'quiet-b').recipe, null);
  assert.equal(AF.findProblems({ layers: [{ id: 'a', method: 'osc', mute: true }] })[0].id, 'silent');
});
