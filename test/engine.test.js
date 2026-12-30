import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import * as AF from '../src/index.js';
import { bundleEngine, examples } from '../src/bundle.js';

const one = (layer, master) => ({ layers: [{ id: 'a', ...layer }], master });
const good = (s, label) => { for (const c of [s.left, s.right]) assert.ok(c.every(Number.isFinite), `${label} has bad samples`); const p = AF.analyze({ ...s, layers: [] }).peakDb; assert.ok(p > -3 && p <= -0.9, `${label} peak ${p}`); };
const options = (d) => (d.type === 'enum' ? d.options : d.type === 'num' || d.type === 'int' ? [d.min, d.max] : []);

test('every method works with every option and at both ends of every range', () => {
  for (const [m, M] of Object.entries(AF.METHODS)) for (const [k, d] of Object.entries(M.params)) for (const v of options(d)) {
    const params = { [k]: v }; for (const [a, b] of Object.entries(d.when || {})) params[a] = b[0];
    const s = AF.render(one({ method: m, params, env: { attack: 0.001, hold: 0.1, decay: 0.05 } })); assert.ok([...s.left, ...s.right].every(Number.isFinite), `${m}.${k}=${v}`);
    assert.ok(Math.max(...s.left.map(Math.abs)) <= 0.9, `${m}.${k}=${v} too loud`);
  }
});
test('every effect stays finite at both ends of every range', () => {
  for (const [t, E] of Object.entries(AF.EFFECTS)) for (const [k, d] of Object.entries(E.params)) for (const v of options(d)) {
    const s = AF.render(one({ method: 'osc', env: { decay: 0.1 }, effects: [{ type: t, [k]: v }] })); assert.ok(s.left.every(Number.isFinite) && s.right.every(Number.isFinite), `${t}.${k}=${v}`);
  }
});
test('every curve setting accepts a curve', () => {
  for (const [m, M] of Object.entries(AF.METHODS)) for (const [k, d] of Object.entries(M.params)) if (d.auto) { const params = { [k]: { curve: 'exp', points: [[0, d.max], [0.1, d.min]] } }; for (const [a, b] of Object.entries(d.when || {})) params[a] = b[0]; if (params.source === 'layer') continue; assert.ok(AF.render(one({ method: m, params, env: { hold: 0.1, decay: 0.05 } })).left.every(Number.isFinite), `${m}.${k}`); }
});
test('pitched methods are in tune', () => {
  const near = (layer, hz) => { const a = AF.analyze(AF.render(one({ ...layer, env: { attack: 0.01, hold: 1, decay: 0.1 } }))); assert.ok(Math.abs(a.dominantHz / hz - 1) < 0.02, `${layer.method} ${JSON.stringify(layer.params)}: ${a.dominantHz} not ${hz}`); };
  for (const method of ['osc', 'additive', 'modal', 'retro']) near({ method, params: { freq: 660, ...(method === 'modal' ? { irregular: 0 } : {}) } }, 660);
  near({ method: 'fm', params: { freq: 660, index: 0 } }, 660); near({ method: 'physical', params: { model: 'pipe', freq: 660 } }, 660); near({ method: 'physical', params: { model: 'bowed', freq: 660 } }, 660);
  near({ method: 'osc', pitch: 12, params: { wave: 'sine', freq: 440 } }, 880);
});
test('same recipe gives identical audio, with or without a cache; takes differ', () => {
  const r = examples().glass_break, a = AF.render(r), cache = new Map(), b = AF.render(r, { cache }), c = AF.render(r, { cache }), v = AF.render(r, { variation: 1 });
  assert.deepEqual(a.left, b.left); assert.deepEqual(a.left, c.left); assert.notDeepEqual(a.left.slice(0, 5000), v.left.slice(0, 5000)); assert.deepEqual(v.left, AF.render(r, { variation: 1 }).left);
});
test('editing one layer leaves the others unchanged', () => {
  const r = AF.fillRecipe(examples().sword_clash); r.master.normalize = 'none'; const a = AF.render(r).layers.find((l) => l.id === 'scrape').stem().left; r.layers[0].params.freq = 300; r.layers.unshift(AF.createLayer('noise', 'extra'));
  const b = AF.render(r).layers.find((l) => l.id === 'scrape').stem().left, n = Math.min(a.length, b.length) - 500; assert.deepEqual(a.slice(0, n), b.slice(0, n));
});
test('layers add up to the mix when the master has no effects', () => {
  const r = { ...examples().whoosh, master: {} }, s = AF.render(r), sum = new Float32Array(s.left.length); for (const l of s.layers) l.stem().left.forEach((x, i) => { sum[i] += x; });
  for (let i = 0; i < sum.length - 400; i++) assert.ok(Math.abs(sum[i] - s.left[i]) < 1e-4);
});
test('examples are valid, clean and survive compacting', () => {
  for (const [n, r] of Object.entries(examples())) { const c = AF.validateRecipe(r); assert.deepEqual([c.errors, c.warnings], [[], []], n); const s = AF.render(r); if (!r.master?.target) good(s, n); assert.deepEqual(AF.analyze(s).notes, [], n); assert.deepEqual(AF.fillRecipe(JSON.parse(AF.recipeToText(AF.fillRecipe(r)))), AF.fillRecipe(r), n); }
});
test('loops join without a jump and carry loop points', () => {
  const s = AF.render(examples().campfire_loop); assert.equal(s.left.length, 6 * 48000); const w = AF.decodeWav(AF.encodeWav(s)); assert.equal(w.loop, true); assert.equal(w.left.length, s.left.length);
  const t = AF.render(one({ method: 'noise', params: { cutoff: 300 }, env: { hold: 3 } }, { duration: 1, loop: true })); assert.ok(!AF.analyze(t).notes.some((n) => n.includes('click')));
});
test('WAV round trip at every bit depth', () => {
  const s = AF.render(examples().coin_pickup); for (const [bits, e] of [[16, 5e-5], [24, 5e-7], [32, 0]]) { const w = AF.decodeWav(AF.encodeWav(s, { bits })); assert.equal(w.sampleRate, 48000); for (let i = 0; i < s.left.length; i += 7) assert.ok(Math.abs(w.right[i] - s.right[i]) <= e, `${bits}`); }
  assert.deepEqual(AF.decodeWav(AF.encodeWav(s, { mono: true })).left.length, s.left.length);
});
test('loudness matches the reference tone and targets', () => {
  const sr = 48000, x = Float32Array.from({ length: sr * 2 }, (_, i) => Math.sin(2 * Math.PI * 997 * i / sr)); assert.ok(Math.abs(AF.loudness(x, new Float32Array(sr * 2), sr).momentaryMax + 3.01) < 0.05);
  const s = AF.render({ ...examples().explosion, master: { normalize: 'loudness', target: -20 } }); assert.ok(Math.abs(AF.analyze(s).loudnessLUFS + 20) < 0.3);
});
test('limiter never lets a peak past the ceiling', () => { const s = AF.render(one({ method: 'noise', params: { color: 'crackle', density: 200, filter: 'none' } }, { normalize: 'none', effects: [{ type: 'limiter', boost: 24, ceiling: -3 }] })); assert.ok(Math.max(...s.left.map(Math.abs)) <= 10 ** (-3 / 20) + 1e-4); });
test('mistakes are explained', () => {
  const e = (r) => AF.validateRecipe(r).errors.join('\n');
  assert.match(e(one({ method: 'nose' })), /Did you mean "noise"/); assert.match(e(one({ method: 'osc', params: { cutof: 3 } })), /"cutoff"/); assert.match(e(one({ method: 'osc', params: { voices: { points: [[0, 1]] } } })), /does not accept a curve/);
  assert.match(e(one({ method: 'granular', params: { source: 'layer', sourceLayer: 'a' } })), /circle/); assert.match(e({ layers: [], master: { loop: true } }), /duration/); assert.match(e(one({ method: 'osc', effects: [{ type: 'verb' }] })), /unknown effect/); assert.match(e(null), /JSON object/);
  assert.match(e(one({ method: 'constructor' })), /unknown method/); assert.throws(() => AF.render(one({ method: 'x' })), /Invalid recipe/);
});
test('a layer can be granulated, and mutate respects locks', () => {
  const r = { layers: [{ id: 's', method: 'fm', mute: true }, { id: 'g', method: 'granular', params: { source: 'layer', sourceLayer: 's' } }] }; good(AF.render(r), 'granular layer');
  const m = AF.mutateRecipe({ layers: [{ id: 'a', method: 'osc', locked: true }, { id: 'b', method: 'osc' }] }, 0.5, 3); assert.equal(m.layers[0].params.freq, 220); assert.notEqual(m.layers[1].params.freq, 220); assert.deepEqual(AF.validateRecipe(m).errors, []);
});
test('the browser bundle matches the source', () => { const c = { Math, Float32Array, Float64Array }; vm.createContext(c); vm.runInContext(bundleEngine(), c); assert.deepEqual([...c.AudioForge.render(examples().laser_zap).left], [...AF.render(examples().laser_zap).left]); });
