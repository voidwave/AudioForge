import { METHODS } from './schema.js';
import { isCurve, clamp } from './dsp.js';

// Which settings a harder hit pushes, per method: [setting, kind, amount]. "x" doubles by amount octaves, "+" adds.
const PUSH = {
  osc: [['cutoff', 'x', 0.9]], noise: [['cutoff', 'x', 0.9], ['density', 'x', 0.8]],
  fm: [['index', 'x', 0.7], ['index2', 'x', 0.7]],
  modal: [['hardness', '+', 0.3], ['brightness', '+', 0.22], ['noise', '+', 0.12], ['decay', 'x', 0.35]],
  physical: [['brightness', '+', 0.25], ['force', '+', 0.2], ['decay', 'x', 0.3]],
  granular: [['density', 'x', 0.8], ['freq', 'x', 0.25]], additive: [['tilt', '+', -0.5], ['ring', 'x', 0.3]], retro: [], recording: [],
};
const TIMES = { modal: ['decay', 'scrapeTime'], physical: ['decay', 'bubble'], additive: ['ring'], retro: ['jumpTime'] };
const tidy = (v) => +v.toPrecision(4);
const each = (v, fn) => (isCurve(v) ? { ...v, points: v.points.map(([t, y]) => [t, fn(y)]) } : fn(v));

/** Turns up (k above 0) or down everything that makes a layer brighter and busier. Changes l. */
export function pushTone(l, k) {
  const defs = METHODS[l.method].params;
  for (const [name, how, amount] of PUSH[l.method]) { const d = defs[name]; l.params[name] = each(l.params[name], (y) => tidy(clamp(how === 'x' ? y * Math.pow(2, k * amount) : y + (y || amount > 0.15 ? k * amount : 0), d.min, d.max))); }
}
/**
 * Makes everything about a layer that takes time last longer or shorter: envelope, ringing, glides, repeats, cuts and its start. Changes l.
 * A recording can only do that like a tape: it plays slower or faster, and its pitch goes with it. Its cut stays, being in its own seconds.
 */
export function stretchTime(l, by) {
  const tape = !!METHODS[l.method].recorded; if (tape) l.params.speed = tidy(l.params.speed / by);
  const defs = METHODS[l.method].params, warp = (o) => { for (const n of Object.keys(o)) if (isCurve(o[n])) o[n] = { ...o[n], points: o[n].points.map(([t, y]) => [tidy(t * by), y]) }; };
  for (const t of ['attack', 'hold', 'decay', 'sustainTime', 'release']) l.env[t] = tidy(l.env[t] * by);
  for (const t of TIMES[l.method] || []) l.params[t] = tidy(clamp(l.params[t] * by, defs[t].min, defs[t].max));
  warp(l.params); l.effects = l.effects.map((e) => { const c = { ...e }; warp(c); return c; }); l.repeat.interval = tidy(clamp(l.repeat.interval * by, 0.005, 4));
  l.start = +(l.start * by).toFixed(5); if (l.trim) for (const t of Object.keys(l.trim)) if (!(tape && (t === 'from' || t === 'to'))) l.trim[t] = +(l.trim[t] * by).toFixed(5); // rounded alike, so a cut leaves the rest in place
}

/**
 * Applies force and size to every layer at once and returns a new filled recipe.
 * quieter: dB to take off the final level, because a gentle hit should stay gentle after normalising.
 */
export function applyPerform(R, extraForce = 0) {
  const force = clamp(R.perform.force + extraForce, 0, 1), f = (force - 0.5) * 2, s = (clamp(R.perform.size, 0, 1) - 0.5) * 2;
  if (!f && !s) return { recipe: R, quieter: 0 };
  const stretch = R.master.loop ? 1 : Math.pow(2, s * 0.7);
  const layers = R.layers.map((l0) => {
    const l = { ...l0, params: { ...l0.params }, env: { ...l0.env }, repeat: { ...l0.repeat }, trim: { ...l0.trim } }, k = f * clamp(l.link, 0, 2);
    if (k) {
      pushTone(l, k); l.gain += k * 10; l.env.decay *= Math.pow(2, k * 0.35); l.env.attack *= Math.pow(2, -k * 0.6);
      l.effects = l.effects.map((e) => (e.type === 'drive' ? { ...e, amount: each(e.amount, (y) => clamp(y + 7 * k, 0, 48)) } : e));
    }
    if (s) { if (!METHODS[l.method].recorded) l.pitch -= 12 * s; if (stretch !== 1) stretchTime(l, stretch); } // a larger recording drops in pitch by playing slower
    return l;
  });
  const master = R.master.duration > 0 && stretch !== 1 ? { ...R.master, duration: R.master.duration * stretch } : R.master;
  return { recipe: { ...R, master, layers }, quieter: Math.min(0, f) * 16 };
}
