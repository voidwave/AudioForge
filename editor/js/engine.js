// ---------- heavy work runs beside the page, so knobs stay smooth
function host(AF, post) {
  const cache = new Map(), lines = new Map(); let halt = 0; const rest = () => new Promise((r) => setTimeout(r));
  const mix = (l, r) => { const o = new Float32Array(l.length); for (let i = 0; i < o.length; i++) o[i] = (l[i] + r[i]) / 2; return o; };
  const slim = (s) => ({ left: s.left, right: s.right, sampleRate: s.sampleRate, duration: s.duration, loop: s.loop, cutDb: s.cutDb, warnings: s.warnings });
  const peaks = (x, sr) => { const W = Math.max(1, Math.round(sr / 200)), o = new Float32Array(Math.ceil(x.length / W)); for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]), j = Math.floor(i / W); if (a > o[j]) o[j] = a; } return o; }; // highest point of every 5 ms, for the meters
  const paint = (s, cols = 240, rows = 120) => { // spectrogram as pixels
    const m = mix(s.left, s.right), sp = AF.spectrogram(m, s.sampleRate, { frames: cols }), px = new Uint8ClampedArray(cols * rows * 4), f0 = 40, f1 = Math.min(20000, s.sampleRate / 2); let mx = 1e-9; for (const f of sp.frames) for (const v of f) if (v > mx) mx = v;
    for (let y = 0; y < rows; y++) {
      const a = f0 * (f1 / f0) ** ((rows - 1 - y) / rows) / sp.binHz, b = f0 * (f1 / f0) ** ((rows - y) / rows) / sp.binHz;
      for (let x = 0; x < cols; x++) {
        const f = sp.frames[x]; let v = 0; if (b - a < 1) { const i = Math.floor(a), t = a - i; v = f[i] * (1 - t) + f[i + 1] * t; } else for (let i = Math.floor(a); i <= b && i < f.length; i++) v = Math.max(v, f[i]);
        const u = Math.max(0, 1 + 20 * Math.log10(v / mx + 1e-9) / 72), k = (y * cols + x) * 4; px[k] = 15 + 240 * Math.min(1, u * 1.25); px[k + 1] = 17 + 238 * Math.max(0, (u - 0.6) * 2.5); px[k + 2] = 19 + 236 * Math.max(0, (u - 0.72) * 3.4) + 30 * u; px[k + 3] = 255;
      }
    }
    return { px, cols, rows, f0, f1 };
  };
  const jobs = {
    // bare: only the sound. full: also what the Make and Refine steps show.
    render({ recipe, variation, bare, full }) {
      const s = AF.render(recipe, { cache, variation, ghosts: !bare }), sr = s.sampleRate, out = { sound: slim(s) }; if (bare) return out;
      Object.assign(out, { stems: {}, starts: {}, uncut: {}, lines: {}, levels: { '*L': peaks(s.left, sr), '*R': peaks(s.right, sr) }, loud: AF.loudness(s.left, s.right, sr).momentaryMax });
      for (const l of s.layers) {
        const t = l.stem(), m = mix(t.left, t.right); out.stems[l.id] = m; out.starts[l.id] = l.start; if (l.uncut) { const u = l.uncut(); out.uncut[l.id] = mix(u.left, u.right); } if (!l.muted) out.levels[l.id] = peaks(m, sr);
        if (!lines.has(l.key)) { lines.set(l.key, AF.spectrumLine(l.raw[0], l.raw[1], sr)); if (lines.size > 200) lines.delete(lines.keys().next().value); } out.lines[l.id] = lines.get(l.key).slice();
      }
      if (full) { out.stats = AF.analyze({ ...s, layers: [] }); out.feel = AF.measure(s); out.pic = paint(s); }
      return out;
    },
    /** A recording that layers play, sent by the page before a recipe that uses it. */
    media({ file, left, right, sampleRate }) { AF.media.put(file, { left, right: right || left, sampleRate }); return {}; }, // not `id`: that is the number of the job
    problems({ recipe }) { return { list: AF.findProblems(recipe) }; },
    async tune({ id, recipe, words, goals }) {
      const g = { ...AF.wordGoals(words || [], AF.measure(AF.render(recipe))), ...goals }; if (!Object.keys(g).length) return { recipe, closeness: 1, same: true };
      const t = AF.tuner(recipe, g, { seed: Math.floor(Math.random() * 1e6) }), t0 = performance.now(); let shown = t0;
      while (!t.done && t.tries < 400 && performance.now() - t0 < 15000 && halt !== id) { t.step(); if (performance.now() - shown > 90) { shown = performance.now(); post({ id, progress: Math.max(t.progress * 0.95, t.tries / 400, (shown - t0) / 15000) }); await rest(); } }
      const o = t.finish(); return { recipe: o.recipe, closeness: o.closeness, same: !o.changed, echo: o.echo };
    },
    async variants({ id, recipe, amount, taste }) {
      const g = AF.variants(recipe, { count: 8, amount, taste, seed: Math.floor(Math.random() * 1e9) }); let v; while (!(v = g.next()).done) { post({ id, progress: v.value }); await rest(); if (halt === id) throw new Error('Stopped.'); }
      const b = AF.render(recipe); return { list: v.value.map((x) => ({ recipe: x.recipe, sound: slim(x.sound), measure: x.measure })), base: slim(b), now: AF.measure(b) };
    },
    async files({ id, list, takes, layers, bits, mono, sampleRate }) {
      const out = [], n = list.length * (1 + takes); let k = 0;
      for (const { name, recipe } of list) for (let v = 0; v <= takes; v++) {
        const s = AF.render(recipe, { variation: v, sampleRate }); out.push([`${name}${v ? `_${String(v).padStart(2, '0')}` : ''}.wav`, AF.encodeWav(s, { bits, mono })]);
        if (layers && !v) for (const l of s.layers) out.push([`${name}_layers/${l.id.replace(/[^\w.-]+/g, '_')}.wav`, AF.encodeWav({ ...l.stem(), sampleRate: s.sampleRate, loop: s.loop }, { bits, mono })]);
        post({ id, progress: ++k / n }); await rest();
      }
      return { files: out };
    },
  };
  return async (m) => {
    if (m.halt) { halt = m.halt; return; }
    try {
      const done = await jobs[m.job](m), move = new Set(), find = (x) => { if (ArrayBuffer.isView(x)) move.add(x.buffer); else if (x && typeof x === 'object') Object.values(x).forEach(find); };
      if (m.job !== 'tune' && m.job !== 'problems') find(done); post({ id: m.id, done }, [...move]);
    } catch (e) { post({ id: m.id, error: e.message }); }
  };
}
function engine() { // a worker where allowed, otherwise the same code on the page
  const waiting = new Map(); let n = 0, send;
  const got = (m) => { const w = waiting.get(m.id); if (!w) return; if ('progress' in m) { w.progress?.(m.progress); return; } waiting.delete(m.id); if (m.error) w.no(new Error(m.error)); else w.ok(m.done); };
  const inline = () => { const run = host(AF, got); return (m) => setTimeout(() => run(m)); };
  try {
    const url = URL.createObjectURL(new Blob([$('engine').textContent, `\nself.onmessage = ((run) => (e) => run(e.data))((${host.toString()})(AudioForge, (m, t) => self.postMessage(m, t || [])));`], { type: 'text/javascript' })), w = new Worker(url);
    w.onmessage = (e) => got(e.data); send = (m) => w.postMessage(m); w.onerror = () => { send = inline(); for (const [, x] of waiting) send(x.msg); };
  } catch { send = inline(); }
  return {
    run(job, data, progress) { const id = ++n, msg = { id, job, ...data }, p = new Promise((ok, no) => { waiting.set(id, { ok, no, progress, msg }); send(msg); }); p.id = id; return p; },
    halt(id) { send({ halt: id }); },
  };
}
const live = engine(), slow = engine();
