// ---------- sound: working it out, playing it, and the meters
let ctx = null, out = null, voice = null, again = 0, cursor = 0; // cursor: where playing starts, in seconds
let sound = null, stems = {}, starts = {}, uncut = {}, made = {}, lines = {}, levels = {}, peakOfStem = {}, pic = null, feel = null;
let stale = true, busy = false, timer = 0, take = 0, wantPlay = false, soundRev = -1; // soundRev: the change the sound was made after

function update() { stale = true; if (busy || timer) return; timer = setTimeout(() => { timer = 0; compute(); }, 20); }
async function compute() {
  busy = true; stale = false; const at = rev, full = mode !== 'layers', asked = Object.fromEntries(R.layers.map((l) => [l.id, cutOf(l)]));
  try {
    await giveTapes(R); // recordings that its layers play go to the engines first
    const o = await live.run('render', { recipe: R, variation: take, full }); ({ sound, stems, starts, uncut, lines, levels } = o); made = asked; soundRev = at; peakOfStem = {}; renders++; for (const [k, x] of Object.entries(stems)) peakOfStem[k] = peakIn(uncut[k] ?? x);
    feel = o.feel ?? null; pic = o.pic ?? null; $('lufs').textContent = o.loud > -99 ? o.loud.toFixed(1) : '–'; if (o.stats) readouts(o.stats);
    if (mode === 'layers') { if (!held) measureView(); showValues(); } else drawScreen();
  } catch (e) { say(e.message); wantPlay = false; }
  busy = false; if (stale) { update(); return; }
  if (wantPlay) { wantPlay = false; if (voice?.main && voice.s.loop && sound.loop) play(sound, position()); else play(); } if (mode === 'refine') refineLater();
}
const ready = () => sound && !busy && !timer && !stale;

const wake = () => { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (!out) { out = ctx.createGain(); out.connect(ctx.destination); } out.gain.value = prefs.volume; ctx.resume(); };
/** Plays a sound. Without one it plays the sound being edited, from the playhead. A loop that is running carries on from the same place. */
function play(s = sound, from) {
  if (s === sound && !ready()) { wantPlay = true; return; } if (!s) return;
  wake(); hush(); const main = s === sound; from ??= main && cursor < s.duration - 0.005 ? cursor : 0;
  if (!s.buffer) { s.buffer = ctx.createBuffer(2, s.left.length, s.sampleRate); s.buffer.copyToChannel(s.left, 0); s.buffer.copyToChannel(s.right, 1); }
  const n = ctx.createBufferSource(), g = ctx.createGain(), at = ctx.currentTime + 0.005; n.buffer = s.buffer; n.loop = s.loop; n.connect(g).connect(out); if (from > 0) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + 0.004); }
  n.start(at, from); voice = { n, g, s, from, at, main };
  n.onended = () => { if (voice?.n !== n) return; voice = null; if (main && prefs.cycle) again = setTimeout(() => { again = 0; play(); }, 280); label(); };
  label(); startTicking();
}
function hush() { clearTimeout(again); again = 0; if (!voice) return; const { n, g } = voice; voice = null; try { g.gain.setTargetAtTime(0, ctx.currentTime, 0.006); n.stop(ctx.currentTime + 0.04); } catch { /* already over */ } }
function stop() { hush(); wantPlay = false; label(); }
const sounding = () => !!(voice || again);
function label() { const on = sounding(); if ($('play').dataset.on === String(on)) return; $('play').dataset.on = on; $('play').replaceChildren(icon(on ? 'stop' : 'play', 20)); $('play').setAttribute('aria-label', on ? 'Stop' : 'Play'); }
/** Seconds into the sound that is heard right now. */
function position() { if (!voice) return cursor; let t = voice.from + Math.max(0, ctx.currentTime - (ctx.outputLatency || 0) - voice.at); const D = voice.s.duration; if (voice.s.loop) t %= D; return Math.min(t, D); }
const auto = (force) => { chase = false; if (prefs.auto || force === true) { wantPlay = true; update(); } };
async function hear(recipe) { wake(); try { await giveTapes(recipe); const o = await live.run('render', { recipe, variation: 0, bare: true }); play(o.sound, 0); } catch (e) { say(e.message); } }
/** The sound with only some of its layers heard, each as loud as it is among the others. */
const only = (test) => ({ ...R, layers: R.layers.map((l) => (test(l) ? { ...l, solo: true, mute: false } : { ...l, solo: false })) });

