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

  audioforge events [kind]           Building blocks and presets, or every control of one block
  audioforge make <file> <preset>    New sound from a preset, or from blocks:
      make slam.json --part "impact material=wood size=0.8" --part "rattle material=metal start=0.05"
  audioforge set <file> <name=value...>   Change controls; layers follow and hand edits stay, e.g.
      set slam.json impact.size=0.9 perform.force=0.8 space.place=cave space.distance=20
      set slam.json --part "rattle material=metal"   adds a block, --remove rattle takes one out
  audioforge tune <file> <words...> [--goal name=value]   Search for the change, e.g. tune hit.json darker longer
  audioforge problems <file> [--fix]  Find common faults, and repair them
  audioforge family <file> <materials|all> [-v 4] [-o folder] [--only part] [--recipes]   Same sound in other materials
  audioforge taste [folder]          What the person tends to pick in the editor

  audioforge serve [folder] [--port 4777]   Open the layer editor on a folder of recipes
`;
const fail = (m) => { console.error(m); process.exit(1); };
let args, o;
try {
  ({ positionals: args, values: o } = parseArgs({ allowPositionals: true, options: { out: { type: 'string', short: 'o' }, variations: { type: 'string', short: 'v' }, layers: { type: 'boolean' }, image: { type: 'boolean' }, bits: { type: 'string' }, rate: { type: 'string' }, mono: { type: 'boolean' }, only: { type: 'string' }, json: { type: 'boolean' }, count: { type: 'string' }, amount: { type: 'string' }, seed: { type: 'string' }, port: { type: 'string' }, part: { type: 'string', multiple: true }, remove: { type: 'string' }, goal: { type: 'string', multiple: true }, fix: { type: 'boolean' }, tries: { type: 'string' }, recipes: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }));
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
const value = (x) => { const t = x.trim(); if (/^-?\.?\d/.test(t) && Number.isFinite(Number(t))) return Number(t); try { return JSON.parse(t); } catch { return t; } };
const pairs = (list) => list.map((x) => { const i = x.indexOf('='); if (i < 1) fail(`Write name=value, not "${x}".`); return [x.slice(0, i).trim(), value(x.slice(i + 1))]; });
function blocks(texts) { // "impact material=hollow wood size=0.8"
  const parts = texts.map((t) => { const m = t.trim().match(/^(\w+)\s*(.*)$/); if (!m || !Object.hasOwn(AF.PARTS, m[1])) fail(`Unknown block in "${t}". Known: ${Object.keys(AF.PARTS).join(', ')}`); return { kind: m[1], ...Object.fromEntries(pairs([...m[2].matchAll(/(\w+)=("[^"]*"|\S+(?: (?!\w+=)\S+)*)/g)].map((x) => x[0]))) }; });
  const bad = AF.validateRecipe({ layers: [AF.createLayer('osc', 'x')], parts: parts.map((p, i) => ({ id: `block${i + 1}`, ...p })) }); if (bad.errors.length) fail(bad.errors.join('\n')); return parts;
}
const store = (file, r, name) => { const out = o.out || file; if (!check(out, r)) process.exit(1); write(out, AF.recipeToText(name ? { ...r, name } : r)); console.log(`Saved ${out}`); };
const pct = (b) => Object.entries(b).map(([k, v]) => `${k} ${v}%`).join('  ');
function print(a) {
  if (o.json) return console.log(JSON.stringify(a, null, 2));
  console.log(`  length ${a.duration}s   peak ${a.peakDb} dB   loudness ${a.loudnessLUFS} LUFS   peak at ${a.timeToPeak}s   -20 dB by ${a.fadesBelow20dB}s   -40 dB by ${a.fadesBelow40dB}s`);
  console.log(`  brightness ${a.brightnessHz} Hz   strongest ${a.dominantHz} Hz   noisiness ${a.noisiness} (0 tone, 1 noise)   stereo correlation ${a.stereoCorrelation}`);
  console.log(`  energy  ${pct(a.bandPercent)}`);
  console.log('  time      peak dB   brightness   strongest'); a.overTime.forEach((t) => console.log(`  ${`${t.from}s`.padEnd(9)} ${String(t.peakDb).padEnd(9)} ${`${t.brightnessHz} Hz`.padEnd(12)} ${t.dominantHz} Hz`));
  if (a.layers) { console.log('  layer               start    loudness vs mix   brightness   strongest'); a.layers.forEach((l) => console.log(`  ${l.id.padEnd(19)} ${`${l.start}s`.padEnd(8)} ${`${l.relativeLoudness} dB`.padEnd(17)} ${`${l.brightnessHz} Hz`.padEnd(12)} ${l.dominantHz} Hz`)); }
  a.notes.forEach((n) => console.log(`  note: ${n}`));
  a.problems?.forEach((p) => console.log(`  problem: ${p.title}. ${p.why}${p.fix ? ` Fix: ${p.fix.toLowerCase()}.` : ''}`)); if (a.problems?.some((p) => p.fix)) console.log('  "problems <file> --fix" makes these fixes.');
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
  if (quiet) console.log(`${wav.padEnd(38)} ${`${a.duration}s`.padEnd(8)} ${`${a.loudnessLUFS} LUFS`.padEnd(12)} ${a.notes.join(' ')}`); else { if (!o.json) console.log(wav); print(o.only ? a : { ...a, notes: [], problems: AF.findProblems(r, s).map(({ id, title, why, fix }) => ({ id, title, why, fix })) }); }
  for (let v = 1; v <= takes; v++) { const f = `${base}_${String(v).padStart(2, '0')}.wav`; write(f, AF.encodeWav(AF.render(r, { variation: v, sampleRate: rate, cache }), enc)); if (!quiet && !o.json) console.log(f); }
  if (o.layers) for (const l of s.layers) { const f = `${base}_layers/${l.id.replace(/[^\w.-]+/g, '_')}.wav`; write(f, AF.encodeWav({ ...l.stem(), sampleRate: s.sampleRate, loop: s.loop }, enc)); if (!quiet && !o.json) console.log(f); }
  if (o.image) await image(`${base}.png`, s);
  return true;
}

function describe(name) {
  const M = AF.METHODS[name], E = AF.EFFECTS[name], groups = { perform: AF.PERFORM, space: AF.SPACE, env: AF.ENV, repeat: AF.REPEAT, trim: AF.TRIM, layer: AF.LAYER, mods: AF.MOD, variation: AF.VARIATION, master: AF.MASTER };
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
  else if (o.json) console.log(JSON.stringify({ methods: AF.METHODS, effects: AF.EFFECTS, env: AF.ENV, repeat: AF.REPEAT, trim: AF.TRIM, layer: AF.LAYER, mods: AF.MOD, variation: AF.VARIATION, master: AF.MASTER, perform: AF.PERFORM, space: AF.SPACE }, null, 2));
  else { console.log('Methods'); for (const [k, m] of Object.entries(AF.METHODS)) console.log(`  ${k.padEnd(11)} ${m.help}`); console.log('\nEffects'); for (const [k, m] of Object.entries(AF.EFFECTS)) console.log(`  ${k.padEnd(11)} ${m.help}`); console.log('\nSettings of one: audioforge methods <name>. Also: env, repeat, trim, layer, mods, variation, master, perform, space.'); }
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
else if (cmd === 'events') {
  if (files[0]) { const P = AF.PARTS[files[0]]; if (!P) fail(`Unknown block "${files[0]}". Known: ${Object.keys(AF.PARTS).join(', ')}`); if (o.json) console.log(JSON.stringify(P, null, 2)); else { console.log(`${files[0]}: ${P.help}\n`); for (const [k, d] of Object.entries(P.params)) console.log(`  ${k.padEnd(11)} ${(d.options ? d.options.join(' | ') : `${d.min} to ${d.max}${d.unit ? ` ${d.unit}` : ''}${d.words ? ` (${d.words.join(', ')})` : ''}`)}\n${' '.repeat(14)}default ${d.def}. ${d.help}`); } }
  else { console.log('Building blocks'); for (const [k, p] of Object.entries(AF.PARTS)) console.log(`  ${k.padEnd(11)} ${p.help}`); console.log('\nPresets'); for (const [k, p] of Object.entries(AF.EVENT_PRESETS)) console.log(`  ${k.padEnd(12)} ${p.label}: ${p.parts.map((x) => x.kind).join(' + ')}`); }
} else if (cmd === 'make') {
  const f = need(0, 'file name'); if (existsSync(f)) fail(`${f} already exists. Use set to change it.`); let r; const extra = {};
  try {
    if (files[1] && !files[1].includes('=')) { const p = AF.EVENT_PRESETS[files[1]]; if (!p) fail(`Unknown preset "${files[1]}". Known: ${Object.keys(AF.EVENT_PRESETS).join(', ')}`); r = AF.makeEvent(stem(f), p.parts, p); }
    else { if (!o.part?.length) fail('Name a preset, or add blocks with --part. See: audioforge events'); const parts = blocks(o.part); r = AF.makeEvent(stem(f), parts); }
  } catch (e) { fail(e.message); }
  store(f, r);
} else if (cmd === 'set') {
  const f = need(0, 'recipe'), r0 = load(f); if (!check(f, r0)) process.exit(1); let r = AF.fillRecipe(r0); let parts = r.parts.map((p) => ({ ...p })); const master = {}; if (!o.part && !o.remove) need(1, 'name=value');
  for (const [k, v] of pairs(files.slice(1))) {
    const [a, ...rest] = k.split('.'), p = parts.find((x) => x.id === a), b = rest.join('.');
    if (p && rest.length === 1) { if (!(b in AF.PARTS[p.kind].params)) fail(`"${a}" has no control "${b}". Known: ${Object.keys(AF.PARTS[p.kind].params).join(', ')}`); p[b] = v; }
    else if (a === 'master' && rest.length === 1 && b !== 'effects') master[b] = v;
    else if (['perform', 'space', 'variation'].includes(a) && rest.length === 1) r[a][b] = v;
    else if (['seed', 'description', 'name'].includes(k)) r[k] = v;
    else if (r.layers.some((l) => l.id === a)) { const l = r.layers.find((x) => x.id === a); if (l.locked) fail(`Layer "${a}" is locked.`); let t = l; for (const x of rest.slice(0, -1)) { t = t[x]; if (t === null || typeof t !== 'object') fail(`"${k}" does not exist.`); } if (!rest.length || !(rest.at(-1) in t) && !['mute', 'solo', 'reverse', 'notes'].includes(b)) fail(`"${k}" does not exist.`); t[rest.at(-1)] = v; }
    else fail(`Nothing called "${a}". Blocks: ${parts.map((x) => x.id).join(', ') || 'none'}. Layers: ${r.layers.map((l) => l.id).join(', ')}. Also: perform, space, master, variation, seed.`);
  }
  for (const id of (o.remove || '').split(',').map((x) => x.trim()).filter(Boolean)) { if (!parts.some((x) => x.id === id)) fail(`No block "${id}". Blocks: ${parts.map((x) => x.id).join(', ') || 'none'}.`); parts = parts.filter((x) => x.id !== id); }
  for (const p of blocks(o.part || [])) { let id = p.id || p.kind, n = 2; while (parts.some((x) => x.id === id)) id = `${p.id || p.kind}${n++}`; parts.push({ ...AF.createPart(p.kind, id), ...p, id }); }
  if (!check(f, { ...r, parts, master: { ...r.master, ...master } })) process.exit(1); store(f, AF.rebuild(r, parts, master));
} else if (cmd === 'tune') {
  const f = need(0, 'recipe'), r = load(f); if (!check(f, r)) process.exit(1); const now = AF.measure(AF.render(r)); let g; try { g = { ...AF.wordGoals(files.slice(1), now), ...Object.fromEntries(pairs(o.goal || [])) }; } catch (e) { fail(e.message); }
  const show = (m) => Object.entries(m).map(([k, v]) => `${k} ${+Number(v).toPrecision(3)}`).join('   '); if (!Object.keys(g).length) { console.log(`  now   ${show(now)}\n  Words: ${Object.keys(AF.WORDS).join(', ')}. Goals: ${Object.keys(now).join(', ')}.`); }
  else { let t; try { t = AF.autoTune(r, g, { tries: number('tries', 250, 1, 5000), seed: number('seed', 1, 0, 1e9) }); } catch (e) { fail(e.message); } console.log(`  now   ${show(t.before)}\n  goal  ${show(t.goal)}\n  got   ${show(t.after)}\n  ${Math.round(t.closeness * 100)}% of the way after ${t.tries} tries${t.echo ? '. The echo of the place keeps it long: lower space.amount' : ''}`); store(f, t.recipe); }
} else if (cmd === 'problems') {
  const f = need(0, 'recipe'); let r = load(f); if (!check(f, r)) process.exit(1); let list = AF.findProblems(r); if (!list.length) console.log('No common problems found.'); list.forEach((p) => console.log(`  ${p.title}: ${p.why}${p.fix ? `  Fix: ${p.fix}.` : ''}`));
  if (o.fix) { const seen = new Set(); for (let i = 0; i < 8; i++) { const p = list.find((x) => x.recipe && !seen.has(x.id)); if (!p) break; seen.add(p.id); r = p.recipe; console.log(`  fixed: ${p.title}`); list = AF.findProblems(r); } if (seen.size) store(f, r); }
} else if (cmd === 'family') {
  const f = need(0, 'recipe'), r = load(f); if (!check(f, r)) process.exit(1); const which = files.slice(1).join(' ') || 'all', takes = number('variations', 0, 0, 99), dir = o.out || 'out'; let list;
  try { const fam = AF.familyOf(r, o.only || null); if (!fam) throw new Error('This sound has no part with a material to change.'); list = AF.family(r, which === 'all' ? fam.options : which.split(',').map((x) => x.trim()), fam.part); if (!o.json) console.log(`Changing the ${fam.key} of "${fam.part}"${fam.together.length ? ` and ${fam.together.join(', ')}` : ''}`); } catch (e) { fail(e.message); }
  for (const { recipe } of list) { if (o.recipes) { write(join(dir, `${recipe.name}.json`), AF.recipeToText(recipe)); console.log(join(dir, `${recipe.name}.json`)); continue; } for (let v = takes ? 1 : 0; v <= takes; v++) { const w = join(dir, `${recipe.name}${takes ? `_${String(v).padStart(2, '0')}` : ''}.wav`); write(w, AF.encodeWav(AF.render(recipe, { variation: v }), { bits: number('bits', 16, 16, 32), mono: o.mono })); console.log(w); } }
} else if (cmd === 'taste') { const f = join(files[0] || '.', '.audioforge', 'taste.json'), t = existsSync(f) ? load(f) : null, wds = AF.tasteWords(t); console.log(t ? `${t.picks} pick(s). ${wds.length ? `Tends to choose: ${wds.join(', ')}.` : 'No clear direction yet.'}` : 'No picks yet. They are saved when someone chooses versions in the editor.'); }
else fail(`Unknown command "${cmd}".\n\n${HELP}`);
