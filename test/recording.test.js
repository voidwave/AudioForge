// Layers that play a recording, such as the sounds MOSS makes. The recordings here are made up, so no model is needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import * as AF from '../src/index.js';
import { bundleEngine } from '../src/bundle.js';

const SR = 48000, ID = 'a1b2c3d4e5f60718', OTHER = '0f0e0d0c0b0a0908';
/** Two seconds that are different everywhere: a tone that rises from 300 to 900 Hz, with a click each half second. */
function made(sr = SR, seconds = 2) {
  const n = Math.round(sr * seconds), x = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / sr; ph += (300 + 300 * t) / sr; x[i] = 0.4 * Math.sin(2 * Math.PI * ph) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 1.5 * t)); if (i % Math.round(sr / 2) < 40 && i > 100) x[i] += 0.3; }
  return { left: x, right: x, sampleRate: sr };
}
AF.media.put(ID, made());
const tone = (hz, sr = SR, seconds = 1) => { const x = new Float32Array(Math.round(sr * seconds)); for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin(2 * Math.PI * hz * i / sr); return { left: x, right: x, sampleRate: sr }; };
const rec = (more = {}, params = {}) => ({ id: 'a', method: 'recording', params: { file: ID, seconds: 2, ...params }, ...more });
const plain = (layers, more = {}) => ({ sampleRate: SR, layers, master: { normalize: 'none' }, ...more });
const raw = (r, take = 0) => AF.render(r, { variation: take }).layers[0];
const close = (a, b, eps, label) => { assert.equal(a.length, b.length, `${label}: length`); let worst = 0; for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i])); assert.ok(worst <= eps, `${label}: differs by ${worst}`); };
/** How much two sounds are the same, from -1 to 1. It forgives a shift of less than one sample. */
const alike = (a, b) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return ab / Math.sqrt(aa * bb); };
const strongest = (x, sr = SR) => AF.analyze({ left: x, right: x, sampleRate: sr, layers: [] }).dominantHz;

test('a recording plays as it is, at a peak of 1, and the same every time', () => {
  const a = raw(plain([rec()])), m = AF.media.get(ID), n = 2 * SR; assert.equal(a.raw[0].length, n); assert.equal(a.whole, 2); assert.equal(a.lead, 0);
  const edge = Math.round(SR * 0.004); for (let i = edge; i < n - edge; i += 7) assert.ok(Math.abs(a.raw[0][i] - m.left[i] / m.peak) < 1e-6);
  assert.ok(Math.abs(Math.max(...a.raw[0].map(Math.abs)) - 1) < 1e-3); assert.equal(a.raw[0][0], 0); assert.ok(Math.abs(a.raw[0][n - 1]) < 1e-3, 'its ends do not click');
  assert.deepEqual(raw(plain([rec()])).raw[0], a.raw[0]); assert.deepEqual(AF.render(plain([rec()]), { cache: new Map() }).layers[0].raw[0], a.raw[0]);
});

test('a cut plays that piece of the recording and changes nothing in it', () => {
  for (const reverse of [false, true]) {
    const whole = raw(plain([rec({ reverse })])).raw[0], cut = raw(plain([rec({ reverse, trim: { from: 0.5, to: 1.25 } })])), n = Math.round(0.75 * SR), edge = Math.round(SR * 0.0051), at = reverse ? Math.round(0.75 * SR) : Math.round(0.5 * SR);
    assert.equal(cut.raw[0].length, n); assert.ok(Math.abs(cut.lead - at / SR) < 1e-6, `lead ${cut.lead}`); assert.equal(cut.whole, 2);
    close(cut.raw[0].slice(edge, n - edge), whole.slice(at + edge, at + n - edge), 1e-6, reverse ? 'reversed' : 'forwards');
    assert.ok(Math.abs(cut.raw[0][0]) < 1e-6 && Math.abs(cut.raw[0][n - 1]) < 1e-3, 'a cut does not click');
  }
  const faded = raw(plain([rec({ trim: { from: 0.5, to: 1.25, fadeIn: 0.1, fadeOut: 0.2 } })])).raw[0], whole = raw(plain([rec()])).raw[0], t = { fadeIn: 0.1, fadeOut: 0.2 }, at = Math.round(0.5 * SR);
  for (let i = 0; i < faded.length; i += 17) assert.ok(Math.abs(faded[i] - whole[at + i] * AF.fadeAt(t, i / SR, 0.75)) < 2e-3, `fade at ${i}`);
});

