import { TAU, clamp, semis, makeRng, hashSeed, oscSample, noiseArray, svf, down2, peakOf } from './dsp.js';

// Each generator gets c = { sr, n, rng, seed, p (plain values), a(name) -> value per sample, ref(id) -> buffer }
// and returns one mono Float32Array or a [left, right] pair. Levels are evened out afterwards.
// What is drawn at random may not depend on n, or a longer sound would also change in pitch and character.

const withFilter = (c, x) => (c.p.filter === 'none' ? x : svf(x, c.p.filter, c.a('cutoff'), c.a('resonance'), c.sr));
const each = (out, fn) => (Array.isArray(out) ? out.map(fn) : fn(out));
const panGains = (x) => { const t = (clamp(x, -1, 1) + 1) * Math.PI / 4; return [Math.cos(t) * Math.SQRT2, Math.sin(t) * Math.SQRT2]; };

function osc(c) {
  const { sr, n, p, rng } = c, f = c.a('freq'), pw = c.a('pulseWidth'), det = c.a('detune');
  const V = p.voices, stereo = p.width > 0 && V > 1, l = new Float32Array(n), r = stereo ? new Float32Array(n) : l;
  for (let v = 0; v < V; v++) {
    const pos = V > 1 ? (2 * v) / (V - 1) - 1 : 0, [gl, gr] = stereo ? panGains(pos * p.width) : [1, 1];
    let ph = V > 1 ? rng() : 0, lastD = NaN, m = 1;
    for (let i = 0; i < n; i++) {
      if (det[i] !== lastD) { lastD = det[i]; m = semis((pos * lastD) / 200); }
      const dt = f[i] * m / sr, s = oscSample(p.wave, ph, dt, pw[i]);
      l[i] += s * gl; if (stereo) r[i] += s * gr;
      ph += dt; ph -= Math.floor(ph);
    }
  }
  if (p.sub > 0) {
    let ph = 0; const g = p.sub * Math.sqrt(V);
    for (let i = 0; i < n; i++) { const s = Math.sin(TAU * ph) * g; l[i] += s; if (stereo) r[i] += s; ph += f[i] / 2 / sr; ph -= Math.floor(ph); }
  }
  return each(stereo ? [l, r] : l, (x) => withFilter(c, x));
}

function noise(c) {
  const { sr, n, p, rng } = c, d = p.color === 'crackle' ? c.a('density') : null;
  const m = noiseArray(p.color, n, rng, d, sr);
  if (!(p.width > 0)) return withFilter(c, m);
  const s = noiseArray(p.color, n, makeRng(hashSeed(c.seed, 'side')), d, sr), l = new Float32Array(n), r = new Float32Array(n);
  const a = Math.cos(p.width * Math.PI / 4), b = Math.sin(p.width * Math.PI / 4);
  for (let i = 0; i < n; i++) { l[i] = m[i] * a + s[i] * b; r[i] = m[i] * a - s[i] * b; }
  return [withFilter(c, l), withFilter(c, r)];
}

function fm(c) {
  const { sr, n, p } = c, f = c.a('freq'), r1 = c.a('ratio'), i1 = c.a('index'), r2 = c.a('ratio2'), i2 = c.a('index2'), fb = c.a('feedback');
  const o = new Float32Array(n * 2), stack = p.routing === 'stack';
  let pc = 0, p1 = 0, p2 = 0, y1 = 0, y2 = 0;
  for (let j = 0; j < n * 2; j++) {
    const i = j >> 1, dt = f[i] / (sr * 2);
    const m2 = i2[i] > 0 ? Math.sin(TAU * p2) * i2[i] : 0;
    const m1 = Math.sin(TAU * p1 + fb[i] * 1.6 * (y1 + y2) + (stack ? m2 : 0)); y2 = y1; y1 = m1;
    o[j] = Math.sin(TAU * pc + m1 * i1[i] + (stack ? 0 : m2));
    pc += dt; p1 += dt * r1[i]; p2 += dt * r2[i]; pc -= Math.floor(pc); p1 -= Math.floor(p1); p2 -= Math.floor(p2);
  }
  return down2(o);
}

