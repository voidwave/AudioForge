// Building blocks: physical controls (material, size, roughness...) in, linked layers out.
// Layers are always written into the recipe, so everything stays editable. When a control moves later,
// rebuild() works out what it would have generated before and after, and keeps anything changed by hand.
import { PARTS, SUSTAINED } from './schema.js';
import { createLayer, createPart, createRecipe, createEffect, fillRecipe, validateRecipe } from './recipe.js';
import { clamp } from './dsp.js';

const mixv = (a, b, t) => a + (b - a) * t;                      // linear blend
const geo = (a, b, t) => a * Math.pow(b / a, clamp(t, 0, 1));   // equal steps per octave
const lv = (x, top = 0, range = 26) => +(top - range * Math.pow(1 - clamp(x, 0, 1), 1.4)).toFixed(1); // 0..1 amount to dB
const c = (curve, ...points) => ({ curve, points: points.map(([t, v]) => [+t.toFixed(4), +v.toPrecision(4)]) });

// modal pattern, pitch of a medium object, ring, damping of highs, modes, brightness, contact noise Hz, noise, thump level dB
const SOLID = {
  metal: ['metal', 640, 1.9, 0.6, 16, 0.72, 5200, 0.2, -13], 'sheet metal': ['plate', 190, 1.7, 0.55, 34, 0.74, 4600, 0.3, -8], wood: ['wood', 330, 0.95, 1, 9, 0.5, 2000, 0.3, -5],
  'hollow wood': ['wood', 165, 1.7, 0.9, 12, 0.42, 1300, 0.25, -2], stone: ['stone', 560, 0.9, 0.9, 10, 0.55, 3000, 0.5, -4], glass: ['glass', 1350, 1.1, 0.6, 12, 0.74, 7000, 0.2, -16],
  ceramic: ['glass', 980, 0.32, 0.9, 10, 0.62, 5200, 0.3, -10], plastic: ['plastic', 520, 1.5, 0.9, 8, 0.45, 2400, 0.25, -8], ice: ['glass', 1700, 0.28, 0.8, 10, 0.66, 6200, 0.45, -10],
  rubber: ['membrane', 140, 0.3, 1.8, 5, 0.12, 500, 0.1, -2], flesh: ['membrane', 120, 0.16, 2.2, 4, 0.08, 620, 0.35, 0], dirt: ['stone', 150, 0.6, 1.8, 5, 0.12, 750, 0.6, 0], drum: ['membrane', 125, 1.7, 0.9, 12, 0.35, 1500, 0.2, -3], bone: ['plastic', 760, 1, 0.8, 8, 0.55, 2900, 0.45, -8],
};
const STRIKER = { soft: [0.28, 0.35, -5], wood: [0.62, 0.8, -5], metal: [0.96, 1.5, -2], stone: [0.85, 1.15, -1] }; // hardness, noise pitch, noise level
const octaves = (size, range = 4.4) => Math.pow(2, -(size - 0.5) * range);

const L = (id, name, method, o) => { const base = createLayer(method, id); return { ...base, name, ...o, params: { ...base.params, ...o.params }, env: { ...base.env, ...o.env }, effects: (o.effects || []).map(([type, p]) => ({ ...createEffect(type), ...p })) }; };
const sustain = (len, loop, fade = 0.3) => (loop ? { attack: 0, hold: +(loop.duration + loop.crossfade + 0.1).toFixed(3), decay: 0.1 } : { attack: Math.min(fade, len * 0.25), hold: +(len * 0.55).toFixed(3), decay: +(len * 0.45).toFixed(3), curve: 2 });

