// ---------- AI sounds: a layer that plays what MOSS made from a prompt, on this computer. Nothing here needs an assistant.
const AIS = AF.AI, isTape = (l) => !!l && !!METHODS[l.method].recorded, NOWHERE = 'MOSS makes sounds in the AudioForge app on a Windows PC.';
// moss: what the app says about MOSS. mossSaid: why the last thing asked of it did not work. wish: the layer to make a sound for once MOSS is set up.
let moss = SERVER ? null : { can: false, why: NOWHERE }, mossT = 0, mossAsk = null, mossAgain = false, mossSaid = '', wish = null;
const AWAY = SERVER ? 'Its recording is not in the folder of sounds' : 'Its recording is in the AudioForge app';
const shelves = new Map(), tapes = new Map(), shapes = new Map(), lost = new Set(), given = new Map(), asked = new Map(), counted = new Map(), named = new Map();
const PROMPTS = ['A heavy wooden door slams shut in a stone hall', 'Footsteps on gravel, slow and steady', 'A sword is drawn from a metal scabbard', 'A glass bottle shatters on a concrete floor', 'Thunder rolls far away, with light rain', 'A small brass bell rings once, bright and clear', 'A laser gun fires three quick shots', 'Coins drop on a wooden table', 'A campfire crackles, with wind in the trees'];
const QUALITY = [[25, 'Draft'], [50, 'Good'], [100, 'Best']];
const gb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
const span = (s) => (s < 50 ? `${Math.max(5, Math.round(s / 5) * 5)} s` : s < 3300 ? `${Math.max(1, Math.round(s / 60))} min` : `${(s / 3600).toFixed(1)} hours`);
/** Seconds MOSS takes on this computer for one try, and for everything a prompt box asks for. */
const tryTime = (steps, guidance) => steps * moss.perStep * (guidance === 1 ? 0.5 : 1) + moss.tail, allTime = (a) => (moss.running ? 0 : moss.loads) + a.tries * tryTime(a.steps, a.guidance);
const promptBox = () => $('devbody').querySelector('textarea.prompt');
const aiField = (id, k, more) => field(AIS[k], () => layer(id)?.ai, k, `${id}.ai.${k}`, { locked: () => layer(id)?.locked, ...more });

// ---------- recordings
/** A recording from the folder of sounds, with its samples. The last few stay in memory. */
function tapeOf(id) {
  let t = tapes.get(id); if (t) { tapes.delete(id); tapes.set(id, t); return t; }
  t = (async () => {
    if (!SERVER) { lost.add(id); throw new Error(NOWHERE); } const r = await fetch(`/api/media?id=${id}`); if (!r.ok) { if (r.status === 404) lost.add(id); throw new Error('That recording is not in the folder of sounds.'); }
    const w = AF.decodeWav(new Uint8Array(await r.arrayBuffer())); lost.delete(id); return { left: w.left, right: w.right, sampleRate: w.sampleRate, duration: w.left.length / w.sampleRate, loop: false, peak: Math.max(peakIn(w.left), w.right === w.left ? 0 : peakIn(w.right)) };
  })();
  t.catch(() => { if (tapes.get(id) === t) tapes.delete(id); }); tapes.set(id, t); while (tapes.size > 6) tapes.delete(tapes.keys().next().value); return t;
}
/** A small picture of a recording: the highest and lowest point of each of its slices. Kept while the page is open. */
function shapeOf(id) {
  const had = shapes.get(id); if (had) return Promise.resolve(had);
  const s = tapeOf(id).then((t) => {
    const N = Math.max(1, Math.min(800, t.left.length)), hi = new Float32Array(N), lo = new Float32Array(N), k = t.left.length / N;
    for (let i = 0; i < N; i++) { let a = 0, b = 0; for (let j = Math.floor(i * k), e = Math.max(j + 1, Math.floor((i + 1) * k)); j < e; j++) { const v = t.left[j]; if (v > a) a = v; if (v < b) b = v; } hi[i] = a; lo[i] = b; }
    const out = { hi, lo, seconds: t.duration, peak: t.peak || 1e-9 }; shapes.set(id, out); return out;
  });
  s.catch(() => { if (shapes.get(id) === s) shapes.delete(id); }); shapes.set(id, s); return s;
}
/** Draws the picture of a recording from x0 to x1, which stand for the seconds from and to of it. */
function sketch(g, s, x0, x1, mid, tall, colour, from = 0, to = s.seconds) {
  g.fillStyle = colour; const N = s.hi.length, at = (x) => (from + (x - x0) / (x1 - x0) * (to - from)) / s.seconds * N;
  for (let x = Math.floor(x0); x < x1; x++) {
    const a = Math.max(0, Math.floor(at(x))), b = Math.min(N, Math.max(a + 1, Math.floor(at(x + 1)))); let hi = 0, lo = 0; for (let i = a; i < b; i++) { if (s.hi[i] > hi) hi = s.hi[i]; if (s.lo[i] < lo) lo = s.lo[i]; }
    const p = (hi / s.peak) ** 0.75 * tall, q = (-lo / s.peak) ** 0.75 * tall; g.fillRect(x, mid - p, 1, Math.max(1, p + q));
  }
}
/**
 * Sends the recordings that a recipe plays to the engines that work it out. Each engine keeps the last ones it was given, and this
 * remembers fewer than that for each, so one that an engine let go is always sent again.
 */
async function giveTapes(recipe) {
  const ids = [...new Set(recipe.layers.filter((l) => isTape(l) && l.params.file).map((l) => l.params.file))]; if (!ids.length) return;
  await Promise.all([live, slow].map(async (e) => {
    let has = given.get(e); if (!has) given.set(e, has = new Map());
    for (const id of ids) {
      if (has.has(id)) continue;
      try { const t = await tapeOf(id); await e.run('media', { file: id, left: t.left, right: t.right === t.left ? null : t.right, sampleRate: t.sampleRate }); has.set(id, 1); while (has.size > 12) has.delete(has.keys().next().value); } catch { /* the layer stays silent, and its card says why */ }
    }
  }));
}

