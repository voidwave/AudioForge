import { METHODS, EFFECTS } from './schema.js';
import { GENERATORS } from './methods.js';
import { FX, fxTail, limit } from './effects.js';
import { fillRecipe, validateRecipe } from './recipe.js';
import { hashSeed, randomTrack, makeRng, isCurve, curveAt, lfo, clamp, semis, dbToGain, gainToDb, peakOf } from './dsp.js';
import { loudness } from './analyze.js';
import { applyPerform } from './perform.js';
import { applySpace, spaceTail } from './space.js';
import { media, tape } from './media.js';

export const MAX_SECONDS = 60;

// Turns settings into per-sample arrays, with range limits, pitch and modulation applied.
function paramReader(defs, values, n, sr, { ratio = 1, mods = [], seed = 0, natural = 0 } = {}) {
  const cache = {};
  const drifts = (d) => natural > 0 && d.auto && d.unit === 'Hz';
  const moves = (k) => isCurve(values[k]) || drifts(defs[k]) || mods.some((m) => m.param === k && m.depth > 0);
  const a = (k) => {
    if (cache[k]) return cache[k];
    const d = defs[k], v = values[k], o = new Float32Array(n), mul = d.pitch ? ratio : 1, lo = d.min * Math.min(1, mul), hi = d.pitch ? Math.min(d.max * Math.max(1, mul), sr * 0.49) : d.max;
    const list = mods.filter((m) => m.param === k && m.depth > 0);
    if (!isCurve(v)) o.fill(clamp(v * mul, lo, hi));
    else { // evaluated every 8 samples and joined with straight lines
      let x = curveAt(v, 0);
      for (let i = 0; i < n; i += 8) { const y = v.curve === 'hold' ? x : curveAt(v, (i + 8) / sr); for (let j = 0; j < 8 && i + j < n; j++) o[i + j] = clamp((x + (y - x) * j / 8) * mul, lo, hi); x = v.curve === 'hold' ? curveAt(v, (i + 8) / sr) : y; }
    }
    list.forEach((m) => { // random movements at the same rate move together
      const rnd = randomTrack(seed, 'mod', m.rate);
      let x = 0; for (let i = 0; i < n; i++) { if (i % 8 === 0) x = lfo(m.wave, m.rate * i / sr, rnd); o[i] = clamp(o[i] * (1 + m.depth * x), lo, hi); }
    });
    if (drifts(d)) { // slow wander: pitch by a fraction of a semitone, filters by more
      const depth = natural * (k === 'cutoff' ? 0.22 : 0.035), at = randomTrack(seed, k, 'drift');
      let x = 0; for (let i = 0; i < n; i++) { if (i % 16 === 0) x = 0.65 * lfo('random', 3.1 * i / sr, at) + 0.35 * lfo('random', 11.7 * i / sr + 50, at); o[i] = clamp(o[i] * (1 + depth * x), lo, hi); }
    }
    return (cache[k] = o);
  };
  return { a, moves };
}

export function envLength(e) { return e.attack + e.hold + e.decay + (e.sustain > 0 ? e.sustainTime + e.release : 0); }
export function envAt(e, t) {
  const drop = (x) => (e.curve < 0.01 ? 1 - x : (Math.exp(-e.curve * x) - Math.exp(-e.curve)) / (1 - Math.exp(-e.curve)));
  if (t < 0) return 0;
  if (t < e.attack) return t / e.attack; t -= e.attack;
  if (t < e.hold) return 1; t -= e.hold;
  if (t < e.decay) return e.sustain + (1 - e.sustain) * drop(t / e.decay); t -= e.decay;
  if (!(e.sustain > 0)) return 0;
  if (t < e.sustainTime) return e.sustain; t -= e.sustainTime;
  return t < e.release ? e.sustain * drop(t / e.release) : 0;
}

const plain = (params) => Object.fromEntries(Object.entries(params).map(([k, v]) => [k, isCurve(v) ? v.points[0][1] : v]));
const clampPlain = (defs, p) => { for (const [k, d] of Object.entries(defs)) if (d.type === 'num' || d.type === 'int') p[k] = clamp(p[k], d.min, d.max); return p; };

