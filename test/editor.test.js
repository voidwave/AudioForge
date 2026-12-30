import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
import * as AF from '../src/index.js';
import { bundleEditor, examples } from '../src/bundle.js';

const page = readFileSync(new URL('../editor/index.html', import.meta.url), 'utf8');
const folder = new URL('../editor/js/', import.meta.url), files = readdirSync(folder), code = files.map((f) => readFileSync(new URL(f, folder), 'utf8')).join('\n');

test('the editor is one page whose scripts fit together', () => {
  for (const server of [false, true]) {
    const html = bundleEditor({ server }), scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]); assert.equal(scripts.length, 2);
    for (const s of scripts) new vm.Script(s); // a wrong word or a name used twice stops here
    for (const f of files) assert.ok(scripts[1].includes(`// --- ${f.slice(0, -3)}\n`), `${f} is missing from the list in src/bundle.js`); assert.ok(!/\/\*(STYLE|ENGINE|DATA|APP)\*\//.test(html));
  }
});
test('every element the scripts ask for by id exists', () => {
  const made = new Set([...page.matchAll(/\bid="([\w-]+)"/g), ...code.matchAll(/\bid: '([\w-]+)'/g)].map((m) => m[1]));
  for (const [, id] of code.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(made.has(id), id);
});
test('muted layers can be drawn without being heard', () => {
  const r = AF.fillRecipe(examples().explosion); r.layers[1].mute = true; const plain = AF.render(r), all = AF.render(r, { ghosts: true });
  assert.deepEqual(all.left, plain.left); assert.equal(all.layers.length, r.layers.length); assert.deepEqual(all.layers.filter((l) => l.muted).map((l) => l.id), [r.layers[1].id]);
  assert.ok(all.layers[1].stem().left.some((x) => Math.abs(x) > 0.01)); assert.equal(plain.layers.length, r.layers.length - 1);
});
test('a spectrum line peaks at the pitch of a tone', () => {
  const r = { layers: [{ id: 'a', method: 'osc', params: { wave: 'sine', freq: 1000 }, env: { hold: 0.3, decay: 0.01 } }] }, l = AF.render(r).layers[0], q = AF.spectrumLine(l.raw[0], l.raw[1], 48000), at = q.indexOf(Math.max(...q));
  const hz = 30 * 600 ** (at / (q.length - 1)); assert.ok(Math.abs(hz / 1000 - 1) < 0.05, String(hz)); assert.ok(Math.abs(q[at]) < 0.01); assert.ok(q[20] < -40 && q[150] < -40); assert.ok(AF.spectrumLine(new Float32Array(100), new Float32Array(100), 48000).every((x) => x === -120));
});