test('speed and pitch work like a tape: faster is shorter and higher, and the cut stays on the same piece', () => {
  AF.media.put(OTHER, tone(440));
  const at = (more, params) => raw(plain([rec(more, { file: OTHER, seconds: 1, ...params })])).raw[0];
  assert.equal(at({}, { speed: 2 }).length, SR / 2); assert.ok(Math.abs(strongest(at({}, { speed: 2 })) / 880 - 1) < 0.02); assert.equal(at({}, { speed: 0.5 }).length, SR * 2); assert.ok(Math.abs(strongest(at({}, { speed: 0.5 })) / 220 - 1) < 0.03);
  assert.equal(at({ pitch: 12 }).length, SR / 2); assert.ok(Math.abs(strongest(at({ pitch: 12 })) / 880 - 1) < 0.02); assert.ok(Math.abs(strongest(at({ pitch: -12 })) / 220 - 1) < 0.03);
  // The piece from 0.5 s to 1.25 s of the recording is the same piece an octave up: it only takes half as long.
  const up = raw(plain([rec({ pitch: 12 })])).raw[0], cut = raw(plain([rec({ pitch: 12, trim: { from: 0.5, to: 1.25 } })])), n = Math.round(0.375 * SR), edge = Math.round(SR * 0.0051);
  assert.equal(cut.raw[0].length, n); assert.ok(Math.abs(cut.lead - 0.25) < 1e-6); assert.equal(cut.whole, 1); close(cut.raw[0].slice(edge, n - edge), up.slice(SR / 4 + edge, SR / 4 + n - edge), 1e-4, 'an octave up');
  // A random take that changes the pitch plays the same piece too, a little faster or slower.
  const r = plain([rec({ trim: { from: 0.5, to: 1.25 } })], { variation: { pitch: 3, gain: 0, timing: 0, force: 0 } }), lens = [1, 2, 3].map((v) => raw(r, v).raw[0].length); assert.ok(new Set(lens).size > 1, 'takes differ in pitch');
  for (const v of [1, 2, 3]) { const c = raw(r, v).raw[0], w = raw({ ...r, layers: [rec()] }, v).raw[0], rate = 0.75 / (c.length / SR), from = Math.round(0.5 / rate * SR); assert.ok(rate > 0.8 && rate < 1.25, `rate ${rate}`); assert.ok(alike(c.slice(edge, c.length - edge), w.slice(from + edge, from + c.length - edge)) > 0.995, `take ${v}`); }
});

test('a recording at another sample rate keeps its pitch and length', () => {
  const id = '1111222233334444'; AF.media.put(id, tone(1000, 44100)); const a = raw(plain([rec({}, { file: id, seconds: 1 })])).raw[0]; assert.equal(a.length, SR); assert.ok(Math.abs(strongest(a) / 1000 - 1) < 0.02);
  const low = AF.render({ ...plain([rec({}, { file: id, seconds: 1 })]), sampleRate: 22050 }).layers[0].raw[0]; assert.equal(low.length, 22050); assert.ok(Math.abs(strongest(low, 22050) / 1000 - 1) < 0.02);
  // Twice as fast, a 15 kHz tone would lie at 30 kHz, above what the file can hold. It is left out and does not come back as another tone.
  const high = '5555666677778888'; AF.media.put(high, tone(15000)); const out = AF.render(plain([rec({}, { file: high, seconds: 1, speed: 2 })])); assert.ok(out.layers[0].silent || Math.max(...out.layers[0].raw[0].map(Math.abs)) < 0.01, 'no mirror tone');
});

test('repeats play the cut piece again, and a reversed layer runs backwards', () => {
  const piece = raw(plain([rec({ trim: { from: 1, to: 1.2 } })])).raw[0], n = piece.length, many = raw(plain([rec({ trim: { from: 1, to: 1.2 }, repeat: { count: 3, interval: 0.5 } })])), at = Math.round(0.5 * SR);
  assert.equal(n, Math.round(0.2 * SR)); assert.equal(many.raw[0].length, 2 * at + n); for (const k of [0, 1, 2]) close(many.raw[0].slice(k * at, k * at + n), piece, 1e-6, `hit ${k + 1}`); assert.ok(many.raw[0].slice(n, at).every((x) => x === 0), 'silence between the hits');
  assert.ok(Math.abs(many.lead - 1) < 1e-6); assert.ok(Math.abs(many.whole - 3) < 1e-6);
  const back = raw(plain([rec({ reverse: true, trim: { from: 1, to: 1.2 } })])).raw[0], fwd = raw(plain([rec({ trim: { from: 1, to: 1.2 } })])).raw[0], edge = Math.round(SR * 0.0051); close(back.slice(edge, n - edge), fwd.slice().reverse().slice(edge, n - edge), 1e-6, 'backwards');
  const step = raw(plain([rec({ trim: { from: 1, to: 1.2 }, repeat: { count: 2, interval: 0.5, pitchStep: 12 } })])).raw[0]; assert.equal(step.length, at + n / 2, 'the second hit is an octave up and half as long');
});

