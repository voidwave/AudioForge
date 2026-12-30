#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import * as AF from '../src/index.js';

const HELP = `AudioForge: layered sound effects from text recipes

  audioforge methods [name]          Methods and effects, or every setting of one (add --json)
  audioforge new <file> [methods]    Start a recipe, e.g. new zap.json fm noise
  audioforge check <file...>         Find mistakes without rendering
  audioforge render <file> [options] Write WAV and print measurements
      -o, --out <path>     WAV path or folder (default: out/)
      -v, --variations <n> Also write n random takes: name_01.wav ...
      --layers             Also write each layer as its own WAV
      --image              Also write a PNG with waveform and spectrogram
      --bits <16|24|32>    Sample format (default 16, 32 is float)
      --rate <hz>          Override the sample rate
      --mono               One channel, for sounds placed in 3D
      --only <ids>         Only these layers, separated by commas
      --json               Full measurements as JSON
  audioforge analyze <file> [--image out.png] [--json]   Measure a recipe or any WAV
  audioforge compare <a> <b>         Measurements of two sounds side by side
  audioforge build <folder> [-o out] Render every recipe in a folder (takes render options)
  audioforge mutate <file> [--count 4] [--amount 0.15] [-o folder]   Random alternatives; locked layers stay
  audioforge serve [folder] [--port 4777]   Open the layer editor on a folder of recipes
`;
const fail = (m) => { console.error(m); process.exit(1); };
let args, o;
try {
  ({ positionals: args, values: o } = parseArgs({ allowPositionals: true, options: { out: { type: 'string', short: 'o' }, variations: { type: 'string', short: 'v' }, layers: { type: 'boolean' }, image: { type: 'boolean' }, bits: { type: 'string' }, rate: { type: 'string' }, mono: { type: 'boolean' }, only: { type: 'string' }, json: { type: 'boolean' }, count: { type: 'string' }, amount: { type: 'string' }, seed: { type: 'string' }, port: { type: 'string' }, help: { type: 'boolean', short: 'h' } } }));
} catch (e) { fail(`${e.message}\n\n${HELP}`); }
const [cmd, ...files] = args;
const number = (k, def, lo, hi) => { if (o[k] === undefined) return def; const n = Number(o[k]); if (!Number.isFinite(n) || n < lo || n > hi) fail(`--${k} must be ${lo} to ${hi}.`); return n; };
const need = (i, what) => files[i] ?? fail(`Missing ${what}.\n\n${HELP}`);
const write = (f, d) => { mkdirSync(dirname(resolve(f)), { recursive: true }); writeFileSync(f, d); };
const stem = (f) => basename(f).replace(/(\.af)?\.json$/i, '').replace(/\.wav$/i, '');

function load(file) {
  let text; try { text = readFileSync(file, 'utf8'); } catch { fail(`Cannot read ${file}`); }
  try { return JSON.parse(text); } catch (e) { fail(`${file} is not valid JSON: ${e.message}`); }
}
function check(file, r) {
  const c = AF.validateRecipe(r); c.warnings.forEach((w) => console.error(`warning  ${file}  ${w}`)); c.errors.forEach((w) => console.error(`error    ${file}  ${w}`)); return !c.errors.length;
}
function sound(file) {
  if (extname(file).toLowerCase() === '.wav') { try { return AF.decodeWav(readFileSync(file)); } catch (e) { fail(`${file}: ${e.message}`); } }
  const r = load(file); if (!check(file, r)) process.exit(1); return AF.render(r);
}
const pct = (b) => Object.entries(b).map(([k, v]) => `${k} ${v}%`).join('  ');
function print(a) {
  if (o.json) return console.log(JSON.stringify(a, null, 2));
  console.log(`  length ${a.duration}s   peak ${a.peakDb} dB   loudness ${a.loudnessLUFS} LUFS   peak at ${a.timeToPeak}s   -20 dB by ${a.fadesBelow20dB}s   -40 dB by ${a.fadesBelow40dB}s`);
  console.log(`  brightness ${a.brightnessHz} Hz   strongest ${a.dominantHz} Hz   noisiness ${a.noisiness} (0 tone, 1 noise)   stereo correlation ${a.stereoCorrelation}`);
  console.log(`  energy  ${pct(a.bandPercent)}`);
  console.log('  time      peak dB   brightness   strongest'); a.overTime.forEach((t) => console.log(`  ${`${t.from}s`.padEnd(9)} ${String(t.peakDb).padEnd(9)} ${`${t.brightnessHz} Hz`.padEnd(12)} ${t.dominantHz} Hz`));
  if (a.layers) { console.log('  layer               start    loudness vs mix   brightness   strongest'); a.layers.forEach((l) => console.log(`  ${l.id.padEnd(19)} ${`${l.start}s`.padEnd(8)} ${`${l.relativeLoudness} dB`.padEnd(17)} ${`${l.brightnessHz} Hz`.padEnd(12)} ${l.dominantHz} Hz`)); }
  a.notes.forEach((n) => console.log(`  note: ${n}`));
}
async function image(file, s) { const { soundImage } = await import('../src/png.js'); write(file, soundImage(s)); console.log(`  image ${file}`); }

