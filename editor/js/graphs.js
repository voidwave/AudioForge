// ---------- graphs
const HZ = [[100, '100'], [1000, '1k'], [10000, '10k']], F0 = 30, F1 = 18000;
const hzX = (f, w) => Math.log(f / F0) / Math.log(F1 / F0) * w, xHz = (x, w) => F0 * (F1 / F0) ** (x / w);
/** A dark screen with a drawing on it. draw(g, w, H) runs whenever values change or the size does. */
function screenBox(draw, name, cls = '') {
  const c = h('canvas', { role: 'img', 'aria-label': name }), el = h('div', { className: `well graph live ${cls}` }, c);
  el.canvas = c; el.sync = () => { const [g, w, H] = fit(c); if (w) draw(g, w, H); }; return el;
}
function hertzLines(g, w, H, marks = HZ) { g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); for (const [f] of marks) { const x = Math.round(hzX(f, w)) + 0.5; g.moveTo(x, 0); g.lineTo(x, H); } g.stroke(); g.font = `13px ${FONT}`; g.fillStyle = C.soft; g.textAlign = 'center'; for (const [f, t] of marks) g.fillText(t, hzX(f, w), H - 5); }
/** Fills and strokes the line y(x), in pixels. */
function plot(g, w, H, y, { colour = C.ink, fill = 0.14, width = 2, base = H } = {}) {
  g.beginPath(); for (let x = 0; x <= w; x += 1.5) { const v = clamp(y(x), -4, H + 4); if (x) g.lineTo(x, v); else g.moveTo(x, v); }
  g.strokeStyle = colour; g.lineWidth = width; g.lineJoin = 'round'; g.stroke(); if (fill) { g.lineTo(w, base); g.lineTo(0, base); g.closePath(); g.globalAlpha = fill; g.fillStyle = colour; g.fill(); g.globalAlpha = 1; }
}
function dot(g, x, y, colour, big) { g.beginPath(); g.arc(x, y, big ? 7 : 5.5, 0, 7); g.fillStyle = big ? colour : C.well; g.fill(); g.strokeStyle = colour; g.lineWidth = 2; g.stroke(); }
/** The spectrum the engine worked out for a layer, as a line in pixels. */
function spectrumY(id, H, room = 0) { const q = lines[id]; return q && ((x, w) => { const p = clamp(x / w, 0, 1) * (q.length - 1), i = Math.floor(p), v = q[i] + ((q[i + 1] ?? q[i]) - q[i]) * (p - i); return room + (H - room) * clamp(-v / 60, 0, 1.05); }); }

// Loudness change in dB that a filter or EQ band makes at one frequency, worked out the way the engine filters.
function filterDb(mode, cutoff, res, slope, f, sr = 48000) {
  const one = (r) => { const w = Math.tan(Math.PI * Math.min(f, sr * 0.49) / sr) / Math.tan(Math.PI * clamp(cutoff, 10, sr * 0.49) / sr), k = 2 - 1.97 * clamp(r, 0, 1), a = 1 - w * w, b = k * w, n = { lowpass: 1, highpass: w * w, bandpass: b, notch: Math.abs(a) }[mode]; return n / Math.hypot(a, b); };
  return 20 * Math.log10(one(res) * (String(slope) === '24' ? one(0.1) : 1) + 1e-6);
}
function bandDb(e, f, sr = 48000) { const [b0, b1, b2, a1, a2] = AF.eqCoefs(e.shape, e.freq, e.gain, e.q, sr), w = 2 * Math.PI * Math.min(f, sr * 0.49) / sr, c = Math.cos(w), d = Math.cos(2 * w), p = Math.sin(w), q = Math.sin(2 * w); return 20 * Math.log10(Math.hypot(b0 + b1 * c + b2 * d, b1 * p + b2 * q) / Math.hypot(1 + a1 * c + a2 * d, a1 * p + a2 * q) + 1e-6); }
const now = (v) => (isCurve(v) ? v.points[0][1] : v);