// ---------- tries: what MOSS made for a layer, kept on its shelf in the folder of sounds
const newShelf = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
/** The tries on a shelf, oldest first, as far as they are known. They are read from the folder once, and again when something was made. */
function triesOf(shelf) { if (!shelf || !SERVER) return []; const s = shelves.get(shelf); if (!s) readShelf(shelf); return s?.list ?? []; }
async function readShelf(shelf) {
  const s = shelves.get(shelf) ?? { list: [] }; shelves.set(shelf, s); try { s.list = await api(`/api/tries?shelf=${shelf}`); } catch { /* it shows what it had */ }
  syncMoss(); if (R && mode === 'layers') refresh(); return s.list;
}
/** Puts a try on a layer. Its cut goes, because another recording has its sounds elsewhere. */
const useTry = (id, t) => edit('', () => { const l = layer(id); l.params.file = t.id; l.params.seconds = +(+t.seconds).toFixed(4); l.trim.from = l.trim.to = 0; });
function pickTry(id, t) { const l = layer(id); if (!l || barred(l.locked)) return; if (l.params.file === t.id) { play(sound, 0); return; } if (useTry(id, t)) auto(true); }
const tapeRecipe = (t) => AF.fillRecipe({ ...AF.createRecipe('try'), layers: [{ ...AF.createLayer('recording', 'try'), params: { file: t.id, seconds: +(+t.seconds).toFixed(4), speed: 1 } }] });
const hearTry = (t) => hear(tapeRecipe(t));
const madeHow = (t) => [`${t.steps} steps`, `follows the prompt ${t.guidance}`, `shift ${t.shift}`, `seed ${t.seed}`, t.took ? `took ${span(t.took)}` : ''].filter(Boolean).join(', ');
/** Deletes tries. Their recordings wait a week before they are erased, so this can be undone. */
async function removeTries(shelf, list) {
  const gone = []; for (const t of list) try { await api(`/api/tries?shelf=${shelf}&id=${t.id}`, { method: 'DELETE' }); gone.push(t); } catch (e) { say(e.message); } await readShelf(shelf); if (!gone.length) return;
  say(gone.length > 1 ? `${gone.length} tries deleted.` : 'Try deleted.', ['Undo', async () => { try { await api(`/api/tries?shelf=${shelf}`, { method: 'PUT', body: JSON.stringify({ tries: gone }) }); } catch (e) { say(e.message); } readShelf(shelf); }]);
}
async function saveTry(id, t, n) {
  const file = `${nameFrom(t.prompt || layer(id)?.name || 'ai sound')}_try_${n}.wav`;
  try { const r = await fetch(`/api/media?id=${t.id}`); if (!r.ok) throw new Error('That recording is not in the folder of sounds.'); await api(`/api/export?file=${encodeURIComponent(file)}&replace`, { method: 'PUT', body: await r.arrayBuffer() }); say(`${file} written.`, ...(APP ? [['Show files', () => appDo('showExports')]] : [])); } catch (e) { say(`Not saved: ${e.message}`); }
}
/** The same layer once more, playing another try. */
function tryAsLayer(id, t) { const i = R.layers.findIndex((l) => l.id === id); if (i < 0) return; act(() => { const c = clone(R.layers[i]); c.id = freeId(id.replace(/_\d+$/, '')); c.name = `${c.name} copy`; delete c.locked; c.params.file = t.id; c.params.seconds = +(+t.seconds).toFixed(4); c.trim.from = c.trim.to = 0; R.layers.splice(i + 1, 0, c); sel = c.id; }); }
function tryMenu(anchor, id, t, n) {
  const l = layer(id), on = l.params.file === t.id, back = () => { if (!barred(layer(id).locked)) edit('', () => { const a = layer(id).ai; Object.assign(a, { prompt: t.prompt, negative: t.negative ?? '', steps: t.steps, guidance: t.guidance, shift: t.shift, seed: t.seed, suffix: t.suffix !== false, seconds: clamp(Math.round(t.seconds * 10) / 10, AIS.seconds.min, AIS.seconds.max) }); }); };
  menu(anchor, `Try ${n}`, [`Try ${n}`, h('p', { className: 'hint how', textContent: `“${t.prompt}”${t.negative ? `, not: “${t.negative}”` : ''}. ${madeHow(t)}.` }),
    ['Use it', () => pickTry(id, t), { on, off: l.locked }], ['Hear it', () => hearTry(t), { sub: 'As MOSS made it, without the cut and effects of the layer.' }],
    ['Put its prompt and settings back in the box', back, { off: l.locked, sub: 'With its seed, so Generate makes this one again.' }],
    ['Make it again at Best quality', () => order(id, { prompt: t.prompt, negative: t.negative ?? '', seconds: t.seconds, steps: 100, guidance: t.guidance, shift: t.shift, seed: t.seed, tries: 1, suffix: t.suffix !== false }), { off: t.steps >= 100 || !moss?.ready || !!moss?.job, sub: 'Same prompt and seed with 100 steps. Mostly the same sound, cleaner.' }],
    ['Keep it as a layer of its own', () => tryAsLayer(id, t)], ['Save as WAV', () => saveTry(id, t, n), { sub: 'The recording as MOSS made it, in the export folder.' }],
    ['Delete', () => removeTries(l.ai.shelf, [t]), { sub: on ? 'The layer keeps playing it.' : '' }]]);
}

