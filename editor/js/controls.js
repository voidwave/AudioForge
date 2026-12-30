// ---------- controls
// A field is one setting the person can turn. hold() finds the object it lives in right now, so undo and reloads
// never leave a stale copy behind. put(value) stores it; parts use their own, which also rebuilds their layers.
const field = (d, hold, k, id, more = {}) => ({ d, k, id, get: () => hold()?.[k] ?? d.def, put: (v) => { hold()[k] = v; }, ...more });
/** Tells the person when a layer is locked, and says whether it is. */
const barred = (locked) => { if (locked) say('This layer is locked. Unlock it to change it.'); return !!locked; };
const put = (f, v) => !barred(f.locked?.()) && edit(f.id, () => f.put(v));
const SHORT = { 'High damping': 'Damping', 'Contact noise': 'Noise', 'Stereo width': 'Width', Irregularity: 'Uneven', 'Ring time': 'Ring', 'Sub level': 'Sub', 'Crackle density': 'Density', 'Follows force': 'Force link', 'Breath and grit': 'Breath', 'Position jitter': 'Jitter', 'Level variation': 'Levels', 'Size variation': 'Sizes', 'Pitch spread': 'Spread', 'Start frequency': 'Pitch', Frequency: 'Pitch', 'Lowest frequency': 'Lowest', 'Second ratio': 'Ratio 2', 'Second amount': 'Amount 2', 'Even partials': 'Even', 'Bubble length': 'Bubble', 'Grain size': 'Size', 'Vibrato rate': 'Vib. rate', 'Shimmer rate': 'Shim. rate', 'Pulse width': 'Pulse', 'Overall size': 'Size', 'Natural drift': 'Drift', 'Behind a wall': 'Wall', 'Room amount': 'Amount', 'Loop crossfade': 'Crossfade', 'Layer balance': 'Balance' };
const shortName = (f) => f.short ?? SHORT[f.d.label] ?? f.d.label;
const isCurve = AF.isCurve, curveEnds = (v) => { const y = v.points.map((p) => p[1]); return [Math.min(...y), Math.max(...y)]; };
/** A value in words, or where a curve starts and ends: 129 → 67.9 Hz, 5.2k → 900 Hz. */
const shown = (f, to = '→') => { const v = f.get(); if (!isCurve(v)) return show(f.d, v); const [a, b] = [v.points[0][1], v.points[v.points.length - 1][1]].map((x) => show(f.d, x).split(' ')); return a.join() === b.join() ? a.join(' ') : `${a[0]}${a[1] === b[1] ? '' : a[1] === 'kHz' ? 'k' : a[1] ?? ''}${to}${b.join(' ')}`; };

/** Moves a setting by a share of its range. A curve moves as a whole. */
function nudged(f, v, du) { const d = f.d, one = (y) => fromU(d, toU(d, y) + du); return isCurve(v) ? { ...v, points: v.points.map(([t, y]) => [t, one(y)]) } : one(v); }