/** Lets a point on a graph be dragged. find(x, y, reach) names what is there, spot(what) says where it lies, so it does not jump to the pointer; move(what, x, y, event) follows it. */
function handles(el, { find, spot = (_, x, y) => [x, y], move, tapped, empty, cursor = 'grab' }) {
  const c = el.canvas, xy = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  grabTouch(c, (x, y) => find(x, y, 28) !== null);
  c.addEventListener('pointermove', (e) => { if (!held) c.style.cursor = find(...xy(e), 13) !== null ? cursor : ''; });
  c.addEventListener('pointerdown', (e) => {
    if (e.button) return; const [x, y] = xy(e), what = find(x, y, e.pointerType === 'touch' ? 28 : 13); if (what === null) return; const [sx, sy] = spot(what, x, y); let ok;
    follow(e, (dx, dy, v) => { ok ??= move(what, sx, sy, 'start') !== false; if (ok) move(what, sx + dx, sy + dy, v); }, (moved, v) => { move(what, 0, 0, 'end'); if (moved && ok) auto(); else if (!moved && v.type !== 'pointercancel') tapped?.(what, e); }, 2);
  });
  if (empty) c.addEventListener('dblclick', (e) => { const [x, y] = xy(e); if (find(x, y, 13) === null) empty(x, y); else empty(x, y, find(x, y, 13)); });
}

// ---------- a layer's own sound
function spectrumGraph(l, colour, locked) {
  const id = l.id, P = () => layer(id)?.params, has = () => P()?.filter && P().filter !== 'none', bottom = 22;
  const el = screenBox((g, w, H0) => {
    hertzLines(g, w, H0, w < 260 ? HZ : [...HZ, [300, '300'], [3000, '3k']]); const H = H0 - bottom, y = spectrumY(id, H, 12); if (y) plot(g, w, H, (x) => y(x, w), { colour, fill: 0.24, width: 1.6 });
    if (has()) { const p = P(), f = (x) => H * 0.34 - filterDb(p.filter, now(p.cutoff), now(p.resonance), 12, xHz(x, w)) / 60 * H; plot(g, w, H, f, { fill: 0, width: 1.6 }); const x = hzX(now(p.cutoff), w); dot(g, x, clamp(f(x), 8, H - 4), C.ink, true); }
  }, 'Which frequencies this layer has', 'spec');
  const defs = METHODS[l.method].params, cut = field(defs.cutoff, P, 'cutoff', `${id}.p.cutoff`, { locked }), res = field(defs.resonance, P, 'resonance', `${id}.p.resonance`, { locked }); let v0 = null;
  if (defs.cutoff) handles(el, {
    find: (x, y, r) => { if (!has()) return null; const w = el.canvas.clientWidth, H = el.canvas.clientHeight - bottom, p = P(), px = hzX(now(p.cutoff), w), py = clamp(H * 0.34 - filterDb(p.filter, now(p.cutoff), now(p.resonance), 12, now(p.cutoff)) / 60 * H, 8, H - 4); return Math.hypot(px - x, py - y) < r ? 0 : null; },
    move: (_, x, y, e) => {
      if (e === 'start') { v0 = { x, y, cut: clone(cut.get()), res: clone(res.get()) }; return !barred(locked()); } if (e === 'end') { v0 = null; return true; }
      const w = el.canvas.clientWidth; edit(`${id}.p.filter`, () => { cut.put(nudged(cut, v0.cut, (x - v0.x) / w * Math.log(F1 / F0) / Math.log(1000))); res.put(nudged(res, v0.res, (v0.y - y) / 160)); }); tip(`${shown(cut)}, resonance ${shown(res)}`, e.clientX, e.clientY); return true;
    },
  });
  return el;
}

