// Small helpers used by every part of the editor.
const AF = AudioForge, { METHODS, EFFECTS, PARTS } = AF;
const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const clone = (x) => JSON.parse(JSON.stringify(x));
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window: nothing is kept */ } },
};

/** Makes an element: h('button', { className: 'main', onclick: fn }, 'Text', child). Empty children are skipped. */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat(2).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const SVG = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, ...kids) { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; }

const ICONS = {
  down: 'M6 9l6 6 6-6', right: 'M9 6l6 6-6 6', undo: 'M4 9h11a5 5 0 0 1 0 10h-4M4 9l4-4M4 9l4 4', redo: 'M20 9H9a5 5 0 0 0 0 10h4M20 9l-4-4M20 9l-4 4',
  home: 'M6 5v14M19 5l-9 7 9 7z', loop: 'M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4',
  lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3', open: 'M5 11h14v9H5zM8 11V7a4 4 0 0 1 7.6-1.7',
  move: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3',
  fade: 'M3 19C10 19 12 5 21 5M3 19h18', pencil: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3', curve: 'M3 17c5 0 5-10 9-10s4 6 9 6',
  plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', dots: 'M5 12h.01M12 12h.01M19 12h.01',
  dice: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  play: 'M7 4l13 8-13 8z', stop: 'M6 6h12v12H6z', power: 'M12 4v8M7 7a7 7 0 1 0 10 0',
};
function icon(name, size = 18) {
  const solid = name === 'play' || name === 'stop';
  return svg('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: solid ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': name === 'dots' || name === 'dice' ? 2.4 : solid ? 0 : 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));
}

// ---------- numbers in words
const fmt = (x) => { const a = Math.abs(x); return String(+(a >= 1000 ? x.toFixed(0) : a >= 100 ? x.toFixed(1) : a >= 1 ? x.toFixed(2) : x.toFixed(4))); };
const wordOf = (d, v) => d.words[Math.round((v - d.min) / (d.max - d.min) * (d.words.length - 1))];
/** A value the short way it is read on a knob: 84 Hz, 1.07 s, 18 ms, +2 dB. */
function show(d, v) {
  if (d.words) return wordOf(d, v); if (d.zero && v === 0) return d.zero;
  if (d.type === 'int') return String(v);
  const n = (x, k = 3) => String(+x.toPrecision(k)), a = Math.abs(v);
  if (d.unit === 'Hz') return a >= 1000 ? `${n(v / 1000)} kHz` : `${n(v)} Hz`;
  if (d.unit === 's') return a < 1 ? `${n(v * 1000)} ms` : `${n(v)} s`;
  if (d.unit === 'dB') return `${v > 0 ? '+' : ''}${+v.toFixed(1)} dB`;
  if (d.label === 'Pan') return Math.round(v * 100) === 0 ? 'centre' : `${Math.round(a * 100)} ${v < 0 ? 'L' : 'R'}`;
  return `${a >= 1000 ? Math.round(v) : +v.toFixed(a >= 10 ? 1 : 2)}${d.unit ? ` ${d.unit}` : ''}`;
}
const showTime = (t) => (t < 1 ? `${+(t * 1000).toFixed(t < 0.1 ? 1 : 0)} ms` : `${+t.toFixed(3)} s`);

// Position 0..1 on a control for a value, and back. A fader gives more room to the levels around 0 dB, like a mixing desk.
const toU = (d, v) => clamp(d.fader ? Math.max(0, (v - d.min) / (d.max - d.min)) ** 1.4 : d.log ? (d.min > 0 ? Math.log(v / d.min) / Math.log(d.max / d.min) : Math.cbrt((v - d.min) / (d.max - d.min))) : (v - d.min) / (d.max - d.min), 0, 1);
const fromU = (d, u) => { const x = clamp(u, 0, 1); if (d.fader) return +(d.min + (d.max - d.min) * x ** (1 / 1.4)).toFixed(1); const v = d.log ? (d.min > 0 ? d.min * (d.max / d.min) ** x : d.min + (d.max - d.min) * x ** 3) : d.min + (d.max - d.min) * x; return d.type === 'int' ? Math.round(v) : +v.toPrecision(4); };

