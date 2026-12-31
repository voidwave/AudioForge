// ---------- Make: what happens, how it plays and where
let varyOpen = false;
const visibleKeys = (p) => Object.entries(PARTS[p.kind].params).filter(([, d]) => AF.isVisible(d, p)).map(([k]) => k);
const makeShape = () => JSON.stringify([R.parts.map((p) => [p.id, p.kind, open === p.id ? visibleKeys(p) : partNote(p) + p.start]), open, R.layers.some((l) => !l.part), R.master.loop, R.space.place === 'none']);
function drawMake() {
  const focus = document.activeElement?.id, partRow2 = (p) => {
    const on = open === p.id, note = [partNote(p), p.start ? `at ${showTime(p.start)}` : ''].filter(Boolean).join(', ');
    return h('div', { className: 'part' }, h('div', { className: 'row tight' }, h('button', { className: 'fold gap', 'aria-expanded': String(on), onclick: () => { open = on ? null : p.id; refresh(); } }, partTitle(p), h('small', { textContent: on ? PARTS[p.kind].help : note })),
      h('button', { className: 'sq', 'aria-label': `Hear only ${partTitle(p)}`, title: 'Hear only this part', onclick: () => hear(only((l) => l.part === p.id && !l.mute)) }, icon('play', 16)), h('button', { textContent: 'Remove', onclick: () => removePart(p.id) })),
    on ? [...visibleKeys(p).map((k) => line(partField(p.id, k))), h('div', { className: 'row' }, h('button', { textContent: 'Edit its layers', onclick: () => { sel = phone.matches ? R.layers.find((l) => l.part === p.id)?.id ?? sel : `part:${p.id}`; setMode('layers'); } }), h('button', { textContent: 'Reset to these controls', title: 'Drops changes made to its layers by hand', onclick: () => act(() => { R = AF.resetPart(R, p.id); }) }))] : null);
  };
  $('parts').replaceChildren(...R.parts.map(partRow2), ...(R.parts.length ? [] : [h('p', { className: 'hint', textContent: 'This sound was built directly from layers, so edit it on the Layers tab. You can still add a part here, and the controls beside this work on everything.' })]), ...(R.parts.length && R.layers.some((l) => !l.part) ? [h('p', { className: 'hint', textContent: 'It also has layers added by hand.' })] : []));
  const loop = R.master.loop;
  $('perform').replaceChildren(h('h2', { textContent: 'How it plays' }), h('div', { className: 'row' }, h('span', { className: 'gap hint', textContent: 'Try a hit' }), ...[['Soft', 0.18], ['Normal', 0.5], ['Hard', 0.9]].map(([t, f]) => h('button', { textContent: t, onclick: () => hear({ ...R, perform: { ...R.perform, force: f } }) }))), ...linesFor(AF.PERFORM, () => R.perform, 'perform'),
    h('details', { open: varyOpen, ontoggle: (e) => { varyOpen = e.target.open; } }, h('summary', { textContent: 'How much random takes differ' }), ...linesFor(AF.VARIATION, () => R.variation, 'vary')),
    h('label', { className: 'line' }, h('input', { type: 'checkbox', id: 'loop', checked: loop, onchange: (e) => { const on = e.target.checked; act(() => setLoop(on)); } }), 'Seamless loop'),
    loop ? line(field({ ...AF.MASTER.duration, label: 'Loop length', min: 0.5, max: 30, log: true, def: 4 }, () => R.master, 'duration', 'master.duration', { put: (v) => setParts(null, { duration: v }) })) : '');
  $('space').replaceChildren(h('h2', { textContent: 'Where it happens' }), ...linesFor(AF.SPACE, () => R.space, 'space')); if (focus) $(focus)?.focus({ preventScroll: true });
}