export function applyEffects(l, r, effects, sr) {
  for (const e of effects) {
    if (e.bypass) continue;
    const defs = EFFECTS[e.type].params, p = clampPlain(defs, plain(e)), n = l.length;
    const { a } = paramReader(defs, e, n, sr), mono = l === r;
    let [x, y] = FX[e.type](l, r, { sr, p, a });
    if (defs.mix && (isCurve(e.mix) || p.mix < 1)) {
      const m = a('mix'), blend = (dry, wet) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = dry[i] * (1 - m[i]) + wet[i] * m[i]; return o; };
      const same = mono && x === y; x = blend(l, x); y = same ? x : blend(r, y);
    }
    l = x; r = y;
  }
  return [l, r];
}
const tailOf = (effects) => Math.min(15, effects.reduce((s, e) => s + (e.bypass ? 0 : fxTail(e.type, clampPlain(EFFECTS[e.type].params, plain(e)))), 0));
const blockDc = (x, sr) => { const k = 1 - 113 / sr; let y = 0, z = 0; for (let i = 0; i < x.length; i++) { const v = x[i]; y = v - z + k * y; z = v; x[i] = y; } }; // removes offset below about 18 Hz

/** When each hit of a layer plays, and how it differs from the first: [{ at, pitch, gain }], in seconds, semitones and as a factor. */
export function hitsOf(layer, seed) {
  const rep = layer.repeat, rng = makeRng(hashSeed(seed, layer.id, 'repeat')), hits = []; let at = 0, gap = rep.interval;
  for (let h = 0; h < rep.count && at < MAX_SECONDS; h++) {
    const j = rep.jitter; hits.push({ at: Math.max(0, at + (h ? rng.bi() * j * gap * 0.35 : 0)), pitch: rep.pitchStep * h + rng.bi() * j * 2, gain: dbToGain(rep.gainStep * h - rng() * j * 6) }); at += gap; gap *= rep.speedup;
  }
  return hits;
}
/** The seed a random take plays with. Take 0 is the recipe itself. */
export const seedOf = (seed, variation) => (variation ? hashSeed(seed, variation) : seed);

// ---------- cutting
/** Which piece of a layer is played: [from, to] in seconds of its uncut sound, which lasts `whole`. */
export function pieceOf(trim, whole) { const a = clamp(trim.from, 0, Math.max(0, whole - 0.002)); return [a, trim.to > 0 ? Math.min(whole, Math.max(trim.to, a + 0.002)) : whole]; }
const smooth = (u) => (u >= 1 ? 1 : u <= 0 ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * u));
/** How loud the fades leave a clip t seconds after its start, when it lasts len: 0 to 1. */
export const fadeAt = ({ fadeIn, fadeOut }, t, len) => (fadeIn > 0 ? smooth(t / Math.min(fadeIn, len)) : 1) * (fadeOut > 0 ? smooth((len - t) / Math.min(fadeOut, len)) : 1);
const UNCUT = { from: 0, to: 0, fadeIn: 0, fadeOut: 0 }, isCut = (t) => t.from > 0 || t.to > 0 || t.fadeIn > 0 || t.fadeOut > 0;