const BUILD = {
  impact(p) {
    const [mat, f0, ring, damp, modes, bri, nHz, nLv, thump] = SOLID[p.material], [hard, nk, nDb] = STRIKER[p.striker], k = octaves(p.size), big = Math.pow(2, (p.size - 0.5) * 2.2), free = geo(0.08, 6, p.ring), T = clamp(ring * big * free, 0.02, 10);
    const real = T * { metal: 1, plate: 1, wood: 0.25, glass: 0.9, stone: 0.15, plastic: 0.12, membrane: 0.5 }[mat], out = [
      L('contact', 'Contact', 'noise', { gain: nDb, params: { color: 'white', filter: 'bandpass', cutoff: clamp(nHz * nk * Math.pow(k, 0.35), 200, 12000), resonance: 0.08 }, env: { attack: 0, hold: 0.002 * big, decay: geo(0.02, 0.07, p.size) } }),
      L('ring', `${p.material[0].toUpperCase()}${p.material.slice(1)} ring`, 'modal', { gain: 0, params: { material: mat, freq: clamp(f0 * k, 25, 6000), decay: T, damping: damp, modes, brightness: clamp(bri * (0.55 + hard * 0.5), 0, 1), irregular: 0.22, hardness: hard, noise: nLv }, env: { hold: clamp(real * 0.8, 0.05, 4), decay: clamp(real * 0.35, 0.04, 2) } }),
    ];
    if (p.weight > 0) { const f = clamp(95 * Math.pow(k, 0.5), 34, 260); out.push(L('body', 'Weight', 'osc', { gain: lv(p.weight, thump + 5, 24), params: { wave: 'sine', freq: c('exp', [0, f * 1.9], [0.05 * big, f]) }, env: { attack: 0.001, hold: 0.012 * big, decay: clamp(0.14 * big, 0.04, 0.7) }, effects: [['drive', { amount: 4 }]] })); }
    if (p.rattle > 0) out.push(L('rattle', 'Rattle', 'modal', { gain: lv(p.rattle, -6, 20), start: 0.03, params: { material: mat, freq: clamp(f0 * k * 2.3, 60, 7000), decay: clamp(T * 0.3, 0.02, 1), damping: damp, modes: 8, brightness: bri, irregular: 0.7, hardness: 0.9, noise: 0.5 }, env: { hold: 0.05, decay: 0.05 }, repeat: { ...R0, count: Math.round(3 + p.rattle * 12), interval: 0.038 * Math.sqrt(big), speedup: 1.06, gainStep: -1.4, jitter: 0.75 } }));
    return out;
  },
  scrape(p, loop) {
    const [mat, f0, , damp, modes, bri, nHz] = SOLID[p.material], k = octaves(p.size), T = p.length;
    return [
      L('grind', 'Grind', 'modal', { params: { material: mat, freq: clamp(f0 * k * 1.3, 40, 6000), exciter: 'scrape', scrapeTime: loop ? 10 : T, roughness: p.roughness, brightness: clamp(bri + (p.pressure - 0.5) * 0.4, 0, 1), damping: damp, modes, irregular: 0.45, decay: 0.12 + p.pressure * 0.5 }, env: { ...sustain(T, loop, 0.08), curve: 2 }, mods: [{ param: 'freq', wave: 'random', rate: 5, depth: 0.05 }] }),
      L('grit', 'Grit', 'granular', { gain: lv(0.35 + p.roughness * 0.65, 3), params: { source: 'click', freq: clamp(nHz * Math.pow(k, 0.3), 300, 9000), spread: 22, tone: 0.25, density: geo(600, 70, p.roughness), size: geo(4, 16, p.roughness), shape: 'percussive', width: 0.25 }, env: sustain(T, loop, 0.06) }),
      ...(p.pressure > 0.55 ? [L('screech', 'Screech', 'physical', { gain: lv((p.pressure - 0.55) / 0.45, -5), params: { model: 'bowed', freq: c('smooth', [0, f0 * k * 2.1], [T * 0.4, f0 * k * 2.9], [T, f0 * k * 2.3]), force: 0.75, noise: 0.5, brightness: 0.75 }, env: sustain(T, loop, 0.1) })] : []),
    ];
  },
  roll(p, loop) {
    const [mat, f0, , damp, modes, bri] = SOLID[p.material], k = octaves(p.size), T = p.length, turn = geo(1.2, 9, p.speed) * Math.pow(k, 0.35), slow = loop ? 0 : p.slowing, end = 1 - 0.75 * slow, env = sustain(T, loop, 0.12), rate = c('linear', [0, turn], [T, turn * end]);
    const n = Math.round(clamp(T * turn * 1.6 * (1 - slow * 0.35), 3, 60));
    return [
      L('rumble', 'Rumble', 'noise', { gain: -2, params: { color: 'brown', width: 0.2, filter: 'lowpass', cutoff: c('exp', [0, clamp(420 * Math.pow(k, 0.6) * (0.6 + p.speed), 70, 3000)], [T, clamp(420 * Math.pow(k, 0.6) * (0.6 + p.speed) * end, 50, 3000)]), resonance: 0.2 }, env, effects: [['tremolo', { rate, depth: 0.55 }], ['filter', { mode: 'highpass', cutoff: 45 }]] }),
      L('surface', 'Surface contact', 'modal', { gain: -5, params: { material: mat, freq: clamp(f0 * k, 30, 5000), exciter: 'scrape', scrapeTime: 10, roughness: 0.35 + p.bumps * 0.6, brightness: bri * 0.7, damping: damp, modes, irregular: 0.4, decay: 0.2 }, env, effects: [['tremolo', { rate, depth: 0.7 }]] }),
      ...(p.bumps > 0 && !loop ? [L('bumps', 'Bumps', 'modal', { gain: lv(p.bumps, 0, 20), params: { material: mat, freq: clamp(f0 * k * 0.9, 30, 5000), decay: 0.3, damping: damp, modes, brightness: bri * 0.8, irregular: 0.6, hardness: 0.65, noise: 0.35 }, env: { hold: 0.12, decay: 0.1 }, repeat: { ...R0, count: n, interval: +(T * 0.95 / n).toFixed(4), jitter: 0.9, gainStep: -slow * 9 / n } })] : []),
      ...(p.bumps > 0 && loop ? [L('bumps', 'Bumps', 'granular', { gain: lv(p.bumps, 0, 20), params: { source: 'click', freq: clamp(f0 * k * 1.2, 60, 6000), spread: 14, tone: 0.75, density: turn * 1.6, size: 90, shape: 'percussive', levelSpread: 0.8, width: 0.2 }, env })] : []),
    ];
  },
  break(p) {
    const [mat, f0, ring, damp, modes, bri, nHz, , thump] = SOLID[p.material], k = octaves(p.size, 3.2), T = geo(0.25, 2.6, p.settle) * (0.7 + p.size * 0.6), n = Math.round(geo(3, 34, p.pieces)), dull = ['wood', 'stone', 'bone', 'plastic'].includes(p.material);
    return [
      L('snap', 'Snap', 'noise', { gain: 0, params: { filter: dull ? 'bandpass' : 'highpass', cutoff: clamp(nHz * 0.7 * Math.pow(k, 0.3), 300, 8000), resonance: 0.05 }, env: { attack: 0, hold: 0.006, decay: 0.05 + p.size * 0.09 }, effects: [['drive', { amount: 8 }]] }),
      L('body', 'Body cracking', 'modal', { gain: -2, params: { material: mat, freq: clamp(f0 * k * 0.75, 40, 5000), decay: clamp(ring * 0.45, 0.05, 2), damping: damp, modes, brightness: bri, irregular: 0.8, hardness: 1, noise: 0.5 }, env: { hold: 0.2, decay: 0.12 }, repeat: { ...R0, count: dull ? 4 : 2, interval: 0.024, speedup: 1.4, gainStep: -3, jitter: 0.8 } }),
      L('pieces', 'Falling pieces', 'modal', { gain: lv(0.3 + p.pieces * 0.7, 0), start: 0.03, params: { material: mat, freq: clamp(f0 * k * 2, 80, 7500), decay: clamp(ring * 0.4, 0.04, 1.2), damping: damp, modes: 8, brightness: bri, irregular: 1, hardness: 0.95, noise: 0.3 }, env: { hold: dull ? 0.07 : 0.2, decay: 0.09 }, repeat: { ...R0, count: n, interval: +clamp(T * 0.075 / (Math.pow(1.075, n) - 1), 0.006, 0.6).toFixed(4), speedup: 1.075, pitchStep: 0, gainStep: +(-15 / n).toFixed(2), jitter: 1 } }),
      L('dust', dull ? 'Splinters and dust' : 'Tinkling', 'granular', { gain: lv(p.pieces, -4, 22), start: 0.02, params: { source: 'click', freq: clamp(nHz * (dull ? 0.7 : 0.95), 400, 9000), spread: 26, tone: dull ? 0.25 : 0.88, density: c('exp', [0, geo(40, 420, p.pieces)], [T, 6]), size: dull ? 12 : 48, shape: 'percussive', width: 0.9 }, env: { attack: 0.004, hold: +(T * 0.2).toFixed(3), decay: +(T * 0.8).toFixed(3), curve: 3 } }),
      ...(p.size > 0.35 ? [L('thud', 'Thud', 'osc', { gain: lv(p.size, thump + 6, 22), params: { wave: 'sine', freq: c('exp', [0, 170 * Math.sqrt(k)], [0.09, 62 * Math.sqrt(k)]) }, env: { hold: 0.02, decay: 0.2 } })] : []),
    ];
  },
  splash(p) {
    const [pitch, slow, wet] = { water: [1, 1, 1], mud: [0.5, 1.5, 0.35], slime: [0.62, 1.9, 0.25], lava: [0.36, 2.4, 0.3] }[p.liquid], k = octaves(p.size, 3), T = (0.35 + p.size * 0.9) * Math.sqrt(slow), thick = p.liquid !== 'water', out = [
      L('slap', 'Surface slap', 'noise', { gain: -2, params: { color: 'pink', width: 0.5, filter: 'bandpass', cutoff: c('exp', [0, 2300 * pitch * Math.sqrt(k)], [T * 0.6, 700 * pitch * Math.sqrt(k)]), resonance: 0.08 }, env: { attack: 0.002, hold: 0.02 + p.size * 0.04, decay: T * 0.7 } }),
      L('plunge', 'Plunge', 'physical', { gain: 0, start: 0.015, params: { model: 'liquid', freq: c('exp', [0, clamp(300 * k * pitch, 25, 3000)], [T, clamp(560 * k * pitch, 30, 4000)]), rate: c('exp', [0, thick ? 22 : 55], [T, thick ? 4 : 9]), bubble: clamp(0.07 * slow / Math.sqrt(k), 0.01, 0.5), rise: thick ? 1.6 : 0.8, irregular: 0.6 }, env: { attack: 0.003, hold: T * 0.35, decay: T * 0.8 } }),
    ];
    if (p.spray > 0) out.push(L('spray', 'Spray', 'granular', { gain: lv(p.spray, -5) - (1 - wet) * 9, start: 0.06, params: { source: 'sine', freq: 2700 * pitch, spread: 24, density: c('exp', [0, geo(30, 260, p.spray)], [T * 1.3, 8]), size: 13 * slow, shape: 'percussive', width: 1 }, env: { attack: 0.03, hold: T * 0.3, decay: T } }));
    if (p.bubbles > 0) out.push(L('bubbles', 'Bubbles', 'physical', { gain: lv(p.bubbles, -5), start: +(T * 0.35).toFixed(3), params: { model: 'liquid', freq: clamp(620 * k * pitch, 40, 3000), rate: c('exp', [0, 26 / slow], [T * 1.4, 5 / slow]), bubble: clamp(0.045 * slow, 0.01, 0.5), rise: 1, irregular: 0.8 }, env: { attack: 0.08, hold: T * 0.4, decay: T } }));
    return out;
  },
  whoosh(p) {
    const T = geo(1.5, 0.13, p.speed), k = octaves(p.size, 2.6), top = clamp(geo(700, 5200, p.speed) * k * (0.75 + p.edge * 0.7), 150, 12000), peak = +(T * 0.42).toFixed(4), env = { attack: peak, hold: 0.01, decay: +(T * 0.58).toFixed(4), curve: 3 }, pass = p.pass > 0 ? [['tremolo', { mode: 'pan', rate: +(0.5 / T).toPrecision(3), depth: p.pass }]] : [];
    return [
      L('air', 'Air', 'noise', { params: { color: 'pink', width: 0.3 * (1 - p.pass), filter: 'bandpass', cutoff: c('smooth', [0, top * 0.18], [peak, top], [T, top * 0.2]), resonance: 0.18 + p.edge * 0.3 }, env, effects: pass }),
      ...(p.size > 0.42 ? [L('push', 'Air pressure', 'noise', { gain: lv(p.size, 2), params: { color: 'brown', filter: 'lowpass', cutoff: c('smooth', [0, 90], [peak, 520 * k], [T, 90]) }, env, effects: [['filter', { mode: 'highpass', cutoff: 50 }]] })] : []),
      ...(p.edge > 0.15 ? [L('edge', 'Edge whistle', 'physical', { gain: lv(p.edge, -7, 24), params: { model: 'pipe', freq: c('smooth', [0, top * 0.3], [peak, top * 0.52], [T, top * 0.32]), force: 0.62, noise: 0.85, brightness: 0.35 }, env, effects: pass })] : []),
    ];
  },
  blast(p) {
    const k = octaves(p.size, 3), T = geo(0.18, 3.4, p.size), out = [
      L('punch', 'Punch', 'osc', { gain: 0, params: { wave: 'sine', freq: c('exp', [0, clamp(190 * Math.sqrt(k), 60, 500)], [0.1 + T * 0.12, clamp(48 * Math.pow(k, 0.35), 30, 120)]) }, env: { attack: 0.001, hold: 0.03 + T * 0.03, decay: 0.12 + T * 0.32 }, effects: [['drive', { amount: 9 }]] }),
      L('blast', 'Blast', 'noise', { gain: -1, params: { color: 'pink', width: 0.45, filter: 'lowpass', cutoff: c('exp', [0, 7000], [T * 0.12, 1500 * Math.sqrt(k)], [T, 160]), resonance: 0.12 }, env: { attack: 0.001, hold: 0.02 + T * 0.04, decay: T * 0.75, curve: 5 }, effects: [['drive', { amount: 13 }]] }),
    ];
    if (p.crack > 0) out.unshift(L('crack', 'Crack', 'noise', { gain: lv(p.crack, 2, 20), params: { filter: 'bandpass', cutoff: c('exp', [0, 5600], [0.06, 1500]), resonance: 0.05 }, env: { attack: 0, hold: 0.006, decay: 0.05 + p.size * 0.08 }, effects: [['drive', { shape: 'hard', amount: 16 }]] }));
    if (p.fire > 0) out.push(L('fire', 'Fire', 'noise', { gain: lv(p.fire, -4), start: 0.03, params: { color: 'brown', width: 0.6, filter: 'lowpass', cutoff: c('exp', [0, 1400], [T, 200]), resonance: 0.2 }, env: { attack: T * 0.06, hold: T * 0.2, decay: T * 0.9, curve: 3 }, mods: [{ param: 'cutoff', wave: 'random', rate: 11, depth: 0.45 }], effects: [['drive', { amount: 8 }], ['filter', { mode: 'highpass', cutoff: 38 }]] }));
    if (p.debris > 0) out.push(L('debris', 'Debris', 'granular', { gain: lv(p.debris, 7), start: +(0.08 + T * 0.1).toFixed(3), params: { source: 'click', freq: 1400, spread: 32, tone: 0.5, density: c('exp', [0, geo(20, 170, p.debris)], [T * 1.1, 5]), size: 24, shape: 'percussive', width: 0.9 }, env: { attack: 0.05, hold: T * 0.35, decay: T * 0.8 } }));
    return out;
  },
  step(p) {
    // grains: Hz, per second, ms, tone, level. thud: Hz, level. solid: material, Hz, ring, level
    const S = { wood: [1500, 60, 7, 0.3, -20, 105, -1, 'wood', 190, 1.1, -2], stone: [3300, 220, 5, 0.2, -12, 95, -6, 'stone', 720, 0.6, -4], gravel: [2100, 850, 9, 0.42, 0, 110, -9, 'stone', 640, 0.5, -8], snow: [950, 1500, 20, 0.45, 0, 90, -11, null], metal: [4200, 80, 6, 0.4, -18, 90, -9, 'plate', 270, 0.75, 0], grass: [4600, 750, 14, 0.12, -1, 85, -7, null], leaves: [5200, 520, 7, 0.3, 0, 85, -12, null], mud: [520, 160, 34, 0.4, -4, 78, -3, null], sand: [2900, 1900, 11, 0.06, 0, 80, -9, null], water: [1700, 420, 12, 0.5, -5, 80, -9, null], carpet: [700, 300, 12, 0.05, -9, 78, 0, null] }[p.surface];
    const [hard, tone] = { boot: [0.62, 1], shoe: [0.8, 1.2], bare: [0.25, 0.7], armour: [0.7, 1] }[p.shoe], k = octaves(p.size, 2.4), gap = mixv(0.0, 0.17, p.drag), T = 0.16 + p.drag * 0.2 + p.size * 0.06, two = p.drag > 0.12, d = S[1];
    const swell = two ? c('linear', [0, d], [gap * 0.45, d * 0.25], [gap, d * 0.85], [T, d * 0.07]) : c('linear', [0, d], [T, d * 0.07]), hits = two ? { ...R0, count: 2, interval: +gap.toFixed(3), gainStep: -4, pitchStep: 2, jitter: 0.25 } : R0, out = [];
    out.push(L('crunch', { snow: 'Snow crunch', mud: 'Squelch', water: 'Water' }[p.surface] || 'Surface', 'granular', { gain: S[4], params: { source: 'click', freq: clamp(S[0] * tone * Math.pow(k, 0.4), 200, 9000), spread: 24, tone: S[3], density: swell, size: S[2], shape: p.surface === 'snow' || p.surface === 'mud' ? 'smooth' : 'percussive', width: 0.3 }, env: { attack: 0.003, hold: +(T * 0.45).toFixed(3), decay: +(T * 0.75).toFixed(3), curve: 3 } }));
    out.push(L('thud', 'Weight', 'osc', { gain: S[6] + (p.size - 0.5) * 14 - (1 - hard) * 2, params: { wave: 'sine', freq: c('exp', [0, S[5] * k * 1.35], [0.05, S[5] * k * 0.7]) }, env: { attack: 0.002, hold: 0.008, decay: 0.07 + p.size * 0.06 }, repeat: hits }));
    if (S[7]) out.push(L('solid', 'Floor', 'modal', { gain: S[10] - (1 - hard) * 8, params: { material: S[7], freq: clamp(S[8] * Math.pow(k, 0.5) * tone, 40, 5000), decay: S[9], hardness: hard, noise: 0.35, irregular: 0.45, modes: 12, brightness: 0.4 + hard * 0.3 }, env: { hold: 0.13, decay: 0.09 }, repeat: hits }));
    if (['water', 'mud'].includes(p.surface)) out.push(L('wet', 'Wet', 'physical', { gain: -2, start: 0.01, params: { model: 'liquid', freq: (p.surface === 'mud' ? 260 : 620) * k, rate: p.surface === 'mud' ? 30 : 60, bubble: 0.035, rise: 1.3, irregular: 0.7 }, env: { attack: 0.004, hold: T * 0.4, decay: T } }));
    if (p.shoe === 'armour') out.push(L('armour', 'Armour', 'modal', { gain: -6, start: 0.015, params: { material: 'metal', freq: 1700 * k, decay: 0.45, modes: 9, irregular: 0.9, hardness: 0.9, noise: 0.3 }, env: { hold: 0.16, decay: 0.1 }, repeat: { ...R0, count: 5, interval: 0.034, gainStep: -2, jitter: 1 } }));
    return out;
  },
  burn(p, loop) {
    const k = octaves(p.size, 3), env = sustain(p.length, loop, 0.4), out = [L('roar', 'Low roar', 'noise', { gain: -8 + p.size * 7, params: { color: 'brown', width: 0.55, filter: 'lowpass', cutoff: clamp(430 * Math.sqrt(k), 120, 1600) }, env, mods: [{ param: 'cutoff', wave: 'random', rate: +(2.6 * Math.sqrt(k)).toFixed(3), depth: 0.5 }, { param: 'level', wave: 'random', rate: +(2.6 * Math.sqrt(k)).toFixed(3), depth: 0.55 }], effects: [['filter', { mode: 'highpass', cutoff: 60 }]] })];
    if (p.hiss > 0) out.push(L('hiss', 'Hiss', 'noise', { gain: lv(p.hiss, -13), params: { color: 'pink', width: 0.8, filter: 'bandpass', cutoff: 3300 }, env, mods: [{ param: 'cutoff', wave: 'random', rate: 4, depth: 0.35 }] }));
    if (p.crackle > 0) out.push(L('crackle', 'Crackle', 'granular', { gain: lv(p.crackle, 1), params: { source: 'click', freq: 2500, spread: 34, tone: 0.45, density: geo(3, 38, p.crackle), size: 11, sizeSpread: 0.9, levelSpread: 0.95, shape: 'percussive', width: 0.8 }, env }), L('pops', 'Wood pops', 'granular', { gain: lv(p.crackle, -3), params: { source: 'click', freq: 640 * Math.sqrt(k), spread: 18, tone: 0.6, density: geo(0.6, 4, p.crackle), size: 45, levelSpread: 0.8, shape: 'percussive', width: 0.5 }, env }));
    return out;
  },
  wind(p, loop) {
    const env = sustain(p.length, loop, 0.9), f = geo(260, 950, p.strength), gust = (rate, k) => { const r = +(rate * (0.5 + p.gusts)).toFixed(3); return [{ param: 'cutoff', wave: 'random', rate: r, depth: +((0.12 + p.gusts * 0.55) * k).toFixed(3) }, { param: 'level', wave: 'random', rate: r, depth: +(p.gusts * 0.95).toFixed(3) }]; }, out = [
      L('air', 'Moving air', 'noise', { gain: 0, params: { color: 'pink', width: 0.7, filter: 'bandpass', cutoff: f, resonance: 0.12 }, env, mods: gust(0.55, 1) }),
      L('low', 'Low push', 'noise', { gain: lv(p.strength, -3), params: { color: 'brown', width: 0.5, filter: 'lowpass', cutoff: f * 0.45 }, env, mods: gust(0.8, 0.8), effects: [['filter', { mode: 'highpass', cutoff: 45 }]] }),
      L('leaves', 'High air', 'noise', { gain: lv(p.strength, -12), params: { color: 'white', width: 0.9, filter: 'bandpass', cutoff: f * 6, resonance: 0.05 }, env, mods: gust(0.9, 1) }),
    ];
    if (p.whistle > 0) out.push(L('whistle', 'Whistle', 'noise', { gain: lv(p.whistle, -4, 24), params: { color: 'pink', width: 0.3, filter: 'bandpass', cutoff: f * 1.6, resonance: 0.975 }, env, mods: gust(0.62, 0.35) }));
    return out;
  },
  creak(p, loop) {
    const k = octaves(p.size, 3), [f, b, d] = { wood: [560, 0.55, 0.5], metal: [1250, 0.8, 1.6], rope: [380, 0.3, 0.2] }[p.material], T = p.length, r = geo(9, 260, p.speed);
    return [
      L('creak', 'Creak', 'physical', { params: { model: 'creak', freq: c('smooth', [0, f * k], [T * 0.35, f * k * 1.4], [T * 0.65, f * k * 1.12], [T, f * k * 1.6]), rate: c('smooth', [0, r * 0.45], [T * 0.35, r * 1.3], [T * 0.65, r * 0.7], [T, r * 1.7]), irregular: 0.32, brightness: b, decay: d }, env: { ...sustain(T, loop, 0.1), curve: 2 } }),
      L('groan', p.material === 'metal' ? 'Squeal' : 'Groan', 'physical', { gain: -12 + p.speed * 6, params: { model: 'bowed', freq: c('smooth', [0, f * k * 0.18], [T * 0.5, f * k * 0.25], [T, f * k * 0.2]), force: 0.8, noise: 0.7, brightness: b * 0.7 }, env: sustain(T, loop, 0.25), effects: [['filter', { mode: 'bandpass', cutoff: clamp(f * k * 0.8, 60, 6000) }]] }),
    ];
  },
  rattle(p) {
    const [mat, f0, ring, damp, , bri] = SOLID[p.material], k = octaves(p.size), n = Math.round(geo(2, 46, p.amount)), T = p.length, piece = (id, name, f, gain, seedGap) => L(id, name, 'modal', { gain, params: { material: mat, freq: clamp(f0 * k * f, 40, 7500), decay: clamp(ring * 0.32, 0.03, 2), damping: damp, modes: 8, brightness: bri, irregular: 0.85, hardness: 0.92, noise: 0.35 }, env: { hold: 0.12, decay: 0.09 }, repeat: { ...R0, count: Math.max(1, Math.min(64, Math.round(n * seedGap))), interval: +(T / Math.max(1, n * seedGap)).toFixed(4), gainStep: +(-7 / (n * seedGap)).toFixed(2), jitter: 1 } });
    return [piece('pieces', 'Pieces', 1, 0, 1), piece('small', 'Smaller pieces', 1.62, -4, 0.75)];
  },
};
const R0 = { count: 1, interval: 0.1, speedup: 1, pitchStep: 0, gainStep: 0, jitter: 0 };