// ---------- envelope
/** The corners of an envelope: [time, level, setting that a sideways drag changes]. */
function envPoints(e) { const a = e.attack, b = a + e.hold, c = b + e.decay; return [[a, 1, 'attack'], [b, 1, 'hold'], [c, e.sustain, 'decay'], ...(e.sustain > 0 ? [[c + e.sustainTime, e.sustain, 'sustainTime'], [c + e.sustainTime + e.release, 0, 'release']] : [])]; }
/** Moves one corner of l's envelope to time t and level y, both as heard. was is the envelope before the drag. */
function moveCorner(l, i, t, y, was, k) {
  const p = envPoints(was), key = p[i][2], d = AF.ENV[key], from = i ? p[i - 1][0] : 0, e = l.env; e[key] = +clamp((t - from) / k[key], d.min, d.max).toFixed(4);
  if (key === 'decay' || key === 'sustainTime') { const v = clamp(y, 0, 1); e.sustain = v < 0.03 && key === 'decay' ? 0 : +Math.max(0.02, v).toFixed(2); }
}
function envGraph(l, colour, locked) {
  const id = l.id, P = 10; let T = 0, was = null; const E = () => played(id).env, size = () => Math.max(0.01, AF.envLength(E()) * 1.04), X = (t, w) => P + t / T * (w - 2 * P), Y = (y, H) => P + (1 - y) * (H - P - 1);
  const el = screenBox((g, w, H) => {
    if (!was) T = size(); const e = E(), st = tickStep(T / w, 56); g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); for (let k = 1; k * st < T; k++) { const x = Math.round(X(k * st, w)) + 0.5; g.moveTo(x, 0); g.lineTo(x, H); } g.stroke();
    plot(g, w, H, (x) => Y(AF.envAt(e, (x - P) / (w - 2 * P) * T), H), { colour, fill: 0.24 }); for (const [t, y] of envPoints(e)) dot(g, X(t, w), Math.min(H - 7, Y(y, H)), colour);
    g.font = `13px ${FONT}`; g.fillStyle = C.soft; g.textAlign = 'right'; g.fillText(showTime(T), envPoints(e).some(([t, y]) => X(t, w) > w - 66 && Y(y, H) < 26) ? w / 2 + 20 : w - 5, 15);
  }, 'Loudness over time', 'env');
  handles(el, {
    find: (x, y, r) => { let best = r, hit = null; const w = el.canvas.clientWidth, H = el.canvas.clientHeight; envPoints(E()).forEach(([t, v], i) => { const q = Math.hypot(X(t, w) - x, Math.min(H - 7, Y(v, H)) - y); if (q <= best) { best = q; hit = i; } }); return hit; },
    spot: (i) => { const [t, v] = envPoints(E())[i]; return [X(t, el.canvas.clientWidth), Y(v, el.canvas.clientHeight)]; },
    move: (i, x, y, e) => {
      if (e === 'start') { was = clone(E()); return !barred(locked()); } if (e === 'end') { was = null; el.sync(); return true; }
      const w = el.canvas.clientWidth, H = el.canvas.clientHeight; edit(`${id}.env`, () => moveCorner(layer(id), i, (x - P) / (w - 2 * P) * T, 1 - (y - P) / (H - P - 1), was, factors(layer(id)))); const c = envPoints(E())[i], n = AF.ENV[c[2]].label; tip(`${n} ${showTime(E()[c[2]])}${c[2] === 'decay' && E().sustain ? `, level ${Math.round(E().sustain * 100)}%` : ''}`, e.clientX, e.clientY); return true;
    },
  });
  return el;
}

