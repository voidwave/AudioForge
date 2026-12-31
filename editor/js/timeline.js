// ---------- tracks: every layer is a clip on one time ruler
let tool = 'move', scroll = 0, renders = 0; // renders counts finished renders, so a lane knows when its waveform is new
const view = { pps: 0, fit: 1, total: 1, auto: true, fresh: 0 }; // pixels per second now and when all is shown, seconds to scroll through, whether it keeps fitting itself, and since which render the sound is new
const folded = new Set(), curvesShown = new Map(); // folded parts, and per layer whether its curves are listed
const headWidth = () => (phone.matches ? 112 : 330), laneWidth = () => $('tl').clientWidth - headWidth();
const LEAD = 9, atX = (t) => LEAD + t * view.pps - scroll, timeAt = (x) => (x + scroll - LEAD) / view.pps; // a little room before 0, so clips that start there can be held

// Force and size change every layer when it plays. The tracks show layers as heard, and edits are turned back into the recipe's own numbers.
let heardAt = -1, heardNow = null;
function heard() { if (heardAt !== rev) { heardAt = rev; const r = AF.applyPerform(R).recipe; heardNow = { master: r.master, layers: new Map(r.layers.map((l) => [l.id, l])) }; } return heardNow; }
const played = (id) => heard().layers.get(id);
const stretch = () => (R.master.loop ? 1 : 2 ** ((clamp(R.perform.size, 0, 1) - 0.5) * 1.4));
/** How much longer each time of a layer is when heard than when written. */
function factors(l) { const s = stretch(), k = (clamp(R.perform.force, 0, 1) - 0.5) * 2 * clamp(l.link, 0, 2); return { start: s, attack: s * 2 ** (-0.6 * k), hold: s, decay: s * 2 ** (0.35 * k), sustainTime: s, release: s }; }
/** When each hit of a layer starts, in seconds. */
const hitsOf = (l) => AF.hitsOf(l, AF.seedOf(R.seed, take)).map((x) => x.at);
/**
 * Where a layer's clip lies. from, to: its edges on the ruler. whole: how long the sound is without a cut, and [a, b] the piece of it
 * that plays. left, right: how much is hidden beyond each edge. one: the length of one hit, hits: when each starts in the whole sound.
 * A recording also has rate (how many of its own seconds pass in one that is heard) and seconds (how long it is itself).
 */
function clipOf(id) {
  const l = played(id), back = !!l.reverse, c = AF.spanOf(l, AF.seedOf(R.seed, take)); let { one, whole, a, b } = c; const empty = c.rate > 0 && !(c.seconds > 0);
  if (empty) { a = 0; one = b = whole = Math.max(...c.hits) + (l.ai?.seconds || 5) / c.rate; } // an AI sound that is not made yet: as long as it is asked to be
  return { l, hits: c.hits, one, whole, a, b, back, rate: c.rate, seconds: c.seconds || 0, empty, from: l.start, to: l.start + b - a, left: back ? whole - b : a, right: back ? a : whole - b };
}
/** Turns a time in a layer's whole sound into its place on the ruler, and back. A reversed layer runs backwards. */
const onRuler = (c, t) => (c.back ? c.from - c.left + c.whole - t : c.from - c.left + t), inSound = (c, t) => (c.back ? c.whole - t + c.from - c.left : t - c.from + c.left);
/** A layer's cut and direction as a text, to tell whether a waveform was made with the same. */
const cutOf = (l) => JSON.stringify([l.trim, !!l.reverse]), isCut = (l) => Object.values(l.trim).some((x) => x > 0);

// ---------- parts and colours
let shownAtRev = -1, shownNow = null;
const partTitle = (p) => (p.id.replace(/\d+$/, '') === p.kind ? PARTS[p.kind].label + (p.id.match(/\d+$/) ? ` ${p.id.match(/\d+$/)[0]}` : '') : p.id[0].toUpperCase() + p.id.slice(1).replace(/_/g, ' '));
const partNote = (p) => { const P = PARTS[p.kind]; return [partTitle(p).startsWith(P.label) ? '' : P.label.toLowerCase(), p.material ?? p.surface ?? p.liquid, p.size !== undefined ? wordOf(P.params.size, p.size) : ''].filter(Boolean).join(', '); };
/** Layers the way they are listed: under the part that made them, then those added by hand. */
function listed() {
  if (shownAtRev === rev) return shownNow; shownAtRev = rev; const groups = R.parts.map((p, i) => ({ id: p.id, name: partTitle(p), note: partNote(p), colour: PALETTE[i % PALETTE.length], layers: R.layers.filter((l) => l.part === p.id) }));
  const own = R.layers.filter((l) => !R.parts.some((p) => p.id === l.part)), colours = new Map([['*', MASTER]]);
  if (own.length) groups.push({ id: '', name: 'Added by hand', note: '', colour: PALETTE[R.parts.length % PALETTE.length], layers: own });
  for (const g of groups) { colours.set(`part:${g.id}`, g.colour); g.layers.forEach((l, i) => colours.set(l.id, R.parts.length ? g.colour : PALETTE[i % PALETTE.length])); }
  return (shownNow = { groups, colours, order: groups.flatMap((g) => g.layers.map((l) => l.id)) });
}
/** A layer's name. Where two are called the same, the part it belongs to comes first: Latch contact, Door contact. */
const nameOf = (l) => { const p = R.parts.find((x) => x.id === l.part); return p && R.layers.some((x) => x !== l && x.name === l.name) ? `${partTitle(p)} ${l.name[0].toLowerCase()}${l.name.slice(1)}` : l.name; };
const colourOf = (id) => listed().colours.get(id) ?? MASTER;
const anySolo = () => R.layers.some((l) => l.solo), quiet = (l) => l.mute || (anySolo() && !l.solo);