const round = (x) => (typeof x === 'number' ? (Number.isInteger(x) ? x : +x.toPrecision(4)) : Array.isArray(x) ? x.map(round) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, round(v)])) : x);

/** Layers for a list of parts. loop: { duration, crossfade } or null. */
const within = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => { const d = PARTS[p.kind].params[k]; return [k, d?.type === 'num' ? clamp(Number.isFinite(v) ? v : d.def, d.min, d.max) : v]; }));
export function buildParts(parts, loop = null) {
  return parts.map(within).flatMap((p) => BUILD[p.kind](p, SUSTAINED.includes(p.kind) || p.kind === 'scrape' || p.kind === 'creak' ? loop : null).map((l) => ({ ...round(l), id: `${p.id}_${l.id}`, part: p.id, gain: +clamp(l.gain + p.level, -60, 12).toFixed(1), start: +(l.start + p.start).toFixed(4) })));
}
const loopOf = (r) => (r.master.loop && r.master.duration > 0 ? { duration: r.master.duration, crossfade: Math.min(r.master.crossfade, r.master.duration) } : null);
const tidy = (layers) => fillRecipe({ layers }).layers;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && !x.points;
function merge(before, after, now) { // three-way: hand edits win over regenerated values
  if (same(now, before)) return after;
  if (isObj(before) && isObj(after) && isObj(now)) return Object.fromEntries([...new Set([...Object.keys(now), ...Object.keys(after)])].map((k) => [k, k in now ? (k in after ? merge(before[k], after[k], now[k]) : now[k]) : after[k]]).filter(([, v]) => v !== undefined));
  if (Array.isArray(before) && Array.isArray(after) && Array.isArray(now) && before.length === now.length && after.length === now.length && now.every((x, i) => isObj(x) && isObj(before[i]) && x.type === before[i].type && x.type === after[i].type)) return now.map((x, i) => merge(before[i], after[i], x));
  return now;
}