// ---------- effects
const wavy = (wave, x) => { const p = x - Math.floor(x); return wave === 'random' ? Math.sin(x * 5.1) * 0.6 + Math.sin(x * 11.7 + 1) * 0.4 : AF.lfo(wave, p); };
const FORMANTS = [[730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010], [570, 840, 2410], [300, 870, 2240]];
/** What each effect does, drawn from its settings. p holds plain numbers. */
const SHAPES = {
  drive(g, w, H, p) { grid(g, w, H); const k = 10 ** (p.amount / 20), f = { soft: Math.tanh, hard: (v) => clamp(v, -1, 1), fold: (v) => Math.sin(v * 1.5) }[p.shape]; plot(g, w, H, (x) => { const v = x / w * 2 - 1; return H / 2 - (v * (1 - p.mix) + f(v * k) * p.mix) * H * 0.42; }, { fill: 0 }); },
  crush(g, w, H, p) { grid(g, w, H); const q = 2 ** (p.bits - 1), n = Math.max(6, Math.min(w, w * p.rate / 40000)); plot(g, w, H, (x) => { const s = Math.sin(Math.floor(x / w * n) / n * 2 * Math.PI); return H / 2 - Math.round(s * q) / q * H * 0.4; }, { fill: 0 }); },
  ring(g, w, H, p) { grid(g, w, H); const k = 3 + Math.log2(p.freq + 1) * 1.6; plot(g, w, H, (x) => { const c = Math.sin(x / w * 2 * Math.PI); return H / 2 - (c * (1 - p.mix) + c * Math.sin(x / w * 2 * Math.PI * k) * p.mix) * H * 0.4; }, { fill: 0 }); },
  tremolo(g, w, H, p) { const n = clamp(p.rate / 2, 1, 14); plot(g, w, H, (x) => H - (1 - p.depth * (0.5 - 0.5 * Math.sin(x / w * 2 * Math.PI * n))) * H * 0.86); if (p.mode === 'pan') plot(g, w, H, (x) => H - (1 - p.depth * (0.5 + 0.5 * Math.sin(x / w * 2 * Math.PI * n))) * H * 0.86, { fill: 0, colour: PALETTE[1] }); },
  chorus(g, w, H, p) { for (let i = 0; i < 3; i++) plot(g, w, H, (x) => H * (0.28 + i * 0.22) - Math.sin(x / w * 2 * Math.PI * clamp(p.rate * 1.5, 0.5, 8) * (1 + i * 0.13) + i * 2.1) * H * 0.03 * (1 + p.depth), { fill: 0, colour: [C.ink, PALETTE[1], PALETTE[2]][i] }); },
  flanger(g, w, H, p) { plot(g, w, H, (x) => { const f = xHz(x, w), a = 2 * Math.PI * f * p.delay / 1000, r = p.feedback, d = Math.hypot(1 - r * Math.cos(a), r * Math.sin(a)); return H * 0.62 - 20 * Math.log10(Math.hypot(1 - p.mix + p.mix * Math.cos(a) / d, p.mix * Math.sin(a) / d) + 0.05) / 40 * H; }); },
  phaser(g, w, H, p) { plot(g, w, H, (x) => { const f = xHz(x, w), a = 6 * 2 * Math.atan(f / p.center), r = p.feedback * 0.7, d = Math.hypot(1 - r * Math.cos(a), r * Math.sin(a)); return H * 0.6 - 20 * Math.log10(Math.hypot(1 - p.mix + p.mix * Math.cos(a) / d, p.mix * Math.sin(a) / d) + 0.05) / 40 * H; }); },
  formant(g, w, H, p) { const a = Math.min(3, Math.floor(p.vowel)), t = p.vowel - a; plot(g, w, H, (x) => { const f = xHz(x, w); let v = 1 - p.mix; for (let k = 0; k < 3; k++) { const c = FORMANTS[a][k] * (FORMANTS[a + 1][k] / FORMANTS[a][k]) ** t / p.size, q = Math.log2(f / c) * 5; v += p.mix * [1, 0.6, 0.35][k] / (1 + q * q); } return H - Math.min(1.1, v) * H * 0.82; }); },
  transient(g, w, H, p) { plot(g, w, H, (x) => { const t = x / w - 0.12; if (t < 0) return H; const hit = Math.exp(-t * 16), d = Math.exp(-t * 2.6) * 0.5; return H - Math.min(1, d * 10 ** ((p.attack * hit + p.sustain * (1 - hit)) / 20)) * H * 0.92; }); plot(g, w, H, (x) => { const t = x / w - 0.12; return t < 0 ? H : H - Math.exp(-t * 2.6) * 0.5 * H * 0.92; }, { fill: 0, colour: '#6b747c', width: 1.4 }); },
  compress(g, w, H, p) { level(g, w, H, (v) => v + (v > p.threshold ? -(v - p.threshold) * (1 - 1 / p.ratio) : 0) + p.makeup, p.threshold); },
  limiter(g, w, H, p) { level(g, w, H, (v) => Math.min(p.ceiling, v + p.boost), p.ceiling - p.boost); },
  delay(g, w, H, p) { const T = Math.max(p.time * 4.4, 0.05); g.fillStyle = C.ink; g.fillRect(6, H * 0.12, 4, H * 0.88); let v = p.mix; for (let i = 1; i < 60 && v > 0.01; i++) { const x = 6 + i * p.time / T * (w - 12); if (x > w - 4) break; g.fillStyle = p.pingpong && i % 2 ? PALETTE[1] : C.ink; g.globalAlpha = 0.8; g.fillRect(x, H - H * 0.88 * v, 4, H * 0.88 * v); v *= p.feedback; } g.globalAlpha = 1; g.font = `13px ${FONT}`; g.fillStyle = C.soft; g.textAlign = 'right'; g.fillText(showTime(T), w - 5, 15); },
  reverb(g, w, H, p) { const T = Math.max(0.2, p.decay * 1.05); g.fillStyle = C.ink; g.fillRect(5, H * 0.1, 3, H * 0.9); const x0 = 8 + p.predelay / 1000 / T * w; g.globalAlpha = 0.75; for (let x = x0; x < w; x += 3) { const t = (x - x0) / w * T, v = 10 ** (-3 * t / p.decay) ** 1 * (0.55 + 0.45 * Math.abs(Math.sin(x * 12.9898) * 43758.5453 % 1)) * (0.35 + 0.65 * p.mix); g.fillRect(x, H - v ** 0.5 * H * 0.85, 1.6, v ** 0.5 * H * 0.85); } g.globalAlpha = 1; g.font = `13px ${FONT}`; g.fillStyle = C.soft; g.textAlign = 'right'; g.fillText(showTime(T), w - 5, 15); },
};
function grid(g, w, H) { g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(w, H / 2); g.moveTo(w / 2, 0); g.lineTo(w / 2, H); g.stroke(); }
/** Input against output, both from -48 to 0 dB. */
function level(g, w, H, out, knee) { g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(0, H); g.lineTo(w, 0); const k = (knee + 48) / 48 * w; g.moveTo(k, 0); g.lineTo(k, H); g.stroke(); plot(g, w, H, (x) => H - clamp((out(x / w * 48 - 48) + 48) / 48, 0, 1.05) * H * 0.96); }
const plainOf = (type, e) => Object.fromEntries(Object.entries(EFFECTS[type].params).map(([k, d]) => [k, now(e[k] ?? d.def)]));
/** The graph of one effect. at() finds the effect, spec is the layer whose spectrum lies behind it. */
function effectGraph(type, at, base, locked) {
  if (type !== 'filter') return screenBox((g, w, H) => { const e = at(); if (!e) return; g.globalAlpha = 1; if (e.bypass) g.filter = 'opacity(0.4)'; SHAPES[type](g, w, H, plainOf(type, e)); g.filter = 'none'; }, `${EFFECTS[type].label} at its present settings`);
  const defs = EFFECTS.filter.params, cut = field(defs.cutoff, at, 'cutoff', `${base}.cutoff`, { locked }), res = field(defs.resonance, at, 'resonance', `${base}.resonance`, { locked }); let v0 = null;
  const yOf = (e, x, w, H) => H * 0.42 - filterDb(e.mode, now(e.cutoff), now(e.resonance), e.slope, xHz(x, w)) / 60 * H, spot2 = (w, H) => { const e = at(), x = hzX(now(e.cutoff), w); return [x, clamp(yOf(e, x, w, H), 8, H - 8)]; };
  const el = screenBox((g, w, H0) => { const e = at(); if (!e) return; hertzLines(g, w, H0); const H = H0 - 20; plot(g, w, H, (x) => yOf(e, x, w, H)); dot(g, ...spot2(w, H), C.ink, true); }, 'What the filter lets through');
  handles(el, {
    find: (x, y, r) => { const [a, b] = spot2(el.canvas.clientWidth, el.canvas.clientHeight - 20); return Math.hypot(a - x, b - y) < r ? 0 : null; },
    move: (_, x, y, e) => { if (e === 'start') { v0 = { x, y, cut: clone(cut.get()), res: clone(res.get()) }; return !barred(locked()); } if (e === 'end') return true; edit(`${base}.both`, () => { cut.put(nudged(cut, v0.cut, (x - v0.x) / el.canvas.clientWidth * Math.log(F1 / F0) / Math.log(1000))); res.put(nudged(res, v0.res, (v0.y - y) / 160)); }); tip(`${shown(cut)}, resonance ${shown(res)}`, e.clientX, e.clientY); return true; },
  });
  return el;
}