/** A layer at full length, before its cut and effects: method, envelope and repeats, brought to a peak of 1. */
function renderDry(layer, all, opt) {
  const { sr, seed, cache } = opt, src = layer.method === 'granular' && layer.params.source === 'layer' ? all.find((x) => x.id === layer.params.sourceLayer) : null;
  const dep = src ? renderLayer(src, all, opt) : null;
  const { id, method, params, env, repeat, mods, pitch } = layer, key = JSON.stringify([id, method, params, env, repeat, mods, pitch, seed, sr, opt.pitch, opt.natural, dep?.key]);
  if (cache?.has(key)) { opt.used.add(key); return cache.get(key); }

  const defs = METHODS[method].params, base = plain(params), hitN = Math.max(1, Math.ceil(Math.min(MAX_SECONDS, envLength(env)) * sr)), hits = hitsOf(layer, seed);
  const n = Math.min(MAX_SECONDS * sr, Math.ceil(Math.max(...hits.map((h) => h.at)) * sr) + hitN);
  let l = new Float32Array(n), r = l;
  hits.forEach((hit, h) => {
    const ratio = semis(pitch + opt.pitch + hit.pitch), hs = hashSeed(seed, id, h);
    const p = clampPlain(defs, { ...base }), reader = paramReader(defs, params, hitN, sr, { ratio, mods, seed: hs, natural: opt.natural });
    const out = GENERATORS[method]({ sr, n: hitN, rng: makeRng(hs), seed: hs, p, pitchRatio: ratio, ref: () => dep, ...reader });
    const [x, y] = Array.isArray(out) ? out : [out, out], o0 = Math.round(hit.at * sr);
    if (x !== y && l === r) r = l.slice();
    const g = new Float32Array(hitN), wander = randomTrack(hs, 'level'), swing = opt.natural * 0.28, pulse = mods.filter((m) => m.param === 'level' && m.depth > 0);
    for (let i = 0, w = 1; i < hitN; i++) { if (swing && i % 16 === 0) w = 1 + swing * lfo('random', 7.3 * i / sr, wander); g[i] = envAt(env, i / sr) * hit.gain * w; }
    for (const m of pulse) { const at = randomTrack(hs, 'mod', m.rate); let x = 1; for (let i = 0; i < hitN; i++) { if (i % 8 === 0) x = 1 - m.depth * (0.5 - 0.5 * lfo(m.wave, m.rate * i / sr, at)); g[i] *= x; } }
    for (let i = 0; i < hitN && o0 + i < n; i++) { l[o0 + i] += x[i] * g[i]; if (l !== r) r[o0 + i] += y[i] * g[i]; }
  });
  blockDc(l, sr); if (r !== l) blockDc(r, sr);
  const pk = Math.max(peakOf(l), l === r ? 0 : peakOf(r)), ok = Number.isFinite(pk) && pk > 1e-7;
  const scale = (x) => { for (let i = 0; i < x.length; i++) x[i] = ok ? x[i] / pk : 0; }; scale(l); if (r !== l) scale(r);
  const res = { key, l, r, used: n, whole: n, lead: 0, silent: !ok };
  if (cache) { cache.set(key, res); opt.used.add(key); }
  return res;
}
/** A layer as it goes into the mix. used: samples before its effects ring out. whole: the same without a cut. lead: samples cut off its start. */
function renderLayer(layer, all, opt) {
  if (METHODS[layer.method].recorded) return renderTape(layer, opt);
  const { sr, cache } = opt, dry = renderDry(layer, all, opt), { effects, trim } = layer, back = !!layer.reverse, n = dry.used;
  if (!effects.length && !back && !isCut(trim)) return dry;
  const key = `${dry.key}${JSON.stringify([effects, back, trim])}`; if (cache?.has(key)) { opt.used.add(key); return cache.get(key); }
  // Cut away means silent, not shorter, until the effects are done. So a sweep or a tremolo stays where it was in the sound.
  const [a, b] = pieceOf(trim, n / sr).map((t) => Math.min(n, Math.round(t * sr))), from = back ? n - b : a, to = back ? n - a : b, len = (to - from) / sr;
  const total = Math.min(MAX_SECONDS * sr, to + Math.ceil(tailOf(effects) * sr)), mono = dry.l === dry.r;
  const ends = { fadeIn: Math.max(trim.fadeIn, from > 0 ? 0.002 : 0), fadeOut: Math.max(trim.fadeOut, to < n ? 0.005 : 0) }; // a cut never clicks
  const cut = (x) => { const o = new Float32Array(total); for (let i = from; i < to; i++) o[i] = x[back ? n - 1 - i : i]; if (ends.fadeIn || ends.fadeOut) for (let i = from; i < to; i++) o[i] *= fadeAt(ends, (i - from) / sr, len); return o; };
  let l = cut(dry.l), r = mono ? l : cut(dry.r); const silent = dry.silent || (to - from < n && peakOf(l) < 1e-7 && peakOf(r) < 1e-7);
  [l, r] = applyEffects(l, r, effects, sr); if (from) { const same = l === r; l = l.slice(from); r = same ? l : r.slice(from); }
  const res = { key, l, r, used: to - from, whole: n, lead: from, silent };
  if (cache) { cache.set(key, res); opt.used.add(key); }
  return res;
}