async function renderFile(file, outPath, quiet) {
  const r = load(file); if (!check(file, r)) return false;
  if (o.only) { const ids = o.only.split(','); const all = AF.fillRecipe(r).layers.map((l) => l.id); ids.forEach((i) => all.includes(i) || fail(`No layer "${i}". Layers: ${all.join(', ')}`)); r.layers = r.layers.map((l, i) => ({ ...l, solo: false, mute: !ids.includes(l.id ?? `layer${i + 1}`) })); }
  const bits = number('bits', 16, 16, 32), rate = number('rate', undefined, 8000, 96000), takes = number('variations', 0, 0, 999), enc = { bits, mono: o.mono };
  if (![16, 24, 32].includes(bits)) fail('--bits must be 16, 24 or 32.');
  const wav = outPath && /\.wav$/i.test(outPath) ? outPath : join(outPath || 'out', `${stem(file)}.wav`), base = wav.replace(/\.wav$/i, ''), cache = new Map();
  const s = AF.render(r, { sampleRate: rate, cache }); write(wav, AF.encodeWav(s, enc));
  s.warnings.filter((w) => !AF.validateRecipe(r).warnings.includes(w)).forEach((w) => console.error(`warning  ${file}  ${w}`));
  const a = quiet ? AF.analyze({ ...s, layers: [] }) : AF.analyze(s);
  if (quiet) console.log(`${wav.padEnd(38)} ${`${a.duration}s`.padEnd(8)} ${`${a.loudnessLUFS} LUFS`.padEnd(12)} ${a.notes.join(' ')}`); else { if (!o.json) console.log(wav); print(a); }
  for (let v = 1; v <= takes; v++) { const f = `${base}_${String(v).padStart(2, '0')}.wav`; write(f, AF.encodeWav(AF.render(r, { variation: v, sampleRate: rate, cache }), enc)); if (!quiet && !o.json) console.log(f); }
  if (o.layers) for (const l of s.layers) { const f = `${base}_layers/${l.id.replace(/[^\w.-]+/g, '_')}.wav`; write(f, AF.encodeWav({ ...l.stem(), sampleRate: s.sampleRate, loop: s.loop }, enc)); if (!quiet && !o.json) console.log(f); }
  if (o.image) await image(`${base}.png`, s);
  return true;
}

function describe(name) {
  const M = AF.METHODS[name], E = AF.EFFECTS[name], groups = { env: AF.ENV, repeat: AF.REPEAT, layer: AF.LAYER, mods: AF.MOD, variation: AF.VARIATION, master: AF.MASTER };
  const D = M?.params || E?.params || groups[name]; if (!D) fail(`Unknown "${name}". Methods: ${Object.keys(AF.METHODS).join(', ')}. Effects: ${Object.keys(AF.EFFECTS).join(', ')}. Also: ${Object.keys(groups).join(', ')}.`);
  if (o.json) return console.log(JSON.stringify(M || E || D, null, 2));
  console.log(`${name}${M || E ? `: ${(M || E).help}` : ''}\n`);
  if (M) console.log(`  default env: ${JSON.stringify(M.env)}\n`);
  for (const [k, d] of Object.entries(D)) {
    const range = d.type === 'enum' ? d.options.join(' | ') : d.type === 'bool' ? 'true | false' : d.type === 'list' ? `[[${d.cols.join(', ')}], ...]` : d.type === 'layer' ? 'layer id' : `${d.min} to ${d.max}${d.unit ? ` ${d.unit}` : ''}`;
    const when = d.when ? ` (only for ${Object.entries(d.when).map(([a, b]) => `${a}: ${b.join('/')}`).join(', ')})` : '';
    console.log(`  ${k.padEnd(13)} ${range.padEnd(30)} default ${JSON.stringify(d.def).padEnd(10)} ${d.auto ? '[curve] ' : ''}${d.help}${when}`);
  }
}