// ---------- settings that can change over time
const paramField = (id, k) => { const d = METHODS[layer(id).method].params[k]; return field(d, () => layer(id)?.params, k, `${id}.p.${k}`, { locked: () => layer(id)?.locked, span: () => oneLength(id), curves: true, not: id, inside: true }); };
const effectField = (id, i, k) => { const list = () => (id === '*' ? R.master : layer(id))?.effects, d = EFFECTS[list()[i].type].params[k]; return field(d, () => list()?.[i], k, `${id}.fx${i}.${k}`, { locked: () => layer(id)?.locked, span: () => wholeLength(id), curves: true, name: `${EFFECTS[list()[i].type].label}: ${d.label.toLowerCase()}` }); };
/** Length of everything a layer plays, in the recipe's own seconds. */
const wholeLength = (id) => { const l = layer(id); return l ? AF.spanOf(l, AF.seedOf(R.seed, take)).whole || l.ai?.seconds || 1 : sound?.duration || 1; };
/** Length of one hit of a layer, in the recipe's own seconds. */
const oneLength = (id) => { const l = layer(id); return (l && AF.spanOf(l, AF.seedOf(R.seed, take)).one) || l?.ai?.seconds || 1; };
/** Every setting of a layer, or of the master, that can be a curve. */
function movable(id) {
  const l = layer(id), out = []; if (l) for (const [k, d] of Object.entries(METHODS[l.method].params)) if (d.auto && AF.isVisible(d, l.params)) out.push(paramField(id, k));
  (l ?? R.master).effects.forEach((e, i) => { for (const [k, d] of Object.entries(EFFECTS[e.type].params)) if (d.auto && AF.isVisible(d, e)) out.push(effectField(id, i, k)); }); return out;
}
const curvesOf = (id) => movable(id).filter((f) => isCurve(f.get()));
const curveName = (f) => f.name ?? shortName(f);
/** Choose a setting that should change over time. */
function curveMenu(anchor, id) {
  const all = movable(id); menu(anchor, 'Change over time', ['Change over time', ...all.map((f) => [curveName(f), () => { makeCurve(f); curvesShown.set(id, true); showCurve(f); }, { on: isCurve(f.get()), off: !!layer(id)?.locked && !isCurve(f.get()), title: f.d.help }]), all.length ? null : h('p', { className: 'hint', textContent: 'Nothing here can change over time. Use the envelope or a wobble instead.' })]);
}

// ---------- zoom and place
const zoomRange = () => { const w = Math.max(50, laneWidth() - LEAD), low = w / view.total; return [low, Math.max(low * 1.01, Math.min(48000, 8e6 / view.total))]; };
/** Works out how long the tracks are and, until the person zooms, fits them to the window. */
function measureView() {
  const full = laneWidth(), w = full - LEAD; if (w <= 0) return; $('tl').style.setProperty('--lw', `${full}px`); const M = heard().master, D = M.duration > 0 ? M.duration : 0, clips = R.layers.map((l) => clipOf(l.id)), last = M.loop ? D : Math.max(D, 0.02, ...clips.map((c) => c.to));
  const room = last * (M.loop ? 1.03 : 1.1), echo = M.loop ? room : Math.max(room, (sound?.duration ?? 0) * 1.02), span = phone.matches ? room : Math.min(echo, last * 2); // a wide window also shows the echo after the last clip
  const uncutTo = M.loop ? 0 : Math.max(0, ...clips.map((c) => c.to + c.right)), all = Math.max(echo, uncutTo * 1.02); // what is cut off can still be scrolled to, and a cut does not change the zoom
  if (held && view.pps) view.total = Math.max(view.total, all);
  else {
    view.fit = w / span; if (!view.pps || view.fresh !== null || (view.auto && (last * 1.01 * view.pps > w || Math.max(span, uncutTo) * view.pps < w * 0.6))) view.pps = view.fit;
    view.total = soundRev === rev && !clips.some((c) => c.left > 0.0002 || c.right > 0.0002) ? all : Math.max(all, w / view.pps); // the zoom stays while something is cut, and until the new length is known
    if (sound && !stale && renders > view.fresh) view.fresh = null; // its length is known now
    const [a, b] = zoomRange(); view.pps = clamp(view.pps, a, b);
  }
  widen(); scroll = $('tl').scrollLeft; showZoom(); showHead(position(), true);
}
const widen = () => { $('tlin').style.width = `${headWidth() + Math.max(laneWidth(), LEAD + view.total * view.pps)}px`; };
function showZoom() { const [a, b] = zoomRange(), u = Math.log(view.pps / a) / Math.log(b / a); $('zoom').value = u; $('zoom').style.setProperty('--p', clamp(u, 0, 1)); $('snapText').textContent = `Snap ${showTime(gridStep() / 10)}`; }
/** Zooms so that the time under x, in pixels from the left of the lanes, stays where it is. */
function zoomTo(pps, x = laneWidth() / 2) {
  view.fresh = null;
  const [a, b] = zoomRange(), t = timeAt(x); view.pps = clamp(pps, a, b); view.auto = Math.abs(view.pps / view.fit - 1) < 0.03; widen();
  $('tl').scrollLeft = scroll = Math.max(0, LEAD + t * view.pps - x); scroll = $('tl').scrollLeft; showZoom(); showHead(position(), true); paintLanes();
}
const zoomFit = () => { view.auto = true; view.pps = 0; measureView(); $('tl').scrollLeft = scroll = 0; paintLanes(); };
/** A sound was opened: show all of it, with one curve listed so people see that curves exist. */
function freshView() { view.pps = 0; view.auto = true; view.fresh = renders; revealed = sel; folded.clear(); curvesShown.clear(); eqPicks.clear(); const l = R.layers.find((x) => isCurve(x.params.freq)) ?? R.layers.find((x) => curvesOf(x.id).length); if (l) curvesShown.set(l.id, true); $('tl').scrollTo(0, 0); scroll = 0; }
const gridStep = () => tickStep(1 / (view.pps || 1000), phone.matches ? 62 : 74);

let snapMarks = [];
/** Remembers what a drag can stick to: other clips' edges and the playhead. */
const markSnaps = (skip = []) => { snapMarks = [0, cursor, ...R.layers.filter((l) => !skip.includes(l.id)).flatMap((l) => { const c = clipOf(l.id); return [c.from, c.to]; })]; if (heard().master.duration > 0) snapMarks.push(heard().master.duration); };
/** Moves a time to the nearest edge or grid line. Alt turns this off. also: a second time that moves along and may stick instead. */
function snapped(t, e, also) {
  guide(null); if (!prefs.snap || e.altKey) return t; let best = 7 / view.pps, by = null;
  for (const m of snapMarks) for (const x of also === undefined ? [t] : [t, also]) if (Math.abs(m - x) < best) { best = Math.abs(m - x); by = m - x; guideAt = m; }
  if (by !== null) { guide(guideAt); return t + by; } const s = gridStep() / 10; return Math.round(t / s) * s;
}
let guideAt = 0, chase = false, turned = null; // chase: zoomed in, the view turns pages with the playhead after Play was pressed, and goes back to `turned` at the end
const guide = (t) => { const e = $('guide'); if (!e) return; e.hidden = t === null; if (t !== null) e.style.transform = `translateX(${LEAD + t * view.pps}px)`; };
function placeHead(t) {
  const e = $('head'); if (!e) return; const x = LEAD + t * view.pps; e.style.transform = $('mark').style.transform = `translateX(${x}px)`;
  if (!voice) { if (turned !== null) { $('tl').scrollLeft = scroll = turned; turned = null; } return; }
  const w = laneWidth(), at = x - scroll; if (!chase || view.auto || held || !voice.main || (at <= w && at >= 0)) return; turned ??= scroll; $('tl').scrollLeft = Math.max(0, x - w * 0.08); scroll = $('tl').scrollLeft;
}