// ratios, how much faster highs fade, natural ring multiplier
const MATERIALS = {
  metal: [[1, 2.756, 5.404, 8.933, 13.345, 18.64], 0.5, 1],
  bell: [[1, 2, 2.37, 3.01, 4, 5.03, 5.32, 6.02, 8.33, 10.87, 13.59], 0.7, 1.4],
  plate: [[1, 1.52, 1.94, 2.49, 2.71, 3.38, 3.93, 4.12, 4.87, 5.31, 5.96, 6.44, 7.13, 7.71, 8.46, 9.02, 9.87], 0.35, 1],
  wood: [[1, 2.572, 4.644, 6.984, 9.723, 12.1], 1.1, 0.25],
  glass: [[1, 2.32, 4.25, 6.63, 9.38, 12.22], 0.6, 0.9],
  stone: [[1, 1.71, 2.43, 3.36, 4.22, 5.47, 6.6, 7.9], 0.9, 0.15],
  plastic: [[1, 1.86, 2.91, 4.3, 5.7], 1.5, 0.12],
  membrane: [[1, 1.594, 2.136, 2.296, 2.653, 2.918, 3.156, 3.501, 3.6, 3.652, 4.06, 4.154], 0.9, 0.5],
};
function modal(c) {
  const { sr, n, p, rng } = c, f = c.a('freq'), rows = [], scrape = p.exciter === 'scrape', own = scrape ? makeRng(hashSeed(c.seed, 'body')) : rng;
  if (p.material === 'custom') for (const [r, g = 1, d = 1] of p.partials) rows.push([r, g, d]);
  else {
    const [base, damp, ring] = MATERIALS[p.material], shape = makeRng(77);
    let last = 0, gap = (base[base.length - 1] - base[0]) / (base.length - 1);
    for (let k = 0; k < p.modes; k++) {
      last = k < base.length ? base[k] : last + gap * (0.5 + shape());
      rows.push([last, Math.pow(last, -(1 - p.brightness) * 2.2) * (0.7 + 0.6 * shape()), ring * Math.pow(last, -damp * p.damping)]);
    }
  }
  // exciter
  const ex = new Float32Array(n);
  if (scrape) {
    const m = Math.min(n, Math.round(p.scrapeTime * sr)), rate = 60 + 900 * (1 - p.roughness); let next = 0, bump = 0;
    const k = Math.exp(-1 / (0.0008 * sr));
    for (let i = 0; i < m; i++) {
      if (i >= next) { bump = 0.3 + rng(); next = i + sr / rate * (0.3 + 1.4 * rng()); }
      bump *= k; ex[i] = rng.bi() * ((1 - p.roughness) * 0.4 + bump * p.roughness) * Math.sin(Math.PI * Math.sqrt(i / m));
    }
  } else {
    const w = Math.max(2, Math.round(sr * 0.006 * Math.pow(0.01, p.hardness)));
    for (let i = 0; i < Math.min(w, n); i++) ex[i] = (1 - Math.cos(TAU * (i + 1) / (w + 1))) / w;
    const m = Math.round(sr * 0.012);
    for (let i = 0; i < m; i++) { const v = rng.bi() * p.noise * 0.12 * (1 - i / m) ** 2; if (i < n) ex[i] += v; }
  }
  const o = new Float32Array(n), bend = c.moves('freq');
  for (const [r0, g, d] of rows) {
    const r = Math.pow(r0, p.stretch) * (1 + own.bi() * p.irregular * 0.06), lv = g * (1 - own() * p.irregular * 0.5);
    if (f[0] * r > sr * 0.45 && !bend) continue;
    const q = Math.pow(0.001, 1 / (Math.max(0.003, p.decay * d) * sr));
    let x = 0, y = 0, cs = 0, sn = 0;
    for (let i = 0; i < n; i++) {
      if (i === 0 || (bend && i % 32 === 0)) { const w = TAU * Math.min(f[i] * r, sr * 0.49) / sr; cs = Math.cos(w) * q; sn = Math.sin(w) * q; }
      const nx = x * cs - y * sn + ex[i]; y = x * sn + y * cs; x = nx; o[i] += y * lv;
    }
  }
  if (!scrape && p.noise > 0) { const m = peakOf(o) || 1, e = peakOf(ex) || 1; for (let i = 0; i < n && i < sr * 0.012; i++) o[i] += ex[i] / e * m * p.noise * 0.6; }
  return o;
}