// ---------- recordings
/** How long the recording of a layer is, in its own seconds: what the recipe says, or else the file. */
const tapeSeconds = (layer) => (layer.params.seconds > 0 ? layer.params.seconds : media.get(layer.params.file)?.seconds ?? 0);
/** How many seconds of its recording a layer plays in one second. more: extra semitones. */
const tapeRate = (layer, more = 0) => clamp(layer.params.speed, 0.05, 20) * semis(layer.pitch + more);
const TIMED = ['crush', 'ring', 'tremolo', 'chorus', 'flanger', 'phaser']; // effects that move by themselves as time passes
const fadeEnds = (x, len, fadeIn, fadeOut, sr) => { const a = Math.min(len, Math.round(fadeIn * sr)), b = Math.min(len, Math.round(fadeOut * sr)); for (let i = 0; i < a; i++) x[i] *= smooth(i / a); for (let i = 0; i < b; i++) x[len - 1 - i] *= smooth(i / b); };
/**
 * A recording layer as it goes into the mix. Its cut is in seconds of the recording, and every hit plays that same piece, at the
 * layer's speed and pitch. So a random take or another pitch never plays a different piece, and a cut-out footstep can be repeated.
 * The level comes from the whole recording, so a cut changes nothing about what is left.
 */
function renderTape(layer, opt) {
  const { sr, seed, cache } = opt, { id, params, repeat, mods, pitch, trim, effects } = layer, back = !!layer.reverse, m = media.get(params.file), pulse = mods.filter((x) => x.param === 'level' && x.depth > 0);
  const base = JSON.stringify([id, 'recording', params, repeat, pulse, pitch, trim, back, seed, sr, opt.pitch, m ? m.left.length : -1]), key = effects.length ? `${base}${JSON.stringify(effects)}` : base;
  if (cache?.has(key)) { opt.used.add(key); return cache.get(key); }
  const keep = (k, res) => { if (cache) { cache.set(k, res); opt.used.add(k); } return res; };
  const S = tapeSeconds(layer), [ca, cb] = pieceOf(trim, S), hits = hitsOf(layer, seed), r0 = tapeRate(layer, opt.pitch + hits[0].pitch);
  let dry = cache?.get(base); if (dry) opt.used.add(base);
  if (!dry) {
    const rates = hits.map((h) => tapeRate(layer, opt.pitch + h.pitch)), at = hits.map((h) => Math.round(h.at * sr)), lens = rates.map((r) => Math.max(1, Math.round((cb - ca) / r * sr)));
    const n = Math.max(1, Math.min(MAX_SECONDS * sr, Math.max(...at.map((a, h) => a + lens[h])))), ok = !!m && m.peak > 1e-7 && S > 0, two = ok && m.right !== m.left;
    const l = new Float32Array(n), r = two ? new Float32Array(n) : l;
    // Never a click: a cut edge fades over a few milliseconds, and so do the two ends of the recording itself, more quickly.
    const head = Math.max(trim.fadeIn, ca > 0 ? 0.002 : 0.0005), tail = Math.max(trim.fadeOut, cb < S ? 0.005 : 0.003), ends = back ? [Math.max(trim.fadeOut, cb < S ? 0.005 : 0.003), Math.max(trim.fadeIn, ca > 0 ? 0.002 : 0.0005)] : [head, tail];
    if (ok) hits.forEach((hit, h) => {
      const len = Math.min(lens[h], n - at[h]); if (len <= 0) return; const step = rates[h] * m.sampleRate / sr, from = ca * m.sampleRate, g = new Float32Array(len).fill(hit.gain / m.peak);
      for (const w of pulse) { const rnd = randomTrack(hashSeed(seed, id, h), 'mod', w.rate); let x = 1; for (let i = 0; i < len; i++) { if (i % 8 === 0) x = 1 - w.depth * (0.5 - 0.5 * lfo(w.wave, w.rate * i / sr, rnd)); g[i] *= x; } }
      fadeEnds(g, len, ends[0], ends[1], sr);
      const x = tape(m.left, from, step, len); for (let i = 0; i < len; i++) l[at[h] + i] += x[i] * g[i];
      if (two) { const y = tape(m.right, from, step, len); for (let i = 0; i < len; i++) r[at[h] + i] += y[i] * g[i]; }
    });
    if (back) { l.reverse(); if (r !== l) r.reverse(); }
    const why = !params.file ? `layer "${id}" has no sound yet: write a prompt and generate one.` : !m ? `the recording of layer "${id}" is not in the folder of sounds.` : '';
    // whole: as long as it would be without a cut. lead: how much of that lies before the piece that plays.
    dry = keep(base, { key: base, l, r, used: n, whole: Math.round((Math.max(...hits.map((h) => h.at)) + S / r0) * sr), lead: Math.round((back ? S - cb : ca) / r0 * sr), silent: !ok || (peakOf(l) < 1e-7 && peakOf(r) < 1e-7), why });
  }
  if (!effects.length) return dry;
  // Effects run in the time of the uncut recording, like those of other layers. So a sweep stays where it was when the start is cut.
  // Effects that do the same at any moment need no such wait, which matters for a short piece from the end of a long recording.
  const lead = effects.some((e) => !e.bypass && (TIMED.includes(e.type) || Object.values(e).some(isCurve))) ? dry.lead : 0, { used } = dry;
  const total = Math.min(MAX_SECONDS * sr, lead + used + Math.ceil(tailOf(effects) * sr)), pad = (x) => { const o = new Float32Array(total); o.set(x.subarray(0, Math.max(0, Math.min(x.length, total - lead))), Math.min(lead, total)); return o; };
  let l = pad(dry.l), r = dry.r === dry.l ? l : pad(dry.r); [l, r] = applyEffects(l, r, effects, sr); if (lead) { const same = l === r; l = l.slice(lead); r = same ? l : r.slice(lead); }
  return keep(key, { ...dry, key, l, r });
}
/**
 * Where a layer lies in time, in played seconds: hits (when each starts), one (how long a hit is), whole (all of it without a cut)
 * and the piece [a, b] of the whole that plays. rate: for a recording, how many of its own seconds pass in one, otherwise 0.
 * An editor draws its clips from this. more: extra semitones, as a random take has.
 */