// ---------- painting
const lane = (paint, sig, props = {}) => { const c = h('canvas', { className: 'lane live', ...props }); Object.assign(c, { paint, sig, sync: () => paintLane(c) }); return c; };
function paintLane(c) {
  const row = c.parentElement, tl = $('tl'), sticky = row.classList.contains('ruler'); if (!sticky && (row.offsetTop > tl.scrollTop + tl.clientHeight || row.offsetTop + row.offsetHeight < tl.scrollTop)) { c.last = null; return; }
  const now = `${c.sig()}|${view.pps}|${scroll}|${c.clientWidth}|${c.clientHeight}`; if (now === c.last) return; c.last = now; const [g, w, H] = fit(c); if (w) c.paint(g, w, H);
}
const paintLanes = () => { if (mode === 'layers') for (const c of $('tlin').querySelectorAll('canvas.lane')) paintLane(c); };
function timeLines(g, w, H) { const st = gridStep(); g.fillStyle = '#2b3035'; for (let k = Math.ceil(timeAt(0) / st); k * st <= timeAt(w); k++) g.fillRect(Math.round(atX(k * st)), 0, 1, H); }
const mixInk = (a, b, k) => { const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), [x, y] = [p(a), p(b)]; return `rgb(${x.map((v, i) => Math.round(v * k + y[i] * (1 - k))).join()})`; };
const LANE = '#1b1e21';

/** The hit whose envelope is shown on a clip: the first one that is heard. */
const firstHeard = (c) => c.hits.reduce((best, t, i) => (t >= c.a - 0.001 && (c.hits[best] < c.a - 0.001 || t < c.hits[best]) ? i : best), 0);
const INSET = 13; // the fade spots keep this far from the edges, so an edge can be held beside them
/** The spots on a selected clip that can be dragged besides its edges: [x, y, what, setting]. */
function clipSpots(id, H) {
  const c = clipOf(id); if (c.rate) { if (tool === 'env' || c.empty) return []; } else if (tool === 'env') { const t0 = c.hits[firstHeard(c)]; return envPoints(c.l.env).map(([t, y], i) => [atX(onRuler(c, t0 + t)), 5 + (1 - y) * (H - 12), 'env', i]); }
  const x0 = atX(c.from), x1 = atX(c.to); if (H < 40 || x1 - x0 < 44) return []; const { fadeIn, fadeOut } = c.l.trim;
  return [[clamp(atX(c.from + fadeIn), x0 + INSET, x1 - INSET), 9, 'in'], [clamp(atX(c.to - fadeOut), x0 + INSET, x1 - INSET), 9, 'out']];
}
function paintClip(g, w, H, id) {
  timeLines(g, w, H); const c = clipOf(id), T = c.l.trim, len = c.to - c.from, colour = colourOf(id), on = sel === id, x0 = atX(c.from), x1 = Math.max(x0 + 3, atX(c.to)), top = 3, tall = H - 6, s = stems[id], a = clamp(x0, -8, w + 8), b = clamp(x1, -8, w + 8);
  g.beginPath(); g.roundRect(a, top, Math.max(1, b - a), tall, 4); g.fillStyle = mixInk(colour, LANE, 0.16); g.fill();
  if (s && !c.empty) {
    const draw = (x, zero, from, to, more) => { const p = Math.max(0, Math.floor(from)), q = Math.min(w, Math.ceil(to)); if (p < q) trace(g, x, sound.sampleRate, { from: p, to: q, at: (i) => timeAt(i) - zero, mid: H / 2, tall: tall / 2 - 1, peak: peakOfStem[id], colour, bend: 0.75, ...more }); };
    const all = uncut[id] ?? s, zero = c.from - c.left - (uncut[id] ? 0 : starts[id] ?? 0), moved = c.from - (starts[id] ?? c.from); // the waveform follows the clip while a new render is on its way
    const end = Math.max(x0 + 1, Math.floor(x1)); if (made[id] === cutOf(layer(id))) { draw(s, moved, x0, end); g.globalAlpha = 0.3; draw(s, moved, Math.ceil(x1), atX(sound.duration), { thin: true }); g.globalAlpha = 1; } // thin: what effects leave ringing after the clip
    else draw(all, zero, x0, end, { gain: (i) => AF.fadeAt(T, timeAt(i) - c.from, len) });
    if (on) for (const [from, to] of [[atX(c.from - c.left), x0], [x1, atX(c.to + c.right)]]) { // what is cut away, up to where an edge can be pulled
      if (to - from < 1) continue; draw(all, zero, from, to, { colour: '#59636b', thin: true });
      const l = Math.max(-9, from), r = Math.min(w + 9, to); if (l < r) { g.beginPath(); g.roundRect(l + 0.5, top + 0.5, r - l - 1, tall - 1, 4); g.setLineDash([3, 4]); g.strokeStyle = '#59636b'; g.lineWidth = 1; g.stroke(); g.setLineDash([]); }
    }
  }
  if (T.fadeIn > 0 || T.fadeOut > 0) for (const [from, to] of [[c.from, Math.min(c.to, c.from + T.fadeIn)], [Math.max(c.from, c.to - T.fadeOut), c.to]]) {
    if (to <= from) continue; const l = Math.max(-2, atX(from)), r = Math.min(w + 2, atX(to)), y = (x) => top + 1 + (1 - AF.fadeAt(T, clamp(timeAt(x) - c.from, 0, len), len)) * (tall - 2); if (l >= r) continue;
    g.beginPath(); g.moveTo(l, top); for (let x = l; x < r; x += 1) g.lineTo(x, y(x)); g.lineTo(r, y(r)); g.lineTo(r, top); g.closePath(); g.fillStyle = LANE; g.globalAlpha = 0.5; g.fill(); g.globalAlpha = 1;
    g.beginPath(); for (let x = l; x < r; x += 1) g.lineTo(x, y(x)); g.lineTo(r, y(r)); g.strokeStyle = on ? '#ffffff' : mixInk(colour, LANE, 0.75); g.lineWidth = 1.4; g.stroke();
  }
  if (tool === 'env' && !c.rate) { const first = firstHeard(c); c.hits.forEach((hit, i) => {
    const y = (t) => 5 + (1 - AF.envAt(c.l.env, t)) * (H - 12), [p, q] = [atX(onRuler(c, hit)), atX(onRuler(c, hit + c.one))], l = Math.max(0, Math.min(p, q)), r = Math.min(w, Math.max(p, q)); if (l >= r) return;
    g.beginPath(); for (let x = l; x <= r; x += 1) g.lineTo(x, y(inSound(c, timeAt(x)) - hit)); g.strokeStyle = on ? '#ffffff' : colour; g.globalAlpha = i === first ? 1 : 0.4; g.lineWidth = 1.6; g.stroke(); g.globalAlpha = 1;
  }); }
  const note = c.rate ? tapeNote(id) : ''; if (note && b - a > 30) { g.save(); g.beginPath(); g.rect(a, top, b - a, tall); g.clip(); g.font = `13px ${FONT}`; g.textAlign = 'left'; g.fillStyle = on ? '#ffffff' : mixInk(colour, LANE, 0.85); g.fillText(note, Math.max(a, 0) + 9, c.empty ? H / 2 + 4 : top + 15); g.restore(); }
  if (!on) { g.beginPath(); g.roundRect(a + 0.5, top + 0.5, Math.max(1, b - a - 1), tall - 1, 4); if (c.empty) g.setLineDash([5, 4]); g.strokeStyle = mixInk(colour, LANE, 0.5); g.lineWidth = 1; g.stroke(); g.setLineDash([]); return; }
  g.beginPath(); g.roundRect(a + 1, top + 1, Math.max(1, b - a - 2), tall - 2, 4); g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.stroke();
  if (tool === 'move' && !c.empty) { const k = Math.min(6, (x1 - x0) / 4); g.fillStyle = '#ffffff'; g.fillRect(x0, top + 1, k, tall - 2); g.fillRect(x1 - k, top + 1, k, tall - 2); }
  for (const [x, y, what] of clipSpots(id, H)) if (what === 'env') dot(g, x, y, '#ffffff'); else { g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = LANE; g.lineWidth = 1.5; g.stroke(); }
}

