// The tools Claude gets. Each one works on the person's folder of sounds, the same folder the app shows, and answers with measurements,
// because Claude can't hear. Locked layers never change, earlier versions are kept, and the app is told about every change.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import * as AF from '../src/index.js';
import { change, checkBlocks } from '../src/edit.js';
import { reportText } from '../src/describe.js';
import { cleanName, nameProblem, openLibrary } from '../src/library.js';
import { ask, me } from '../src/link.js';
import { soundImage } from '../src/png.js';
import { readSettings, soundFolder } from '../src/settings.js';
import { guideText } from './guide.js';

const { PARTS, EVENT_PRESETS, METHODS, WORDS } = AF, rest = () => new Promise((r) => { setImmediate(r); }), many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const lib = () => openLibrary(soundFolder()), cache = { of: '', map: new Map() }, cacheFor = (n) => { if (cache.of !== n) { cache.of = n; cache.map = new Map(); } return cache.map; };

/** Reads a sound. If it is open in the app with changes that are not saved yet, the app saves them first. */
async function read(name, folder = lib()) {
  if (nameProblem(name)) throw new Error(nameProblem(name)); await ask({ do: 'save', name }); let f; try { f = folder.read(name); } catch (e) { if (e.code !== 404) throw e; const near = folder.list().map((x) => x.name).filter((x) => x.toLowerCase().includes(name.toLowerCase().slice(0, 4))).slice(0, 8); throw new Error(`${e.message} ${near.length ? `Close: ${near.join(', ')}.` : 'list_sounds shows what is there.'}`); }
  let r; try { r = JSON.parse(f.text); } catch (e) { throw new Error(`"${name}" is not valid JSON: ${e.message}`); } const c = AF.validateRecipe(r); if (c.errors.length) throw new Error(`"${name}" has mistakes:\n${c.errors.join('\n')}`); return { recipe: AF.fillRecipe(r), version: f.version, text: f.text };
}
/** Saves a sound and lets the app know. base: the version it was made from, '' if it is new. */
async function save(name, recipe, base, what) {
  const folder = lib(); try { folder.write(name, AF.recipeToText({ ...recipe, name }), { base, by: me.who, what }); } catch (e) { throw e.code === 409 ? new Error(base === '' ? `There is a sound called "${name}" already. Use change_sound on it, or choose another name.` : `"${name}" was changed by the person just now. Read it again with get_sound, then repeat your change.`) : e; }
  await ask({ do: 'changed', name, made: base === '', what: what || '' }); return join(folder.dir, `${name}.json`);
}
/** Measurements, problems, warnings and a picture. */
function look(name, recipe, { image = true, only = null, warnings = [] } = {}) {
  const r = only ? { ...recipe, layers: recipe.layers.map((l) => ({ ...l, solo: false, mute: !only.includes(l.id) })) } : recipe, s = AF.render(r, { cache: cacheFor(name) }), a = AF.analyze(s);
  const text = [reportText(only ? a : { ...a, notes: [], problems: AF.findProblems(r, s) }), ...new Set([...warnings, ...s.warnings].map((w) => `  warning: ${w}`))].join('\n');
  return { a, text, picture: image ? [{ type: 'image', data: soundImage(s).toString('base64'), mimeType: 'image/png' }] : [] };
}
const answer = (text, more = []) => [{ type: 'text', text }, ...more];
const layerLine = (r) => `  layers: ${r.layers.map((l) => `${l.id}${l.locked ? ' (locked)' : ''}${l.mute ? ' (muted)' : ''}`).join(', ')}`;
const checkName = (n) => { const bad = nameProblem(n); if (bad) throw new Error(`${bad} For example: ${cleanName(n)}`); return n; };

// ---------- the app
async function launch() {
  const { exe, args: more = [] } = readSettings().app || {}; if (!exe || !existsSync(exe)) return false;
  // Claude's own app runs in a container on Windows. Explorer starts AudioForge outside of it, as a click in the Start menu would.
  const [cmd, args] = process.platform === 'win32' ? [join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), [exe]] : [exe, more], env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  try { spawn(cmd, args, { detached: true, stdio: 'ignore', env }).on('error', () => {}).unref(); } catch { return false; }
  for (let i = 0; i < 50; i++) { await new Promise((r) => { setTimeout(r, 400); }); if (await ask({ do: 'state' }, 1000)) return true; } return false;
}