/** Several EQ bands in one graph. list() is the whole effects list, from and count say which of them are the bands. */
const eqPicks = new Map(), eqPick = (base, n) => clamp(eqPicks.get(base) ?? 0, 0, n - 1); // the chosen band of each EQ
function eqGraph(list, from, count, id, base, locked, repaint) {
  const chosen = () => eqPick(base, count), bands = () => list().slice(from, from + count), R0 = 21, Y = (db, H) => H / 2 - db / R0 * (H / 2 - 8), dB = (y, H) => clamp((H / 2 - y) / (H / 2 - 8) * R0, -24, 24);
  const el = screenBox((g, w, H0) => {
    const H = H0 - 20, all = bands().filter((e) => !e.bypass); hertzLines(g, w, H0); g.strokeStyle = C.line; g.beginPath(); g.moveTo(0, H / 2 + 0.5); g.lineTo(w, H / 2 + 0.5); g.stroke();
    const s = spectrumY(id, H, 6); if (s) plot(g, w, H, (x) => s(x, w), { colour: '#7b858d', fill: 0.18, width: 1 });
    const k = chosen(); if (bands().length > 1 && bands()[k]) plot(g, w, H, (x) => Y(bandDb(bands()[k], xHz(x, w)), H), { colour: PALETTE[k % 8], fill: 0.12, width: 1, base: H / 2 });
    plot(g, w, H, (x) => Y(all.reduce((t, e) => t + bandDb(e, xHz(x, w)), 0), H), { fill: 0 }); bands().forEach((e, i) => dot(g, hzX(e.freq, w), Y(e.gain, H), PALETTE[i % 8], i === k));
  }, 'Frequencies raised and lowered', 'eq');
  handles(el, {
    find: (x, y, r) => { const w = el.canvas.clientWidth, H = el.canvas.clientHeight - 20; let best = r, hit = null; bands().forEach((e, i) => { const q = Math.hypot(hzX(e.freq, w) - x, Y(e.gain, H) - y); if (q < best) { best = q; hit = i; } }); return hit; },
    spot: (i) => [hzX(bands()[i].freq, el.canvas.clientWidth), Y(bands()[i].gain, el.canvas.clientHeight - 20)],
    move: (i, x, y, e) => {
      if (e === 'start') { eqPicks.set(base, i); return !barred(locked()); } if (e === 'end') { repaint(); return true; }
      const w = el.canvas.clientWidth, H = el.canvas.clientHeight - 20; edit(`${base}.band${i}`, () => { const b = bands()[i]; b.freq = +clamp(xHz(x, w), 20, 20000).toPrecision(3); b.gain = +dB(y, H).toFixed(1); }); const b = bands()[i]; tip(`${show(EFFECTS.eq.params.freq, b.freq)}  ${show(EFFECTS.eq.params.gain, b.gain)}`, e.clientX, e.clientY); return true;
    },
    tapped: (i) => { eqPicks.set(base, i); repaint(); },
    empty: (x, y, on) => { if (on !== undefined) return; const w = el.canvas.clientWidth, H = el.canvas.clientHeight - 20; if (barred(locked())) return; eqPicks.set(base, count); act(() => list().splice(from + count, 0, { ...AF.createEffect('eq'), freq: +clamp(xHz(x, w), 20, 20000).toPrecision(3), gain: +dB(y, H).toFixed(1) })); },
  });
  return el;
}