export function spanOf(layer, seed, more = 0) {
  const all = hitsOf(layer, seed), hits = all.map((h) => h.at), last = Math.max(...hits);
  if (!METHODS[layer.method].recorded) { const one = envLength(layer.env), whole = last + one, [a, b] = pieceOf(layer.trim, whole); return { hits, one, whole, a, b, rate: 0 }; }
  const S = tapeSeconds(layer), rate = tapeRate(layer, more + all[0].pitch), [ca, cb] = pieceOf(layer.trim, S), one = S / rate, whole = last + one;
  return { hits, one, whole, a: ca / rate, b: whole - (S - cb) / rate, rate, seconds: S };
}

/**
 * Renders a recipe to audio.
 * options: variation (0 is the exact recipe, 1.. are random takes), sampleRate, cache (a Map kept between calls),
 * ghosts (also work out muted layers and what was cut away, so an editor can draw them; neither gets into the mix).
 * Returns { sampleRate, left, right, duration, gainDb, cutDb, layers: [{ id, name, start, lead, whole, silent, muted, key, raw, stem(), uncut() }], warnings }.
 * raw is the layer before its level and place in time; key changes only when raw does. whole is its length without a cut, and lead how
 * much was cut off its start. uncut() is null unless there are ghosts and the layer has a cut or a fade. cutDb: how far the sound is
 * below its final level because of cuts, which never make the rest louder unless master.afterCuts is on.
 */