// ---------- words used in several schemas
const NAME = { type: 'string', description: 'Name of the sound, as in list_sounds.' }, IMAGE = { type: 'boolean', description: 'Also return a picture: waveform above, spectrogram below. Default true.' };
const SUMMARY = { type: 'string', description: 'A few words for the person about what you changed, shown in the app beside this version. For example "Heavier door, shorter ring".' };
const SET = 'Settings by name. A block\'s control: "door.size": 0.9. Whole sound: "perform.force" (0 gentle to 1 brutal), "perform.size", "perform.natural", "space.place" (room, hall, cave, street...), "space.distance" in metres, "space.wall", "master.loop", "master.duration", "master.target", "variation.pitch", "seed". One layer: "door_ring.gain": -6, "beam.freq": 300, "beam.env.decay": 0.4, "beam.effects": [{"type": "drive", "amount": 8}], "beam.mute": true. Settings that take a curve accept {"curve": "exp", "points": [[0, 900], [0.3, 90]]}, in seconds.';
const controls = Object.entries(PARTS).map(([k, p]) => `${k} (${Object.keys(p.params).filter((x) => x !== 'start' && x !== 'level').join(', ')})`).join('; ');
const BLOCKS = { type: 'array', items: { type: 'object', properties: { kind: { type: 'string', enum: Object.keys(PARTS) }, id: { type: 'string', description: 'Your name for it, such as "latch". Layers are named after it.' }, start: { type: 'number', description: 'Seconds.' }, level: { type: 'number', description: 'dB against the other blocks.' } }, required: ['kind'], additionalProperties: true }, description: `Things that happen, each with its controls beside kind, such as {"kind": "impact", "material": "hollow wood", "size": 0.8}. Controls are 0 to 1 unless they are words. Known: ${controls}. All take start and level.` };
const LAYERS = { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, method: { type: 'string', enum: Object.keys(METHODS) }, params: { type: 'object' }, env: { type: 'object' }, effects: { type: 'array' }, mods: { type: 'array' }, repeat: { type: 'object' }, gain: { type: 'number' }, pan: { type: 'number' }, start: { type: 'number' }, pitch: { type: 'number' } }, required: ['method'], additionalProperties: true }, description: 'Layers written by hand, for sounds no block covers, such as {"id": "beam", "name": "Beam sweep", "method": "osc", "gain": -3, "params": {"wave": "saw", "freq": {"curve": "exp", "points": [[0, 2600], [0.28, 160]]}}, "env": {"decay": 0.28}, "effects": [{"type": "drive", "amount": 8}]}. Look up a method\'s settings with guide.' };
const tool = (name, title, hints, description, properties, required, run) => ({ name, title, description, inputSchema: { type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false }, annotations: { title, readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false, ...hints }, run });
const LOOKS = { readOnlyHint: true, idempotentHint: true };