// ---------- editing clips
/** What a press at x, y on a layer's lane takes hold of. */
function grabAt(id, x, y, H, touch) {
  const c = clipOf(id), x0 = atX(c.from), x1 = Math.max(x0 + 3, atX(c.to)), near = touch ? 20 : 9; let best = touch ? 24 : 11, hit = null;
  if (sel === id) for (const [sx, sy, what, i] of clipSpots(id, H)) { if (what !== 'env' && y > H * 0.48) continue; const q = Math.hypot(sx - x, sy - y); if (q < best) { best = q; hit = { what, i }; } } if (hit) return hit; // fades in the upper half, edges below
  if (touch && x1 - x0 < 48) return x > x0 - 16 && x < x1 + 16 ? { what: 'body' } : null; // too small to aim at an edge: move it, or zoom in to trim
  const out = touch ? 18 : 5, inside = Math.min(near, (x1 - x0) / 4); if (c.empty) return x >= x0 && x <= x1 ? { what: 'body' } : null; if (tool === 'move' && x > x1 - inside && x < x1 + out) return { what: 'right' }; if (tool === 'move' && x > x0 - out && x < x0 + inside) return { what: 'left' };
  return x >= x0 && x <= x1 ? { what: 'body' } : null;
}
const CURSORS = { left: 'ew-resize', right: 'ew-resize', in: 'ew-resize', out: 'ew-resize', env: 'grab', body: 'grab' };
/**
 * Moves an edge of a clip to time t. What lies beyond is cut away or comes back, and all the rest stays exactly as it was.
 * was and c are the layer and its clip before. Returns the new time and how much is hidden beyond the edge.
 */