const recipesIn = (dir) => { if (!existsSync(dir) || !statSync(dir).isDirectory()) fail(`No folder ${dir}`); return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => join(dir, f)); };

if (!cmd || o.help || cmd === 'help') console.log(HELP);
else if (cmd === 'methods') {
  if (files[0]) describe(files[0]);
  else if (o.json) console.log(JSON.stringify({ methods: AF.METHODS, effects: AF.EFFECTS, env: AF.ENV, repeat: AF.REPEAT, layer: AF.LAYER, mods: AF.MOD, variation: AF.VARIATION, master: AF.MASTER }, null, 2));
  else { console.log('Methods'); for (const [k, m] of Object.entries(AF.METHODS)) console.log(`  ${k.padEnd(11)} ${m.help}`); console.log('\nEffects'); for (const [k, m] of Object.entries(AF.EFFECTS)) console.log(`  ${k.padEnd(11)} ${m.help}`); console.log('\nSettings of one: audioforge methods <name>. Also: env, repeat, layer, mods, variation, master.'); }
} else if (cmd === 'new') {
  const f = need(0, 'file name'); if (existsSync(f)) fail(`${f} already exists.`);
  const r = AF.createRecipe(stem(f)), list = files.length > 1 ? files.slice(1) : ['osc'], seen = {};
  for (const m of list) { if (!AF.METHODS[m]) fail(`Unknown method "${m}". Known: ${Object.keys(AF.METHODS).join(', ')}`); seen[m] = (seen[m] || 0) + 1; r.layers.push(AF.createLayer(m, seen[m] > 1 ? `${m}${seen[m]}` : m)); }
  write(f, AF.recipeToText(r)); console.log(`Created ${f}`);
} else if (cmd === 'check') { need(0, 'recipe'); let ok = true; for (const f of files) { const good = check(f, load(f)); ok &&= good; if (good) console.log(`ok       ${f}`); } process.exitCode = ok ? 0 : 1; }
else if (cmd === 'render') { if (!(await renderFile(need(0, 'recipe'), o.out))) process.exitCode = 1; }
else if (cmd === 'analyze') { const f = need(0, 'file'), s = sound(f); print(AF.analyze(s)); if (o.image) await image(files[1] || `${stem(f)}.png`, s); }
else if (cmd === 'compare') {
  const [a, b] = [need(0, 'first file'), need(1, 'second file')].map((f) => AF.analyze({ ...sound(f), layers: [] }));
  if (o.json) console.log(JSON.stringify({ a, b }, null, 2));
  else { const row = (k, x, y) => console.log(`  ${k.padEnd(20)} ${String(x).padEnd(12)} ${y}`); row('', stem(files[0]).slice(0, 11), stem(files[1])); for (const k of ['duration', 'peakDb', 'loudnessLUFS', 'timeToPeak', 'fadesBelow20dB', 'fadesBelow40dB', 'brightnessHz', 'dominantHz', 'noisiness', 'stereoCorrelation']) row(k, a[k], b[k]); for (const k of Object.keys(a.bandPercent)) row(`${k} %`, a.bandPercent[k], b.bandPercent[k]); }
} else if (cmd === 'build') { let bad = 0; for (const f of recipesIn(need(0, 'folder'))) if (!(await renderFile(f, o.out || 'out', true))) bad++; if (bad) fail(`${bad} recipe(s) failed.`); }
else if (cmd === 'mutate') {
  const f = need(0, 'recipe'), r = load(f); if (!check(f, r)) process.exit(1); const n = number('count', 4, 1, 100), am = number('amount', 0.15, 0.01, 1), s0 = number('seed', 1, 0, 1e9);
  for (let i = 0; i < n; i++) { const m = AF.mutateRecipe(r, am, s0 + i), p = join(o.out || dirname(f), `${stem(f)}_m${i + 1}.json`); if (existsSync(p)) fail(`${p} already exists.`); m.name = `${r.name ?? stem(f)}_m${i + 1}`; write(p, AF.recipeToText(m)); console.log(p); }
} else if (cmd === 'serve') { const { serve } = await import('../src/server.js'); serve(resolve(files[0] || '.'), number('port', 4777, 0, 65535)); }
else fail(`Unknown command "${cmd}".\n\n${HELP}`);