// ---------- asking MOSS
/** Asks the app what MOSS is doing, and again soon while it works or while an AI sound is on the page. */
async function askMoss() {
  if (!SERVER) return; if (mossAsk) { mossAgain = true; await mossAsk; return; } clearTimeout(mossT); mossT = 0; let done, s = null; mossAsk = new Promise((r) => { done = r; });
  try { s = await api('/api/ai'); } catch { /* the app is not there just now */ } mossAsk = null;
  if (s) { const was = moss; moss = s; try { mossNews(was, s); } catch (e) { say(e.message); } }
  const soon = mossAgain || (s && (s.job || (s.setup && !s.setup.paused) || s.looking)); mossAgain = false;
  if (soon || document.querySelector('.moss')) mossT = setTimeout(askMoss, soon ? 400 : 4000); done();
}
const watchMoss = () => { if (SERVER && !mossT && !mossAsk) mossT = setTimeout(askMoss, 0); };
const syncMoss = () => { for (const e of document.querySelectorAll('.moss')) e.sync?.(); if ($('dAi')?.open) drawAi(); if (R && mode === 'layers') paintLanes(); };
/** What changed since the app was asked last: a try arrived, a job ended, or MOSS is set up. */
function mossNews(was, s) {
  const j = s.job || s.last;
  if (j?.made) { const had = counted.has(j.id) ? counted.get(j.id) : was ? 0 : j.made.length; counted.set(j.id, j.made.length); if (j.made.length > had) arrived(j, had); }
  if (was?.job && !s.job && s.last?.error) say(s.last.error);
  if (was?.setup && !s.setup && s.ready) { say('MOSS is ready.'); const w = wish; wish = null; if (w && R && w.name === current && isTape(layer(w.id))) generate(w.id); }
  syncMoss();
}
/** A job made a try. Its first one goes on the layer that asked for it, or on one of its shelf that has no sound yet. The others wait among the tries. */
async function arrived(j, had) {
  const list = await readShelf(j.shelf), t = list.find((x) => x.id === j.made[0]); if (had > 0 || !t || !R) return;
  const a = asked.get(j.id), l = a ? (a.name === current ? layer(a.id) : null) : R.layers.find((x) => isTape(x) && x.ai.shelf === j.shelf && !x.params.file);
  if (isTape(l) && !l.locked && useTry(l.id, t)) auto();
}
/** Has MOSS make sounds for a layer: q is what goes to it. The answer comes by itself, see arrived(). */
async function order(id, q) {
  const l = layer(id); mossSaid = ''; if (!l.ai.shelf) edit('', () => { layer(id).ai.shelf = newShelf(); });
  try { const r = await api('/api/ai/generate', { method: 'POST', body: JSON.stringify({ shelf: layer(id).ai.shelf, ...q }) }); asked.set(r.job, { name: current, id }); } catch (e) { mossSaid = e.message; say(e.message); }
  askMoss();
}
const LOOSE = new Set('a an the of on in at to by for from with and or as is are its into onto over under one two three four five six some several many few very'.split(' '));
/** The first words of a prompt, as many as fit in `room` letters, ending where a phrase ends: not "Three knocks on a heavy". */
function firstWords(prompt, room) {
  const all = prompt.trim().split(/\s+/).map((t) => ({ w: t.replace(/[^\p{L}\p{N}'-]+/gu, '').replace(/^['-]+|['-]+$/g, ''), end: /[,.;:!?，。；：！？、]$/.test(t) })).filter((t) => t.w), out = [], loose = (w) => LOOSE.has(w.toLowerCase()); let n = 0, k = 0, whole = false;
  for (; k < all.length; k++) { const w = all[k].w; if (out.length && n + w.length + 1 > room) break; out.push(w.slice(0, room)); n += w.length + 1; if (all[k].end && n > room / 2) { k++; whole = true; break; } }
  if (k >= all.length) return out; // all of it fits
  if (!whole && !loose(all[k].w)) for (let i = out.length - 1; i >= Math.max(1, out.length - 3); i--) if (loose(out[i])) { out.length = i; break; } // "on a heavy" is cut off with its noun
  while (out.length > 1 && loose(out[out.length - 1])) out.pop(); return out;
}
const titleFrom = (prompt) => { const t = firstWords(prompt, 24).join(' '); return t ? t[0].toUpperCase() + t.slice(1) : METHODS.recording.label; };
/** The Generate button: makes what the prompt box of a layer asks for. Without MOSS on this computer yet, it sets that up first. */
function generate(id = sel) {
  const l = layer(id); if (!isTape(l) || barred(l.locked)) return; const a = l.ai, prompt = a.prompt.trim(); if (SERVER && !moss) { askMoss().then(() => { if (moss) generate(id); }); return; }
  if (!prompt) { say('Write a prompt first: what makes the sound, how and where.'); promptBox()?.focus(); return; }
  if (!moss?.can) { say(moss?.why || NOWHERE); return; } if (moss.job) { say('MOSS is making another sound. Wait for it, or stop it first.'); return; }
  if (!moss.ready) { wish = { name: current, id }; if (!moss.setup || moss.setup.paused) setUp(); return; }
  const title = titleFrom(prompt); if (l.name !== title && (l.name === METHODS.recording.label || named.get(id) === l.name || triesOf(a.shelf).some((t) => titleFrom(t.prompt || '') === l.name))) edit('', () => { layer(id).name = title; }); named.set(id, title); // named after its prompt, until the person names it
  order(id, { prompt, negative: a.negative, seconds: a.seconds, steps: a.steps, guidance: a.guidance, shift: a.shift, seed: a.seed, tries: a.tries, suffix: a.suffix });
}
const mossDo = async (what, opt = { method: 'POST' }) => { mossSaid = ''; try { await api(`/api/ai/${what}`, opt); } catch (e) { mossSaid = e.message; say(e.message); } await askMoss(); };
const setUp = () => mossDo('setup'), pauseMoss = () => mossDo('pause'), freeMoss = () => mossDo('free');
const stopMoss = () => { if (moss?.job) { moss.job.stopping = true; syncMoss(); } return mossDo('stop'); };
const copyDetails = async () => { try { await navigator.clipboard.writeText(`${moss?.last?.error || ''}\n\n${moss?.last?.details || ''}\n\nAudioForge with MOSS engine ${moss?.version || ''}, ${moss?.engine || ''}, ${moss?.card?.name || 'no graphics card'}`); say('Copied.'); } catch { say('Copying did not work.'); } };

// ---------- the prompt box and what belongs to it
/** What MOSS is doing and what can be asked of it now: for a layer, or for no layer in particular. */
function mossView(l) {
  const m = moss, a = l?.ai, mine = (x) => !!x && !!a?.shelf && x.shelf === a.shelf, file = l?.params.file;
  if (!m) return { text: 'One moment…' }; if (!m.can) return { text: l ? `${m.why} The prompt and its settings can be written here already.` : m.why };
  if (m.job) { const j = m.job; return { part: j.part, text: j.stopping ? 'Stopping…' : `${j.phase === 'make' ? `Making try ${j.k + 1} of ${j.tries}` : j.phase === 'load' ? 'Loading the model' : 'Starting MOSS'}${l && !mine(j) ? ' for another layer' : ''}, about ${span(j.left)} left`, buttons: [['Stop', stopMoss, '', j.stopping]] }; }
  const s = m.setup, share = s?.total ? clamp(s.done / s.total, 0, 1) : 0;
  if (s && !s.paused) return { part: share, text: s.phase === 'unpack' ? 'Unpacking the engine…' : s.phase === 'check' ? 'Checking what arrived…' : `Downloading ${s.file === 'model' ? 'the model' : 'the engine'}: ${gb(s.done)} of ${gb(s.total)}${s.rate > 1e4 ? `, about ${span((s.total - s.done) / s.rate)} left` : ''}`, buttons: [['Pause', pauseMoss]] };
  if (s?.error) return { bad: s.error, buttons: [['Try again', setUp, 'main'], ...(l ? [['AI settings', showAi]] : [])] };
  if (s) return { part: share, text: `Paused at ${gb(s.done)} of ${gb(s.total)}.`, buttons: [['Continue', setUp, 'main']] };
  if (!m.ready) return m.looking ? { text: 'Looking at this PC…' } : { first: true, text: `MOSS makes the sound on this PC${m.card ? `, on its ${m.card.name}` : ''}. That takes one download of ${gb(m.need.bytes)}.`, bad: mossSaid, warn: m.warn, buttons: [['Download and set up', setUp, 'main go']] };
  if (!l) return { text: `MOSS is ready${m.card ? `, on the ${m.card.name}` : m.own ? '' : ', on the processor'}.`, warn: m.warn, bad: mossSaid };
  const err = (mine(m.last) && m.last.error) || mossSaid;
  return { first: true, text: `${a.tries} ${a.tries > 1 ? 'tries' : 'try'}, about ${span(allTime(a))}${m.guess ? ', at a guess' : ''}`, warn: m.warn, bad: err || (file && lost.has(file) ? 'The recording of this layer is not in the folder of sounds. Pick a try, or generate again.' : ''),
    details: !!(mine(m.last) && m.last.error && m.last.details), buttons: [[file ? 'Generate again' : 'Generate', () => generate(l.id), 'main go', !!l.locked]] };
}
function mossFoot(at) {
  const bar = h('progress', { max: 1 }), text = h('p', { className: 'hint', role: 'status' }), bad = h('p', { className: 'bad', role: 'alert' }), warn = h('p', { className: 'hint' }), btns = h('div', { className: 'row' }), copy = h('button', { type: 'button', className: 'small', textContent: 'Copy details', title: 'What the engine said, to send to someone who can help', onclick: copyDetails });
  const said = h('div', { className: 'said' }, bad, copy, warn), el = h('div', { className: 'foot moss live' }, bar, text, btns, said); let sig = null; el.said = said; // what went wrong: a card gives it its whole width
  el.sync = () => {
    const v = mossView(at()), list = v.buttons || [], now = JSON.stringify(list.map((b) => [b[0], b[2], !!b[3]]));
    if (now !== sig) { sig = now; btns.replaceChildren(...list.map(([t, fn, cls = '', off]) => h('button', { type: 'button', className: cls, disabled: !!off, textContent: t, onclick: fn }))); }
    bar.hidden = v.part === undefined; if (v.part !== undefined) bar.value = v.part; btns.hidden = !list.length; btns.classList.toggle('first', !!v.first);
    for (const [e, t] of [[text, v.text], [bad, v.bad], [warn, v.warn]]) { if (e.textContent !== (t || '')) e.textContent = t || ''; e.hidden = !t; } copy.hidden = !v.details; said.hidden = !v.bad && !v.warn;
  };
  el.sync(); return el;
}
/** Draft, Good or Best, each with how long one try takes on this computer. */
function qualityPick(id) {
  const f = aiField(id, 'steps'), box = h('select', { 'aria-label': 'Quality', title: AIS.steps.help, 'data-f': f.id, onchange: () => { if (!put(f, +box.value)) el.sync(); } }), el = h('label', { className: 'pick moss live' }, box, h('span', { className: 'cap', textContent: 'Quality' }));
  el.sync = () => {
    const a = layer(id)?.ai; if (!a) return; const n = a.steps, list = QUALITY.some(([s]) => s === n) ? QUALITY : [...QUALITY, [n, `${n} steps`]].sort((x, y) => x[0] - y[0]);
    const want = list.map(([s, t]) => [s, `${t}${moss?.ready ? `, ${span(tryTime(s, a.guidance))}` : ''}`]), sig = JSON.stringify(want);
    if (box.sig !== sig) { box.sig = sig; box.replaceChildren(...want.map(([s, t]) => h('option', { value: s, textContent: t }))); } if (+box.value !== n) box.value = n;
  };
  el.sync(); return el;
}
const promptMenu = (anchor, id) => menu(anchor, 'Examples', ['Say what makes the sound, how and where', ...PROMPTS.map((t) => [t, () => { if (put(aiField(id, 'prompt'), t)) { showValues(); promptBox()?.focus(); } }])]);
/** Every other setting MOSS has, with sliders. */
function moreSettings(anchor, id) {
  const rows2 = ['steps', 'guidance', 'shift'].map((k) => line(aiField(id, k))), seed = aiField(id, 'seed'), a = () => layer(id)?.ai;
  const n = h('input', { type: 'number', min: 0, max: AIS.seed.max, step: 1, placeholder: 'new each time', 'aria-label': 'Seed', onchange: () => { const x = Math.round(+n.value); put(seed, n.value === '' || !(x > 0) ? 0 : clamp(x, 0, AIS.seed.max)); all(); } });
  const tell = h('input', { type: 'checkbox', onchange: () => { put(aiField(id, 'suffix'), tell.checked); all(); } });
  const all = () => { for (const r of rows2) r.sync(true); const v = a(); if (!v) return; if (document.activeElement !== n) n.value = v.seed || ''; tell.checked = v.suffix !== false; showValues(); };
  const back = () => { if (!barred(layer(id)?.locked)) edit('', () => { for (const k of ['steps', 'guidance', 'shift', 'seed', 'suffix']) a()[k] = AIS[k].def; }); all(); };
  pop(anchor, 'More settings', h('div', { className: 'mid stack', oninput: () => all(), onchange: () => all() }, h('h3', { textContent: 'More settings for MOSS' }), ...rows2,
    h('label', { className: 'line', title: AIS.seed.help }, h('span', { className: 'gap', textContent: 'Seed' }), n, h('button', { type: 'button', textContent: 'New each time', onclick: () => { put(seed, 0); all(); } })),
    h('label', { className: 'line', title: AIS.suffix.help }, tell, 'Tell the model the length'),
    h('p', { className: 'hint', textContent: 'Steps: more take longer and sound cleaner. Follow the prompt: higher keeps closer to it, and 1 is twice as fast but ignores the negative prompt. The same seed with the same prompt and settings makes the same sound again.' }),
    h('div', { className: 'row' }, h('button', { type: 'button', textContent: 'Back to the defaults', onclick: back })))); all();
}
const aiMenu = () => [['AI settings', showAi, { sub: 'How MOSS runs on this PC, its memory and its folder.' }], ['Give the graphics memory back now', freeMoss, { off: !moss?.running || !!moss?.job, sub: 'Closes MOSS until the next sound.' }]];
function aiCard(id) {
  const words = (k, tag, props) => {
    const f = aiField(id, k), box = h(tag, { className: `live ${k}`, 'data-f': f.id, 'aria-label': AIS[k].label, title: AIS[k].help, maxLength: AIS[k].max, ...props, oninput: () => { if (!put(f, box.value)) box.sync(); },
      onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); generate(id); } } });
    box.sync = () => { const v = layer(id)?.ai[k] ?? ''; if (box.value !== v) box.value = v; box.readOnly = !!layer(id)?.locked; }; box.sync(); return box;
  };
  const prompt = words('prompt', 'textarea', { placeholder: 'Prompt: what makes the sound, how and where.\nSuch as: a heavy wooden door slams shut in a stone hall', spellcheck: true }), negative = words('negative', 'input', { type: 'text', placeholder: 'Negative prompt: what should not be heard', spellcheck: true });
  const set = [knob(aiField(id, 'seconds', { put: (v) => { layer(id).ai.seconds = Math.round(v * 10) / 10; } })), knob(aiField(id, 'tries')), qualityPick(id)], foot = mossFoot(() => layer(id));
  const link = (t, fn, title) => h('button', { className: 'title link', textContent: t, title, onclick: (e) => fn(e.currentTarget, id) }), links = [link('Examples', promptMenu, 'Prompts to start from'), link('More settings', moreSettings, 'Steps, how closely it follows the prompt, seed and more')];
  watchMoss();
  if (phone.matches) return h('div', { className: 'flat ai' }, prompt, negative, h('div', { className: 'knobs' }, ...set), foot, h('div', { className: 'row' }, ...links, h('button', { textContent: 'AI settings', onclick: showAi })));
  return card('AI sound', { cls: 'ai', name: [h('span', { className: 'gap', textContent: 'AI sound' }), ...links], more: aiMenu }, h('div', { className: 'aim' }, h('div', { className: 'aiw' }, prompt, negative), h('div', { className: 'ais' }, h('div', { className: 'knobs', style: '--cols:3' }, ...set), foot)), foot.said);
}
function tryRow(id, t, n) {
  const on = layer(id).params.file === t.id, c = h('canvas', { className: 'live' }), colour = on ? colourOf(id) : '#89939b'; let drawn = '', shape = null;
  c.sync = () => { if (!shape) return; const k = `${c.clientWidth}|${c.clientHeight}`; if (k === drawn || !c.clientWidth) return; drawn = k; const [g, w, H] = fit(c); sketch(g, shape, 0, w, H / 2, H / 2 - 2, colour); };
  shapeOf(t.id).then((s) => { shape = s; requestAnimationFrame(c.sync); }, () => {});
  return h('div', { className: `try${on ? ' on' : ''}` }, h('button', { className: 'sq', 'aria-label': `Hear try ${n}`, title: 'Hear it as MOSS made it', onclick: () => hearTry(t) }, icon('play', 14)),
    h('button', { className: 'pic', 'aria-pressed': String(on), 'aria-label': `Use try ${n}`, title: `${on ? 'The layer plays this try' : 'Click to use this try'}\n“${t.prompt}”\n${madeHow(t)}`, onclick: () => pickTry(id, t) }, c, h('span', { className: 'num', textContent: `${n} · ${show(AIS.seconds, +(+t.seconds).toFixed(1))}${t.steps < 100 ? ` · ${QUALITY.find(([s]) => s === t.steps)?.[1].toLowerCase() ?? `${t.steps} steps`}` : ''}` })),
    h('button', { className: 'more', 'aria-label': `More for try ${n}`, title: 'More', onclick: (e) => tryMenu(e.currentTarget, id, t, n) }, icon('dots', 16)));
}
function triesCard(id) {
  const list = h('div', { className: 'tries moss live' }); let sig = null;
  list.sync = () => { const l = layer(id); if (!l) return; const all = triesOf(l.ai.shelf), now = JSON.stringify([all.map((t) => t.id), l.params.file, colourOf(id)]); if (now === sig) return; sig = now; list.replaceChildren(...all.map((t, i) => tryRow(id, t, i + 1)).reverse()); };
  list.sync(); if (phone.matches) return h('div', { className: 'flat' }, h('h3', { textContent: 'Tries' }), list);
  return card('Tries', { cls: 'triesc', more: () => { const l = layer(id), rest = triesOf(l.ai.shelf).filter((t) => t.id !== l.params.file); return [['Delete all that the layer does not play', () => removeTries(l.ai.shelf, rest), { off: !rest.length }]]; } }, list);
}

// ---------- the recording of a layer: which piece of it plays
/** Moves one end of the piece that plays, to v seconds of the recording. What stays keeps its place in time. was and c: the layer and its clip before. */
function cutTape(l, was, c, which, v) {
  const S = c.seconds, s = stretch(), [ca, cb] = AF.pieceOf(was.trim, S), set = (k, x) => { l.trim[k] = x <= 0.0005 || (k === 'to' && x >= S - 0.0005) ? 0 : +x.toFixed(4); };
  if (which === 'from') { const x = clamp(v, 0, cb - 0.005); set('from', x); if (!c.back) l.start = +Math.max(0, was.start + (x - ca) / c.rate / s).toFixed(6); return x; }
  const x = clamp(v, ca + 0.005, S); set('to', x); if (c.back) l.start = +Math.max(0, was.start + (cb - x) / c.rate / s).toFixed(6); return x;
}
/** Where a recording has sound, between two of its seconds: [[from, to], …]. A pause shorter than gap does not part two of them. */
function soundsIn(t, from = 0, to = t.duration, gap = 0.15) {
  const sr = t.sampleRate, W = Math.max(1, Math.round(sr * 0.005)), floor = Math.max(1e-4, t.peak * 0.01), a = Math.floor(from * sr), b = Math.min(t.left.length, Math.ceil(to * sr)), out = []; let open2 = -1, last = -1;
  for (let i = a; i < b; i += W) {
    let p = 0; for (let j = i, e = Math.min(b, i + W); j < e; j++) { const v = Math.max(Math.abs(t.left[j]), Math.abs(t.right[j])); if (v > p) p = v; }
    if (p > floor) { if (open2 < 0) open2 = i; last = Math.min(b, i + W); } else if (open2 >= 0 && i - last >= gap * sr) { out.push([open2 / sr, last / sr]); open2 = -1; }
  }
  if (open2 >= 0) out.push([open2 / sr, last / sr]); return out.filter(([x, y]) => y - x >= 0.01);
}
async function trimSilence(id) {
  const l = layer(id); if (!isTape(l) || barred(l.locked)) return; let t; try { t = await tapeOf(l.params.file); } catch (e) { say(e.message); return; }
  const c = clipOf(id), [ca, cb] = AF.pieceOf(c.l.trim, c.seconds), parts2 = soundsIn(t, ca, cb, 1e9); if (!parts2.length) { say('This piece is silent all the way.'); return; }
  const a = Math.max(ca, parts2[0][0] - 0.005), b = Math.min(cb, parts2[0][1] + 0.04); if (a - ca < 0.003 && cb - b < 0.003) { say('There is no silence at its ends.'); return; }
  act(() => { const x = layer(id), was = clone(x); cutTape(x, was, c, 'from', a); cutTape(x, was, c, 'to', b); }); say(`${showTime(a - ca + cb - b)} of silence cut off. The edges of the clip bring it back.`);
}
/** Makes one layer of each piece of a recording: [[from, to], …] in its seconds. Every piece stays where it was heard. */
function splitTape(id, pieces) {
  const l = layer(id), c = clipOf(id), S = c.seconds, cb = AF.pieceOf(c.l.trim, S)[1], ca = AF.pieceOf(c.l.trim, S)[0], s = stretch(), i = R.layers.findIndex((x) => x.id === id), base = l.name.replace(/ \d+$/, ''), ids = new Set(R.layers.map((x) => x.id));
  const free = (b) => { let n = 2; while (ids.has(`${b}_${n}`)) n++; ids.add(`${b}_${n}`); return `${b}_${n}`; };
  act(() => {
    const made = pieces.map(([a, b], k) => {
      const p = clone(l), first = k === 0, last = k === pieces.length - 1; if (k) p.id = free(id.replace(/_\d+$/, '')); p.name = `${base} ${k + 1}`;
      p.start = +Math.max(0, (c.back ? c.from + (cb - b) / c.rate : c.from + (a - ca) / c.rate) / s).toFixed(6); p.trim.from = a <= 0.0005 ? 0 : +a.toFixed(4); p.trim.to = b >= S - 0.0005 ? 0 : +b.toFixed(4);
      if (!(c.back ? last : first)) p.trim.fadeIn = 0; if (!(c.back ? first : last)) p.trim.fadeOut = 0; return p;
    });
    R.layers.splice(i, 1, ...made); R.master.afterCuts = true; sel = made[0].id;
  });
  say(`${pieces.length} layers now, one for each piece.`, ['Undo', () => step(undo, redo)]);
}
async function splitAtPauses(id) {
  const l = layer(id); if (!isTape(l) || barred(l.locked)) return; let t; try { t = await tapeOf(l.params.file); } catch (e) { say(e.message); return; }
  const c = clipOf(id), [ca, cb] = AF.pieceOf(c.l.trim, c.seconds), found = soundsIn(t, ca, cb); if (found.length < 2) { say('It has no pause to split at. Put the playhead where you want the cut, and use “Split at the playhead” in the menu of the layer.'); return; }
  splitTape(id, found.map(([a, b]) => [Math.max(ca, a - 0.005), Math.min(cb, b + 0.04)]));
}
function splitAtHead(id) {
  const l = layer(id); if (!isTape(l) || barred(l.locked)) return; const c = clipOf(id); if (!c.seconds) return; if (cursor < c.from + 0.01 || cursor > c.to - 0.01) { say('Put the playhead on the clip first, where it should be cut.'); return; }
  const [ca, cb] = AF.pieceOf(c.l.trim, c.seconds), m = c.back ? cb - (cursor - c.from) * c.rate : ca + (cursor - c.from) * c.rate; splitTape(id, [[ca, m], [m, cb]]);
}
function tapeCard(id) {
  const P = 9, speed = field(METHODS.recording.params.speed, () => layer(id)?.params, 'speed', `${id}.p.speed`, { locked: () => layer(id)?.locked }); let shape = null, of = '', c0 = null, was = null;
  const S = () => layer(id)?.params.seconds || shape?.seconds || 1, X = (t, w) => P + t / S() * (w - 2 * P), T = (x, w) => (x - P) / (w - 2 * P) * S(), piece = () => AF.pieceOf(layer(id).trim, S());
  const el = screenBox((g, w, H) => {
    const l = layer(id); if (!l) return; const file = l.params.file; if (file !== of) { of = file; shape = null; if (file) shapeOf(file).then((s) => { if (of === file) { shape = s; el.sync(); } }, () => {}); }
    const [a, b] = piece(), xa = X(a, w), xb = X(b, w), mid = H / 2, tall = H / 2 - 12;
    if (!shape && lost.has(file)) { g.font = `14px ${FONT}`; g.fillStyle = C.soft; g.textAlign = 'center'; g.fillText(AWAY, w / 2, mid + 5); return; }
    if (shape) { sketch(g, shape, P, xa, mid, tall, '#4a5259', 0, a); sketch(g, shape, xa, xb, mid, tall, colourOf(id), a, b); sketch(g, shape, xb, w - P, mid, tall, '#4a5259', b, S()); }
    g.fillStyle = '#ffffff'; for (const x of [xa, xb]) { g.fillRect(Math.round(x) - 1, 4, 2, H - 8); g.beginPath(); g.roundRect(Math.round(x) - 4, mid - 11, 8, 22, 3); g.fill(); }
    g.font = `13px ${FONT}`; g.fillStyle = C.soft; g.textAlign = 'right'; g.fillText(b - a < S() - 0.001 ? `plays ${showTime(b - a)} of ${showTime(S())}` : showTime(S()), xb > w - 96 ? xb - 8 : w - 6, 15);
  }, 'The recording, and the piece of it that plays', 'tapew');
  handles(el, {
    find: (x, y, r) => { const w = el.canvas.clientWidth, [a, b] = piece(), da = Math.abs(X(a, w) - x), db = Math.abs(X(b, w) - x); return Math.min(da, db) > r ? null : da < db || (da === db && x < X(a, w)) ? 'from' : 'to'; },
    spot: (what, x, y) => { const [a, b] = piece(); return [X(what === 'from' ? a : b, el.canvas.clientWidth), y]; }, cursor: 'ew-resize',
    move: (what, x, y, e) => {
      if (e === 'start') { c0 = clipOf(id); was = clone(layer(id)); return !barred(layer(id).locked) && !!c0.seconds; } if (e === 'end') { c0 = was = null; return true; }
      let v = 0; edit(`${id}.cut`, () => { v = cutTape(layer(id), was, c0, what, T(x, el.canvas.clientWidth)); }); const [a, b] = piece(); tip(`${what === 'from' ? 'Starts' : 'Ends'} at ${showTime(v)} of the recording, plays ${showTime(b - a)}`, e.clientX, e.clientY); return true;
    },
  });
  const tools = [h('button', { textContent: 'Trim silence', title: 'Cuts the silence off both ends', onclick: () => trimSilence(id) }), h('button', { textContent: 'Split at pauses', title: 'Makes one layer of each sound in it, to move, repeat or drop them one by one', onclick: () => splitAtPauses(id) })];
  if (phone.matches) return h('div', { className: 'flat fill' }, el, h('div', { className: 'knobs' }, knob(speed)), h('div', { className: 'row' }, ...tools), h('p', { className: 'hint', textContent: 'Drag the two white handles to choose the piece that plays.' }));
  return card('Recording', { cls: 'tape', more: () => [['Split at the playhead', () => splitAtHead(id)], ['Bring back what was cut', () => { if (!barred(layer(id).locked)) act(() => clearCut(layer(id))); }, { off: !isCut(layer(id)) }]] }, el, h('div', { className: 'row tight' }, knob(speed, { size: 36 }), h('div', { className: 'stack gap' }, ...tools)));
}

/** A few words on the clip of an AI sound that is being made, or that has no sound yet. */
function tapeNote(id) {
  const l = layer(id); if (!isTape(l)) return ''; const j = moss?.job;
  if (j && l.ai.shelf && j.shelf === l.ai.shelf) return j.stopping ? 'Stopping…' : `MOSS is making try ${j.k + 1} of ${j.tries}, about ${span(j.left)} left`;
  if (l.params.file) return lost.has(l.params.file) ? AWAY : ''; const s = moss?.setup; if (s && wish && wish.id === id && wish.name === current) return s.paused ? 'The download of MOSS is paused' : s.error ? 'MOSS could not be set up' : 'MOSS is being set up, then it makes this sound';
  return l.ai.prompt.trim() ? 'No sound yet: press Generate below' : 'Write a prompt below';
}

// ---------- adding one
/** A new layer for an AI sound, at seconds `at` of the recipe. */
function addAi(at = 0, prompt = '') {
  act(() => { const l = AF.createLayer('recording', freeId('ai')); l.start = at; l.ai.prompt = prompt; R.layers.push(l); R = AF.fillRecipe(R); sel = l.id; });
  if (phone.matches) pocket = 'sound'; else tab = 'devices'; refresh(); if (!prompt) promptBox()?.focus();
}
const nameFrom = (prompt) => safeName(firstWords(prompt.toLowerCase().replace(/['-]+/g, ' '), 28).join('_')) || 'ai_sound';
/** A new sound that is one AI sound, made from this prompt at once. */
async function beginAi(prompt) {
  const r = AF.createRecipe(nameFrom(prompt)), l = AF.createLayer('recording', 'ai'); l.ai.prompt = prompt; r.layers = [l];
  await begin(nameFrom(prompt), r, 'layers'); sel = 'ai'; if (phone.matches) pocket = 'sound'; else tab = 'devices'; refresh(); await askMoss(); generate('ai');
}
if (SERVER) {
  const box = $('newPrompt'), go = () => { const t = box.value.trim(); if (!t) { box.focus(); return; } box.value = ''; beginAi(t); };
  $('newAi').hidden = false; $('newGo').onclick = go; box.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } };
  $('newIdeas').append(h('option', { value: '', textContent: 'Examples…' }), ...PROMPTS.map((t) => h('option', { textContent: t }))); $('newIdeas').onchange = (e) => { if (e.target.value) box.value = e.target.value; e.target.value = ''; box.focus(); };
  watchMoss();
}

// ---------- AI settings: how MOSS runs on this computer
let aiSig = '', aiSure = false;
async function showAi() { shut(); aiSure = false; aiSig = ''; drawAi(); if (!$('dAi').open) $('dAi').showModal(); await askMoss(); }
function drawAi() {
  const m = moss, body = $('aiBody'), sig = JSON.stringify(m ? [m.can, m.ready, m.engine, m.model, m.card, m.settings, m.options, m.running, !!m.job, !!m.setup, m.setup?.paused, m.home, m.looking, aiSure] : 0); if (sig === aiSig) return; aiSig = sig;
  const about = h('p', { className: 'hint', textContent: 'MOSS-SoundEffect makes a sound from your prompt, on this PC. The prompt and the sound stay here.' });
  if (!m?.can) { body.replaceChildren(about, h('p', { textContent: m ? m.why : 'One moment…' })); return; }
  const busy = !!m.job || (!!m.setup && !m.setup.paused), change = (c) => mossDo('settings', { method: 'PUT', body: JSON.stringify(c) });
  const pickLine = (label2, value, options, to, title) => h('label', { className: 'line', title }, h('span', { className: 'lab2', textContent: label2 }), h('select', { disabled: busy, onchange: (e) => to(e.target.value) }, ...options.map(([v, t]) => h('option', { value: v, textContent: t, selected: String(v) === String(value) }))));
  const auto2 = m.options.engines.find((e) => e.auto), note = (e) => `${e.label}${e.note ? `, ${e.note}` : ''}`, here = (x) => (x.here ? '' : `, ${gb(x.bytes)} to download`);
  const lines = [
    pickLine('MOSS runs on', m.settings.engine, [['', `Automatic: ${auto2 ? note(auto2) : 'the best fit'}`], ...m.options.engines.map((e) => [e.key, `${note(e)}${here(e)}`])], (v) => change({ engine: v }), 'Which build of the engine is used. Automatic picks the one for the graphics card of this PC.'),
    m.options.devices.length > 1 && pickLine('Graphics card', m.settings.device, [[-1, 'Automatic'], ...m.options.devices.map((d) => [d.index, `${d.name}${d.memory ? `, ${Math.round(d.memory / 2 ** 30)} GB` : ''}`])], (v) => change({ device: +v })),
    pickLine('Model', m.settings.model, m.options.models.map((x) => [x.key, `${x.label}, ${gb(x.bytes)}${x.memory ? `, wants ${x.memory} GB of graphics memory` : ''}${x.here ? '' : ', to download'}`]), (v) => change({ model: v }), 'Standard is right for nearly every card. Full precision is larger and hardly sounds different.'),
    pickLine('Close MOSS when unused', m.settings.unload, [[1, 'after 1 minute'], [5, 'after 5 minutes'], [15, 'after 15 minutes'], [60, 'after an hour'], [0, 'never']].concat([1, 5, 15, 60, 0].includes(m.settings.unload) ? [] : [[m.settings.unload, `after ${m.settings.unload} minutes`]]), (v) => change({ unload: +v }), 'While it is open it holds several GB of graphics memory, which a game may want. Closed, the next sound takes a little longer to start.'),
  ];
  const there = m.options.engines.some((e) => e.here) || m.options.models.some((x) => x.here) || !!m.setup, folder2 = m.own ? null : h('div', { className: 'stack' }, h('h3', { textContent: 'Where MOSS is kept' }), h('p', { className: 'path', textContent: m.home }),
    APP ? h('div', { className: 'row' }, h('button', { type: 'button', textContent: 'Show folder', onclick: () => appDo('showAi') }), h('button', { type: 'button', disabled: busy, textContent: 'Use another folder…', title: 'For a drive with more room. What is in the old folder stays there.', onclick: async () => { try { await appDo('chooseAi'); } catch (e) { say(e.message); } aiSig = ''; askMoss(); } })) : null);
  const remove = there && !m.own ? h('div', { className: 'row' }, h('button', { type: 'button', textContent: aiSure ? 'Tap again to remove' : 'Remove MOSS from this PC', title: 'Deletes the engine and the model. The sounds it made stay, and it can be set up again.', onclick: () => { if (!aiSure) { aiSure = true; drawAi(); return; } aiSure = false; wish = null; mossDo('remove'); } }),
    h('button', { type: 'button', disabled: !m.running || !!m.job, textContent: 'Give the graphics memory back now', onclick: freeMoss })) : null;
  body.replaceChildren(about, mossFoot(() => null), ...lines.filter(Boolean), folder2, remove, h('p', { className: 'hint', textContent: `MOSS-SoundEffect v2 by OpenMOSS and the engine audio.cpp ${m.version} are open source (Apache 2.0). AudioForge fetches them once from Hugging Face and GitHub and checks that they arrived whole.` }));
}