/**
 * Applies new parts (or loop settings) to a recipe. Locked layers, layers added by hand, deleted layers
 * and single values changed by hand all stay as they are.
 */
export function rebuild(recipe, parts, master = null) {
  const r = fillRecipe(recipe), next = fillRecipe({ ...r, parts: parts.map(within), master: master ? { ...r.master, ...master } : r.master });
  const old = new Map(tidy(buildParts(r.parts, loopOf(r))).map((l) => [l.id, l])), fresh = new Map(tidy(buildParts(next.parts, loopOf(next))).map((l) => [l.id, l])), kindOf = (list, id) => list.find((p) => p.id === id)?.kind;
  const out = [];
  for (const l of r.layers) {
    const a = old.get(l.id), b = fresh.get(l.id);
    if (l.locked || !l.part || !a) { out.push(l); fresh.delete(l.id); continue; }
    if (!b) continue; // no longer part of this sound
    out.push(kindOf(r.parts, l.part) === kindOf(next.parts, l.part) ? merge(a, b, l) : b); fresh.delete(l.id);
  }
  for (const [id, l] of fresh) if (!old.has(id)) { let at = -1; out.forEach((x, i) => { if (x.part === l.part) at = i; }); out.splice(at < 0 ? out.length : at + 1, 0, l); }
  return { ...next, layers: out };
}