/** Makes el behave like a knob: drag up or right for more, arrow keys, double-click for the default, tap for exact entry. */
function turnable(el, f, { range = 170, axis = '', tap = true, text = () => shown(f) } = {}) { // range: pixels from end to end
  const d = f.d; Object.assign(el, { tabIndex: 0 }); el.setAttribute('role', 'slider'); el.dataset.f = f.id; el.setAttribute('aria-label', f.name ?? d.label); el.setAttribute('aria-valuemin', d.min); el.setAttribute('aria-valuemax', d.max); el.classList.add('turn');
  el.title = `${f.name ?? d.label}. ${d.help || ''}`.trim();
  el.addEventListener('pointerdown', (e) => {
    if (e.button || f.off?.()) return;
    const v0 = clone(f.get()), u0 = isCurve(v0) ? null : toU(d, v0), long = typeof range === 'function' ? range() : range, far = d.type === 'int' ? clamp((d.max - d.min) * 7, long * 0.5, long * 1.6) : long;
    const dial = e.target.closest('svg'), touch = e.pointerType === 'touch', still = touch && el.classList.contains('kb') && !dial; let du = 0, last = [0, 0], refused = still; // beside the dial a finger scrolls or taps
    follow(e, (dx, dy, v) => {
      if (refused) return; if (f.locked?.()) { refused = true; put(f, v0); return; }
      du += ((axis === 'y' ? 0 : dx - last[0]) - (axis === 'x' ? 0 : dy - last[1])) / far * (v.shiftKey ? 0.1 : 1); last = [dx, dy]; if (u0 !== null) du = clamp(du, -u0, 1 - u0); el.classList.add('held'); // Shift turns it ten times finer
      put(f, nudged(f, v0, du)); tip(`${f.name ?? shortName(f)}  ${text()}`, v.clientX, el.getBoundingClientRect().top + (touch ? 0 : 18));
    }, (moved, v) => { el.classList.remove('held'); if (v.type === 'pointercancel') return; if (moved) { if (!refused) auto(); } else if (tap && (touch || !dial)) valuePop(el, f); });
  });
  el.addEventListener('dblclick', (e) => { if (e.target.closest('svg') || !tap) { if (put(f, clone(d.def))) auto(); } });
  el.addEventListener('keydown', (e) => {
    const step = d.type === 'int' ? 1.001 / Math.max(1, d.max - d.min) : e.shiftKey ? 0.002 : 0.01, by = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 0.1, PageDown: -0.1 }[e.key];
    if (e.key === 'Enter' && tap) valuePop(el, f); else if (by !== undefined) { if (put(f, nudged(f, f.get(), by))) auto(); } else if (e.key === 'Home' || e.key === 'End') { if (!isCurve(f.get()) && put(f, e.key === 'Home' ? d.min : d.max)) auto(); } else return;
    e.preventDefault(); e.stopPropagation();
  });
  return () => { const v = f.get(), n = isCurve(v) ? v.points[0][1] : v; el.setAttribute('aria-valuenow', +Number(n).toPrecision(5)); el.setAttribute('aria-valuetext', text()); el.classList.toggle('off', !!f.off?.()); };
}