export function render(recipe, { variation = 0, sampleRate, cache, ghosts = false } = {}) {
  const check = validateRecipe(recipe);
  if (check.errors.length) throw new Error(`Invalid recipe\n- ${check.errors.join('\n- ')}`);
  const base = fillRecipe(recipe), V = base.variation, vr = makeRng(hashSeed(base.seed, 'variation', variation)), pitchShift = variation ? vr.bi() * V.pitch : 0;
  const { recipe: R, quieter } = applyPerform(base, variation ? vr.bi() * V.force : 0), sr = sampleRate || R.sampleRate, M = R.master;
  const opt = { sr, seed: seedOf(R.seed, variation), cache: cache ?? new Map(), used: new Set(), pitch: pitchShift, natural: clamp(R.perform.natural, 0, 1) };
  const solo = R.layers.some((l) => l.solo), steady = M.normalize !== 'none' && !M.afterCuts, warnings = [...check.warnings], parts = [];
  for (const layer of R.layers) {
    const dg = variation ? vr.bi() * V.gain : 0, dt = variation && layer.start > 0 ? vr.bi() * V.timing : 0;
    const muted = layer.mute || (solo && !layer.solo); if (muted && !ghosts && (layer.mute || M.normalize === 'none')) continue;
    const o = renderLayer(layer, R.layers, opt); if (o.silent && !muted) warnings.push(o.why || `layer "${layer.id}" is silent.`);
    const g = dbToGain(clamp(layer.gain, -60, 12) + dg), t = (clamp(layer.pan, -1, 1) + 1) * Math.PI / 4, start = Math.max(0, layer.start + dt);
    const uncut = isCut(layer.trim) && (ghosts || (steady && !layer.mute)) ? renderLayer({ ...layer, trim: UNCUT }, R.layers, opt) : null, [a, b] = pieceOf(layer.trim, o.whole / sr), at = Math.round(start * sr);
    parts.push({ layer, o, uncut, muted, at, from: METHODS[layer.method].recorded ? at - o.lead : Math.round((start - (layer.reverse ? o.whole / sr - b : a)) * sr), gl: g * Math.cos(t) * Math.SQRT2, gr: g * Math.sin(t) * Math.SQRT2 });
  }
  if (cache) for (const k of [...cache.keys()]) if (!opt.used.has(k) && cache.size > 80) cache.delete(k);
  const cross = M.loop ? Math.min(M.crossfade, M.duration) : 0, wanted = M.duration > 0 ? M.duration + cross : 0, cap = MAX_SECONDS * sr;
  const place = (p, l, r, k = 1) => {
    const m = Math.min(p.o.l.length, l.length - p.at), D = Math.round(M.duration * sr), c = Math.min(D, Math.round(cross * sr)); for (let i = Math.max(0, -p.at); i < m; i++) { l[p.at + i] += p.o.l[i] * p.gl * k; r[p.at + i] += p.o.r[i] * p.gr * k; }
    // A loop blends its end into its start. A layer that is over by then has no end to blend, so its own start goes there too, or it would fade in.
    if (M.loop && p.at + p.o.used <= D) for (let i = Math.max(0, p.at); i < c && i - p.at < p.o.l.length; i++) { const w = Math.tan(Math.PI / 4 * (1 - i / c)) * k; l[D + i] += p.o.l[i - p.at] * p.gl * w; r[D + i] += p.o.r[i - p.at] * p.gr * w; }
  };
  /** Adds layers together and sends them through the place and the master effects. */
  const mix = (list) => {
    let n = wanted ? Math.ceil(wanted * sr) : Math.min(cap, Math.max(1, ...list.map((p) => p.at + p.o.l.length)) + Math.ceil((tailOf(M.effects) + spaceTail(R.space)) * sr)), l = new Float32Array(n), r = new Float32Array(n);
    list.forEach((p) => place(p, l, r)); [l, r] = applySpace(l, r, R.space, sr); [l, r] = applyEffects(l, r, M.effects, sr);
    if (M.loop) return [seam(l, cross, M.duration, sr), seam(r, cross, M.duration, sr)];
    if (!wanted) { // cut the tail once it is 72 dB below the peak
      const floor = Math.max(peakOf(l), peakOf(r)) * 0.00025; let e = n; while (e > 1 && Math.abs(l[e - 1]) <= floor && Math.abs(r[e - 1]) <= floor) e--;
      n = Math.min(n, e + Math.round(sr * 0.005)); l = l.slice(0, n); r = r.slice(0, n);
    }
    const f = Math.min(n, Math.round(sr * 0.005)); for (let i = 0; i < f; i++) { const g = i / f; l[n - 1 - i] *= g; r[n - 1 - i] *= g; } return [l, r];
  };
  /** How much a mix must be turned up to reach the final level. */
  const lift = ([l, r]) => { const pk = Math.max(peakOf(l), peakOf(r)); return !(pk > 1e-7) || M.normalize === 'none' ? 1 : M.normalize === 'peak' ? dbToGain(M.target) / pk : dbToGain(M.target - loudness(l, r, sr).momentaryMax); };
  // The final level is worked out from every layer that is not muted, before cuts. So a solo is as loud as it is among the others, and a cut only cuts.
  const heard = parts.filter((p) => !p.muted), all = parts.filter((p) => !p.layer.mute).map((p) => (steady && p.uncut ? { ...p, o: p.uncut, at: p.from } : p)); let [L, Rr] = mix(heard), g, cutDb = 0;
  if (M.normalize === 'none' || (all.length === heard.length && all.every((p, i) => p === heard[i]))) g = lift([L, Rr]);
  else {
    const key = JSON.stringify([all.map((p) => [p.o.key, p.at, p.gl, p.gr]), R.space, M]), was = cache?.get('level'); g = was?.key === key ? was.g : lift(mix(all)); cache?.set('level', { key, g });
    if (all.length === heard.length) cutDb = Math.max(0, gainToDb(lift([L, Rr]) / g));
  }
  const n = L.length, pk = Math.max(peakOf(L), peakOf(Rr)); if (M.normalize === 'peak' && pk > 1e-7) g = Math.min(g, dbToGain(Math.max(M.target, -0.1)) / pk); g *= dbToGain(quieter); // without a cut or a solo this changes nothing
  if (M.normalize === 'loudness' && pk * g > dbToGain(-1)) { [L, Rr] = limit(L, Rr, sr, g, dbToGain(-1), 0.06); warnings.push('the loudness target needed peak limiting.'); }
  else for (let i = 0; i < n; i++) { L[i] *= g; Rr[i] *= g; }
  if (M.normalize === 'none' && pk > 1) warnings.push(`peaks at ${gainToDb(pk).toFixed(1)} dBFS and will clip in 16 and 24 bit files.`);
  const layers = parts.filter((p) => ghosts || !p.muted).map((p) => ({
    id: p.layer.id, name: p.layer.name, start: p.at / sr, lead: p.o.lead / sr, whole: p.o.whole / sr, silent: p.o.silent, muted: p.muted, key: p.o.key, raw: [p.o.l, p.o.r],
    stem() { const l = new Float32Array(M.loop ? Math.ceil(wanted * sr) : ghosts ? Math.max(n, Math.min(cap, p.at + p.o.l.length)) : n), r = new Float32Array(l.length); if (p.at < l.length) place(p, l, r, g); return M.loop ? { left: seam(l, cross, M.duration, sr), right: seam(r, cross, M.duration, sr) } : { left: l, right: r }; },
    uncut: p.uncut && (() => ({ left: p.uncut.l.map((x) => x * p.gl * g), right: p.uncut.r.map((x) => x * p.gr * g) })),
  }));
  return { name: R.name, sampleRate: sr, left: L, right: Rr, duration: n / sr, loop: !!M.loop, gainDb: gainToDb(g), cutDb, layers, warnings };
}

function seam(x, cross, dur, sr) {
  const D = Math.round(dur * sr), c = Math.min(D, Math.round(cross * sr)), o = x.slice(0, D);
  for (let i = 0; i < c; i++) { const t = i / c * Math.PI / 2; o[i] = x[i] * Math.sin(t) + (x[D + i] || 0) * Math.cos(t); }
  return o;
}
