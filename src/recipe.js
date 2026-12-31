import { METHODS, EFFECTS, ENV, REPEAT, TRIM, LAYER, MOD, VARIATION, MASTER, PERFORM, SPACE, PARTS, CURVES, AI } from './schema.js';
import { isCurve, clamp, makeRng } from './dsp.js';

export const FORMAT = 'audioforge/1';
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const defaults = (defs) => Object.fromEntries(Object.entries(defs).map(([k, d]) => [k, clone(d.def)]));

export const envDefaults = (method) => ({ ...defaults(ENV), ...METHODS[method].env });
export function createLayer(method, id) {
  return { id, name: METHODS[method].label, method, ...defaults(LAYER), params: defaults(METHODS[method].params), env: envDefaults(method), effects: [], ...(METHODS[method].recorded && { ai: defaults(AI) }) };
}
export const createEffect = (type) => ({ type, ...defaults(EFFECTS[type].params) });
export const createPart = (kind, id = kind) => ({ id, kind, ...defaults(PARTS[kind].params) });
export const createRecipe = (name = 'untitled') => ({ format: FORMAT, name, description: '', seed: 1, sampleRate: 48000, layers: [], master: {} });

// Adds every missing setting, so the engine and editor never have to guess.
export function fillRecipe(r) {
  const o = clone(r);
  o.format ??= FORMAT; o.name ??= 'untitled'; o.description ??= ''; o.seed ??= 1; o.sampleRate ??= 48000;
  o.layers = (o.layers || []).map((l, i) => ({
    ...l, id: l.id ?? `layer${i + 1}`, name: l.name ?? l.id ?? METHODS[l.method].label,
    ...Object.fromEntries(Object.entries(LAYER).map(([k, d]) => [k, l[k] ?? d.def])),
    params: { ...defaults(METHODS[l.method].params), ...l.params },
    env: { ...envDefaults(l.method), ...l.env },
    repeat: { ...defaults(REPEAT), ...l.repeat },
    trim: { ...defaults(TRIM), ...l.trim },
    mods: (l.mods || []).map((m) => ({ ...defaults(MOD), ...m })),
    effects: (l.effects || []).map((e) => ({ ...createEffect(e.type), ...e })),
    ...(l.ai && { ai: { ...defaults(AI), ...l.ai } }),
  }));
  o.master = { ...defaults(MASTER), ...o.master, effects: (o.master?.effects || []).map((e) => ({ ...createEffect(e.type), ...e })) };
  o.variation = { ...defaults(VARIATION), ...o.variation };
  o.perform = { ...defaults(PERFORM), ...o.perform };
  o.space = { ...defaults(SPACE), ...o.space };
  o.parts = (o.parts || []).map((p, i) => ({ id: `part${i + 1}`, ...defaults(PARTS[p.kind].params), ...p }));
  return o;
}

// The opposite: drops settings that equal their default, so files stay short to read.
export function compactRecipe(r) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const strip = (obj, def) => Object.fromEntries(Object.entries(obj || {}).filter(([k, v]) => !(k in def && same(v, def[k]))));
  const o = clone(r);
  o.layers = o.layers.map((l) => {
    const out = strip(l, defaults(LAYER));
    // the chosen model or material always stays visible
    const pd = defaults(METHODS[l.method].params), keep = ['wave', 'freq', 'color', 'material', 'model', 'source', 'file', 'seconds'];
    const params = Object.fromEntries(Object.entries(l.params || {}).filter(([k, v]) => keep.includes(k) || !same(v, pd[k])));
    out.params = params; out.env = strip(l.env, envDefaults(l.method)); if (l.ai) out.ai = { prompt: l.ai.prompt ?? '', ...strip(l.ai, defaults(AI)) };
    if (l.repeat) out.repeat = strip(l.repeat, defaults(REPEAT));
    if (l.trim) out.trim = strip(l.trim, defaults(TRIM));
    out.effects = (l.effects || []).map((e) => ({ type: e.type, ...strip(Object.fromEntries(Object.entries(e).filter(([k]) => k !== 'type')), defaults(EFFECTS[e.type].params)) }));
    for (const k of ['env', 'repeat', 'trim', 'effects', 'mods']) if (out[k] && Object.keys(out[k]).length === 0) delete out[k];
    for (const k of ['mute', 'solo', 'locked', 'reverse']) if (!out[k]) delete out[k];
    return out;
  });
  o.master = strip({ ...o.master, effects: undefined }, defaults(MASTER)); delete o.master.effects;
  const me = r.master?.effects || []; if (me.length) o.master.effects = me.map((e) => { const { type, ...rest } = e; return { type, ...strip(rest, defaults(EFFECTS[type].params)) }; });
  for (const [k, d] of [['variation', VARIATION], ['perform', PERFORM], ['space', SPACE]]) { o[k] = strip(o[k], defaults(d)); if (!Object.keys(o[k]).length) delete o[k]; }
  if (!o.parts?.length) delete o.parts;
  if (!Object.keys(o.master).length) delete o.master;
  if (!o.description) delete o.description;
  return o;
}

