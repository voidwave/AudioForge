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
const plainMix = (r) => { const o = AF.fillRecipe(r); o.master = { ...o.master, normalize: 'none', effects: [] }; o.space.place = 'none'; return o; }, layerIn = (r, id, take = 0) => AF.render(r, { variation: take }).layers.find((l) => l.id === id);
test('cutting a clip leaves everything between its edges exactly as it was', () => {
  for (const [name, id] of [['boulder', 'roll_bumps'], ['boulder', 'roll_surface'], ['whoosh', null], ['explosion', null], ['water_splash', null], ['magic_sparkle', null]]) for (const reverse of [false, true]) for (const take of [0, 2]) {
    const r = plainMix(examples()[name]), l = r.layers.find((x) => x.id === id) ?? r.layers.find((x) => !x.effects.length && x.method === 'noise') ?? r.layers[0]; l.effects = []; l.reverse = reverse; r.layers = [l]; const sr = r.sampleRate;
    const a = layerIn(r, l.id, take), whole = a.raw[0].length, x = Math.round(whole * 0.3), y = Math.round(whole * 0.8), r2 = structuredClone(r), at = reverse ? [whole - y, whole - x] : [x, y];
    r2.layers[0].trim = { from: at[0] / sr, to: at[1] / sr }; r2.layers[0].start += x / sr; const b = layerIn(r2, l.id, take), label = `${name} ${l.id}${reverse ? ' reversed' : ''} take ${take}`;
    assert.equal(b.raw[0].length, y - x, label); assert.ok(Math.abs(b.whole - whole / sr) < 1e-6, label); const edge = Math.round(sr * 0.0051);
    for (const c of [0, 1]) assert.deepEqual(b.raw[c].slice(edge, y - x - edge), a.raw[c].slice(x + edge, y - edge), label);
    assert.ok(Math.abs(b.raw[0][0]) < 1e-6 && Math.abs(b.raw[0][y - x - 1]) < 1e-3, `${label} does not click`);
  }
});
test('cuts and fades: bigger sounds stretch them, effects stay in place, fades are smooth', () => {
  const r = plainMix(examples().boulder); r.layers = [r.layers[2]]; r.perform.size = 1; r.layers[0].trim = { from: 0.5, to: 1.5 }; const s = AF.render(r).layers[0]; assert.ok(Math.abs(s.raw[0].length / r.sampleRate - 2 ** 0.7) < 1e-3);
  const w = plainMix({ layers: [{ id: 'a', method: 'osc', env: { hold: 1, decay: 0.2 }, effects: [{ type: 'tremolo', rate: 7, depth: 1 }] }] }), a = AF.render(w).layers[0].raw[0], cut = structuredClone(w); cut.layers[0].trim = { from: 0.1, to: 0.9 };
  const b = AF.render(cut).layers[0].raw[0], n = Math.round(w.sampleRate * 0.1); for (let i = 300; i < n * 7; i += 11) assert.ok(Math.abs(a[i + n] - b[i]) < 1e-6);
  cut.layers[0].effects = []; cut.layers[0].trim = { fadeIn: 0.2, fadeOut: 0.3 }; const c = AF.render(cut).layers[0].raw[0]; w.layers[0].effects = []; const d = AF.render(w).layers[0].raw[0], t = AF.fillRecipe(cut).layers[0].trim, len = c.length / w.sampleRate;
  for (let i = 0; i < c.length; i += 13) assert.ok(Math.abs(c[i] - d[i] * AF.fadeAt(t, i / w.sampleRate, len)) < 1e-6); assert.equal(AF.fadeAt(t, 0, len), 0); assert.equal(AF.fadeAt(t, 0.5, len), 1);
});
test('a longer sound keeps its pitch, level and character', () => {
  for (const [method, params] of [['noise', { width: 0.8, filter: 'lowpass', cutoff: 900 }], ['noise', { color: 'crackle', width: 0.5 }], ['modal', { exciter: 'scrape', scrapeTime: 0.3 }], ['modal', { noise: 1 }], ['granular', {}], ['physical', { model: 'liquid' }], ['fm', {}], ['osc', { voices: 3 }], ['additive', {}]]) {
    const at = (hold) => { const o = AF.render(plainMix(one({ method, params, env: { attack: 0.01, hold, decay: 0.05 } }))); return o.layers[0].raw; }, a = at(0.4), b = at(1), n = Math.round(48000 * 0.4); let ab = 0, aa = 0, bb = 0;
    for (const c of [0, 1]) for (let i = 0; i < n; i++) { ab += a[c][i] * b[c][i]; aa += a[c][i] ** 2; bb += b[c][i] ** 2; } assert.ok(ab / Math.sqrt(aa * bb) > 0.999, `${method} ${JSON.stringify(params)}: ${ab / Math.sqrt(aa * bb)}`);
  }
});
test('a solo is as loud as the layer is in the whole sound', () => {
  for (const normalize of ['peak', 'loudness']) for (const [name, id] of [['boulder', 'roll_bumps'], ['door_slam', 'frame_pieces']]) {
    const r = AF.fillRecipe(examples()[name]); r.master.normalize = normalize; r.master.target = normalize === 'peak' ? -1 : -30; const a = AF.render(r), l = r.layers.find((x) => x.id === id) ?? r.layers.at(-1); l.solo = true; const b = AF.render(r);
    assert.ok(Math.abs(a.gainDb - b.gainDb) < 0.01, `${name} ${normalize}: ${a.gainDb} ${b.gainDb}`); assert.equal(b.layers.length, 1);
  }
});
test('a clip that was cut short gets a fade, not a longer ring', () => {
  const r = AF.fillRecipe({ layers: [{ id: 'a', method: 'osc', env: { hold: 1, decay: 0.2 }, trim: { to: 0.5 } }, { id: 'b', method: 'noise', env: { hold: 0.05, decay: 0.05 } }] }), p = AF.findProblems(r).find((x) => x.id === 'cut-off');
  assert.equal(p.recipe.layers[0].trim.fadeOut, 0.2); assert.deepEqual(p.recipe.layers.map((l) => l.env), r.layers.map((l) => l.env)); assert.ok(!AF.findProblems(p.recipe).some((x) => x.id === 'cut-off'));
});
test('cuts are checked and kept in the text', () => {
  const r = one({ method: 'osc', trim: { from: 0.1, fadeOut: 0.05 } }); assert.deepEqual(AF.validateRecipe(r).errors, []); const text = AF.recipeToText(AF.fillRecipe(r)); assert.deepEqual(JSON.parse(text).layers[0].trim, { from: 0.1, fadeOut: 0.05 }); assert.ok(!AF.recipeToText(AF.fillRecipe(one({ method: 'osc' }))).includes('trim'));
  assert.match(AF.validateRecipe(one({ method: 'osc', trim: { form: 1 } })).errors.join(), /"from"/); assert.match(AF.validateRecipe(one({ method: 'osc', trim: { from: 1, to: 0.5 } })).warnings.join(), /cuts everything away/);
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
test('a hit at the start of a loop keeps its attack', () => {
  const r = { layers: [{ id: 'bed', method: 'noise', gain: -30, env: { hold: 3 } }, { id: 'hit', method: 'modal', env: { hold: 0.2, decay: 0.1 } }, { id: 'late', method: 'modal', start: 0.1, env: { hold: 0.2, decay: 0.1 } }], master: { duration: 2, loop: true, crossfade: 0.4, normalize: 'none' } }, s = AF.render(r);
  for (const id of ['hit', 'late']) { const l = s.layers.find((x) => x.id === id), a = l.stem().left, at = Math.round(l.start * s.sampleRate); for (let i = 0; i < 12000; i += 7) assert.ok(Math.abs(a[at + i] - l.raw[0][i] * Math.SQRT1_2 * Math.SQRT2) < 1e-5, `${id} ${i}`); }
});
test('a cut changes nothing else, not even the volume', () => {
  for (const [name, id] of [['door_slam', 'door_body'], ['glass_break', 'pane'], ['boulder', 'stop_body']]) for (const normalize of ['peak', 'loudness']) {
    const r = AF.fillRecipe(examples()[name]); r.master.normalize = normalize; r.master.target = normalize === 'peak' ? -3 : -28; const a = AF.render(r), i = r.layers.findIndex((l) => l.id === id), c = structuredClone(r), by = 0.03; c.layers[i].start += by; c.layers[i].trim.from = by; const b = AF.render(c);
    assert.ok(Math.abs(a.gainDb - b.gainDb) < 1e-6, `${name} ${normalize}`); for (const l of a.layers) if (l.id !== id) { const x = l.stem().left, y = b.layers.find((q) => q.id === l.id).stem().left, n = Math.min(x.length, y.length) - 300; assert.deepEqual(x.slice(0, n), y.slice(0, n), `${name} ${l.id}`); }
    assert.equal(a.cutDb, 0); assert.ok(b.cutDb > 0.1, `${name} ${normalize} ${b.cutDb}`); const p = AF.findProblems(c).find((x) => x.id === 'below-level'); assert.equal(!!p, b.cutDb > 1.5);
    c.master.afterCuts = true; const f = AF.render(c); assert.ok(Math.abs(f.gainDb - b.gainDb - b.cutDb) < 0.01 && f.cutDb === 0, `${name} ${normalize} after cuts`); if (p) assert.deepEqual(p.recipe, AF.fillRecipe(c));
  }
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