function setEdge(l, was, c, side, t) {
  if (c.rate) { // a recording: its cut is in its own seconds, which pass c.rate times as fast as those on the ruler
    if (c.empty) return [side === 'left' ? c.from : c.to, 0]; const S = c.seconds, [ca, cb] = AF.pieceOf(was.trim, S), put2 = (k, v) => { l.trim[k] = v <= 0.0005 || (k === 'to' && v >= S - 0.0005) ? 0 : +v.toFixed(4); };
    if (side === 'left') { const d = clamp(t, Math.max(0, c.from - c.left), c.to - 0.002) - c.from; l.start = +Math.max(0, was.start + d / stretch()).toFixed(6); if (c.back) put2('to', cb - d * c.rate); else put2('from', ca + d * c.rate); return [c.from + d, c.left + d]; }
    const d = clamp(t, c.from + 0.002, c.to + c.right) - c.to; if (c.back) put2('from', ca - d * c.rate); else put2('to', cb + d * c.rate); return [c.to + d, c.right - d];
  }
  const s = stretch(), T = l.trim, cut = (k, v, none, digits = 6) => { T[k] = v <= 0.0001 || Math.abs(v - none) < 0.0002 ? 0 : +v.toFixed(digits); }, whole = c.whole / s, from = Math.min(was.trim.from, whole - 0.002), to = c.b / s;
  if (side === 'left') {
    const d = +((clamp(t, Math.max(0, c.from - c.left), c.to - 0.002) - c.from) / s).toFixed(4); l.start = +Math.max(0, was.start + d).toFixed(6);
    if (c.back) cut('to', to - d, whole); else cut('from', from + d); return [c.from + d * s, c.left + d * s];
  }
  const d = +((clamp(t, c.from + 0.002, c.to + c.right) - c.to) / s).toFixed(4); if (c.back) cut('from', from - d, undefined, 4); else cut('to', to + d, whole, 4); return [c.to + d * s, c.right - d * s];
}
/** Sets one fade of a clip, as long as the other leaves room. */
function setFade(l, c, k, v) { const s = stretch(), other = c.l.trim[k === 'fadeIn' ? 'fadeOut' : 'fadeIn'], x = clamp(v, 0, Math.max(0, c.to - c.from - other)); l.trim[k] = +(x / s).toFixed(4); return x; }
const clearCut = (l) => { l.start = +Math.max(0, l.start - clipOf(l.id).left / stretch()).toFixed(6); for (const k of Object.keys(l.trim)) l.trim[k] = 0; };
function dragClip(e, id, { what, i }) {
  const l0 = layer(id), was = clone(l0), k = factors(l0), c = clipOf(id), s0 = scroll, env0 = clone(c.l.env), H = e.target.clientHeight, { fadeIn, fadeOut } = c.l.trim; let ok, label = ''; markSnaps([id]);
  follow(e, (dx, dy, v) => {
    if (ok === undefined && (what === 'in' || what === 'out') && Math.abs(atX(c.from + fadeIn) - atX(c.to - fadeOut)) < 8) what = dx < 0 ? 'in' : 'out'; // both fades meet here: the way it goes says which
    ok ??= !barred(l0.locked); if (!ok) return; const box = $('tl').getBoundingClientRect(), dt = (dx + scroll - s0) / view.pps;
    if (v.clientX > box.right - 16) $('tl').scrollLeft += 14; else if (v.clientX < box.left + headWidth() + 10 && scroll > 0) $('tl').scrollLeft -= 14;
    edit(`${id}.clip`, () => {
      const l = layer(id);
      if (what === 'body') { const s = clamp(snapped(c.from + dt, v, c.to + dt), 0, AF.LAYER.start.max * k.start); l.start = +(s / k.start).toFixed(4); label = `Starts at ${showTime(s)}`; }
      if (what === 'left' || what === 'right') {
        const at = c[what === 'left' ? 'from' : 'to'], [t, hidden] = setEdge(l, was, c, what, snapped(at + dt, v)), past = what === 'right' && c.to + dt > c.to + c.right + 12 / view.pps;
        label = past ? (c.rate ? 'The recording ends here.' : 'The sound ends here. Hold and Decay make it longer.') : `${what === 'left' ? 'Starts' : 'Ends'} at ${showTime(t)}, ${hidden > 0.0002 ? `${showTime(hidden)} cut off` : 'nothing cut off'}`;
      }
      if (what === 'in') label = `Fade in ${showTime(setFade(l, c, 'fadeIn', snapped(c.from + fadeIn + dt, v) - c.from))}`;
      if (what === 'out') label = `Fade out ${showTime(setFade(l, c, 'fadeOut', c.to - snapped(c.to - fadeOut + dt, v)))}`;
      if (what === 'env') { const p = envPoints(env0)[i]; moveCorner(l, i, p[0] + (c.back ? -dt : dt), p[1] - dy / (H - 12), env0, k); label = `${AF.ENV[p[2]].label} ${showTime(played2(l, p[2], k))}${p[2] === 'decay' && l.env.sustain ? `, level ${Math.round(l.env.sustain * 100)}%` : ''}`; }
    }); tip(label, v.clientX, v.clientY - 14);
  }, (moved) => { guide(null); if (moved && ok) auto(); });
}
const played2 = (l, key2, k) => l.env[key2] * k[key2];
function dragPart(e, id) { // moves a whole part, with what was changed by hand
  const p0 = partOf(`part:${id}`), was = clone(R.layers.filter((l) => l.part === id)), s = stretch(), from = p0.start, first = Math.min(from, ...was.map((l) => l.start)), edge = Math.min(...was.map((l) => clipOf(l.id).from)), s0 = scroll; markSnaps(was.map((l) => l.id));
  follow(e, (dx, dy, v) => {
    const t = snapped(edge + (dx + scroll - s0) / view.pps, v), d = clamp((t - edge) / s, -first, PARTS[p0.kind].params.start.max - from);
    edit(`${id}.part`, () => { partOf(`part:${id}`).start = +(from + d).toFixed(4); for (const w of was) if (!w.locked) layer(w.id).start = +(w.start + d).toFixed(4); }); tip(`Starts at ${showTime(edge + d * s)}`, v.clientX, v.clientY - 14);
  }, (moved) => { guide(null); if (moved) auto(); });
}
/** Lets a lane move the playhead: a click sets it, a drag scrubs. */
function scrub(e, c) {
  const at = (v) => { const x = v.clientX - c.getBoundingClientRect().left, t = clamp(timeAt(x), 0, view.total), m = prefs.snap && !v.altKey ? snapMarks.find((s) => Math.abs(s - t) < 5 / view.pps) : undefined; setCursor(m ?? t); }; markSnaps(); snapMarks = snapMarks.filter((t) => t !== cursor); at(e);
  follow(e, (dx, dy, v) => at(v), () => { if (voice?.main) play(sound, cursor); }, 1);
}
function clipEvents(c, id) {
  const xy = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  grabTouch(c, (x, y) => tool !== 'draw' && sel === id && grabAt(id, x, y, c.clientHeight, true) !== null);
  c.addEventListener('pointermove', (e) => { if (held || e.pointerType === 'touch') return; const g = tool === 'draw' ? null : grabAt(id, ...xy(e), c.clientHeight); c.style.cursor = tool === 'draw' ? 'crosshair' : g ? CURSORS[g.what] : ''; });
  c.addEventListener('pointerdown', (e) => {
    if (e.button) return; const [x, y] = xy(e), touch = e.pointerType === 'touch', was = sel === id, g = grabAt(id, x, y, c.clientHeight, touch);
    if (touch && (!was || !g || tool === 'draw')) { follow(e, () => {}, (moved, v) => { if (moved || v.type === 'pointercancel') return; select(id); if (!g) setCursor(timeAt(x)); else if (tool === 'draw') startCurve(c, id); }, 8); return; } // a finger first selects, then drags
    select(id); if (tool === 'draw') { startCurve(c, id); return; } if (g) dragClip(e, id, grabAt(id, x, y, c.clientHeight, touch) ?? g); else scrub(e, c);
  });
}
function startCurve(anchor, id) { if (curvesOf(id).length) { curvesShown.set(id, true); refresh(); if (phone.matches) showCurve(curvesOf(id)[0]); } else curveMenu(anchor, id); }

