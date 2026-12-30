// Changes to a recipe by name, such as door.size = 0.9 or beam.env.decay = 0.4. The command line and Claude's tools both use it.
import { METHODS, EFFECTS, PARTS } from './schema.js';
import { fillRecipe, validateRecipe, createLayer, createPart } from './recipe.js';
import { rebuild } from './events.js';

const no = (text) => { throw new Error(text); }, isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x), isCurve = (x) => isObj(x) && 'points' in x;
const idsOf = (list) => list.map((x) => x.id).join(', ') || 'none';
/** The same id, or the next free one: impact, impact2, impact3. */
const freeId = (id, list) => { let x = id, n = 2; while (list.some((y) => y.id === x)) x = `${id}${n++}`; return x; };
export function mustBeValid(recipe) { const c = validateRecipe(recipe); if (c.errors.length) no(c.errors.join('\n')); return c.warnings; }
/** Checks blocks such as { kind: 'impact', material: 'wood' } and returns them. */
export function checkBlocks(blocks) {
  if (!Array.isArray(blocks)) no('Blocks must be a list.');
  for (const b of blocks) if (!isObj(b) || !Object.hasOwn(PARTS, b.kind)) no(`Unknown block ${JSON.stringify(b?.kind ?? b)}. Known: ${Object.keys(PARTS).join(', ')}.`);
  mustBeValid({ layers: [createLayer('osc', 'x')], parts: blocks.map((p, i) => ({ id: `block${i + 1}`, ...p })) }); return blocks;
}

/** Follows a path inside a layer or the master and changes what it finds there. An object changes only the settings it names. */
function put(root, name, keys, v) {
  let at = root, from = name; const M = METHODS[root.method]?.params;
  if (M && keys.length && !(keys[0] in root) && !['mute', 'solo', 'reverse', 'locked', 'notes'].includes(keys[0])) { // beam.freq is short for beam.params.freq
    const inside = ['params', 'env'].filter((g) => Object.hasOwn(root[g], keys[0])); if (inside.length > 1) no(`"${name}.${keys[0]}" could be ${inside.map((g) => `${name}.${g}.${keys[0]}`).join(' or ')}. Write it in full.`); if (inside.length) keys = [inside[0], ...keys];
  }
  keys.forEach((key, i) => {
    let k = key; const last = i === keys.length - 1;
    if (Array.isArray(at) && !/^\d+$/.test(k)) { k = at.findIndex((x) => x.type === key || x.param === key); if (k < 0) no(`"${from}" has no ${key}. ${at.length ? `It has: ${at.map((x) => x.type || x.param).join(', ')}.` : 'It is empty.'} Set "${from}" to a whole new list to add one.`); }
    const optional = i === 0 && ['mute', 'solo', 'reverse', 'locked', 'notes'].includes(k); if (!Object.hasOwn(at, k) && !(last && optional)) no(`"${from}.${key}" does not exist. "${from}" has: ${Object.keys(at).join(', ')}.`);
    if (last) at[k] = isObj(v) && isObj(at[k]) && !isCurve(v) && !isCurve(at[k]) ? { ...at[k], ...v } : v;
    else { at = at[k]; from += `.${key}`; if (at === null || typeof at !== 'object') no(`"${from}" is a single value, so it has no "${keys[i + 1]}".`); }
  });
}
const free = (l) => { if (l.locked) no(`Layer "${l.id}" is locked: the person has finished it. Leave it as it is, or ask them to unlock it.`); return l; };

/**
 * Applies changes and returns { recipe, warnings }. Throws with a helpful text when something can't be done.
 * set: { 'door.size': 0.9, 'space.place': 'cave', 'beam.env.decay': 0.4 }. blocks and layers are added. remove: ids of blocks or layers.
 * Layers follow the blocks they belong to, hand edits stay, and locked layers never change.
 */