/** A complete recipe from parts: makeEvent('slam', [{ kind: 'impact', material: 'wood' }], { space: { place: 'room' } }) */
export function makeEvent(name, parts, { description = '', space, perform, master, variation } = {}) {
  const used = {}, list = parts.map((p) => { const id = p.id || (used[p.kind] = (used[p.kind] || 0) + 1, used[p.kind] > 1 ? `${p.kind}${used[p.kind]}` : p.kind); return within({ ...createPart(p.kind, id), ...p, id }); });
  const r = fillRecipe({ ...createRecipe(name), description, parts: list, space, perform: { natural: 0.35, ...perform }, master, variation });
  return { ...r, layers: tidy(buildParts(r.parts, loopOf(r))) };
}
/** A recipe from text, such as the answer of an AI: with or without a code fence, and with layers or only the blocks they come from. Throws with what is wrong. */
export function readRecipe(text) {
  const r = JSON.parse(text.replace(/^\s*```\w*\n|```\s*$/g, '')), only = !r?.layers?.length && r?.parts?.length > 0, c = validateRecipe(only ? { ...r, layers: [] } : r); if (c.errors.length) throw new Error(c.errors.slice(0, 6).join('\n'));
  const o = { ...createRecipe(), ...r }; if (!only) return fillRecipe(o); const { parts, layers, perform } = makeEvent(o.name, r.parts, r); return fillRecipe({ ...o, parts, layers, perform }); // in the usual order
}