// ---------- rows
const row = (cls, head, ...rest) => h('div', { className: `row2 ${cls}` }, h('div', { className: 'head' }, ...head), ...rest);
/** A small button for mute, solo or lock. on() says whether it is lit, flip() switches it. */
function flag(cls, face, label, on, flip) { const b = h('button', { className: `t ${cls} live`, 'aria-label': label, title: label, onclick: flip }, face); b.sync = () => { const v = on(); b.classList.toggle('on', v); b.setAttribute('aria-pressed', String(v)); }; b.sync(); return b; }
const flipLayer = (id, k) => { if (edit('', () => { const l = layer(id); if (l[k]) delete l[k]; else l[k] = true; }) && k !== 'locked') auto(); };
const flags = (id, size = 15) => { const n = nameOf(layer(id)); return [flag('m', 'M', `Mute ${n}`, () => !!layer(id)?.mute, () => flipLayer(id, 'mute')), flag('s', 'S', `Solo ${n}`, () => !!layer(id)?.solo, () => flipLayer(id, 'solo')), flag('l', icon('lock', size), `Lock ${n}, so nothing changes it`, () => !!layer(id)?.locked, () => flipLayer(id, 'locked'))]; };
const levelField = (id) => field({ ...AF.LAYER.gain, fader: true }, () => layer(id), 'gain', `${id}.gain`, { locked: () => layer(id)?.locked, name: 'Level' });
const nameButton = (id, name, sub, act2) => h('button', { className: 'nm sc', style: `background:${colourOf(id)}`, title: name, onclick: act2 ?? (() => select(id)), ondblclick: (e) => { if (layer(id)) renameLayer(e.currentTarget, id); } }, h('span', { textContent: name }), sub ? h('small', { textContent: sub }) : null);
const rightClick = (el, id) => el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (held) return; select(id); layerMenu({ getBoundingClientRect: () => new DOMRect(e.clientX, e.clientY, 0, 0), contains: () => false }, id); });