// ---------- Refine: words, goals, problems and favourites
const GOALS = { brightness: { label: 'Brightness', unit: 'Hz', min: 150, max: 12000, log: true }, length: { label: 'Length', unit: 's', min: 0.02, max: 10, log: true }, attack: { label: 'Fade in', unit: 's', min: 0.001, max: 2, log: true }, low: { label: 'Bass share', unit: '', min: 0, max: 0.98 }, noise: { label: 'Noisiness', unit: '', min: 0, max: 1 } };
let aims = {}, job = null, choices = [], chosen = -1, spread = 0.5, before = null, checkT, checked = '';
/** Another sound was opened: forget what belonged to the last one. */
function freshSteps() { choices = []; chosen = -1; aims = {}; mats = famPart = null; checked = ''; }
function drawGoals() {
  if (!feel) return; $('goalList').replaceChildren(...Object.entries(GOALS).map(([k, g]) => {
    const d = { ...g, type: 'num' }, on = k in aims, v = on ? aims[k] : clamp(feel[k], g.min, g.max), say2 = (x) => show(d, +x.toPrecision(3)), o = h('output', { textContent: say2(v), className: on ? 'aim' : '' });
    const r = h('input', { type: 'range', id: `goal-${k}`, min: 0, max: 1, step: 'any', value: toU(d, v), oninput: () => { aims[k] = fromU(d, +r.value); o.textContent = say2(aims[k]); o.className = 'aim'; $('reach').disabled = false; } }); fillOf(r);
    return h('div', { className: 'ctl' }, h('label', { className: 'lab', htmlFor: r.id, textContent: g.label }), r, o);
  })); $('reach').disabled = !Object.keys(aims).length;
}
const showAB = (t) => { $('abText').textContent = t; $('ab').hidden = false; };
async function tune(data) {
  if (job) return; wake(); stop(); const start = JSON.stringify(R), busy2 = (on) => { $('work').hidden = !on; for (const b of $('words').children) b.disabled = on; $('reach').disabled = on; }; busy2(true); $('ab').hidden = true; $('prog').value = 0; $('progText').textContent = 'Trying small changes…';
  job = slow.run('tune', { recipe: R, ...data }, (p) => { $('prog').value = p; });
  try {
    const o = await job;
    if (JSON.stringify(R) !== start) say('You changed the sound meanwhile, so the result was dropped.'); else if (o.same) say('It is already there, or every layer is locked.');
    else { before = JSON.parse(start); edit('', () => { R = AF.fillRecipe(o.recipe); }); aims = {}; showAB(o.closeness > 0.6 ? 'Done.' : o.echo ? 'The echo of the place keeps it long. Lower “Room amount” under Make.' : 'Went as far as it could. Try again to push on.'); auto(); }
  } catch (e) { say(e.message); }
  job = null; busy2(false); drawGoals();
}
function refineLater() { if (feel && !job && !document.activeElement?.closest('#goalList')) drawGoals(); clearTimeout(checkT); checkT = setTimeout(check, 350); }
async function check() {
  if (!R) return; const now = JSON.stringify(R); if (checked === now) return; let list; try { await giveTapes(R); list = (await slow.run('problems', { recipe: R })).list; } catch { return; } if (!R || JSON.stringify(R) !== now) return; checked = now;
  const fix = (p) => { before = clone(R); edit('', () => { R = AF.fillRecipe(p.recipe); }); showAB(`Fixed: ${p.title.toLowerCase()}.`); auto(); };
  $('issues').replaceChildren(...(list.length ? list.map((p) => h('div', { className: 'issue' }, h('h3', { textContent: p.title }), h('p', { textContent: p.why }), p.recipe ? h('button', { textContent: p.fix, onclick: () => fix(p) }) : null)) : [h('p', { className: 'hint', textContent: 'No common problems found.' })]));
}
/** The two clearest differences between two sounds, in words. */
function difference(a, b) {
  const s = [], ratio = (k, lo, hi, t) => { const x = Math.log2((a[k] + 1e-6) / (b[k] + 1e-6)); if (Math.abs(x) > t) s.push([Math.abs(x) / t, x > 0 ? hi : lo]); }, gap = (k, lo, hi, t) => { const x = a[k] - b[k]; if (Math.abs(x) > t) s.push([Math.abs(x) / t, x > 0 ? hi : lo]); };
  ratio('brightness', 'darker', 'brighter', 0.2); ratio('length', 'shorter', 'longer', 0.25); ratio('pitch', 'deeper', 'higher', 0.3); gap('low', 'less bass', 'more bass', 0.12); gap('noise', 'cleaner', 'grittier', 0.08); return s.sort((x, y) => y[0] - x[0]).slice(0, 2).map((x) => x[1]).join(', ') || 'close to now';
}
function drawVersions() {
  $('vers').replaceChildren(...choices.map((v, i) => h('button', { className: i === chosen ? 'sel' : '', 'aria-pressed': String(i === chosen), onclick: () => { chosen = i; drawVersions(); play(v.sound, 0); } }, h('canvas', {}), h('span', { textContent: v.what }))));
  [...$('vers').querySelectorAll('canvas')].forEach((c, i) => { const s = choices[i].sound, [g, w, H] = fit(c); if (w) trace(g, s.left, s.sampleRate, { from: 0, to: Math.floor(w), at: (x) => x / w * s.duration, mid: H / 2, tall: H / 2 - 1, peak: peakIn(s.left), colour: i === chosen ? C.hot : C.ink, bend: 0.75 }); });
  $('vact').hidden = chosen < 0; const w = AF.tasteWords(taste); $('taste').textContent = taste?.picks ? (w.length ? `From ${taste.picks} choices, you lean toward ${w.join(', ')}. New versions follow that.` : `${taste.picks} choice${taste.picks > 1 ? 's' : ''} saved. A few more will show your taste.`) : '';
}
async function breed() {
  wake(); $('breed').disabled = true; $('vwork').hidden = false; $('vprog').value = 0; choices = []; chosen = -1; drawVersions(); const at = JSON.stringify(R), name = current;
  try { await giveTapes(R); const o = await slow.run('variants', { recipe: R, amount: spread, taste }, (p) => { $('vprog').value = p; }); if (name === current && JSON.stringify(R) === at) choices = [{ recipe: JSON.parse(at), sound: o.base, measure: o.now, what: 'As it is now' }, ...o.list.map((v) => ({ ...v, what: difference(v.measure, o.now) }))]; } catch (e) { say(e.message); }
  $('breed').disabled = false; $('vwork').hidden = true; drawVersions();
}
function chooseVersion(more) {
  const v = choices[chosen]; if (!v) return; taste = AF.learnTaste(taste, v.measure, choices.filter((x) => x !== v).map((x) => x.measure)); if (SERVER) api('/api/taste', { method: 'PUT', body: JSON.stringify(taste) }).catch((e) => say(e.message)); else store.set('audioforge:taste', taste);
  before = clone(R); edit('', () => { R = AF.fillRecipe({ ...v.recipe, name: R.name }); }); choices = []; chosen = -1; drawVersions(); if (more) { spread = Math.max(0.15, spread * 0.75); drawSpread(); breed(); } else showAB('Chosen.');
}
function drawSpread() {
  const d = { type: 'num', label: 'How different', min: 0.1, max: 1, words: ['tiny', 'close', 'different', 'bold', 'wild'] }, o = h('output', { textContent: wordOf(d, spread) }), r = h('input', { type: 'range', id: 'spreadR', min: 0.1, max: 1, step: 0.05, value: spread, oninput: () => { spread = +r.value; o.textContent = wordOf(d, spread); } });
  fillOf(r); $('spread').replaceChildren(h('div', { className: 'ctl' }, h('label', { className: 'lab', htmlFor: 'spreadR', textContent: d.label }), r, o));
}