// ---------- the moving parts: playhead, clock and meters
let ticking = false, meters = [], shownAt = -1; const fall = {};
const findMeters = () => { meters = [...document.querySelectorAll('[data-lvl]')].filter((e) => e.offsetParent); };
function startTicking() { if (ticking) return; ticking = true; findMeters(); requestAnimationFrame(tick); }
function tick() {
  const mine = voice?.main, t = position(); let loud = false;
  for (const e of meters) { // straight up, slowly down, like a studio meter
    const k = e.dataset.lvl, x = mine ? levels[k] : null, now = x ? x[Math.min(x.length - 1, Math.floor(t * 200))] || 0 : 0, v = Math.max(now, (fall[k] || 0) * 0.86); fall[k] = v; if (v > 0.002) loud = true;
    e.style.setProperty('--v', clamp(1 + 20 * Math.log10(v + 1e-6) / 48, 0, 1).toFixed(3));
  }
  showHead(voice && !mine ? cursor : t);
  if (voice || loud) requestAnimationFrame(tick); else { ticking = false; showHead(cursor); }
}
function showHead(t, force) {
  if (t === shownAt && !force) return; shownAt = t; $('clock').firstElementChild.textContent = t.toFixed(3);
  if (mode === 'layers') placeHead(t); else drawScreen(true);
}
function setCursor(t) { cursor = Math.max(0, t); if (!voice) showHead(cursor, true); }

// ---------- the picture of the whole sound, in Make, Refine and Export
function readouts(a) {
  $('stats').replaceChildren(...[['Loudness', `${a.loudnessLUFS} LUFS`], ['Length', `${+a.duration.toFixed(2)} s`], ['Peak', `${a.peakDb} dB`], ['Brightness', a.brightnessHz > 999 ? `${(a.brightnessHz / 1000).toFixed(1)} kHz` : `${a.brightnessHz} Hz`]].map(([k, v]) => h('div', {}, h('dt', { textContent: k }), h('dd', { className: 'num', textContent: v }))));
  const b = a.bandPercent; $('bars').replaceChildren(...[['Sub', b.sub], ['Bass', b.bass], ['Low', b.lowMid], ['Mid', b.mid], ['High', b.high], ['Air', b.air]].map(([k, v]) => h('div', { title: `${k} ${v}%` }, h('i', { style: `height:${Math.round(v * 0.4)}px` }), k)));
}
let picture = null, pictureOf = null;
function drawScreen(quick) {
  const c = $('screen'); if (!sound || !c.clientWidth) return; const [g, w, H] = fit(c), L = 38, W = w - L, wh = H * 0.32, top = wh + 14, sh = H - top - 22;
  if (!quick || pictureOf !== sound || picture.width !== c.width) {
    const o = picture = document.createElement('canvas'); pictureOf = sound; o.width = c.width; o.height = c.height; const q = o.getContext('2d'), d = c.width / w; q.scale(d, d);
    const m = new Float32Array(sound.left.length); for (let i = 0; i < m.length; i++) m[i] = (sound.left[i] + sound.right[i]) / 2;
    q.save(); q.translate(L, 0); trace(q, m, sound.sampleRate, { from: 0, to: Math.floor(W), at: (x) => x / W * sound.duration, mid: 6 + wh / 2, tall: wh / 2, peak: 1, colour: C.ink }); q.restore();
    const f0 = pic?.f0 ?? 40, f1 = pic?.f1 ?? 20000; if (pic) { const t = document.createElement('canvas'); t.width = pic.cols; t.height = pic.rows; t.getContext('2d').putImageData(new ImageData(pic.px, pic.cols, pic.rows), 0, 0); q.drawImage(t, L, top, W, sh); }
    q.font = `13px ${FONT}`; q.fillStyle = C.soft; q.textAlign = 'right'; for (const [f, t] of [[100, '100'], [1000, '1k'], [10000, '10k']]) if (f < f1) { const y = top + sh * (1 - Math.log(f / f0) / Math.log(f1 / f0)); q.fillText(t, L - 6, y + 4); q.globalAlpha = 0.3; q.fillRect(L, y, W, 1); q.globalAlpha = 1; }
    const D = sound.duration, st = tickStep(D / W, 60); q.textAlign = 'left'; for (let k = 0; k * st < D; k++) { const x = L + k * st / D * W; if (x < w - 34) q.fillText(tickText(k * st, D), x + 4, H - 7); q.fillRect(x, H - 20, 1, 14); }
  }
  g.drawImage(picture, 0, 0, w, H); const t = voice?.main ? position() : cursor;
  if ((voice?.main || cursor > 0) && t < sound.duration) { g.fillStyle = C.hot; g.fillRect(L + t / sound.duration * W - 1, 0, 2, H - 20); }
}
// Time marks: a round step at least `room` pixels apart, for a scale of `per` seconds each pixel.
const tickStep = (per, room) => { for (let k = 1e-3; ; k *= 10) for (const m of [1, 2, 5]) if (k * m / per >= room) return +(k * m).toPrecision(1); };
const tickText = (t, span) => (span < 1 ? String(+(t * 1000).toFixed(1)) : String(+t.toFixed(3)));