function rulerRow(n) {
  const c = lane((g, w, H) => {
    const st = gridStep(), M = heard().master; g.font = `${phone.matches ? 14 : 13}px ${FONT}`; const a = Math.floor(timeAt(0) / st), all = []; for (let k = Math.max(0, a); k * st <= timeAt(w); k++) all.push(k * st);
    const ms = timeAt(w) < 1, room = (t, unit) => atX(t) + 6 + g.measureText(unit).width < w; let last = all.length - 1; const say2 = (t) => String(+(ms ? t * 1000 : t).toFixed(4)); while (last > 0 && !room(all[last], `${say2(all[last])} ms`)) last--;
    all.forEach((t, i) => { const x = Math.round(atX(t)); g.fillStyle = '#59626a'; g.fillRect(x, 0, 1, H); g.fillStyle = '#bcc4ca'; const label = say2(t) + (i === last ? (ms ? ' ms' : ' s') : ''); if (x > -4 && room(t, label)) g.fillText(label, x + 6, phone.matches ? 17 : 18); });
    if (M.duration > 0) { const x = atX(M.duration); g.fillStyle = M.loop ? '#e8ebed' : '#89939b'; g.fillRect(atX(0), H - 4, x - atX(0), 4); g.beginPath(); g.roundRect(x - 5, H - 15, 10, 15, 2); g.fill(); }
  }, () => `${heard().master.duration}|${heard().master.loop}`, { title: 'Click to place the playhead, double-click to see everything' }); let tapped = -1e9;
  const onEnd = (e, near) => { const M = heard().master, r = c.getBoundingClientRect(); return M.duration > 0 && Math.abs(atX(M.duration) - (e.clientX - r.left)) < near && e.clientY - r.top > r.height * 0.3; };
  grabTouch(c, () => true); c.addEventListener('pointermove', (e) => { if (!held) c.style.cursor = onEnd(e, 9) ? 'ew-resize' : ''; });
  c.addEventListener('pointerdown', (e) => {
    if (e.button) return; if (!onEnd(e, e.pointerType === 'touch' ? 22 : 9)) { if (e.timeStamp - tapped < 350) { tapped = -1e9; zoomFit(); return; } tapped = e.timeStamp; scrub(e, c); return; } const was = heard().master.duration, s = stretch(); markSnaps();
    follow(e, (dx, dy, v) => { const D = clamp(snapped(was + dx / view.pps, v), 0.05, 60); edit('master.duration', () => setParts(null, { duration: +(D / s).toFixed(3) })); tip(`${R.master.loop ? 'Loop' : 'Length'} ${showTime(D)}`, v.clientX, v.clientY); }, (moved) => { guide(null); if (moved) auto(); });
  });
  const count = `${n} layer${n === 1 ? '' : 's'}`;
  return row('ruler', phone.matches ? [h('span', { textContent: count })] : [h('b', { className: 'gap', textContent: count }), h('button', { className: 'small', textContent: '+ Add layer', onclick: (e) => addMenu(e.currentTarget) })], c, h('div', { id: 'mark', innerHTML: '<svg viewBox="0 0 16 14" width="16" height="14"><path d="M1 0h14v6l-7 8-7-8z"/></svg>' }));
}
function partRow(g) {
  const all = () => R.layers.filter((l) => l.part === g.id || (!g.id && !R.parts.some((p) => p.id === l.part))), set = (k, v) => act(() => all().forEach((l) => { if (v) l[k] = true; else delete l[k]; })), closed = folded.has(g.id), key2 = `part:${g.id}`;
  const c = lane((x, w, H) => { timeLines(x, w, H); const list = all(); if (!list.length) return; const e = list.map((l) => clipOf(l.id)), a = atX(Math.min(...e.map((q) => q.from))), b = atX(Math.max(...e.map((q) => q.to))); x.beginPath(); x.roundRect(clamp(a, -9, w + 9), H / 2 - 4, Math.max(2, clamp(b, -9, w + 9) - clamp(a, -9, w + 9)), 8, 4); x.fillStyle = g.colour; x.globalAlpha = sel === key2 ? 1 : 0.55; x.fill(); x.globalAlpha = 1; }, () => `${sel === key2}|${JSON.stringify(all().map((l) => { const q = clipOf(l.id); return [q.from, q.to]; }))}`, g.id ? { title: 'Drag to move the whole part' } : {});
  c.addEventListener('pointerdown', (e) => { if (e.button) return; if (!g.id) { scrub(e, c); return; } select(key2); const x = e.clientX - c.getBoundingClientRect().left, t = timeAt(x), e2 = all().map((l) => clipOf(l.id)); if (e2.length && t > Math.min(...e2.map((q) => q.from)) - 0.01 && t < Math.max(...e2.map((q) => q.to))) dragPart(e, g.id); else scrub(e, c); });
  const r = row('group live', [h('button', { className: `tri${closed ? ' shut' : ''}`, style: `color:${g.colour}`, 'aria-expanded': String(!closed), 'aria-label': `${closed ? 'Show' : 'Hide'} the layers of ${g.name}`, onclick: () => { if (closed) folded.delete(g.id); else folded.add(g.id); refresh(); }, innerHTML: '<svg viewBox="0 0 12 12" width="11" height="11"><path d="M1 3h10L6 9z" fill="currentColor"/></svg>' }),
    h(g.id ? 'button' : 'span', { className: 'who', title: g.id ? 'Show the controls of this part' : '', onclick: () => { if (g.id) select(key2); } }, h('b', { style: `color:${g.colour}`, textContent: g.name }), h('span', { textContent: g.note })),
    flag('m', 'M', `Mute everything in ${g.name}`, () => all().length > 0 && all().every((l) => l.mute), () => set('mute', !all().every((l) => l.mute))), flag('s', 'S', `Solo ${g.name}`, () => all().length > 0 && all().every((l) => l.solo), () => set('solo', !all().every((l) => l.solo)))], c);
  r.sync = () => r.classList.toggle('sel', sel === key2); if (g.id) r.dataset.id = key2; return r;
}
function trackRow(l) {
  const id = l.id, level = levelField(id), small = phone.matches, c = lane((g, w, H) => paintClip(g, w, H, id), () => { const p = played(id); return `${renders}|${sel === id}|${tool}|${colourOf(id)}|${JSON.stringify([p.start, p.env, p.repeat, p.reverse, p.trim, isTape(p) ? [p.params, p.pitch, p.ai?.seconds, tapeNote(id)] : 0])}`; }, { 'aria-label': `${nameOf(l)} on the timeline` });
  const has = curvesOf(id).length, cv = small ? null : h('button', { className: `cv${has ? ' has' : ''}`, 'aria-label': `Curves of ${nameOf(l)}`, title: has ? 'Show or hide its curves' : 'Change a setting over time', 'aria-pressed': String(!!has && !!curvesShown.get(id)), onclick: (e) => { select(id); if (curvesOf(id).length) { curvesShown.set(id, !curvesShown.get(id)); refresh(); } else curveMenu(e.currentTarget, id); } }, icon('curve', 16));
  const name = nameButton(id, nameOf(l), small ? '' : METHODS[l.method].label), r = row('track live', small ? [name] : [name, ...flags(id, 14), h('div', { className: 'lv' }, fader(level), h('div', { className: 'lvt' }, readout(level), cv)), h('div', { className: 'meter up', 'data-lvl': id }, h('i'))], c);
  r.dataset.id = id; clipEvents(c, id); rightClick(r, id); if (!small) reorder(name, id);
  r.sync = () => { const now = layer(id); if (!now) return; r.classList.toggle('sel', sel === id); r.classList.toggle('dim', quiet(now)); }; return r;
}
function curveRow(id, f) {
  const c = lane((g, w, H) => { timeLines(g, w, H); el.paint(g, w, H); }, () => { const l = played(id); return `${JSON.stringify(f.get())}|${l?.start}|${JSON.stringify([l?.trim, l?.reverse, l?.repeat, l?.env])}|${f.span()}|${colourOf(id)}|${tool}|${el.picked()}`; }, { 'aria-label': `${curveName(f)} over time` }), el = { canvas: c, sync: () => { c.last = null; paintLane(c); } };
  // A layer's own settings move with its sound, so backwards on a reversed layer. Those of effects always run forwards.
  const place = () => (id === '*' ? { back: false, from: 0, left: 0 } : { ...clipOf(id), ...(f.inside ? {} : { back: false }) }); curvePad(el, f, { x: (t) => atX(onRuler(place(), t * stretch())), t: (x) => inSound(place(), timeAt(x)) / stretch(), colour: colourOf(id) });
  const range = h('span', { className: 'num live rng' }); range.sync = () => { range.textContent = shown(f, ' to '); };
  const r = row('curve', [h('button', { className: 'who', textContent: `${curveName(f)} curve`, title: 'Edit it larger below', onclick: () => { select(id); showCurve(f); } }), range, h('button', { className: 'x', 'aria-label': `Remove the ${curveName(f)} curve`, title: 'Back to one value', onclick: () => { if (!barred(f.locked?.())) act(() => f.put(f.get().points[0][1])); } }, icon('close', 14))], c);
  r.dataset.of = id; return r;
}
let mixed = null, mixedOf = null;
function masterRow() {
  const c = lane((g, w, H) => {
    timeLines(g, w, H); if (!sound) return; if (mixedOf !== sound) { mixedOf = sound; mixed = new Float32Array(sound.left.length); for (let i = 0; i < mixed.length; i++) mixed[i] = (sound.left[i] + sound.right[i]) / 2; }
    const x0 = atX(0), x1 = atX(sound.duration), a = clamp(x0, -8, w + 8), b = clamp(x1, -8, w + 8), on = sel === '*'; g.beginPath(); g.roundRect(a, 3, Math.max(1, b - a), H - 6, 4); g.fillStyle = mixInk(MASTER, LANE, 0.1); g.fill(); g.strokeStyle = on ? '#ffffff' : mixInk(MASTER, LANE, 0.35); g.lineWidth = on ? 2 : 1; g.stroke();
    trace(g, mixed, sound.sampleRate, { from: Math.max(0, Math.floor(x0)), to: Math.min(w, Math.ceil(x1)), at: timeAt, mid: H / 2, tall: H / 2 - 5, peak: 1, colour: MASTER, bend: 0.75 });
  }, () => `${renders}|${sel === '*'}`, { 'aria-label': 'The whole sound' });
  c.addEventListener('pointerdown', (e) => { if (e.button) return; if (e.pointerType === 'touch') { follow(e, () => {}, (moved, v) => { if (!moved && v.type !== 'pointercancel') select('*'); }, 8); return; } select('*'); scrub(e, c); });
  const r = row('track live', [nameButton('*', 'Master', phone.matches ? '' : 'Whole sound'), ...(phone.matches ? [] : [h('span', { className: 'hint gap', textContent: 'Effects, place, final level' }), h('div', { className: 'meter up', 'data-lvl': '*L' }, h('i')), h('div', { className: 'meter up', 'data-lvl': '*R' }, h('i'))])], c); r.dataset.id = '*'; r.sync = () => r.classList.toggle('sel', sel === '*'); return r;
}
/** Dragging a name up or down changes the order inside its part. */
function reorder(el, id) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button || e.pointerType === 'touch') return; const rows2 = [...$('tlin').querySelectorAll('.track')].filter((r) => layer(r.dataset.id) && layer(r.dataset.id).part === layer(id).part), line2 = h('div', { className: 'drop' }); let at = null;
    follow(e, (dx, dy, v) => {
      at = rows2.findIndex((r) => { const b = r.getBoundingClientRect(); return v.clientY < b.top + b.height / 2; }); if (at < 0) at = rows2.length; const r = rows2[Math.min(at, rows2.length - 1)]; $('tlin').append(line2); line2.style.top = `${r.offsetTop + (at === rows2.length ? r.offsetHeight : 0) - 1}px`; el.classList.add('held');
    }, (moved, v) => {
      line2.remove(); el.classList.remove('held'); if (!moved || v.type === 'pointercancel' || at === null) return; const next = rows2[at]?.dataset.id, from = R.layers.findIndex((l) => l.id === id); if (next === id || rows2[at - 1]?.dataset.id === id) return;
      edit('', () => { const [l] = R.layers.splice(from, 1); const to = next ? R.layers.findIndex((x) => x.id === next) : R.layers.findIndex((x) => x.id === rows2[rows2.length - 1].dataset.id) + 1; R.layers.splice(to, 0, l); });
    }, 6);
  });
}