// ---------- repeats and wobble
const repeatGraph = (at) => screenBox((g, w, H) => {
  const l = at(); if (!l) return; const hits = AF.hitsOf(l, AF.seedOf(R.seed, take)), T = Math.max(...hits.map((x) => x.at), 0.018) * 1.12; g.fillStyle = C.ink;
  hits.forEach(({ at: x, gain }) => { const v = clamp(1 + 20 * Math.log10(gain) / 40, 0.06, 1), px = 8 + x / T * (w - 16); g.globalAlpha = 0.9; g.fillRect(px - 2, H - v * (H - 24), 4, v * (H - 24)); }); g.globalAlpha = 1; g.font = `13px ${FONT}`; g.fillStyle = C.soft; g.textAlign = 'right'; g.fillText(showTime(T), w - 5, 15);
}, 'When each hit plays and how loud it is');
const wobbleGraph = (at, span) => screenBox((g, w, H) => { const m = at(); if (!m) return; grid(g, w, H); const n = clamp(m.rate * Math.max(0.05, span()), 0.5, w / 5); plot(g, w, H, (x) => H / 2 - wavy(m.wave, x / w * n) * m.depth ** 0.6 * H * 0.44, { fill: 0 }); }, 'How the setting moves');

// ---------- curves over time
const CURVE_WORDS = { exp: 'Natural', linear: 'Straight', smooth: 'Smooth', hold: 'Steps' };
const tidyPoints = (list, eps = 0.018) => { // fewest points that keep the drawn shape
  if (list.length < 3) return list; const [a, b] = [list[0], list[list.length - 1]]; let far = 0, at = 0;
  for (let i = 1; i < list.length - 1; i++) { const t = (list[i][0] - a[0]) / (b[0] - a[0] || 1), d = Math.abs(list[i][1] - (a[1] + (b[1] - a[1]) * t)); if (d > far) { far = d; at = i; } }
  return far <= eps ? [a, b] : [...tidyPoints(list.slice(0, at + 1), eps), ...tidyPoints(list.slice(at), eps).slice(1)];
};
/**
 * Draws a curve on el's canvas and lets the person move, add and remove its points, or draw it by hand.
 * x(t) and t(x) turn seconds into pixels and back. low keeps room free at the bottom.
 */