// ---------- messages
let msgT;
/** Shows a short message. actions: [text, what it does], as buttons that stay a little longer. One that offers Undo goes away with the next edit. */
const say = (t, ...actions) => { $('msg').dataset.undo = actions.some(([a]) => a === 'Undo'); $('msg').replaceChildren(t, ...actions.map(([label2, fn]) => h('button', { textContent: label2, onclick: () => { $('msg').hidden = true; fn(); } }))); $('msg').hidden = false; clearTimeout(msgT); msgT = setTimeout(() => { $('msg').hidden = true; }, actions.length ? 9000 : 3500); };
/** The small label that follows a drag. x and y are where the pointer is. */
function tip(text, x, y) {
  const e = $('tip'); if (text === null) { e.hidden = true; return; }
  e.textContent = text; e.hidden = false; const w = e.offsetWidth, up = y - 62 > 4;
  e.style.left = `${clamp(x - w / 2, 6, innerWidth - w - 6)}px`; e.style.top = `${up ? y - 62 : y + 30}px`;
}

// ---------- dragging
let held = 0, later = false; // while something is held, nothing on the page is rebuilt
const drags = new Set(); // ways to call off what is being dragged now
/**
 * Follows a pointer from its press to its release, wherever it goes.
 * move(dx, dy, event) runs after a small first movement; end(moved, event) always runs. When the page takes the touch
 * over to scroll, or a second finger comes down to zoom, event.type is 'pointercancel' and every change is taken back.
 */
function follow(e, move, end, slack = 3) {
  const id = e.pointerId, x = e.clientX, y = e.clientY, depth = undo.length, ahead = redo; let moved = false; held++; lastKey = '';
  const on = (v) => { if (v.pointerId !== id) return; if (!moved && Math.hypot(v.clientX - x, v.clientY - y) < slack) return; moved = true; move(v.clientX - x, v.clientY - y, v); };
  const off = (v) => {
    if (v.pointerId !== id) return;
    removeEventListener('pointermove', on); removeEventListener('pointerup', off); removeEventListener('pointercancel', off); drags.delete(stop);
    const dropped = v.type === 'pointercancel', back = dropped && undo.length > depth; if (back) { R = JSON.parse(undo[depth]); undo.length = depth; redo = ahead; rev++; }
    held--; tip(null); end?.(moved && !dropped, v); lastKey = ''; if (back) { later = false; changed(); } else if (!held && later) { later = false; refresh(); }
  }, stop = () => off({ pointerId: id, type: 'pointercancel' });
  drags.add(stop); addEventListener('pointermove', on); addEventListener('pointerup', off); addEventListener('pointercancel', off);
}
/** Stops the page from scrolling when a touch starts on something that can be dragged. */
const grabTouch = (el, hit) => el.addEventListener('touchstart', (e) => { const r = el.getBoundingClientRect(), t = e.touches[0]; if (e.touches.length === 1 && hit(t.clientX - r.left, t.clientY - r.top)) e.preventDefault(); }, { passive: false });

