// Everything that steers a sound without exact numbers: words, goals, versions and taste.
import { METHODS } from './schema.js';
import { fillRecipe, mutateRecipe } from './recipe.js';
import { render } from './render.js';
import { spectrogram } from './analyze.js';
import { clamp, isCurve, makeRng, peakOf } from './dsp.js';
import { pushTone, stretchTime } from './perform.js';

/** Quick description of a sound: brightness Hz, length s, attack s, low (share under 250 Hz), noise (0..1), pitch Hz. */
export function measure({ left: l, right: r, sampleRate: sr }) {
  const n = l.length, m = new Float32Array(n), W = Math.max(1, Math.round(sr * 0.002)), env = []; for (let i = 0; i < n; i++) m[i] = (l[i] + r[i]) / 2;
  for (let i = 0; i < n; i += W) { let p = 0; for (let j = i; j < Math.min(n, i + W); j++) p = Math.max(p, Math.abs(m[j])); env.push(p); }
  const top = Math.max(...env, 1e-9); let a = 0, z = env.length - 1, s = 0; while (a < z && env[a] < top * 0.05) a++; let q = a; while (q < z && env[q] < top * 0.8) q++; while (z > 0 && env[z] < top * 0.1) z--; s = a;
  const { frames, binHz } = spectrogram(m, sr, { size: 1024, frames: clamp(Math.ceil(n / 700), 6, 48) }), P = new Float64Array(512); for (const f of frames) for (let i = 1; i < 512; i++) P[i] += f[i] * f[i];
  let tot = 1e-20, amp = 1e-20, cen = 0, low = 0, best = 0, bi = 1, log = 0, lin = 0, c = 0;
  for (let i = 1; i < 512; i++) { const f = i * binHz, x = Math.sqrt(P[i]); tot += P[i]; amp += x; cen += x * f; if (f < 250) low += P[i]; if (P[i] > best) { best = P[i]; bi = i; } if (f < 14000) { log += Math.log(P[i] + 1e-14); lin += P[i]; c++; } }
  return { brightness: cen / amp, length: Math.max(0.002, (z + 1 - s) * W / sr), attack: Math.max(0.001, (q - s) * W / sr), low: low / tot, noise: Math.pow(Math.exp(log / c) / (lin / c + 1e-20), 0.35), pitch: bi * binHz };
}
// distance between two measurements, in steps a listener would call "a bit different"
const STEP = { brightness: (a, b) => Math.log2(a / b) / 0.25, length: (a, b) => Math.log2(a / b) / 0.3, attack: (a, b) => Math.log2((a + 0.004) / (b + 0.004)) / 0.5, low: (a, b) => (a - b) / 0.1, noise: (a, b) => (a - b) / 0.07, pitch: (a, b) => Math.log2(a / b) / 0.25 };
const LIMIT = { brightness: [120, 14000], length: [0.02, 12], attack: [0.001, 3], low: [0, 0.98], noise: [0, 1], pitch: [30, 8000] };

export const WORDS = {
  darker: { brightness: 0.6 }, brighter: { brightness: 1.6 }, heavier: { low: 0.28, brightness: 0.85 }, lighter: { low: -0.28 }, punchier: { attack: 0.3, length: 0.75 }, softer: { attack: 4, brightness: 0.75 },
  shorter: { length: 0.6 }, longer: { length: 1.6 }, cleaner: { noise: -0.14 }, grittier: { noise: 0.14 }, higher: { pitch: 1.35 }, deeper: { pitch: 0.72 },
};
/** Turns words such as ['darker', 'longer'] into measured goals relative to the sound now. */
export function wordGoals(words, now) {
  const g = {}, skip = (k, v) => k === 'attack' && v < 1 && now.attack <= 0.005; for (const w of words) { if (!Object.hasOwn(WORDS, w)) throw new Error(`Unknown word "${w}". Known: ${Object.keys(WORDS).join(', ')}.`); for (const [k, v] of Object.entries(WORDS[w])) { if (skip(k, v)) continue; const b = g[k] ?? now[k]; g[k] = clamp(k === 'low' || k === 'noise' ? b + v : k === 'attack' && v > 1 ? Math.max(0.015, b * v) : b * v, ...LIMIT[k]); } }
  return g;
}