function curvePad(el, f, { x, t, colour, low = 0, pen = () => tool === 'draw' }) {
  const c = el.canvas, d = f.d, pad = 9; let pick = -1, range = null;
  const room = () => { if (range) return range; const u = f.get().points.map((p) => toU(d, p[1])), a = Math.min(...u), b = Math.max(...u), m = Math.max(0.04, (b - a) * 0.3); return [Math.max(0, a - m), Math.min(1, b + m)]; };
  const tall = () => c.clientHeight - low - 2 * pad, Y = (v) => { const [a, b] = room(); return pad + (1 - (toU(d, v) - a) / (b - a)) * tall(); }, U = (y) => { const [a, b] = room(); return clamp(a + (1 - (y - pad) / tall()) * (b - a), 0, 1); }; // a point can be dragged past the edge, the view then follows
  const find = (px, py, r) => { const v = f.get(); if (!isCurve(v)) return null; let best = r, hit = null; v.points.forEach((p, i) => { const q = Math.hypot(x(p[0]) - px, Y(p[1]) - py); if (q < best) { best = q; hit = i; } }); return hit; };
  const last = () => Math.max(f.span(), f.get().points[f.get().points.length - 1][0]);
  el.paint = (g, w, H) => {
    const v = f.get(); if (!isCurve(v)) return; const ends = [x(0), x(last())], a = Math.max(0, Math.min(...ends)), b = Math.min(w, Math.max(...ends)); g.save(); g.beginPath(); g.rect(0, 0, w, H); g.clip();
    g.strokeStyle = colour; g.lineWidth = 2; g.beginPath(); for (let px = a; px <= b; px += 1.5) { const y = Y(AF.curveAt(v, t(px))); if (px === a) g.moveTo(px, y); else g.lineTo(px, y); } g.stroke(); v.points.forEach((p, i) => dot(g, x(p[0]), Y(p[1]), colour, i === pick)); g.restore();
  };
  el.picked = () => pick; el.levels = () => { const [a, b] = room(); return [0, 0.5, 1].map((q) => { const v = fromU(d, a + (b - a) * q); return [Y(v), show(d, +v.toPrecision(2))]; }); };
  const set = (points, curve) => put(f, { curve: curve ?? f.get().curve ?? 'exp', points });
  const values = (at) => { const p = f.get().points[at], lock = !!f.locked?.(), time = h('input', { type: 'number', step: 'any', min: 0, value: fmt(p[0] * 1000), 'aria-label': 'Time of the point' }), val = h('input', { type: 'number', step: 'any', value: fmt(p[1]), 'aria-label': 'Value of the point' });
    const store2 = () => { const all = clone(f.get().points), tt = Number(time.value) / 1000, vv = Number(val.value); if (!Number.isFinite(tt) || !Number.isFinite(vv)) return; all[at] = [+clamp(tt, all[at - 1]?.[0] ?? 0, all[at + 1]?.[0] ?? 60).toFixed(4), clamp(vv, d.min, d.max)]; if (set(all)) auto(); }; time.onchange = val.onchange = store2;
    pop({ getBoundingClientRect: () => { const r = c.getBoundingClientRect(); return new DOMRect(r.left + x(p[0]) - 8, r.top + Y(p[1]) - 8, 16, 16); }, contains: () => false }, 'Point', h('h3', { textContent: `${curveName(f)}, point ${at + 1}` }), h('div', { className: 'row' }, time, 'ms', val, d.unit || ''), h('label', { className: 'line' }, 'Shape', h('select', { onchange: (e) => { if (set(f.get().points, e.target.value)) auto(); } }, ...AF.CURVES.map((k) => h('option', { value: k, textContent: CURVE_WORDS[k], selected: k === (f.get().curve || 'exp') })))), h('button', { textContent: 'Remove point', disabled: lock || f.get().points.length < 2, onclick: () => { const all = clone(f.get().points); all.splice(at, 1); pick = -1; shut(); if (set(all)) auto(); } })); };
  const at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  grabTouch(c, (px, py) => pen() || find(px, py, 26) !== null);
  c.addEventListener('pointermove', (e) => { if (!held) c.style.cursor = pen() ? 'crosshair' : find(...at(e), 13) !== null ? 'grab' : 'copy'; });
  c.addEventListener('dblclick', (e) => { if (pen()) return; const i = find(...at(e), 13), all = f.get().points; if (i !== null && all.length > 1) { shut(); const p = clone(all); p.splice(i, 1); pick = -1; if (set(p)) auto(); } });
  c.addEventListener('pointerdown', (e) => {
    if (e.button || !isCurve(f.get())) return; const [px, py] = at(e), touch = e.pointerType === 'touch', was = clone(f.get()), end = last(); if (barred(f.locked?.())) return;
    if (pen()) { // by hand: the old points under the pen are replaced
      pick = -1; range = room(); const drawn = [], add = (ax, ay) => { const tt = clamp(t(ax), 0, end); drawn.push([tt, U(ay)]); drawn.sort((a, b) => a[0] - b[0]); }; add(px, py);
      follow(e, (dx, dy) => { add(px + dx, py + dy); const a = drawn[0][0], b = drawn[drawn.length - 1][0], norm = tidyPoints(drawn.map(([q, u]) => [q / (end || 1), u])).slice(0, 60); set([...was.points.filter((p) => p[0] < a), ...norm.map(([q, u]) => [+(q * end).toFixed(4), fromU(d, u)]), ...was.points.filter((p) => p[0] > b)], 'linear'); }, (moved) => { range = null; el.sync(); if (moved) auto(); }, 1); return;
    }
    let i = find(px, py, touch ? 26 : 13), added = false; const tt = t(px); if (i === null) { if (tt < 0 || tt > end * 1.02) return; range = room(); i = was.points.findIndex((p) => p[0] > tt); if (i < 0) i = was.points.length; added = true; } else range = room();
    const add = () => { const p = clone(f.get().points); p.splice(i, 0, [+tt.toFixed(4), fromU(d, U(py))]); pick = i; edit('', () => f.put({ ...f.get(), points: p })); lastKey = f.id; };
    const [ox, oy] = added ? [px, py] : [x(was.points[i][0]), Y(was.points[i][1])]; if (added && !touch) add(); else if (!added) { pick = i; el.sync(); }
    follow(e, (dx, dy, v) => { if (added && touch) return; const p = clone(f.get().points); p[i] = [+clamp(t(ox + dx), p[i - 1]?.[0] ?? 0, p[i + 1]?.[0] ?? 60).toFixed(4), fromU(d, U(oy + dy))]; set(p); tip(`${showTime(p[i][0])}  ${show(d, p[i][1])}`, v.clientX, v.clientY); },
      (moved, v) => { range = null; if (v.type === 'pointercancel') { pick = -1; el.sync(); return; } if (added && touch && !moved) add(); el.sync(); if (moved || added) auto(); else values(i); }, 2); if (added && !touch) lastKey = f.id; // adding a point and dragging it on undoes as one
  });
}