// JSON with short arrays and small objects kept on one line.
export function stringify(v, ind = '') {
  const flat = JSON.stringify(v);
  if (v === null || typeof v !== 'object') return flat;
  const oneLine = Array.isArray(v) ? `[${v.map((x) => stringify(x)).join(', ')}]` : `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${stringify(x)}`).join(', ')} }`;
  if (oneLine.length + ind.length < 110 && !oneLine.includes('\n') && !(v.layers || v.params || v.kind && oneLine.length > 100)) return Array.isArray(v) || Object.keys(v).length ? oneLine : flat;
  const inner = ind + '  ';
  return Array.isArray(v)
    ? `[\n${v.map((x) => inner + stringify(x, inner)).join(',\n')}\n${ind}]`
    : `{\n${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${stringify(x, inner)}`).join(',\n')}\n${ind}}`;
}
export const recipeToText = (r) => stringify(compactRecipe(r)) + '\n';

const near = (word, list) => { // closest known name, for helpful errors
  const dist = (a, b) => { const d = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; };
  const best = list.map((x) => [dist(String(word).toLowerCase(), x.toLowerCase()), x]).sort((a, b) => a[0] - b[0])[0];
  return best && best[0] <= 3 ? ` Did you mean "${best[1]}"?` : ` Known: ${list.join(', ')}.`;
};

export function validateRecipe(r) {
  const errors = [], warnings = [], err = (p, m) => errors.push(`${p}: ${m}`), warn = (p, m) => warnings.push(`${p}: ${m}`);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const value = (path, d, v) => {
    if (d.type === 'enum') { if (!d.options.includes(String(v))) err(path, `"${v}" is not an option.${near(v, d.options)}`); return; }
    if (d.type === 'bool') { if (typeof v !== 'boolean') err(path, 'must be true or false.'); return; }
    if (d.type === 'layer') { if (typeof v !== 'string') err(path, 'must be a layer id.'); return; }
    if (d.type === 'media') { if (typeof v !== 'string' || !/^([a-f0-9]{16,64})?$/.test(v)) err(path, 'must be the id of a recording, or empty.'); return; }
    if (d.type === 'text') { if (typeof v !== 'string') err(path, 'must be text.'); else if (v.length > d.max) err(path, `is longer than ${d.max} characters.`); return; }
    if (d.type === 'list') {
      if (!Array.isArray(v) || v.some((row) => !Array.isArray(row) || !row.length || row.length > 3 || row.some((x) => !isNum(x) || x < 0) || row[0] <= 0)) err(path, `must be rows of [${d.cols.join(', ')}] numbers.`);
      else if (v.length > 128) err(path, 'has more than 128 rows.');
      return;
    }
    const range = (x, p) => { if (x < d.min || x > d.max) warn(p, `${x} is outside ${d.min} to ${d.max} and will be clamped.`); };
    if (isObj(v)) {
      if (!d.auto) return err(path, 'does not accept a curve, give one number.');
      if (!Array.isArray(v.points) || !v.points.length || v.points.length > 256 || v.points.some((q) => !Array.isArray(q) || q.length !== 2 || !q.every(isNum))) return err(path, 'a curve needs "points": [[seconds, value], ...].');
      if (v.curve !== undefined && !CURVES.includes(v.curve)) err(path, `curve "${v.curve}" is unknown.${near(v.curve, CURVES)}`);
      if (v.points.some((q, i) => q[0] < 0 || (i && q[0] < v.points[i - 1][0]))) err(path, 'curve points must be in time order, from 0 or later.');
      v.points.forEach((q) => range(q[1], path));
      return;
    }
    if (!isNum(v)) return err(path, `must be a number${d.auto ? ' or a curve' : ''}.`);
    if (d.type === 'int' && !Number.isInteger(v)) err(path, 'must be a whole number.');
    range(v, path);
  };
  const group = (path, defs, obj, extra = []) => {
    if (obj === undefined) return;
    if (!isObj(obj)) return err(path, 'must be an object.');
    for (const [k, v] of Object.entries(obj)) { if (extra.includes(k)) continue; if (!Object.hasOwn(defs, k)) err(`${path}.${k}`, `unknown setting.${near(k, [...Object.keys(defs), ...extra])}`); else value(`${path}.${k}`, defs[k], v); }
  };
  const fxs = (path, list) => {
    if (list === undefined) return;
    if (!Array.isArray(list)) return err(path, 'must be a list.');
    list.forEach((e, i) => { const p = `${path}[${i}]`; if (!isObj(e) || !Object.hasOwn(EFFECTS, e.type)) return err(p, `unknown effect "${e?.type}".${near(e?.type, Object.keys(EFFECTS))}`); group(`${p} ${e.type}`, EFFECTS[e.type].params, e, ['type', 'bypass']); });
  };

  if (!isObj(r)) return { errors: ['recipe: must be a JSON object.'], warnings };
  if (r.format !== undefined && r.format !== FORMAT) err('format', `"${r.format}" is not supported, expected "${FORMAT}".`);
  const top = ['format', 'name', 'description', 'seed', 'sampleRate', 'layers', 'master', 'variation', 'perform', 'space', 'parts', 'notes', 'tags'];
  for (const k of Object.keys(r)) if (!top.includes(k)) err(k, `unknown setting.${near(k, top)}`);
  if (r.name !== undefined && typeof r.name !== 'string') err('name', 'must be text.');
  if (r.seed !== undefined && !isNum(r.seed)) err('seed', 'must be a number.');
  if (r.sampleRate !== undefined && !(isNum(r.sampleRate) && r.sampleRate >= 8000 && r.sampleRate <= 96000)) err('sampleRate', 'must be 8000 to 96000.');
  if (!Array.isArray(r.layers)) { err('layers', 'must be a list.'); return { errors, warnings }; }
  if (!r.layers.length) warn('layers', 'no layers, the sound is silent.');
  if (r.layers.length > 64) err('layers', 'more than 64 layers.');
  const ids = new Set(), own = ['id', 'name', 'method', 'params', 'env', 'repeat', 'trim', 'mods', 'effects', 'mute', 'solo', 'locked', 'reverse', 'notes', 'part', 'ai'];
  r.layers.forEach((l, i) => {
    const p = `layers[${i}]${l?.id ? ` "${l.id}"` : ''}`;
    if (!isObj(l)) return err(p, 'must be an object.');
    if (!Object.hasOwn(METHODS, l.method)) return err(p, `unknown method "${l.method}".${near(l.method, Object.keys(METHODS))}`);
    const id = l.id ?? `layer${i + 1}`; if (typeof id !== 'string' || !id) err(p, 'id must be text.'); if (ids.has(id)) err(p, 'id is used twice.'); ids.add(id);
    for (const k of ['mute', 'solo', 'locked', 'reverse']) if (l[k] !== undefined && typeof l[k] !== 'boolean') err(`${p}.${k}`, 'must be true or false.');
    group(p, LAYER, Object.fromEntries(Object.entries(l).filter(([k]) => !own.includes(k))));
    const M = METHODS[l.method].params;
    group(`${p}.params`, M, l.params); group(`${p}.env`, ENV, l.env); group(`${p}.repeat`, REPEAT, l.repeat); group(`${p}.trim`, TRIM, l.trim); if (l.trim?.to > 0 && l.trim.to <= (l.trim.from ?? 0)) warn(`${p}.trim`, 'cuts everything away, "to" must be later than "from".'); fxs(`${p}.effects`, l.effects);
    if (l.ai !== undefined) { if (METHODS[l.method].recorded) group(`${p}.ai`, AI, l.ai); else err(`${p}.ai`, `only a layer with the method "recording" has a prompt.`); }
    if (l.mods !== undefined && !Array.isArray(l.mods)) err(`${p}.mods`, 'must be a list.');
    else (l.mods || []).forEach((m, j) => {
      const q = `${p}.mods[${j}]`, can = ['level', ...Object.keys(M).filter((k) => M[k].auto)]; if (!isObj(m)) return err(q, 'must be an object.');
      group(q, MOD, m, ['param']); if (!can.includes(m.param)) err(q, `"${m.param}" cannot be modulated here.${can.length ? near(m.param, can) : ''}`);
    });
  });
  r.layers.forEach((l, i) => {
    if (l?.method !== 'granular' || l.params?.source !== 'layer') return;
    const p = `layers[${i}]`; let cur = l; if (!l.params.sourceLayer) return warn(p, 'choose a sourceLayer, it is silent without one.'); const seen = new Set();
    while (cur && cur.method === 'granular' && cur.params?.source === 'layer' && cur.params.sourceLayer) {
      if (seen.has(cur)) return err(p, 'granular layers point at each other in a circle.'); seen.add(cur);
      const next = r.layers.find((x, j) => (x?.id ?? `layer${j + 1}`) === cur.params.sourceLayer); if (!next) return err(p, `sourceLayer "${cur.params.sourceLayer ?? ''}" does not exist.`); cur = next;
    }
  });
  group('master', MASTER, r.master, ['effects']); fxs('master.effects', r.master?.effects); group('variation', VARIATION, r.variation); group('perform', PERFORM, r.perform); group('space', SPACE, r.space);
  if (r.parts !== undefined && !Array.isArray(r.parts)) err('parts', 'must be a list.');
  else { const seen = new Set(); (r.parts || []).forEach((p, i) => { const q = `parts[${i}]`; if (!isObj(p) || !Object.hasOwn(PARTS, p.kind)) return err(q, `unknown kind "${p?.kind}".${near(p?.kind, Object.keys(PARTS))}`); const id = p.id ?? `part${i + 1}`; if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) err(q, 'id must be letters, numbers, dashes or underscores.'); if (seen.has(id)) err(q, 'id is used twice.'); seen.add(id); group(`${q} "${id}"`, PARTS[p.kind].params, p, ['id', 'kind']); }); }
  if (r.master?.loop && !(r.master.duration > 0)) err('master.loop', 'needs master.duration above 0.');
  return { errors, warnings };
}