function dials(r) { // everything the tuner may turn: first four that move all layers together, then every single number
  const free = r.layers.filter((l) => !l.locked && !l.mute && !METHODS[l.method].recorded), all = (go) => ({ go: (x) => free.forEach((l) => go(l, x)) });
  const loop = r.master.loop, time = (x) => { if (loop) return; const by = Math.pow(2, x * 0.6); free.forEach((l) => stretchTime(l, by)); if (r.master.duration > 0) r.master.duration = +clamp(r.master.duration * by, 0.02, 120).toFixed(3); };
  const out = free.length ? [{ go: time }, all((l, x) => pushTone(l, x * 0.8)), all((l, x) => { l.pitch = +clamp(l.pitch + x * 4, -36, 36).toFixed(2); }), all((l, x) => { l.env.attack = +clamp(Math.max(l.env.attack, 0.002) * Math.pow(2, x * 1.4), 0.001, 3).toPrecision(3); })] : [], add = (o, k, log, min, max, reach) => out.push({ o, k, log, min, max, reach });
  for (const l of r.layers) {
    if (l.locked || l.mute) continue; add(l, 'gain', false, -40, 12, 6); if (METHODS[l.method].recorded) continue; /* a recording only gets louder or quieter */ if (Object.values(METHODS[l.method].params).some((d) => d.pitch)) add(l, 'pitch', false, -36, 36, 5);
    if (!loop) { for (const k of ['attack', 'hold', 'decay']) add(l.env, k, true, k === 'attack' ? 0.0005 : 0.003, 20, 0.7); add(l.env, 'curve', false, 0, 12, 1.5); }
    for (const [k, d] of Object.entries(METHODS[l.method].params)) { if (d.type !== 'num' || ['freq', 'width', 'detune', 'position'].includes(k)) continue; if (k === 'cutoff' && l.params.filter === 'none') continue; const v = l.params[k]; if (d.log && d.min > 0) add(l.params, k, true, d.min, d.max, 0.7); else if (v !== 0) add(l.params, k, false, d.min, d.max, (d.max - d.min) * (d.max > 5 ? 0.06 : 0.18)); }
  }
  return out;
}
const turn = (d, x) => { if (d.go) { d.go(x); return; } const f = (v) => +clamp(d.log ? Math.max(v, d.min) * Math.pow(2, x * d.reach) : v + x * d.reach, d.min, d.max).toPrecision(4), v = d.o[d.k]; d.o[d.k] = isCurve(v) ? { ...v, points: v.points.map(([t, y]) => [t, f(y)]) } : f(v); };

/**
 * Searches for small changes that reach the goals while keeping the rest of the character.
 * Call step() repeatedly until done, then finish(). Each step tries one change. Locked layers never move.
 */
export function tuner(recipe, goals, { seed = 1 } = {}) {
  const names = Object.keys(goals), sum = (list, f) => list.reduce((e, k) => e + f(k), 0);
  for (const k of names) if (!Object.hasOwn(STEP, k) || !Number.isFinite(goals[k])) throw new Error(`Unknown goal "${k}". Known: ${Object.keys(STEP).join(', ')}.`);
  const rng = makeRng(seed), cache = new Map(), dry = { place: 'none', distance: 1, wall: 0, amount: 1 }, start = fillRecipe(recipe), enough = 0.25 * names.length;
  // The place is slow to render and never changes here, so the search runs without it, checks each hit with it, and corrects its aim.
  const listen = (r) => measure(render({ ...r, space: dry }, { cache })), whole = (r) => measure(render(r, { cache })), before = listen(start), wet = whole(start);
  const wish = Object.fromEntries(names.map((k) => [k, clamp(goals[k], ...LIMIT[k])])), aim = (d, w) => Object.fromEntries(names.map((k) => [k, clamp(k === 'low' || k === 'noise' ? d[k] + wish[k] - w[k] : d[k] * wish[k] / w[k], ...LIMIT[k])]));
  // The echo can't be tuned away. So the layers are never pushed much further than what was asked for, or a "shorter" cave would leave only clicks.
  const plain = aim(before, wet), within = (g) => Object.fromEntries(names.map((k) => [k, k === 'low' || k === 'noise' ? clamp(g[k], plain[k] - 0.15, plain[k] + 0.15) : clamp(g[k], plain[k] / 1.6, plain[k] * 1.6)]));
  const miss = (m, g) => sum(names, (k) => Math.min(400, STEP[k](m[k], g[k]) ** 2)), side = (m) => sum(Object.keys(STEP), (k) => (k in wish ? 0 : Math.min(6, 0.1 * STEP[k](m[k], before[k]) ** 2)));
  let goal = plain, size = 0.8, tries = 0, last = null, picks = [], corrections = 0, hit = false, end = false;
  // Moving every layer far down is an easy way to get darker, but a door is no longer a door then. Past nine semitones it costs more and more, unless the pitch is a goal.
  const bent = (r) => ('pitch' in wish ? 0 : r.layers.reduce((e, l, i) => e + ((l.pitch - start.layers[i].pitch) / 9) ** 4, 0) / Math.max(1, r.layers.length));
  const cost = (m, moved, r) => miss(m, goal) + side(m) + bent(r) + 0.015 * moved, first = miss(wet, wish), far = Math.max(1e-9, miss(before, goal));
  let best = { recipe: start, now: before, cost: cost(before, 0, start), moved: 0 }, sure = { recipe: start, after: wet, miss: first };
  const check = () => { const after = whole(best.recipe), m = miss(after, wish); if (m <= Math.max(sure.miss, enough)) sure = { recipe: best.recipe, after, miss: m }; return m < enough * 1.5 ? null : after; };
  return {
    before: wet, goal: wish, get tries() { return tries; },
    get done() { return first < 0.01 || end || corrections > 10 || (hit && (tries >= 70 || side(best.now) < 0.35)); },
    /** Rough share of the way there, cheap enough to ask after every step. */
    get progress() { return clamp(1 - Math.sqrt(miss(best.now, goal) / far), 0, 1); },
    step() {
      tries++; const r = fillRecipe(best.recipe), all = dials(r); if (!all.length) return; let moved = best.moved;
      if (last && rng() < 0.45) for (const [i, x] of last) { if (all[i]) { turn(all[i], x); moved += x * x; } } // keep going in a direction that worked
      else { last = null; const n = 1 + Math.floor(rng() * 4); picks = []; for (let j = 0; j < n; j++) { const i = Math.floor(rng() * (rng() < 0.35 ? 4 : all.length)), x = (rng() + rng() + rng() - 1.5) * 1.6 * size; turn(all[i], x); moved += x * x; picks.push([i, x]); } }
      const now = listen(r), e = cost(now, moved, r);
      if (!(e < best.cost - 1e-6)) { last = null; size = Math.max(0.12, size * 0.985); return; }
      best = { recipe: r, now, cost: e, moved }; last = last || picks; size = Math.min(1.6, size * 1.25);
      if (miss(now, goal) < enough) { const off = check(); hit = !off; if (off) { corrections++; const next = within(aim(now, off)); end = names.every((k) => Math.abs(next[k] - goal[k]) < 1e-3 * Math.abs(goal[k])); goal = next; best.cost = cost(now, moved, r); } }
    },
    /** The result: { recipe, before, after, goal, closeness, tries, echo }. echo: the place, not the layers, keeps it from getting shorter. */
    finish() {
      if (best.recipe !== sure.recipe) check(); const closeness = first < 0.01 ? 1 : clamp(1 - Math.sqrt(sure.miss / first), 0, 1);
      return { recipe: sure.recipe, before: wet, after: sure.after, goal: wish, closeness, tries, changed: sure.recipe !== start, echo: 'length' in wish && closeness < 0.6 && start.space.place !== 'none' && wish.length < wet.length };
    },
  };
}
export function autoTune(recipe, goals, { tries = 250, seed = 1 } = {}) { const t = tuner(recipe, goals, { seed }); while (t.tries < tries && !t.done) t.step(); return t.finish(); }