function readDelay(buf, w, d) { // linear interpolation, d in samples
  const N = buf.length; let x = w - d; while (x < 0) x += N;
  const i = Math.floor(x), t = x - i; return buf[i % N] * (1 - t) + buf[(i + 1) % N] * t;
}
const MODELS = {
  string(c) {
    const { sr, n, p, rng } = c, f = c.a('freq'), o = new Float32Array(n), buf = new Float32Array(Math.ceil(sr / 15) + 4);
    const per = Math.max(2, Math.round(sr / f[0])), bright = 0.02 + 0.98 * p.brightness, ex = new Float32Array(per);
    let lp = 0; for (let i = 0; i < per; i++) { lp += bright * (rng.bi() - lp); ex[i] = lp; }
    const off = Math.max(1, Math.round(per * p.position)), damp = 0.5 * (1 - p.brightness);
    let z = 0, dc = 0, dx = 0;
    for (let i = 0; i < n; i++) {
      const L = sr / f[i], x = i < per ? ex[i] - ex[(i - off + per) % per] : 0;
      const d = readDelay(buf, i % buf.length, Math.max(1, L - damp));
      const y = d * (1 - damp) + z * damp; z = d;
      const v = x + y * Math.pow(0.001, 1 / (f[i] * p.decay));
      dc = v - dx + 0.9995 * dc; dx = v; buf[i % buf.length] = v; o[i] = dc;
    }
    return o;
  },
  pipe(c) {
    const { sr, n, p, rng } = c, f = c.a('freq'), force = c.a('force'), ns = c.a('noise'), o = new Float32Array(n), buf = new Float32Array(Math.ceil(sr / 15) + 4);
    let z = 0, dc = 0, dx = 0, br = 0; const k = 0.25 + 0.7 * p.brightness;
    for (let i = 0; i < n; i++) {
      br += 0.004 * (force[i] - br);
      const breath = br * (1 + ns[i] * rng.bi() * 0.9), d = readDelay(buf, i % buf.length, Math.max(1, sr / f[i] / 2 - (1 - k) / k));
      z += k * (d - z);
      const diff = -0.95 * z - breath, v = breath + diff * clamp(0.7 - 0.3 * diff, -1, 1);
      buf[i % buf.length] = clamp(v, -4, 4); dc = v - dx + 0.995 * dc; dx = v; o[i] = dc;
    }
    return o;
  },
  bowed(c) {
    const { sr, n, p, rng } = c, f = c.a('freq'), force = c.a('force'), ns = c.a('noise'), o = new Float32Array(n);
    const N = Math.ceil(sr / 15) + 4, nut = new Float32Array(N), bri = new Float32Array(N), k = 0.2 + 0.75 * p.brightness;
    let z = 0, vel = 0, jit = 0;
    for (let i = 0; i < n; i++) {
      vel += 0.003 * (0.05 + 0.2 * force[i] - vel); jit += 0.05 * (rng.bi() - jit);
      const w = i % N, L = Math.max(4, sr / f[i] - (1 - k) / k), b = p.position;
      z += k * (readDelay(bri, w, Math.max(1, L * b)) - z);
      const br = -0.95 * z, nr = -readDelay(nut, w, Math.max(1, L * (1 - b)));
      const dv = vel * (1 + ns[i] * jit * 6) - (br + nr), s = Math.pow(Math.abs(dv * (5 - 4 * force[i])) + 0.75, -4), nv = dv * clamp(s, 0.01, 0.98);
      nut[w] = br + nv; bri[w] = nr + nv; o[i] = z;
    }
    return o;
  },
  creak(c) {
    const { sr, n, p, rng } = c, f = c.a('freq'), rate = c.a('rate'), ex = new Float32Array(n), o = new Float32Array(n);
    let ph = 1;
    for (let i = 0; i < n; i++) {
      ph += rate[i] / sr;
      if (ph >= 1) {
        ph -= Math.floor(ph); ph += rng.bi() * p.irregular * 0.45; if (ph < 0) ph = 0;
        const g = 1 - p.irregular * rng() * 0.8, w = Math.round(sr * 0.0002 * (1 + 12 * (1 - p.brightness)));
        for (let j = 0; j < w && i + j < n; j++) ex[i + j] += g * rng.bi() * 0.4 + g * (1 - j / w);
      }
    }
    for (const [r, g] of [[1, 1], [1.83, 0.8], [2.71, 0.6], [4.07, 0.5], [6.2, 0.35], [8.9, 0.2]]) {
      const q = Math.pow(0.001, 1 / (p.decay * 0.12 / Math.sqrt(r) * sr)), lv = g * Math.pow(r, (p.brightness - 0.5) * 1.5); let x = 0, y = 0, cs = 0, sn = 0;
      for (let i = 0; i < n; i++) {
        if (i % 32 === 0) { const w = TAU * Math.min(f[i] * r, sr * 0.48) / sr; cs = Math.cos(w) * q; sn = Math.sin(w) * q; }
        const nx = x * cs - y * sn + ex[i]; y = x * sn + y * cs; x = nx; o[i] += y * lv;
      }
    }
    return o;
  },
  liquid(c) {
    const { sr, n, p, rng } = c, f = c.a('freq'), rate = c.a('rate'), o = new Float32Array(n); let next = 0;
    while (next < n) {
      const i0 = Math.floor(next), size = semis(rng.bi() * 18 * p.irregular), f0 = f[i0] * size;
      const T = p.bubble / Math.sqrt(size) * (1 + rng.bi() * p.irregular * 0.5), m = Math.min(n - i0, Math.round(T * 1.4 * sr)), g = (1 - p.irregular * rng()) / Math.sqrt(size);
      let ph = 0; const k = Math.exp(-6.9 / (T * 1.4 * sr)); let e = g;
      for (let j = 0; j < m; j++) { o[i0 + j] += Math.sin(TAU * ph) * e * Math.min(1, j / 40); e *= k; ph += Math.min(f0 * (1 + p.rise * j / (T * sr)), sr * 0.45) / sr; }
      next += sr / rate[i0] * (1 - p.irregular + p.irregular * -Math.log(1 - rng() * 0.999));
    }
    return o;
  },
};