// Nudges numbers at random. Locked layers are left alone. onlyId limits it to one layer.
export function mutateRecipe(r, amount = 0.15, seed = 1, onlyId = null) {
  const o = fillRecipe(r), rng = makeRng(seed);
  const nudge = (d, v) => {
    if (isCurve(v)) { const probe = nudge(d, v.points[0][1]), a = v.points[0][1], k = a ? probe / a : 1; return { ...v, points: v.points.map(([t, x]) => [t, +clamp(x * k, d.min, d.max).toPrecision(4)]) }; }
    if (d.type !== 'num') return v;
    const x = d.log && d.min > 0 && v > 0 ? v * Math.pow(d.max / d.min, rng.bi() * amount * 0.3) : v + rng.bi() * amount * 0.5 * Math.min(d.max - d.min, Math.max(Math.abs(v) * 2, (d.max - d.min) * 0.1));
    return +clamp(x, d.min, d.max).toPrecision(4);
  };
  o.layers.forEach((l) => {
    if (l.locked || (onlyId && l.id !== onlyId) || METHODS[l.method].recorded) return; // a recording is what it is
    const defs = METHODS[l.method].params;
    for (const [k, d] of Object.entries(defs)) if (d.type === 'num' && !(typeof l.params[k] === 'number' && l.params[k] === 0)) l.params[k] = nudge(d, l.params[k]);
    for (const k of ['hold', 'decay']) l.env[k] = nudge({ ...ENV[k], min: ENV[k].min || 0.001 }, l.env[k]);
  });
  return o;
}