test('what spanOf says about a clip is what plays', () => {
  for (const layer of [rec(), rec({ trim: { from: 0.5, to: 1.25 } }), rec({ pitch: 7, trim: { from: 0.5 } }, { speed: 0.7 }), rec({ reverse: true, trim: { from: 0.3, to: 1.9 }, repeat: { count: 3, interval: 0.4 } }), rec({ start: 0.5, trim: { to: 0.6 }, repeat: { count: 2, interval: 0.25 } })]) {
    const r = AF.fillRecipe(plain([layer])), l = r.layers[0], c = AF.spanOf(l, r.seed), o = AF.render(r).layers[0], label = JSON.stringify(layer);
    assert.ok(Math.abs(o.whole - c.whole) < 2 / SR, `${label} whole ${o.whole} ${c.whole}`); assert.ok(Math.abs(o.raw[0].length / SR - (c.b - c.a)) < 2 / SR, `${label} length`); assert.ok(Math.abs(o.lead - (l.reverse ? c.whole - c.b : c.a)) < 2 / SR, `${label} lead`); assert.ok(c.rate > 0);
  }
  const osc = AF.fillRecipe(plain([{ id: 'a', method: 'osc', env: { attack: 0, hold: 0.3, decay: 0.2 }, trim: { from: 0.1, to: 0.4 } }])), c = AF.spanOf(osc.layers[0], 1); assert.equal(c.rate, 0); assert.ok(Math.abs(c.whole - 0.5) < 1e-9 && c.a === 0.1 && c.b === 0.4);
});

test('without its recording a layer is silent, keeps its length, and says why', () => {
  const gone = AF.render(plain([rec({}, { file: 'ffffffffffffffff', seconds: 1.5 })])); assert.equal(gone.layers[0].silent, true); assert.equal(gone.layers[0].raw[0].length, 1.5 * SR); assert.ok(gone.warnings.some((w) => w.includes('not in the folder')), gone.warnings.join());
  const empty = AF.render(plain([AF.createLayer('recording', 'a')])); assert.equal(empty.layers[0].silent, true); assert.ok(empty.warnings.some((w) => w.includes('no sound yet')), empty.warnings.join());
  const later = new Map(), r = plain([rec({}, { file: '9999888877776666', seconds: 1 })]); assert.equal(AF.render(r, { cache: later }).layers[0].silent, true); AF.media.put('9999888877776666', tone(500)); assert.equal(AF.render(r, { cache: later }).layers[0].silent, false, 'it plays once the recording is there');
  const off = AF.media.source((id) => (id === 'abcdabcdabcdabcd' ? tone(700) : null)); assert.equal(AF.render(plain([rec({}, { file: 'abcdabcdabcdabcd', seconds: 1 })])).layers[0].silent, false, 'a source is asked'); off();
});

test('a cut recording leaves the other layers and the level alone, and effects stay in place', () => {
  const two = (trim) => ({ sampleRate: SR, layers: [rec({ trim, start: trim.from ?? 0 }), { id: 'b', method: 'osc', params: { freq: 200 }, env: { hold: 1, decay: 0.2 }, start: 0.2 }] }), a = AF.render(two({})), b = AF.render(two({ from: 0.8, to: 1.3 }));
  const sa = a.layers[1].stem().left, sb = b.layers[1].stem().left, n = Math.min(sa.length, sb.length); close(sb.slice(0, n), sa.slice(0, n), 1e-6, 'the other layer'); assert.ok(Math.abs(a.gainDb - b.gainDb) < 1e-6);
  const w = (trim) => raw(plain([rec({ trim, effects: [{ type: 'tremolo', rate: 5, depth: 1 }] })])).raw[0], x = w({}), y = w({ from: 0.5, to: 1.5 }), at = Math.round(0.5 * SR); for (let i = 400; i < SR - 400; i += 13) assert.ok(Math.abs(x[at + i] - y[i]) < 1e-5, `tremolo at ${i}`);
  const dry = raw(plain([rec({ trim: { from: 1.5, to: 1.8 } })])).raw[0], wet = raw(plain([rec({ trim: { from: 1.5, to: 1.8 }, effects: [{ type: 'reverb' }] })])); assert.ok(wet.raw[0].length > dry.length, 'the reverb rings on'); assert.ok(Math.abs(wet.lead - 1.5) < 1e-6);
});