function granular(c) {
  const { sr, n, p, rng } = c, l = new Float32Array(n), r = new Float32Array(n);
  const f = c.a('freq'), dens = c.a('density'), size = c.a('size'), spread = c.a('spread'), pos = c.a('position');
  const src = p.source === 'layer' ? c.ref(p.sourceLayer) : null, shift = src ? c.pitchRatio : 1; if (p.source === 'layer' && !src) return l; let next = 0, guard = 0;
  while (next < n && guard++ < 40000) {
    const i0 = Math.floor(next), m = Math.max(8, Math.round(size[i0] / 1000 * sr * (1 + rng.bi() * p.sizeSpread * 0.8)));
    const st = semis(rng.bi() * spread[i0] / 2), g = 1 - rng() * p.levelSpread, [gl, gr] = panGains(rng.bi() * p.width);
    const f0 = Math.min(f[i0] * st, sr * 0.45), dt = f0 / sr; let ph = rng();
    const G = Math.tan(Math.PI * f0 / sr), k = 2 * Math.pow(0.008, p.tone), a1 = 1 / (1 + G * (G + k)), a2 = G * a1, a3 = G * a2, comp = Math.sqrt(k / Math.max(G, 0.01)) ;
    let s1 = 0, s2 = 0, rp = 0;
    if (src) rp = clamp(pos[i0] + rng.bi() * p.jitter / 2, 0, 1) * Math.max(0, src.used - m * st * shift);
    for (let j = 0; j < m && i0 + j < n; j++) {
      const u = j / m, e = p.shape === 'smooth' ? 0.5 - 0.5 * Math.cos(TAU * u) : p.shape === 'percussive' ? Math.min(1, j / 6) * (Math.exp(-6 * u) - 0.00248) : Math.exp(-6 * (1 - u)) * Math.min(1, (m - j) / 6);
      let x;
      if (src) { const q = rp + j * st * shift, a = Math.floor(q), t = q - a; x = (src.l[a] || 0) * (1 - t) + (src.l[a + 1] || 0) * t; }
      else if (p.source === 'sine') { x = Math.sin(TAU * ph); ph += dt; }
      else if (p.source === 'saw') { ph -= Math.floor(ph); x = oscSample('saw', ph, dt, 0.5); ph += dt; }
      else {
        const v0 = p.source === 'click' ? (j < 2 ? 8 : 0) : rng.bi(), v3 = v0 - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
        s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; x = k * v1 / Math.max(comp, 0.05);
      }
      x *= e * g; l[i0 + j] += x * gl; r[i0 + j] += x * gr;
    }
    next += sr / dens[i0] * -Math.log(1 - rng() * 0.999);
  }
  return p.width > 0 ? [l, r] : l;
}