export const tools = [
  tool('guide', 'How AudioForge works', LOOKS, 'How to make sounds with AudioForge: what it can do, how to go about it, and how to read the measurements. Call it without topics before the first sound in a conversation. Then call it with names to look things up instead of guessing: a block (impact), a method (fm), an effect (reverb), a group of settings (env, space, perform, master), "recipe" for the file format, "cookbook" for ready layers for UI, sci-fi, magic and ambience, "presets", "examples", or the name of an example.',
    { topics: { type: 'array', items: { type: 'string' }, description: 'Names to look up, such as ["impact", "space"]. Leave it out for the main guide.' } }, [], ({ topics }) => guideText(topics)),

  tool('list_sounds', 'List sounds', LOOKS, 'The sounds in the person\'s AudioForge folder, newest change first, with what is open in the app right now and what the person tends to like. Use it when they say "this sound" or name one loosely.',
    { search: { type: 'string', description: 'Only names or descriptions with this text.' } }, [], async ({ search = '' }) => {
      const folder = lib(), now = await ask({ do: 'state' }), taste = folder.taste(), words = AF.tasteWords(taste), find = search.toLowerCase(), all = folder.list().sort((a, b) => b.version - a.version);
      const rows = all.map(({ name, version }) => {
        let r; try { r = AF.fillRecipe(JSON.parse(folder.read(name).text)); } catch { return `- ${name}: can't be read`; } if (find && !`${name} ${r.description}`.toLowerCase().includes(find)) return null; const locked = r.layers.filter((l) => l.locked).length;
        return `- ${name}: ${[r.description, r.parts.map((p) => `${p.kind}${p.material || p.surface || p.liquid ? ` ${p.material || p.surface || p.liquid}` : ''}`).join(' + ') || r.layers.map((l) => l.method).join(' + '), many(r.layers.length, 'layer'), locked && `${locked} locked`, r.master.loop && 'loop', new Date(+version).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })].filter(Boolean).join(', ')}`;
      }).filter(Boolean);
      return [`Folder: ${folder.dir}`, now?.name ? `Open in the app: ${now.name}${now.layer ? `, layer "${now.layer}" selected` : ''}.` : now ? 'The app is running.' : 'The app is not running. open_in_app starts it.', taste?.picks ? `From ${many(taste.picks, 'choice')} so far, the person ${words.length ? `leans toward: ${words.join(', ')}. Lean that way when they give no direction` : 'has no clear taste yet'}.` : '', '', rows.length ? `${many(rows.length, 'sound')}${find ? ` with "${search}"` : ''}:\n${rows.slice(0, 150).join('\n')}${rows.length > 150 ? `\n(and ${rows.length - 150} more, use search)` : ''}` : find ? `Nothing with "${search}".` : 'No sounds yet. make_sound makes the first one.'].filter((x, i) => x || i === 3).join('\n');
    }),

  tool('get_sound', 'Read a sound', LOOKS, 'The full recipe of one sound: its blocks, every layer with its settings, what is locked, and earlier versions. Read it before you change single layers, because the person may have edited it in the app.',
    { name: NAME }, ['name'], async ({ name }) => { const { recipe: r } = await read(name), v = lib().versions(name), locked = r.layers.filter((l) => l.locked).map((l) => l.id); return `${locked.length ? `Locked by the person, don't change: ${locked.join(', ')}.\n` : ''}${v.length > 1 ? `${v.length - 1} earlier version(s), see organize_sound.\n` : ''}Settings that are not listed have their default.\n\n${AF.recipeToText(r)}`; }),

  tool('make_sound', 'Make a sound', {}, `Makes a new sound effect in the person's folder and measures it. Start from a preset, from blocks (a hit, a scrape, an explosion...), from layers you write yourself, or a mix. The person can then edit every layer in the app. Read guide first if you have not yet. Presets: ${Object.keys(EVENT_PRESETS).join(', ')}.`,
    { name: { type: 'string', description: 'A new name, also the file name: short, lower case, such as crypt_door.' }, preset: { type: 'string', enum: Object.keys(EVENT_PRESETS) }, blocks: BLOCKS, layers: LAYERS, set: { type: 'object', additionalProperties: true, description: SET }, description: { type: 'string', description: 'One line about what it is, for the person.' }, image: IMAGE }, ['name'],
    async ({ name, preset, blocks = [], layers = [], set = {}, description = '', image }) => {
      checkName(name); if (!preset && !blocks.length && !layers.length) throw new Error('Give a preset, blocks or layers.'); if (lib().has(name)) throw new Error(`There is a sound called "${name}" already. Use change_sound on it, or choose another name.`);
      const p = preset ? EVENT_PRESETS[preset] : {}, parts = [...(p.parts || []), ...checkBlocks(blocks)], base = parts.length ? AF.makeEvent(name, parts, p) : AF.createRecipe(name);
      const { recipe, warnings } = change({ ...base, description: description || p.label || '' }, { layers, set }), seen = look(name, recipe, { image, warnings }), path = await save(name, recipe, '', description || 'New sound');
      return answer(`Made "${name}": ${path}\n${layerLine(recipe)}\n${seen.text}`, seen.picture);
    }),

  tool('change_sound', 'Change a sound', {}, 'Changes a sound and measures it again. Set controls and settings by name, add blocks or layers, or remove them. Layers follow the block they belong to, edits made by hand stay, and locked layers never change. The version before is kept.',
    { name: NAME, set: { type: 'object', additionalProperties: true, description: SET }, add_blocks: BLOCKS, add_layers: LAYERS, remove: { type: 'array', items: { type: 'string' }, description: 'Ids of blocks or layers to take out.' }, save_as: { type: 'string', description: 'Save the result as a new sound with this name and leave the original alone.' }, summary: SUMMARY, image: IMAGE }, ['name'],
    async ({ name, set = {}, add_blocks: blocks = [], add_layers: layers = [], remove = [], save_as: as, summary, image }) => {
      if (!Object.keys(set).length && !blocks.length && !layers.length && !remove.length) throw new Error('Nothing to change. Give set, add_blocks, add_layers or remove.'); if ('name' in set) throw new Error('Use organize_sound to rename, or save_as for a copy.'); if (as) checkName(as);
      const was = await read(name), before = AF.analyze({ ...AF.render(was.recipe, { cache: cacheFor(name) }), layers: [] }), { recipe, warnings } = change(was.recipe, { set, blocks, layers, remove }), seen = look(name, recipe, { image, warnings }), path = await save(as || name, recipe, as ? '' : was.version, summary || [...Object.entries(set).map(([k, v]) => `${k} ${typeof v === 'object' ? 'changed' : v}`), ...blocks.map((b) => `added ${b.kind}`), ...layers.map((l) => `added ${l.name || l.method}`), ...remove.map((x) => `removed ${x}`)].join(', ').slice(0, 120));
      const moved = [['length', 'duration', 's'], ['loudness', 'loudnessLUFS', ' LUFS'], ['brightness', 'brightnessHz', ' Hz']].filter(([, k]) => before[k] !== seen.a[k]).map(([t, k, u]) => `${t} ${before[k]}${u} to ${seen.a[k]}${u}`).join(', ');
      return answer(`${as ? `Saved as "${as}"` : `Changed "${name}"`}: ${path}\n  ${moved ? `was and is: ${moved}` : 'the measurements stayed the same'}\n${layerLine(recipe)}\n${seen.text}`, seen.picture);
    }),

  tool('tune_sound', 'Tune a sound', {}, `Searches for small changes across all layers that move a sound the way the person describes, and keeps the rest of its character. Use it for words like darker or punchier, for exact targets, and to repair the problems that measure_sound names. Takes up to 20 seconds. Locked layers stay.`,
    { name: NAME, words: { type: 'array', items: { type: 'string', enum: Object.keys(WORDS) }, description: 'Directions, for example ["darker", "shorter"].' }, goals: { type: 'object', additionalProperties: true, description: 'Exact targets instead of or beside words: brightness (Hz), length (seconds), attack (seconds), low (share under 250 Hz, 0 to 1), noise (0 to 1), pitch (Hz).' }, fix_problems: { type: 'boolean', description: 'Repair common faults first, such as harshness, a click or a late start.' }, save_as: { type: 'string', description: 'Save the result as a new sound and leave the original alone.' }, summary: SUMMARY, image: IMAGE }, ['name'],
    async ({ name, words = [], goals = {}, fix_problems: fix, save_as: as, summary, image }, { signal, progress }) => {
      if (!words.length && !Object.keys(goals).length && !fix) throw new Error('Say where to go: words, goals or fix_problems.'); if (as) checkName(as); const was = await read(name), said = []; let r = was.recipe;
      if (fix) { const done = new Set(); let found = AF.findProblems(r); for (let i = 0; i < 8; i++) { const p = found.find((x) => x.recipe && !done.has(x.id)); if (!p) break; done.add(p.id); r = AF.fillRecipe(p.recipe); said.push(`fixed: ${p.title} (${p.fix.toLowerCase()})`); await rest(); found = AF.findProblems(r); } if (!done.size) said.push('no problem that can be fixed was found'); }
      if (words.length || Object.keys(goals).length) {
        const now = AF.measure(AF.render(r, { cache: cacheFor(name) })), bad = Object.entries(goals).find(([k, v]) => !(k in now) || typeof v !== 'number'); if (bad) throw new Error(`Goals are numbers for: ${Object.keys(now).join(', ')}. "${bad[0]}" does not fit.`);
        const t = AF.tuner(r, { ...AF.wordGoals(words, now), ...goals }), t0 = Date.now(); let told = 0, far = 0;
        while (!t.done && t.tries < 400 && Date.now() - t0 < 20000 && !signal?.aborted) { t.step(); if (Date.now() - told > 400) { told = Date.now(); const now100 = Math.round(Math.min(0.99, Math.max(t.progress, t.tries / 400, (told - t0) / 20000)) * 100); if (now100 > far) progress?.(far = now100, 100, 'Trying small changes'); await rest(); } }
        if (signal?.aborted) throw new Error('Stopped.'); const o = t.finish(), show = (m) => Object.keys(o.goal).map((k) => `${k} ${+m[k].toPrecision(3)}`).join(', '); r = o.recipe;
        said.push(!o.changed ? 'it was there already, or every layer is locked' : `was ${show(o.before)}; wanted ${show(o.goal)}; got ${show(o.after)} (${Math.round(o.closeness * 100)}% of the way)`); if (o.echo) said.push('the echo of the place keeps it long, so lower space.amount');
      }
      if (AF.recipeToText(r) === AF.recipeToText(was.recipe) && !as) { const seen = look(name, r, { image }); return answer(`"${name}" stayed as it was: ${said.join('; ')}.\n${seen.text}`, seen.picture); }
      const seen = look(name, r, { image }), path = await save(as || name, r, as ? '' : was.version, summary || [...words, ...Object.keys(goals), fix && 'problems fixed'].filter(Boolean).join(', ')); return answer(`${as ? `Saved as "${as}"` : `Tuned "${name}"`}: ${path}\n  ${said.join('\n  ')}\n${layerLine(r)}\n${seen.text}`, seen.picture);
    }),

  tool('measure_sound', 'Measure a sound', LOOKS, 'Renders a sound without changing it: length, loudness, brightness, energy by band, each layer against the mix, likely problems with their fixes, and a picture. Can listen to single layers or set two sounds side by side.',
    { name: NAME, layers: { type: 'array', items: { type: 'string' }, description: 'Only these layers, by id.' }, compare_with: { type: 'string', description: 'Another sound to put beside it.' }, image: IMAGE }, ['name'],
    async ({ name, layers, compare_with: other, image }) => {
      const { recipe } = await read(name), lost = layers?.find((x) => !recipe.layers.some((l) => l.id === x)); if (lost) throw new Error(`No layer "${lost}". Layers: ${recipe.layers.map((l) => l.id).join(', ')}.`); const seen = look(name, recipe, { image, only: layers?.length ? layers : null });
      if (!other) return answer(`${name}${layers?.length ? `, only ${layers.join(', ')}` : ''}\n${seen.text}`, seen.picture);
      const b = look(other, (await read(other)).recipe, { image }), row = (k, x, y) => `  ${k.padEnd(18)} ${String(x).padEnd(14)} ${y}`; return answer([row('', name, other), ...['duration', 'loudnessLUFS', 'timeToPeak', 'fadesBelow20dB', 'brightnessHz', 'dominantHz', 'noisiness', 'stereoCorrelation'].map((k) => row(k, seen.a[k], b.a[k])), ...Object.keys(seen.a.bandPercent).map((k) => row(`${k} %`, seen.a.bandPercent[k], b.a.bandPercent[k]))].join('\n'), [...seen.picture, ...b.picture]);
    }),

  tool('make_family', 'Same sound in other materials', {}, 'Makes the same event in other materials, surfaces or liquids, each as its own sound: a door slam in wood, metal and stone, or a footstep on every surface. Edits made by hand are kept. Works for sounds with a block that has a material, surface or liquid.',
    { name: NAME, options: { type: 'array', items: { type: 'string' }, description: 'Such as ["metal", "stone"]. Leave it out for all of them.' }, block: { type: 'string', description: 'The block to change. Default is the main one. Blocks of the same material change along.' }, replace: { type: 'boolean', description: 'Replace sounds of the same name, for example to refresh a family after the original changed. Their earlier versions are kept.' } }, ['name'],
    async ({ name, options, block, replace }, { signal, progress }) => {
      const { recipe } = await read(name), f = AF.familyOf(recipe, block || null), folder = lib(); if (!f) throw new Error(block ? `"${block}" has no material, surface or liquid.` : `"${name}" has no block with a material, surface or liquid.`);
      const list = AF.family({ ...recipe, name }, options?.length ? options : f.options.filter((x) => x !== f.now), f.part), taken = list.map((x) => x.recipe.name).filter((n) => folder.has(n)); if (taken.length && !replace) throw new Error(`These exist already: ${taken.join(', ')}. Use replace to refresh them.`);
      const rows = []; for (const { option, recipe: r } of list) { if (signal?.aborted) throw new Error('Stopped.'); const a = AF.analyze({ ...AF.render(r), layers: [] }); await save(r.name, { ...r, description: `${option[0].toUpperCase()}${option.slice(1)} version of ${name}` }, folder.has(r.name) ? undefined : '', `${option} version of ${name}`); rows.push(`- ${r.name}: ${a.duration}s, ${a.loudnessLUFS} LUFS, ${a.brightnessHz} Hz`); progress?.(rows.length, list.length, r.name); await rest(); }
      return `Changed the ${f.key} of "${f.part}"${f.together.length ? ` and ${f.together.join(', ')}` : ''}. Each is a sound of its own now:\n${rows.join('\n')}`;
    }),

  tool('export_wav', 'Export WAV files', { destructiveHint: true }, 'Writes sounds as WAV files for a game. They go to the app\'s export folder unless you give a folder, such as the audio folder of the person\'s game project.',
    { names: { type: 'array', items: { type: 'string' }, description: 'Which sounds.' }, folder: { type: 'string', description: 'Full path of a folder. Only use one the person named.' }, takes: { type: 'integer', minimum: 0, maximum: 50, description: 'Also write this many random takes, name_01.wav and so on, so repeated sounds don\'t play the same. 4 to 8 for steps and hits.' }, separate_layers: { type: 'boolean', description: 'Also each layer as its own file.' }, mono: { type: 'boolean', description: 'One channel, for sounds the game places in 3D.' }, bits: { type: 'integer', enum: [16, 24, 32], description: 'Default 16, which every engine reads. 32 is float.' }, sample_rate: { type: 'integer', minimum: 8000, maximum: 96000 }, overwrite: { type: 'boolean', description: 'Replace WAV files that AudioForge did not make. Only when the person agrees.' } }, ['names'],
    async ({ names, folder, takes = 0, separate_layers: split, mono = false, bits = 16, sample_rate: sampleRate, overwrite = false }, { signal, progress }) => {
      if (folder && !isAbsolute(folder)) throw new Error('Give the full path of the folder.'); const l = lib(), to = folder || readSettings().exports || undefined, files = []; let k = 0;
      const put = (file, s) => { try { files.push(l.export(file, AF.encodeWav(s, { bits, mono }), { folder: to, replace: overwrite })); } catch (e) { throw e.code === 409 ? new Error(`${e.message} Ask the person, then use overwrite. ${files.length ? `Written so far: ${files.length}.` : 'Nothing was written.'}`) : e; } };
      for (const n of names) {
        const { recipe } = await read(n, l); for (let v = 0; v <= takes; v++) { if (signal?.aborted) throw new Error(`Stopped after ${many(files.length, 'file')}.`); const s = AF.render(recipe, { variation: v, sampleRate, cache: cacheFor(n) }); put(`${n}${v ? `_${String(v).padStart(2, '0')}` : ''}.wav`, s); if (split && !v) for (const x of s.layers) put(`${n}_layers/${cleanName(x.id)}.wav`, { ...x.stem(), sampleRate: s.sampleRate, loop: s.loop }); progress?.(++k, names.length * (takes + 1), n); await rest(); }
      }
      return `Wrote ${many(files.length, 'file')}:\n${files.slice(0, 40).join('\n')}${files.length > 40 ? `\n(and ${files.length - 40} more)` : ''}`;
    }),

  tool('open_in_app', 'Open in AudioForge', { idempotentHint: true }, 'Shows a sound in the AudioForge app on the person\'s computer, and plays it if you ask for that. Starts the app if needed. Do this when a sound is ready to be heard: the person hears it, you can\'t.',
    { name: NAME, play: { type: 'boolean', description: 'Play it right away.' } }, ['name'], async ({ name, play = false }) => {
      const path = join(lib().dir, `${checkName(name)}.json`); await read(name); let r = await ask({ do: 'open', name, play }); if (!r) { if (!(await launch())) throw new Error(`The AudioForge app is not running and could not be started from here. Ask the person to open AudioForge: the sound is in its list. File: ${path}`); r = await ask({ do: 'open', name, play }, 8000); }
      if (!r || r.error) throw new Error(`The app did not open it: ${r?.error || 'no answer'}. Ask the person to choose "${name}" in the list at the top.`); return `"${name}" is open in AudioForge${play ? ' and playing' : ''}.`;
    }),

  tool('organize_sound', 'Rename, copy, delete or go back', { destructiveHint: true }, 'Housekeeping for one sound. rename and duplicate need new_name. delete moves it aside, restore without a version brings it back. versions lists earlier versions with who made them, and restore with one of them goes back to it.',
    { action: { type: 'string', enum: ['rename', 'duplicate', 'delete', 'versions', 'restore'] }, name: NAME, new_name: { type: 'string' }, version: { type: ['integer', 'string'], description: 'A version number from the versions action.' } }, ['action', 'name'],
    async ({ action, name, new_name: to, version }) => {
      const l = lib(), tell = (n, o = {}) => ask({ do: 'changed', name: n, what: '', ...o }), when = (id) => new Date(+id).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' }); if (['rename', 'duplicate'].includes(action)) { if (!to) throw new Error('Give new_name.'); checkName(to); }
      if (action === 'restore' && !l.has(name)) { l.undelete(name); await tell(name, { made: true, what: 'Brought back' }); return `"${name}" is back.`; } const s = action === 'delete' ? null : await read(name, l);
      if (action === 'rename') { l.rename(name, to); await tell(to, { from: name }); return `"${name}" is now called "${to}".`; }
      if (action === 'duplicate') { await save(to, s.recipe, '', `Copy of ${name}`); return `Copied "${name}" to "${to}".`; }
      if (action === 'delete') { l.remove(name); await tell(name, { gone: true }); return `Deleted "${name}". restore brings it back.`; }
      const all = l.versions(name), text = all.map((v) => `- ${v.id}: ${when(v.id)}, ${v.by === me.who ? 'you' : v.by === 'app' ? 'the person' : v.by === 'file' ? 'a file' : v.by}${v.what ? `, ${v.what}` : ''}${v.now ? ' (this is the current one)' : ''}`).join('\n');
      if (action === 'versions') return all.length ? `Versions of "${name}", newest first:\n${text}` : `"${name}" has no earlier versions.`;
      if (!version) throw new Error(`Say which version:\n${text || 'There are none.'}`); const old = AF.fillRecipe(JSON.parse(l.version(name, version).text)), locked = s.recipe.layers.filter((x) => x.locked);
      for (const x of locked) { const i = old.layers.findIndex((y) => y.id === x.id); if (i < 0) old.layers.push(x); else old.layers[i] = x; } await save(name, old, s.version, `Went back to ${when(version)}`); return `"${name}" is back to the version of ${when(version)}.${locked.length ? ` Locked layers stayed as they are: ${locked.map((x) => x.id).join(', ')}.` : ''}`;
    }),
];