// ---------- versions and taste
export const emptyTaste = () => ({ picks: 0, lean: { brightness: 0, length: 0, attack: 0, low: 0, noise: 0, pitch: 0 } });
/** Learns from one choice: which way the chosen version differs from the ones passed over. */
export function learnTaste(taste, chosen, others) {
  const t = { picks: (taste?.picks || 0) + 1, lean: { ...emptyTaste().lean, ...taste?.lean } }; if (!others.length) return t;
  for (const k in t.lean) { const d = others.reduce((s, o) => s + clamp(STEP[k](chosen[k], o[k]), -4, 4), 0) / others.length; t.lean[k] = +(t.lean[k] * 0.8 + d * 0.2).toFixed(3); } return t;
}
const LEAN = { brightness: ['darker', 'brighter'], length: ['shorter', 'longer'], attack: ['sharper starts', 'softer starts'], low: ['less bass', 'more bass'], noise: ['cleaner', 'grittier'], pitch: ['deeper', 'higher'] };
export const tasteWords = (t) => (t?.picks >= 3 ? Object.entries(t.lean).filter(([k, v]) => LEAN[k] && Math.abs(v) > 0.3).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3).map(([k, v]) => LEAN[k][v > 0 ? 1 : 0]) : []);

/** Different versions of a sound, leaning toward the taste. A generator, so a page can stay responsive. Ends with the list. */
export function* variants(recipe, { count = 8, amount = 0.5, seed = 1, taste = null } = {}) {
  const base = fillRecipe(recipe), rng = makeRng(seed), now = measure(render(base)), pool = [];
  for (let i = 0; i < Math.ceil(count * 1.6); i++) {
    const r = mutateRecipe(base, amount * (0.5 + rng()), Math.floor(rng() * 1e9)); let shift = rng.bi() * 6 * amount;
    if (rng() < 0.5) shift = 0; for (const l of r.layers) { if (l.locked) continue; l.gain = +clamp(l.gain + rng.bi() * 6 * amount, -40, 12).toFixed(1); l.pitch = +clamp(l.pitch + shift, -48, 48).toFixed(1); }
    const free = r.layers.filter((l) => !l.locked && !l.mute); if (free.length > 2 && rng() < 0.25 * amount * 2) free[1 + Math.floor(rng() * (free.length - 1))].gain -= 9;
    r.seed = r.layers.some((l) => l.locked) ? r.seed : 1 + Math.floor(rng() * 9998);
    const sound = render(r); if (peakOf(sound.left) < 1e-4) continue;
    const m = measure(sound); let score = rng() * 1.2; for (const k in STEP) score += clamp(STEP[k](m[k], now[k]), -4, 4) * (taste?.lean?.[k] || 0); pool.push({ recipe: r, sound, measure: m, score }); yield pool.length / Math.ceil(count * 1.6);
  }
  return pool.sort((a, b) => b.score - a.score).slice(0, count);
}
