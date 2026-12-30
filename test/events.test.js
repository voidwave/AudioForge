import test from 'node:test';
import assert from 'node:assert/strict';
import * as AF from '../src/index.js';

const preset = (n) => AF.makeEvent(n, AF.EVENT_PRESETS[n].parts, AF.EVENT_PRESETS[n]), layer = (r, id) => r.layers.find((l) => l.id === id), look = (r) => AF.analyze(AF.render(r));
const fine = (r, label) => { const c = AF.validateRecipe(r); assert.deepEqual([c.errors, c.warnings], [[], []], label); const s = AF.render(r); assert.ok(s.left.every(Number.isFinite) && s.right.every(Number.isFinite), label); assert.ok(Math.max(...AF.analyze({ ...s, layers: [] }).overTime.map((x) => x.peakDb)) > -40, `${label} is silent`); return s; };

test('every preset is valid and free of common problems', () => { for (const n of Object.keys(AF.EVENT_PRESETS)) { const r = preset(n); fine(r, n); assert.deepEqual(AF.findProblems(r).map((p) => p.id), [], n); } });
test('every part works at both ends of every control and with every option', () => {
  for (const [kind, P] of Object.entries(AF.PARTS)) for (const [k, d] of Object.entries(P.params)) for (const v of d.options || [d.min, d.max]) {
    if (k === 'start' && v > 0) continue; const o = { kind, [k]: v }; if (k !== 'length' && 'length' in P.params) o.length = 0.5; if (k === 'length' && v > 3) o.length = 3;
    fine(AF.makeEvent('x', [o], { perform: { natural: 0 } }), `${kind}.${k}=${v}`);
  }
});
test('bigger is lower, and harder materials are brighter', () => {
  for (const material of ['metal', 'wood', 'glass']) assert.ok(look(AF.makeEvent('s', [{ kind: 'impact', material, size: 0.2, weight: 0 }])).dominantHz > 2 * look(AF.makeEvent('b', [{ kind: 'impact', material, size: 0.8, weight: 0 }])).dominantHz, material);
  const b = (material, striker) => look(AF.makeEvent('x', [{ kind: 'impact', material, striker }])).brightnessHz; assert.ok(b('metal', 'metal') > b('metal', 'soft')); assert.ok(b('glass', 'wood') > b('rubber', 'wood'));
});
test('force drives every layer together', () => {
  const r = preset('sword_hit'), at = (force) => look({ ...r, perform: { force, natural: 0 } }), [soft, mid, hard] = [0.1, 0.5, 0.95].map(at);
  assert.ok(soft.loudnessLUFS < mid.loudnessLUFS - 6 && soft.brightnessHz < mid.brightnessHz && mid.brightnessHz < hard.brightnessHz); assert.ok(hard.peakDb <= -0.9);
  const f = AF.fillRecipe(r); f.layers[0].link = 0; const k = AF.applyPerform({ ...f, perform: { ...f.perform, force: 1 } }).recipe; assert.deepEqual(k.layers[0], f.layers[0]); assert.notDeepEqual(k.layers[1], f.layers[1]);
});
test('neutral force and size change nothing at all', () => { const r = AF.fillRecipe(preset('chain')); assert.equal(AF.applyPerform(r).recipe, r); });
test('overall size scales pitch and time, but not the length of a loop', () => {
  const r = preset('vase_smash'), big = look({ ...r, perform: { size: 0.9 } }), small = look({ ...r, perform: { size: 0.1 } }); assert.ok(big.duration > small.duration && big.brightnessHz < small.brightnessHz);
  assert.equal(AF.render({ ...preset('campfire'), perform: { size: 0.9 } }).left.length, 6 * 48000);
});
test('natural drift is repeatable and differs between takes', () => { const r = { ...preset('sword_hit'), perform: { natural: 0.8 } }, a = AF.render(r); assert.deepEqual(a.left, AF.render(r).left); assert.notDeepEqual(a.left.slice(0, 9000), AF.render({ ...r, perform: { natural: 0 } }).left.slice(0, 9000)); });
test('places echo, distance dulls and walls muffle', () => {
  const r = { ...preset('punch') }, at = (space) => AF.render({ ...r, space }), dry = at({ place: 'none' });
  for (const place of AF.SPACE.place.options) { const s = at({ place, distance: 20 }); assert.ok(s.left.every(Number.isFinite), place); if (place !== 'none') assert.ok(s.duration > dry.duration, place); }
  const bright = (s) => AF.analyze({ ...s, layers: [] }).brightnessHz; assert.ok(bright(at({ place: 'none', distance: 200 })) < bright(dry) * 0.7); assert.ok(bright(at({ place: 'none', wall: 0.8 })) < bright(dry) * 0.5);
  const tail = (d) => AF.analyze({ ...at({ place: 'cathedral', distance: d }), layers: [] }).fadesBelow20dB; assert.ok(tail(40) > tail(2)); assert.deepEqual(at({ place: 'none', distance: 1 }).left, dry.left);
});
test('moving a control keeps hand edits, locks, deletions and added layers', () => {
  let r = preset('door_slam'); layer(r, 'door_ring').gain = -11; layer(r, 'door_ring').params.damping = 1.9; layer(r, 'door_body').locked = true; const kept = JSON.stringify(layer(r, 'door_body')), f0 = layer(r, 'door_ring').params.freq;
  r.layers = r.layers.filter((l) => l.id !== 'door_contact'); r.layers.push(AF.createLayer('fm', 'mine')); r = AF.fillRecipe(r);
  const n = AF.rebuild(r, r.parts.map((p) => (p.id === 'door' ? { ...p, size: 0.3, material: 'stone', rattle: 0.6 } : p)));
  assert.equal(layer(n, 'door_ring').gain, -11); assert.equal(layer(n, 'door_ring').params.damping, 1.9); assert.equal(layer(n, 'door_ring').params.material, 'stone'); assert.notEqual(layer(n, 'door_ring').params.freq, f0);
  assert.equal(JSON.stringify(layer(n, 'door_body')), kept); assert.ok(!layer(n, 'door_contact')); assert.ok(layer(n, 'mine')); assert.ok(layer(n, 'door_rattle')); assert.deepEqual(layer(n, 'latch_ring'), layer(r, 'latch_ring')); fine(n, 'rebuilt');
  const back = AF.resetPart(n, 'door'); assert.notEqual(layer(back, 'door_ring').gain, -11); assert.ok(layer(back, 'door_contact')); assert.equal(JSON.stringify(layer(back, 'door_body')), kept);
  const gone = AF.rebuild(n, n.parts.filter((p) => p.id !== 'door')); assert.deepEqual(gone.layers.filter((l) => l.part === 'door').map((l) => l.id), ['door_body']);
});
test('turning the loop on and off comes back to the same layers', () => { const r = preset('boulder'), on = AF.rebuild(r, r.parts, { loop: true, duration: 4, crossfade: 0.5 }); fine(on, 'loop'); const off = AF.rebuild(on, on.parts, { loop: false, duration: 0 }); assert.deepEqual(off.layers.map((l) => l.id).sort(), r.layers.map((l) => l.id).sort()); assert.deepEqual(layer(off, 'roll_rumble').env, layer(r, 'roll_rumble').env); });
test('a family changes the main object and what is made of the same thing', () => {
  assert.equal(AF.familyOf(preset('door_slam')).part, 'door'); const list = AF.family(preset('boulder'), ['glass', 'wood']); assert.deepEqual(list.map((x) => x.recipe.parts.map((p) => p.material)), [['glass', 'glass'], ['wood', 'wood']]); list.forEach((x) => fine(x.recipe, x.option));
  const steps = preset('footstep'); layer(steps, 'step_thud').gain = -30; for (const x of AF.family(steps, AF.familyOf(steps).options)) { fine(x.recipe, x.option); assert.equal(layer(x.recipe, 'step_thud').gain, -30); }
  assert.throws(() => AF.family(preset('explosion'), ['wood']), /needs a part/); assert.throws(() => AF.family(preset('boulder'), ['cheese']), /Known: metal/);
});
test('event recipes survive being written and read', () => { for (const n of Object.keys(AF.EVENT_PRESETS)) { const r = AF.fillRecipe(preset(n)); assert.deepEqual(AF.fillRecipe(JSON.parse(AF.recipeToText(r))), r, n); } });
test('controls stay within their range', () => { const r = preset('door_slam'), n = AF.rebuild(r, r.parts.map((p) => ({ ...p, size: 7, start: -3 }))); assert.deepEqual(n.parts.map((p) => [p.size, p.start]), [[1, 0], [1, 0], [1, 0]]); fine(n, 'clamped'); assert.deepEqual(AF.rebuild(r, r.parts.map((p) => ({ ...p, size: 1, start: 0 }))).layers, n.layers); });
test('mistakes in parts are explained', () => { const e = (p) => AF.validateRecipe({ layers: [{ method: 'osc' }], ...p }).errors.join(); assert.match(e({ parts: [{ kind: 'impct' }] }), /Did you mean "impact"/); assert.match(e({ parts: [{ kind: 'impact', material: 'woood' }] }), /"wood"/); assert.match(e({ parts: [{ kind: 'impact', id: 'a' }, { kind: 'roll', id: 'a' }] }), /twice/); assert.match(e({ space: { place: 'attic' } }), /not an option/); });
test('a recipe can be read from an answer that only names the blocks', () => {
  const r = AF.readRecipe('```json\n{"name": "crypt", "seed": 7, "parts": [{"id": "door", "kind": "impact", "material": "stone", "size": 0.9}, {"kind": "rattle"}], "space": {"place": "cave"}, "perform": {"force": 0.7}}\n```\n');
  assert.deepEqual(r.parts.map((p) => p.id), ['door', 'rattle']); assert.ok(r.layers.length > 2 && r.layers.every((l) => l.part === 'door' || l.part === 'rattle')); assert.deepEqual([r.name, r.seed, r.space.place, r.perform.force, r.perform.natural], ['crypt', 7, 'cave', 0.7, 0.35]);
  assert.match(AF.recipeToText(r), /^\{\s*"format": "audioforge\/1",\s*"name": "crypt",/);
  const whole = AF.fillRecipe(preset('door_slam')); assert.deepEqual(AF.readRecipe(AF.recipeToText(whole)), whole);
  for (const [text, why] of [['{"layers": 3}', /must be a list/], ['{"parts": [{"kind": "impct"}]}', /Did you mean "impact"/], ['{}', /must be a list/], ['[]', /JSON object/], ['no', /JSON/]]) assert.throws(() => AF.readRecipe(text), why);
});
