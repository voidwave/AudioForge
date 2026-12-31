// Looks for things that usually sound wrong, explains them, and offers a repaired recipe for each.
import { fillRecipe, createEffect } from './recipe.js';
import { METHODS } from './schema.js';
import { render, spanOf } from './render.js';
import { analyze } from './analyze.js';
import { clamp, peakOf } from './dsp.js';

/** Returns [{ id, title, why, fix, recipe, layers }]. recipe is the repaired version, or null when only a person can decide. layers: ids of the ones to blame, if it is not the whole sound. */
export function findProblems(recipe, sound = null) {
  const R = fillRecipe(recipe), s = sound || render(R), a = analyze(s), out = [], b = a.bandPercent, loop = R.master.loop, freeze = (l) => !l || l.locked;
  const add = (id, title, why, fix, edit, layers) => { let r = null; if (edit) { r = fillRecipe(R); if (edit(r) === false) r = null; } out.push({ id, title, why, fix: r ? fix : '', recipe: r, ...(layers && { layers }) }); };
  const tape = (l) => !!METHODS[l.method].recorded, live = a.layers || [], layerOf = (r, id) => r.layers.find((l) => l.id === id), eq = (r, o) => { r.master.effects.unshift({ ...createEffect('eq'), ...o }); };
  if (a.notes[0] === 'The sound is silent.') { add('silent', 'No sound', 'Nothing is playing. Check that a layer is on and its level is up.', '', null); return out; }

  const n = s.left.length, sr = s.sampleRate, pk = Math.max(peakOf(s.left), peakOf(s.right));
  const top = b.high + b.air;
  if (top > 55 || (b.high > 38 && a.fadesBelow20dB > 0.3)) add('harsh', 'Harsh', `${Math.round(top)}% of the energy is above 4 kHz, which tires the ear when repeated.`, 'Soften the top end', (r) => {
    if (top > 80) { // nothing lower to balance against, so the bright layers themselves have to come down
      for (const y of live) { const l = layerOf(r, y.id); if (freeze(l) || y.dominantHz < 3500) continue; l.pitch = clamp(l.pitch - 12 * Math.log2(clamp(y.dominantHz / 2600, 1.2, 4)), -48, 48); l.pitch = +l.pitch.toFixed(1); }
      r.master.effects.unshift({ ...createEffect('filter'), mode: 'lowpass', cutoff: 4200 });
    } else eq(r, { shape: 'highshelf', freq: 3800, gain: -+clamp(10 * Math.log10(Math.max(top, 40) / (100 - top) / 0.65) + 3, 5, 16).toFixed(1), q: 0.8 });
  });
  if (!loop && b.lowMid > 62 && b.mid + b.high < 22 && R.layers.length > 1) add('muddy', 'Muddy', `${Math.round(b.lowMid)}% of the energy sits between 250 Hz and 1 kHz, so it sounds boxed in.`, 'Clear the low mids', (r) => {
    const over = 10 * Math.log10(b.lowMid / (100.5 - b.lowMid)); // how far it outweighs everything else, in dB
    eq(r, { shape: 'highshelf', freq: 1500, gain: +clamp(over * 0.6, 3, 12).toFixed(1), q: 0.8 }); eq(r, { shape: 'bell', freq: 480, gain: -+clamp(over * 0.7 + 2, 4, 14).toFixed(1), q: 0.7 }); if (b.lowMid > 85) r.master.effects.unshift({ ...createEffect('drive'), amount: 14 });
  });
  if (b.sub > 55) add('rumble', 'Too much rumble', `${Math.round(b.sub)}% of the energy is below 60 Hz. Most speakers can't play it, and it makes the rest quieter.`, 'Cut below 45 Hz', (r) => { r.master.effects.unshift({ ...createEffect('filter'), mode: 'highpass', cutoff: 45, slope: '24' }); eq(r, { shape: 'lowshelf', freq: 70, gain: -6, q: 0.7 }); });
  else if (b.lowMid + b.mid + b.high + b.air < 6) add('small-speakers', 'Lost on a phone', 'Almost everything is below 250 Hz, so phones and laptops will barely play it.', 'Add harmonics', (r) => { r.master.effects.unshift({ ...createEffect('drive'), amount: 14 }); eq(r, { shape: 'highshelf', freq: 400, gain: 8, q: 0.7 }); });
  if (!loop) {
    const hitsHide = R.layers.some((l) => !l.mute && l.start < 0.005 && ['noise', 'modal', 'granular', 'retro'].includes(l.method)); let jump = 0; for (let i = 0; i < 4 && i < n; i++) jump = Math.max(jump, Math.abs(s.left[i]), Math.abs(s.right[i]));
    if (jump > pk * 0.35 && !hitsHide) add('click-start', 'Click at the start', 'It jumps to a high level at once, with no hit there to explain it.', 'Add a short fade in', (r) => { let done = false; for (const l of r.layers) { if (freeze(l) || l.start >= 0.005) continue; if (tape(l)) { if (l.trim.fadeIn < 0.003) { l.trim.fadeIn = 0.003; done = true; } } else if (l.env.attack < 0.003) { l.env.attack = 0.003; done = true; } } return done; });
    let tail = 0; for (let i = Math.max(0, n - Math.round(sr * 0.02)); i < n - Math.round(sr * 0.006); i++) tail = Math.max(tail, Math.abs(s.left[i]), Math.abs(s.right[i]));
    const endOf = (l) => { const c = spanOf(l, R.seed); return l.start + c.b - c.a; }, last = Math.max(...R.layers.filter((l) => !l.mute).map(endOf));
    const cut = (l) => !l.mute && (l.reverse ? l.trim.from : l.trim.to) > 0 && endOf(l) > last - 0.05, byHand = !(R.master.duration > 0) && R.layers.some(cut); // a clip was cut short there on purpose, so it only needs a softer end
    if (tail > pk * 0.06) add('cut-off', 'Cut off at the end', 'It is still loud when the file ends.', byHand ? 'Fade out the end' : 'Let it ring out', (r) => {
      let done = false; if (r.master.duration > 0) { r.master.duration = 0; return true; }
      for (const l of r.layers) { if (freeze(l) || (byHand && !cut(l))) continue; done = true; if (byHand || tape(l)) l.trim.fadeOut = Math.max(l.trim.fadeOut, 0.2); else { l.env.decay = clamp(l.env.decay * 2, 0.05, 30); l.env.curve = Math.max(l.env.curve, 5); } } return done;
    });
    const lead = Math.min(...R.layers.filter((l) => !l.mute).map((l) => l.start)); let head = 0; while (head < n && Math.max(Math.abs(s.left[head]), Math.abs(s.right[head])) < pk * 0.003) head++;
    if (head / sr > 0.03) add('late', 'Starts late', `${Math.round(head / sr * 1000)} ms of silence first, which feels like lag in a game.`, 'Start right away', lead > 0.02 ? (r) => { if (r.layers.some((l) => l.locked)) return false; for (const l of r.layers) l.start = +Math.max(0, l.start - lead).toFixed(4); for (const p of r.parts) p.start = +Math.max(0, p.start - lead).toFixed(4); } : null);
    if (a.duration > 1.2 && a.fadesBelow40dB < a.duration * 0.55 && R.space.place === 'none') add('long-tail', 'Long silent tail', `It is nearly silent after ${a.fadesBelow40dB}s but lasts ${a.duration}s, which holds up a voice in your game.`, 'Trim it', (r) => { r.master.duration = +(a.fadesBelow40dB * 1.15 + 0.05).toFixed(3); });
  }
  for (const y of live) if (live.length > 1 && y.relativeLoudness < -26 && y.peakDb < a.peakDb - 21) add(`quiet-${y.id}`, `"${layerOf(R, y.id).name}" can't be heard`, `It is ${Math.round(-y.relativeLoudness)} dB quieter than the whole.`, 'Turn it up', (r) => { const l = layerOf(r, y.id); if (freeze(l)) return false; l.gain = clamp(l.gain + Math.min(24, -y.relativeLoudness - 13), -60, 12); }, [y.id]);
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) { const x = live[i], y = live[j], near = (p, q) => Math.abs(Math.log2(Math.max(p, 20) / Math.max(q, 20))); if (x.dominantHz > 150 && near(x.dominantHz, y.dominantHz) < 0.12 && near(x.brightnessHz, y.brightnessHz) < 0.25 && Math.abs(x.relativeLoudness - y.relativeLoudness) < 4 && Math.abs(x.start - y.start) < 0.03 && layerOf(R, x.id).method === layerOf(R, y.id).method) add(`mask-${x.id}-${y.id}`, 'Two layers do the same job', `"${layerOf(R, x.id).name}" and "${layerOf(R, y.id).name}" cover the same pitch, so they blur together.`, 'Move one up', (r) => { const l = [layerOf(r, y.id), layerOf(r, x.id)].find((l) => !freeze(l)); if (!l) return false; l.pitch = clamp(l.pitch + 7, -48, 48); }, [x.id, y.id]); }
  const active = R.layers.filter((l) => !l.mute), still = R.perform.natural < 0.05 && !active.some((l) => l.mods.length || l.repeat.jitter > 0 || ['noise', 'granular', 'retro', 'recording'].includes(l.method)); // a recording is as uneven as it is: drift does not reach into it
  if (still && a.noisiness < 0.02 && a.duration > 0.15) add('too-clean', 'Too clean', 'Nothing in it is uneven, which is what makes a sound feel computer made.', 'Add natural drift', (r) => { r.perform.natural = 0.45; });
  if (s.cutDb > 1.5) add('below-level', 'Quieter than it could be', `Its loudest part was cut away, so it is ${s.cutDb.toFixed(1)} dB below its final level.`, 'Bring it back up', (r) => { r.master.afterCuts = true; });
  if (pk >= 0.9999) add('clipping', 'Clipping', 'Peaks go past full scale and will distort.', 'Set a safe level', (r) => { r.master.normalize = 'peak'; r.master.target = -1; });
  if (a.stereoCorrelation < -0.2) add('phase', 'Vanishes in mono', 'Left and right partly cancel out on a single speaker.', 'Narrow it', (r) => { let done = false; for (const l of r.layers) if (!freeze(l) && l.params.width > 0) { l.params.width = +(l.params.width * 0.4).toFixed(2); done = true; } return done; });
  if (loop && a.notes.some((x) => x.includes('loop point'))) add('loop-click', 'Loop clicks', 'The end does not meet the start.', 'Blend it longer', (r) => { r.master.crossfade = Math.min(r.master.duration * 0.5, Math.max(0.3, r.master.crossfade * 2)); });
  return out;
}