const VARIES = ['surface', 'material', 'liquid'], variesBy = (p) => VARIES.find((k) => k in PARTS[p.kind].params);
/** What a family changes: the main part (loudest and largest unless named), and parts made of the same thing. */
export function familyOf(recipe, partId = null) {
  const r = fillRecipe(recipe), able = r.parts.filter(variesBy), weight = (p) => p.level + (p.size ?? 0.5) * 12;
  const main = partId ? able.find((p) => p.id === partId) : [...able].sort((a, b) => weight(b) - weight(a))[0]; if (!main) return null;
  const key = variesBy(main); return { part: main.id, key, now: main[key], options: PARTS[main.kind].params[key].options, choices: able.map((p) => p.id), together: able.filter((p) => p !== main && p[key] === main[key]).map((p) => p.id) };
}
/** The same sound in other materials, keeping hand edits. Returns [{ option, recipe }]. */
export function family(recipe, options, partId = null) {
  const r = fillRecipe(recipe), f = familyOf(r, partId); if (!f) throw new Error('A family needs a part with a material, surface or liquid.');
  return options.map((option) => {
    if (!f.options.includes(option)) throw new Error(`"${option}" is not a ${f.key} for "${f.part}". Known: ${f.options.join(', ')}.`);
    const moves = (p) => p.id === f.part || (f.together.includes(p.id) && PARTS[p.kind].params[f.key].options.includes(option));
    const out = rebuild(r, r.parts.map((p) => (moves(p) ? { ...p, [f.key]: option } : p))); out.name = `${r.name}_${option.replace(/\W+/g, '_')}`; return { option, recipe: out };
  });
}