const trackShape = () => JSON.stringify([phone.matches, [...folded], listed().groups.map((g) => [g.id, g.name, g.note, g.layers.map((l) => { const c = curvesOf(l.id).map((f) => f.id); return [l.id, nameOf(l), l.method, c.length > 0, curvesShown.get(l.id) && !phone.matches ? c : 0, !!curvesShown.get(l.id)]; })])]);
function buildTracks() {
  const small = phone.matches, rows2 = [rulerRow(R.layers.length)];
  for (const g of listed().groups) {
    if (!small && R.parts.length) rows2.push(partRow(g)); if (!small && folded.has(g.id)) continue;
    for (const l of g.layers) { rows2.push(trackRow(l)); if (!small && curvesShown.get(l.id)) for (const f of curvesOf(l.id)) rows2.push(curveRow(l.id, f)); }
  }
  rows2.push(masterRow()); if (small) rows2.push(row('add2', [h('button', { className: 'nm sc', textContent: '+ Add layer', onclick: (e) => addMenu(e.currentTarget) })]));
  $('tlin').replaceChildren(...rows2, h('div', { id: 'guide', hidden: true }), h('div', { id: 'head' })); findMeters(); reveal();
}

// ---------- choosing layers and tools
let revealed = null;
/** Scrolls the selected track into view, once after each new choice. */
function reveal() { if (revealed === sel) return; revealed = sel; const r = $('tlin').querySelector(`.row2[data-id="${CSS.escape(sel ?? '')}"]`), tl = $('tl'); if (!r) return; const top = r.offsetTop - tl.querySelector('.ruler').offsetHeight, end = r.offsetTop + r.offsetHeight - tl.clientHeight; if (tl.scrollTop > top) tl.scrollTop = top; else if (tl.scrollTop < end) tl.scrollTop = Math.min(end, top); }
function select(id) { if (sel === id) return; sel = id; refresh(); reveal(); }
/** Selects the track above or below. */
function selectNext(by) { const all = [...listed().order, '*'], i = all.indexOf(sel); select(all[clamp((i < 0 ? 0 : i + by), 0, all.length - 1)]); }
function setTool(t) { tool = t; for (const b of document.querySelectorAll('[data-tool]')) { const on = b.dataset.tool === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } if (t === 'draw' && layer() && curvesOf(sel).length && !curvesShown.get(sel)) { curvesShown.set(sel, true); refresh(); } paintLanes(); }
/** Moves the selected clip by one step of the grid. */
function nudgeClip(by, far) { const l = layer(); if (!l || barred(l.locked)) return; const s = gridStep() / 10 * (far ? 10 : 1), k = factors(l); if (edit(`${l.id}.nudge`, () => { l.start = +clamp(l.start + by * s / k.start, 0, AF.LAYER.start.max).toFixed(4); })) auto(); }

function wireTracks() {
  const tl = $('tl'); let queued = false, pinch = null;
  for (const k of ['wheel', 'pointerdown']) tl.addEventListener(k, () => { turned = null; chase = false; }, { passive: true, capture: true });
  tl.addEventListener('scroll', () => { scroll = tl.scrollLeft; if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; paintLanes(); }); });
  tl.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomTo(view.pps * Math.exp(-e.deltaY * (Math.abs(e.deltaY) < 40 ? 0.012 : 0.0025)), clamp(e.clientX - tl.getBoundingClientRect().left - headWidth(), 0, laneWidth())); }, { passive: false });
  const spread = (e) => { const [a, b] = e.touches; return [Math.max(30, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), clamp((a.clientX + b.clientX) / 2 - tl.getBoundingClientRect().left - headWidth(), 0, laneWidth())]; };
  tl.addEventListener('touchstart', (e) => { pinch = null; if (e.touches.length !== 2) return; for (const stop of [...drags]) stop(); if (e.cancelable) e.preventDefault(); const [d, x] = spread(e); pinch = { d, pps: view.pps, t: timeAt(x) }; }, { passive: false });
  tl.addEventListener('touchmove', (e) => { if (!pinch || e.touches.length !== 2) return; if (e.cancelable) e.preventDefault(); const [d, x] = spread(e); zoomTo(pinch.pps * d / pinch.d, x); $('tl').scrollLeft = scroll = Math.max(0, LEAD + pinch.t * view.pps - x); paintLanes(); }, { passive: false });
  tl.addEventListener('touchend', () => { pinch = null; });
  $('zoom').oninput = () => { const [a, b] = zoomRange(), x = atX(cursor); zoomTo(a * (b / a) ** +$('zoom').value, x > 0 && x < laneWidth() ? x : undefined); }; $('zoom').ondblclick = zoomFit;
  for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool); setTool('move');
  const snap = () => { $('snap').classList.toggle('lit', prefs.snap); $('snap').setAttribute('aria-pressed', String(prefs.snap)); }; $('snap').onclick = () => { prefs.snap = !prefs.snap; keepPrefs(); snap(); }; snap();
  // The line between the tracks and the lower panel can be dragged. A phone keeps its own height.
  const box = $('m-layers'), which = () => (phone.matches ? 'pdev' : 'dev'), show2 = () => { for (const k of ['dev', 'pdev']) if (prefs[k]) box.style.setProperty(`--${k}`, `${prefs[k]}px`); else box.style.removeProperty(`--${k}`); }; show2();
  $('split').addEventListener('pointerdown', (e) => {
    if (e.button) return; const H = $('dev').offsetHeight; let now = H; follow(e, (dx, dy) => { now = clamp(H - dy, 150, Math.max(150, box.clientHeight - 130)); box.style.setProperty(`--${which()}`, `${now}px`); }, (moved) => { if (moved) prefs[which()] = now; keepPrefs(); show2(); });
  });
  $('split').ondblclick = () => { delete prefs[which()]; keepPrefs(); show2(); };
  new ResizeObserver(() => { if (mode === 'layers' && R) { measureView(); showValues(); findMeters(); } }).observe(tl);
}