export function change(recipe, { set = {}, blocks = [], layers = [], remove = [] } = {}) {
  mustBeValid(recipe); const r = fillRecipe(recipe), master = {}; let parts = r.parts.map((p) => ({ ...p }));
  for (const [path, v] of Object.entries(set)) {
    const [a, ...rest] = path.split('.'), p = parts.find((x) => x.id === a), l = r.layers.find((x) => x.id === a), group = ['perform', 'space', 'variation'].includes(a), values = rest.length ? { [rest.join('.')]: v } : v;
    if (rest.some((k) => k === '')) no(`"${path}" is not a complete name.`);
    if ((p || group) && !isObj(values)) no(`Say which setting, like "${a}.${p ? 'size' : Object.keys(r[a])[0]}".`);
    if (p) for (const [k, x] of Object.entries(values)) { if (!Object.hasOwn(PARTS[p.kind].params, k)) no(`"${a}" has no control "${k}". Known: ${Object.keys(PARTS[p.kind].params).join(', ')}.`); p[k] = x; }
    else if (group) for (const [k, x] of Object.entries(values)) { if (!Object.hasOwn(r[a], k)) no(`"${a}" has no "${k}". Known: ${Object.keys(r[a]).join(', ')}.`); r[a][k] = x; }
    else if (a === 'master') {
      if (rest[0] === 'effects') put(r.master, a, rest, v);
      else for (const [k, x] of Object.entries(isObj(values) ? values : no('Say which setting, like "master.target".'))) { if (!Object.hasOwn(r.master, k)) no(`"master" has no "${k}". Known: ${Object.keys(r.master).join(', ')}.`); if (k === 'effects') r.master.effects = x; else master[k] = x; }
    } else if (['seed', 'description', 'name', 'sampleRate'].includes(path)) r[path] = v;
    else if (l) { free(l); if (rest.length) put(l, a, rest, v); else if (isObj(v)) for (const [k, x] of Object.entries(v)) { if (k === 'id' || k === 'method') no(`A layer keeps its ${k}. Remove it and add a new one instead.`); put(l, a, [k], x); } else no(`Say which setting, like "${a}.gain".`); }
    else no(`Nothing called "${a}". Blocks: ${idsOf(parts)}. Layers: ${idsOf(r.layers)}. Also: perform, space, master, variation, seed.`);
  }
  for (const id of remove) {
    if (parts.some((x) => x.id === id)) parts = parts.filter((x) => x.id !== id);
    else if (r.layers.some((x) => x.id === id)) { free(r.layers.find((x) => x.id === id)); r.layers = r.layers.filter((x) => x.id !== id); }
    else no(`No block or layer "${id}". Blocks: ${idsOf(parts)}. Layers: ${idsOf(r.layers)}.`);
  }
  for (const b of checkBlocks(blocks)) { const id = freeId(b.id || b.kind, parts); parts.push({ ...createPart(b.kind, id), ...b, id }); }
  r.layers.push(...newLayers(layers, r.layers));
  const warnings = mustBeValid({ ...r, parts, master: { ...r.master, ...master } }); return { recipe: rebuild(r, parts, master), warnings };
}
/** Layers as someone wrote them, made complete, with ids that are still free. */
export function newLayers(list, there = []) {
  if (!Array.isArray(list)) no('Layers must be a list.'); const out = [];
  for (const l of list) {
    if (!isObj(l) || !Object.hasOwn(METHODS, l.method)) no(`A layer needs a method. Known: ${Object.keys(METHODS).join(', ')}.`);
    const wrong = (l.effects || []).find?.((e) => !Object.hasOwn(EFFECTS, e?.type)); if (wrong) no(`Unknown effect ${JSON.stringify(wrong.type ?? wrong)}. Known: ${Object.keys(EFFECTS).join(', ')}.`);
    const id = String(l.id || l.name || l.method).trim().toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, '_') || l.method; if (l.id && [...there, ...out].some((x) => x.id === l.id)) no(`There is already a layer "${l.id}". Change it with set, or give this one another id.`);
    out.push({ ...l, id: l.id ? String(l.id) : freeId(id, [...there, ...out]) });
  }
  return out;
}