const E = (label, parts, o) => ({ label, parts, ...o });
export const EVENT_PRESETS = {
  door_slam: E('Door slam', [{ id: 'latch', kind: 'impact', material: 'metal', striker: 'metal', size: 0.22, ring: 0.25, weight: 0, level: -3 }, { id: 'door', kind: 'impact', material: 'hollow wood', size: 0.72, ring: 0.4, weight: 0.9, start: 0.018 }, { id: 'frame', kind: 'rattle', material: 'wood', size: 0.4, amount: 0.25, length: 0.3, start: 0.06, level: -7 }], { space: { place: 'room', distance: 3 } }),
  sword_hit: E('Sword hit', [{ kind: 'impact', material: 'metal', striker: 'metal', size: 0.42, ring: 0.62, weight: 0.4 }, { kind: 'scrape', material: 'metal', size: 0.25, length: 0.22, start: 0.01, level: -12 }], { space: { place: 'hall', distance: 2, amount: 0.6 } }),
  punch: E('Punch', [{ kind: 'whoosh', size: 0.4, speed: 0.85, edge: 0, level: -10 }, { id: 'hit', kind: 'impact', material: 'flesh', striker: 'soft', size: 0.45, weight: 0.5, start: 0.07 }]),
  vase_smash: E('Vase smash', [{ kind: 'break', material: 'ceramic', size: 0.4, pieces: 0.6, settle: 0.45 }], { space: { place: 'room', distance: 2 } }),
  explosion: E('Explosion', [{ kind: 'blast', size: 0.75 }], { space: { place: 'street', distance: 15 } }),
  gunshot: E('Gunshot', [{ kind: 'blast', size: 0.24, crack: 1, fire: 0, debris: 0 }, { id: 'bolt', kind: 'impact', material: 'metal', striker: 'metal', size: 0.2, ring: 0.2, weight: 0, start: 0.05, level: 0 }], { space: { place: 'street', distance: 3 } }),
  footstep: E('Footstep', [{ kind: 'step', surface: 'gravel' }], { variation: { force: 0.2, pitch: 1.5 } }),
  sword_swing: E('Swing', [{ kind: 'whoosh', size: 0.35, speed: 0.72, edge: 0.6, pass: 0.4 }]),
  big_splash: E('Splash', [{ kind: 'splash', size: 0.65, spray: 0.7 }]),
  boulder: E('Rolling boulder', [{ kind: 'roll', material: 'stone', size: 0.85, bumps: 0.65, length: 3 }, { id: 'stop', kind: 'impact', material: 'stone', striker: 'stone', size: 0.8, weight: 1, start: 2.9, level: -3 }], { space: { place: 'cave', distance: 6, amount: 0.7 } }),
  campfire: E('Campfire loop', [{ kind: 'burn', size: 0.35 }], { master: { duration: 6, loop: true, crossfade: 0.8, normalize: 'loudness', target: -22 } }),
  wind: E('Wind loop', [{ kind: 'wind' }], { master: { duration: 10, loop: true, crossfade: 1.5, normalize: 'loudness', target: -22 } }),
  old_gate: E('Creaky gate', [{ kind: 'creak', material: 'metal', size: 0.6, length: 1.6 }, { id: 'shut', kind: 'impact', material: 'sheet metal', striker: 'metal', size: 0.55, start: 1.65, rattle: 0.4 }], { space: { place: 'field', distance: 4 } }),
  chain: E('Chain', [{ kind: 'rattle', material: 'metal', size: 0.28, amount: 0.65, length: 0.9 }]),
  stone_drag: E('Stone door', [{ kind: 'scrape', material: 'stone', size: 0.85, roughness: 0.7, length: 2.2 }, { id: 'stop', kind: 'impact', material: 'stone', striker: 'stone', size: 0.85, weight: 1, start: 2.15 }], { space: { place: 'cave', distance: 5 } }),
};

/** Rebuilds one part from its controls and drops hand edits to it. Locked layers stay. */
export function resetPart(recipe, id) {
  const r = fillRecipe(recipe), fresh = tidy(buildParts(r.parts.filter((p) => p.id === id), loopOf(r))), kept = new Set(r.layers.filter((l) => l.part === id && l.locked).map((l) => l.id)), at = r.layers.findIndex((l) => l.part === id), rest = r.layers.filter((l) => l.part !== id || l.locked);
  rest.splice(at < 0 ? rest.length : Math.min(at, rest.length), 0, ...fresh.filter((l) => !kept.has(l.id))); return { ...r, layers: rest };
}