test('force and size: a larger recording plays slower and lower, and its cut stays on the same piece', () => {
  const r = AF.fillRecipe(plain([rec({ start: 0.4, trim: { from: 0.5, to: 1.25, fadeIn: 0.1 } })], { perform: { size: 1 } })), p = AF.applyPerform(r).recipe.layers[0], by = 2 ** 0.7;
  assert.ok(Math.abs(p.params.speed - 1 / by) < 1e-3); assert.equal(p.pitch, 0); assert.deepEqual([p.trim.from, p.trim.to], [0.5, 1.25]); assert.ok(Math.abs(p.trim.fadeIn - 0.1 * by) < 1e-4); assert.ok(Math.abs(p.start - 0.4 * by) < 1e-4);
  const o = AF.render(r).layers[0]; assert.ok(Math.abs(o.raw[0].length / SR - 0.75 * by) < 1e-3); assert.ok(Math.abs(o.start - 0.4 * by) < 1e-3);
  const loop = AF.applyPerform(AF.fillRecipe({ ...plain([rec()], { perform: { size: 1 } }), master: { loop: true, duration: 2 } })).recipe.layers[0]; assert.equal(loop.params.speed, 1); assert.equal(loop.pitch, 0);
});

test('recipes with a prompt are checked, filled and kept short', () => {
  const ok = (r) => AF.validateRecipe(r).errors, layer = { ...rec(), ai: { prompt: 'a heavy wooden door slams shut in a stone hall', steps: 50 } };
  assert.deepEqual(ok({ layers: [layer] }), []); const full = AF.fillRecipe({ layers: [layer] }).layers[0]; assert.equal(full.ai.seconds, 5); assert.equal(full.ai.tries, 2); assert.equal(full.ai.guidance, 4); assert.equal(full.params.speed, 1);
  const short = JSON.parse(AF.recipeToText({ layers: [layer] })).layers[0]; assert.deepEqual(short.ai, { prompt: layer.ai.prompt, steps: 50 }); assert.deepEqual(short.params, { file: ID, seconds: 2 }); assert.equal(short.env, undefined);
  assert.deepEqual(JSON.parse(AF.recipeToText({ layers: [AF.createLayer('recording', 'x')] })).layers[0].ai, { prompt: '' }, 'an empty prompt box stays in the file');
  assert.match(ok({ layers: [{ ...layer, params: { file: '../../secret' } }] })[0], /id of a recording/); assert.match(ok({ layers: [{ ...layer, ai: { prompt: 5 } }] })[0], /must be text/); assert.match(ok({ layers: [{ ...layer, ai: { prompt: 'x'.repeat(2001) } }] })[0], /longer than/);
  assert.match(ok({ layers: [{ ...layer, ai: { promt: 'x' } }] })[0], /Did you mean "prompt"/); assert.match(ok({ layers: [{ id: 'a', method: 'osc', ai: { prompt: 'x' } }] })[0], /only a layer with the method "recording"/);
  assert.deepEqual(AF.validateRecipe({ layers: [{ ...layer, ai: { steps: 500 } }] }).warnings.filter((w) => w.includes('steps')).length, 1);
});

test('random changes and the search leave a recording as it is', () => {
  const r = AF.fillRecipe({ sampleRate: SR, layers: [rec({ ai: { prompt: 'x' } }), { id: 'b', method: 'osc', params: { freq: 300 }, env: { hold: 0.2, decay: 0.3 } }] });
  for (const seed of [1, 2, 3]) { const m = AF.mutateRecipe(r, 0.6, seed); assert.deepEqual(m.layers[0].params, r.layers[0].params); assert.deepEqual(m.layers[0].ai, r.layers[0].ai); assert.notDeepEqual(m.layers[1].params, r.layers[1].params); }
  const t = AF.autoTune(r, AF.wordGoals(['darker', 'shorter'], AF.measure(AF.render(r))), { tries: 40 }).recipe.layers[0]; assert.deepEqual(t.params, r.layers[0].params); assert.deepEqual(t.trim, r.layers[0].trim); assert.equal(t.pitch, 0); assert.deepEqual(t.ai, r.layers[0].ai);
  const fix = AF.findProblems(plain([rec({ trim: { to: 0.02 } })])); assert.ok(Array.isArray(fix)); // looking for problems works with recordings too
});

test('the one-file engine plays recordings too', () => {
  const box = {}; vm.runInNewContext(`${bundleEngine()}; this.AF = AudioForge;`, box); const m = made(); box.AF.media.put(ID, { left: Array.from(m.left), right: Array.from(m.left), sampleRate: SR });
  const r = plain([rec({ pitch: 3, trim: { from: 0.2, to: 1.1 }, repeat: { count: 2, interval: 0.3 } })]), a = AF.render(r), b = box.AF.render(JSON.parse(JSON.stringify(r)));
  assert.equal(b.left.length, a.left.length); for (let i = 0; i < a.left.length; i += 5) assert.ok(Math.abs(a.left[i] - b.left[i]) < 1e-6); assert.equal(typeof box.AF.spanOf, 'function'); assert.ok(box.AF.AI.prompt);
});