// ---------- drawing
/** Sizes a canvas to its place on the page and returns [context, width, height] in page pixels, cleared. */
function fit(c) {
  const d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, H = c.clientHeight, W = Math.round(w * d), HH = Math.round(H * d);
  if (c.width !== W || c.height !== HH) { c.width = W; c.height = HH; }
  const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, H); return [g, w, H];
}
const FONT = 'Barlow, "Segoe UI", system-ui, sans-serif';
const C = { ink: '#e8ebed', soft: '#a6afb6', grid: '#262b30', line: '#3a4046', well: '#0f1113', hot: '#ff5a4d' };
const PALETTE = ['#f2b640', '#5aa8f5', '#5fd3b2', '#ea8fc4', '#b9d257', '#ab9bf7', '#d9b38c', '#6fd0e8'], MASTER = '#cfd6da';
/** Draws samples as a filled waveform between two pixel columns. at(x) gives the time at a column, gain(x) how loud it is drawn. thin: leave silence empty. */
function trace(g, x, sr, { from, to, at, mid, tall, peak, colour, bend = 1, thin, gain = () => 1 }) {
  g.fillStyle = colour; const n = x.length, size = (v) => (bend === 1 ? v / peak : Math.sign(v) * (Math.abs(v) / peak) ** bend) * tall;
  const dense = (at(from + 1) - at(from)) * sr;
  if (dense < 1.5) { // zoomed in so far that single samples show
    g.strokeStyle = colour; g.lineWidth = 1.5; g.beginPath(); let first = true;
    for (let i = from; i <= to; i++) { const k = at(i) * sr, j = Math.floor(k); if (j < 0 || j + 1 >= n) continue; const v = size((x[j] + (x[j + 1] - x[j]) * (k - j)) * gain(i)); if (first) g.moveTo(i, mid - v); else g.lineTo(i, mid - v); first = false; }
    g.stroke(); return;
  }
  const col = 1 / Math.min(2, devicePixelRatio || 1); // one column for each dot of the screen
  for (let i = from; i < to; i += col) {
    const a = Math.max(0, Math.floor(at(i) * sr)), b = Math.min(n, Math.max(a + 1, Math.floor(at(i + col) * sr))); if (a >= n) break;
    let lo = 0, hi = 0; const st = Math.max(1, Math.floor((b - a) / 80)); for (let j = a; j < b; j += st) { const v = x[j]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const u = gain(i), p = size(hi * u), q = size(lo * u); if (!thin || p - q > 0.4) g.fillRect(i, mid - p, col, Math.max(1, p - q));
  }
}
const peakIn = (x) => { let p = 1e-9; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; } return p; };

// ---------- small windows
let popFrom = null;
/** Opens a small window next to `anchor`; on a phone it sits above the play bar. */
function pop(anchor, label, ...kids) {
  const e = $('pop'), again = popFrom === anchor && !e.hidden; shut(); if (again) return false; if (!kids[0]?.classList?.contains('menu')) e.classList.remove('wide'); e.classList.toggle('mid', !!kids[0]?.classList?.contains('mid'));
  e.replaceChildren(...kids.flat().filter(Boolean)); e.setAttribute('aria-label', label); e.hidden = false; popFrom = anchor; e.scrollTop = 0;
  if (!phone.matches) {
    const r = anchor.getBoundingClientRect(), w = e.offsetWidth, H = e.offsetHeight, below = r.bottom + 6 + H < innerHeight;
    e.style.left = `${clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8)}px`; e.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - H - 6)}px`;
  } else e.style.left = e.style.top = '';
  (e.querySelector('[data-first]') || e).focus({ preventScroll: true }); return true;
}
function shut(back) { const e = $('pop'); if (e.hidden) return; e.hidden = true; const from = popFrom; popFrom = null; if (e.contains(document.activeElement)) document.activeElement.blur(); if (back) from?.focus?.({ preventScroll: true }); }
addEventListener('pointerdown', (e) => { if (!$('pop').hidden && !$('pop').contains(e.target) && !popFrom?.contains(e.target)) shut(); }, true);
/** A list of actions. items: [text, action, { on, off, title, sub }], a string for a heading, or null to skip. */
function menu(anchor, label, items) {
  $('pop').classList.toggle('wide', items.length > 14); pop(anchor, label, h('div', { className: 'menu' }, ...items.filter(Boolean).map((x) => (typeof x === 'string' ? h('h3', { textContent: x }) : x instanceof Node ? x
    : h('button', { disabled: !!x[2]?.off, title: x[2]?.title || '', className: x[2]?.on ? 'on' : '', onclick: () => { shut(); x[1](); } }, x[0], x[2]?.sub ? h('small', { textContent: x[2].sub }) : null)))));
}
const phone = matchMedia('(max-width:760px)');