const spot = (u, r) => { const a = Math.PI * (0.75 + 1.5 * u); return `${(24 + r * Math.cos(a)).toFixed(2)} ${(24 + r * Math.sin(a)).toFixed(2)}`; };
const arc = (a, b) => (b - a < 0.004 ? `M${spot(a, 20)}L${spot(a, 20)}` : `M${spot(a, 20)}A20 20 0 ${b - a > 0.667 ? 1 : 0} 1 ${spot(b, 20)}`);
/** A round knob with its name and value. */
function knob(f, { size = 44 } = {}) {
  const d = f.d, mid = d.min < 0 && d.max > 0 && d.label !== 'Level' ? toU(d, 0) : 0, on = svg('path', { class: 'on' }), hand = svg('path', { class: 'hand' });
  const dial = svg('svg', { viewBox: '0 0 48 48', width: size, height: size, class: 'dial', 'aria-hidden': 'true' }, svg('path', { class: 'ring', d: arc(0, 1) }), on, svg('circle', { cx: 24, cy: 24, r: 14 }), hand);
  const val = h('span', { className: 'val num' }), el = h('div', { className: 'kb live' }, dial, h('span', { className: 'cap', textContent: shortName(f) }), val), aria = turnable(el, f);
  el.sync = () => {
    const v = f.get(), curve = isCurve(v), [a, b] = (curve ? curveEnds(v) : [v, v]).map((x) => toU(d, x)), u = curve ? toU(d, v.points[0][1]) : a;
    on.setAttribute('d', curve ? arc(a, b) : arc(Math.min(mid, u), Math.max(mid, u))); hand.setAttribute('d', `M${spot(u, 6)}L${spot(u, 13)}`); val.textContent = shown(f); el.classList.toggle('moving', curve); aria();
  };
  el.sync(); return el;
}
/** A value without a dial, such as "Attack 2 ms". */
function number(f) { const val = h('b', { className: 'num' }), el = h('div', { className: 'nb live' }, h('span', { textContent: shortName(f) }), val), aria = turnable(el, f, { range: 220 }); el.sync = () => { val.textContent = shown(f); aria(); }; el.sync(); return el; }
/** A level slider, lying down or upright. */
function fader(f, { upright = false } = {}) {
  const slot = h('div', { className: 'slot' }, h('i')), el = h('div', { className: `fader live${upright ? ' up' : ''}` }, slot, h('b')), aria = turnable(el, f, { axis: upright ? 'y' : 'x', tap: false, range: () => (upright ? slot.clientHeight : slot.clientWidth) || 100 });
  el.sync = () => { el.style.setProperty('--p', toU(f.d, f.get()).toFixed(4)); aria(); }; el.sync(); return el;
}
/** A value to read, which opens exact entry when clicked. */
function readout(f) { const el = h('button', { className: 'db num live', title: `${f.name ?? f.d.label}. Click to type a value`, onclick: () => valuePop(el, f) }); el.sync = () => { el.textContent = shown(f); }; el.sync(); return el; }
/** A list to choose from. */
function choice(f, { bare = false } = {}) {
  const box = h('select', { 'aria-label': f.name ?? f.d.label, title: f.d.help, onchange: () => { if (!put(f, f.d.type === 'bool' ? box.value === 'true' : box.value)) el.sync(); auto(); } }), el = bare ? box : h('label', { className: 'pick' }, box, h('span', { className: 'cap', textContent: shortName(f) }));
  const options = () => (f.d.type === 'layer' ? [['', 'Choose a layer'], ...R.layers.filter((l) => l.id !== f.not).map((l) => [l.id, nameOf(l)])] : f.d.options.map((x) => [x, f.d.names?.[x] ?? x]));
  box.dataset.f = f.id; el.classList.add('live'); el.sync = () => { const v = String(f.get()), want = options(), sig = JSON.stringify(want); if (box.sig !== sig) { box.sig = sig; box.replaceChildren(...want.map(([k, t]) => h('option', { value: k, textContent: t }))); } if (box.value !== v) box.value = v; };
  el.sync(); return el;
}
/** A lit button that turns something on or off. */
function toggle(f) { const el = h('button', { className: 'tg live', 'data-f': f.id, title: f.d.help, onclick: () => { if (put(f, !f.get())) auto(); } }, h('i', { className: 'led' }), shortName(f)); el.sync = () => { const on = !!f.get(); el.classList.toggle('lit', on); el.setAttribute('aria-pressed', String(on)); }; el.sync(); return el; }
/** Rows of numbers, for custom resonances. */
function rows(f) {
  const el = h('input', { type: 'text', className: 'live', 'aria-label': f.d.label, title: f.d.help, placeholder: 'ratio level ring, …', onchange: () => {
    const list = el.value.split(',').map((r) => r.trim().split(/\s+/).filter(Boolean).map(Number)).filter((r) => r.length);
    if (list.some((r) => r.length > 3 || r.some((x) => !(x >= 0)) || !(r[0] > 0))) { say('Write rows such as: 1 1 1, 2.7 0.6 0.7'); return; } if (put(f, list)) auto();
  } }); el.sync = () => { if (document.activeElement !== el) el.value = f.get().map((r) => r.join(' ')).join(', '); }; el.sync(); return h('label', { className: 'pick rows' }, el, h('span', { className: 'cap', textContent: f.d.label }));
}
const controlFor = (f, o) => (f.d.type === 'enum' || f.d.type === 'layer' ? choice(f) : f.d.type === 'bool' ? toggle(f) : f.d.type === 'list' ? rows(f) : knob(f, o));

