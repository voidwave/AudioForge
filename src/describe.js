// What the engine can do and what a sound measures, as plain text. The command line prints it, and Claude's guide is made of it.
import { METHODS, EFFECTS, ENV, REPEAT, TRIM, LAYER, MOD, VARIATION, MASTER, PERFORM, SPACE, PARTS, AI } from './schema.js';
import { EVENT_PRESETS } from './events.js';

/** Settings every sound or layer has, by their name in a recipe. */
export const SHARED = { perform: PERFORM, space: SPACE, env: ENV, repeat: REPEAT, trim: TRIM, layer: LAYER, mods: MOD, variation: VARIATION, master: MASTER, ai: AI };
const SHARED_HELP = {
  perform: 'Drives every layer at once. 0.5 for force and size plays the recipe as written.', space: 'The place where the sound happens.', env: 'Loudness of each hit over time. Its length is attack + hold + decay, then sustainTime and release if sustain is above 0.',
  repeat: 'Plays a layer several times.', trim: 'Plays only a piece of a layer, like the edges and fades of a clip. Pitch, level and hits stay as they are.', layer: 'Settings beside a layer\'s method. A layer also takes mute, solo and reverse.',
  mods: 'Wobbles one setting. A list, each with "param": a setting that takes a curve, or "level" for the loudness.', variation: 'How much random takes differ.', master: 'The final sound. "effects" is a list like the one of a layer.',
  ai: 'What a layer with the method "recording" was asked for: the prompt for the AI model MOSS and its settings. The app makes the sound from it, on the person\'s PC.',
};
const range = (d) => (d.type === 'enum' ? d.options.join(' | ') : d.type === 'bool' ? 'true | false' : d.type === 'list' ? `[[${d.cols.join(', ')}], ...]` : d.type === 'layer' ? 'layer id' : d.type === 'media' ? 'id of a recording' : d.type === 'text' ? `text, up to ${d.max} characters` : `${d.min} to ${d.max}${d.unit ? ` ${d.unit}` : ''}`);
const only = (d) => (d.when ? ` Only for ${Object.entries(d.when).map(([k, v]) => `${k}: ${v.join(' or ')}`).join(', ')}.` : '');
const lines = (defs) => Object.entries(defs).map(([k, d]) => `- ${k}: ${range(d)}${d.words ? ` (${d.words.join(', ')})` : ''}. Default ${typeof d.def === 'string' ? d.def || 'none' : JSON.stringify(d.def)}${d.auto ? ', takes a curve' : ''}. ${d.help}${only(d)}`).join('\n');

export const settingsOf = (name) => (Object.hasOwn(METHODS, name) ? METHODS[name].params : Object.hasOwn(EFFECTS, name) ? EFFECTS[name].params : Object.hasOwn(SHARED, name) ? SHARED[name] : null);
/** Every setting of a method, an effect, or a shared group such as "env". */
export function describeSettings(name) {
  const M = Object.hasOwn(METHODS, name) && METHODS[name], E = Object.hasOwn(EFFECTS, name) && EFFECTS[name]; if (!settingsOf(name)) return null;
  return `${name}: ${M ? M.help : E ? E.help : SHARED_HELP[name]}\n\n${M ? `Default env: ${JSON.stringify(M.env)}\n\n` : ''}${lines(settingsOf(name))}`;
}
/** Every control of a building block. */
export const describeBlock = (kind) => (Object.hasOwn(PARTS, kind) ? `${kind}: ${PARTS[kind].help}\n\n${lines(PARTS[kind].params)}` : null);
const list = (o, text) => Object.entries(o).map(([k, x]) => `- ${k}: ${text(x)}`).join('\n');
export const listBlocks = () => list(PARTS, (p) => p.help);
export const listPresets = () => list(EVENT_PRESETS, (p) => `${p.label}, ${p.parts.map((x) => x.kind).join(' + ')}`);
export const listMethods = () => list(METHODS, (m) => m.help);
export const listEffects = () => list(EFFECTS, (e) => e.help);

/** The measurements of analyze() as text, with problems from findProblems() if there are any. */
export function reportText(a) {
  const row = (cells, widths) => `  ${cells.map((c, i) => String(c).padEnd(widths[i] || 0)).join(' ')}`.trimEnd(), out = [
    `  length ${a.duration}s   peak ${a.peakDb} dB   loudness ${a.loudnessLUFS} LUFS   peak at ${a.timeToPeak}s   -20 dB by ${a.fadesBelow20dB}s   -40 dB by ${a.fadesBelow40dB}s`,
    `  brightness ${a.brightnessHz} Hz   strongest ${a.dominantHz} Hz   noisiness ${a.noisiness} (0 tone, 1 noise)   stereo correlation ${a.stereoCorrelation}`,
    `  energy  ${Object.entries(a.bandPercent).map(([k, v]) => `${k} ${v}%`).join('  ')}`,
    '  time      peak dB   brightness   strongest', ...a.overTime.map((t) => row([`${t.from}s`, t.peakDb, `${t.brightnessHz} Hz`, `${t.dominantHz} Hz`], [9, 9, 12])),
  ];
  if (a.layers) out.push('  layer               start    loudness vs mix   brightness   strongest', ...a.layers.map((l) => row([l.id, `${l.start}s`, `${l.relativeLoudness} dB`, `${l.brightnessHz} Hz`, `${l.dominantHz} Hz`], [19, 8, 17, 12])));
  return [...out, ...a.notes.map((n) => `  note: ${n}`), ...(a.problems || []).map((p) => `  problem: ${p.title}${p.layers ? ` (${p.layers.join(', ')})` : ''}. ${p.why}${p.fix ? ` Fix: ${p.fix[0].toLowerCase()}${p.fix.slice(1)}.` : ''}`)].join('\n');
}