function additive(c) {
  const { sr, n, p, rng } = c, f = c.a('freq'), tilt = c.a('tilt'), stereo = p.width > 0, l = new Float32Array(n), r = stereo ? new Float32Array(n) : l;
  const custom = p.custom && p.custom.length ? p.custom : null, count = custom ? custom.length : p.partials;
  for (let k = 0; k < count; k++) {
    const h = k + 1, ratio = custom ? custom[k][0] : Math.pow(h, p.stretch), base = custom ? custom[k][1] ?? 1 : h % 2 ? 1 : p.even;
    const ring = Math.max(0.003, p.ring * (custom ? custom[k][2] ?? 1 : 1) * Math.pow(ratio, -p.damping)), q = Math.pow(0.001, 32 / (ring * sr));
    const [gl, gr] = stereo ? panGains((k % 2 ? 1 : -1) * p.width * (k ? 1 : 0)) : [1, 1], seed = rng() * 1000, rnd = (i) => { const s = Math.sin(i * 127.1 + seed) * 43758.5453; return s - Math.floor(s); };
    let ph = rng() * (count > 1 ? 1 : 0), e = 1, amp = 0, step = 0;
    for (let i = 0; i < n; i++) {
      if (i % 32 === 0) {
        let t = base * e * (custom ? 1 : Math.pow(h, -tilt[i])) * (f[i] * ratio < sr * 0.45 ? 1 : 0);
        if (p.shimmer > 0) { const x = i / sr * p.shimmerRate, a = Math.floor(x), u = x - a; t *= 1 - p.shimmer * (rnd(a) * (1 - u) + rnd(a + 1) * u); }
        if (i === 0) amp = t; step = (t - amp) / 32; e *= q;
      }
      amp += step; const s = Math.sin(TAU * ph) * amp; l[i] += s * gl; if (stereo) r[i] += s * gr;
      ph += f[i] * ratio / sr; ph -= Math.floor(ph);
    }
  }
  return stereo ? [l, r] : l;
}

function retro(c) {
  const { sr, n, p, rng } = c, f0 = c.a('freq')[0], o = new Float32Array(n), OS = 4, tab = new Float32Array(32), fill = () => { for (let i = 0; i < 32; i++) tab[i] = rng.bi(); };
  fill(); let ph = 0, held = 0, acc = 1; const lv = Math.pow(2, p.bits - 1);
  for (let i = 0; i < n; i++) {
    const t = i / sr, u = p.retrigger > 0 ? t % p.retrigger : t;
    const st = p.slide * u + 0.5 * p.slideAccel * u * u + (p.jump && u >= p.jumpTime ? p.jump : 0) + (p.vibrato ? p.vibrato * Math.sin(TAU * p.vibratoRate * t) : 0);
    const f = Math.min(f0 * semis(clamp(st, -200, 200)), sr * 0.4);
    if (p.minFreq > 0 && f < p.minFreq) break;
    const duty = clamp(p.duty + p.dutySweep * u, 0.03, 0.97); let s = 0;
    for (let k = 0; k < OS; k++) {
      ph += f / sr / OS; if (ph >= 1) { ph -= Math.floor(ph); if (p.wave === 'noise') fill(); }
      s += p.wave === 'noise' ? tab[Math.floor(ph * 32) & 31] : oscSample(p.wave, ph, f / sr / OS, duty);
    }
    acc += p.rate / sr; if (acc >= 1) { acc -= Math.floor(acc); held = Math.round(s / OS * lv) / lv; }
    o[i] = held;
  }
  return o;
}

export const GENERATORS = { osc, noise, fm, modal, physical: (c) => MODELS[c.p.model](c), granular, additive, retro };