/** Exact entry for one value, with what it does and whether it changes over time. */
function valuePop(anchor, f) {
  const d = f.d, v = f.get(), curve = isCurve(v), done = (x) => { if (put(f, x)) auto(); }, whole = d.type === 'int', ms = d.unit === 's' && !curve && v < 1 ? 1000 : 1;
  const n = curve ? null : h('input', { type: 'number', step: 'any', value: fmt(v * ms), 'aria-label': `${d.label} value`, onchange: () => { const x = Number(n.value) / ms; if (n.value === '' || !Number.isFinite(x)) { n.value = fmt(f.get() * ms); return; } const y = clamp(whole ? Math.round(x) : x, d.min, d.max); done(y); n.value = fmt(y * ms); r.value = toU(d, y); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); n.blur(); shut(true); } } });
  const r = curve ? null : h('input', { type: 'range', min: 0, max: 1, step: 'any', value: toU(d, v), 'aria-label': d.label, oninput: () => { const y = fromU(d, +r.value); n.value = fmt(y * ms); word.textContent = d.words ? wordOf(d, y) : ''; put(f, y); }, onchange: () => auto() });
  const word = h('span', { className: 'gap', textContent: d.words && !curve ? wordOf(d, v) : '' });
  if (!phone.matches && n) n.setAttribute('data-first', '');
  pop(anchor, d.label, h('h3', { textContent: f.name ?? (shortName(f) === 'Pitch' ? 'Pitch' : d.label) }), d.help ? h('p', { className: 'hint', textContent: d.help }) : null,
    curve ? h('p', { textContent: `Changes over time, from ${show(d, v.points[0][1])} to ${show(d, v.points[v.points.length - 1][1])}.` }) : [r, h('div', { className: 'row' }, n, h('span', { textContent: ms === 1000 ? 'ms' : d.unit }), word, h('button', { textContent: 'Default', onclick: () => { done(clone(d.def)); shut(true); } }))],
    d.auto && f.curves ? h('div', { className: 'row' }, curve ? [h('button', { textContent: 'Edit the curve', onclick: () => { shut(); showCurve(f); } }), h('button', { textContent: 'Back to one value', onclick: () => { shut(); act(() => f.put(v.points[0][1])); } })] : h('button', { textContent: 'Change over time', disabled: !!f.locked?.(), onclick: () => { shut(); makeCurve(f); showCurve(f); } })) : null);
}
/** Turns one value into a curve that starts there. Nothing is heard to change until a point is moved. */
function makeCurve(f) { const v = f.get(); if (isCurve(v)) return; if (f.locked?.()) { put(f, v); return; } act(() => f.put({ curve: f.d.log ? 'exp' : 'linear', points: [[0, v], [+Math.max(0.02, f.span() * 0.7).toFixed(3), v]] })); }

/** Tells a slider how far it is, so its line can be filled up to there. */
const fillOf = (r) => r.style.setProperty('--p', (r.value - r.min) / (r.max - r.min || 1));

// ---------- rows with a slider, for the Make step
function line(f) {
  const d = f.d, id = `f-${f.id.replace(/\W+/g, '-')}`, name = h('label', { className: 'lab', htmlFor: id, title: d.help, textContent: d.label }), box = h('div', { className: 'ctl live' }, name);
  if (d.type === 'enum') { const c = choice(f, { bare: true }); c.id = id; c.classList.remove('live'); box.append(c); box.sync = c.sync; return box; }
  if (d.type === 'bool') { const c = h('input', { type: 'checkbox', id, onchange: () => { put(f, c.checked); auto(); } }); box.append(c); box.sync = () => { c.checked = !!f.get(); }; box.sync(); return box; }
  const o = d.words ? h('output', { htmlFor: id }) : h('input', { type: 'number', step: 'any', 'aria-label': `${d.label} value`, onchange: () => { const x = Number(o.value); if (o.value !== '' && Number.isFinite(x)) { put(f, clamp(d.type === 'int' ? Math.round(x) : x, d.min, d.max)); auto(); } box.sync(true); } });
  const r = h('input', { type: 'range', id, min: 0, max: 1, step: 'any', title: 'Double-click for the default', oninput: () => { put(f, fromU(d, +r.value)); }, onchange: () => auto(), ondblclick: () => { put(f, clone(d.def)); auto(); } });
  if (d.unit) name.append(h('small', { textContent: ` ${d.unit}` })); box.append(r, o);
  box.sync = (force) => { const v = f.get(), u = toU(d, v); if (Math.abs(r.value - u) > 1e-3) r.value = u; r.style.setProperty('--p', u); if (d.words) { o.textContent = wordOf(d, v); r.setAttribute('aria-valuetext', o.textContent); } else if (force || document.activeElement !== o) o.value = fmt(v); };
  box.sync(); return box;
}
const linesFor = (defs, hold, id, more) => Object.entries(defs).filter(([, d]) => AF.isVisible(d, hold())).map(([k, d]) => line(field(d, hold, k, `${id}.${k}`, typeof more === 'function' ? more(k) : more)));
