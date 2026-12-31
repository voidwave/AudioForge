// ---------- the lower panel: everything about the selected layer, part or master
let tab = 'devices', pocket = 'sound', curvePick = '', penOn = false; // the open tab on a computer, on a phone, and the curve being edited
const effectsOf = (id) => (id === '*' ? R.master : layer(id))?.effects;
const freeId = (b) => { let n = 2, id = b; while (R.layers.some((l) => l.id === id)) id = `${b}_${n++}`; return id; };
/** Changes the building blocks and rebuilds their layers. Hand edits stay. master: loop settings to change with them. */
const setParts = (fn, master) => { const p = clone(R.parts); fn?.(p); R = AF.rebuild(R, p, master); };
const partField = (id, k) => { const d = PARTS[R.parts.find((p) => p.id === id).kind].params[k]; return field(d, () => R.parts.find((p) => p.id === id), k, `part.${id}.${k}`, { put: (v) => setParts((list) => { list.find((p) => p.id === id)[k] = v; }) }); };
const simpleFields = (defs, hold, base, more) => Object.entries(defs).filter(([, d]) => AF.isVisible(d, hold())).map(([k, d]) => field(d, hold, k, `${base}.${k}`, more));

// ---------- actions
function renameLayer(anchor, id) {
  const box = h('input', { type: 'text', value: layer(id).name, maxLength: 60, 'aria-label': 'Layer name', 'data-first': '', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } } }), done = () => { const v = box.value.trim(); shut(); if (v && layer(id)) edit('', () => { layer(id).name = v; }); };
  pop(anchor, 'Rename', h('h3', { textContent: 'Rename layer' }), h('div', { className: 'row' }, box, h('button', { className: 'main', textContent: 'Rename', onclick: done }))); box.focus(); box.select();
}
function randomise(id) { const i = R.layers.findIndex((l) => l.id === id); if (isTape(R.layers[i])) { say('An AI sound is not made from numbers, so there is nothing to randomise. Generate again for another one.'); return; } if (i < 0) { act(() => { R = AF.mutateRecipe(R, 0.3, Math.random() * 1e9); }); return; } if (!barred(R.layers[i].locked)) act(() => { const m = AF.mutateRecipe(R, 0.4, Math.random() * 1e9, id).layers[i]; R.layers[i].params = m.params; R.layers[i].env = m.env; }); }
function duplicate(id) { const i = R.layers.findIndex((l) => l.id === id); if (i < 0) return; act(() => { const c = clone(R.layers[i]); c.id = freeId(id.replace(/_\d+$/, '')); c.name = `${c.name} copy`; delete c.part; delete c.locked; R.layers.splice(i + 1, 0, c); sel = c.id; }); }
let copied = null; // a layer that was copied, also for pasting into another sound
const copyLayer = (id) => { const l = layer(id); if (l) { copied = clone(l); say(`${nameOf(l)} copied.`); } };
function pasteLayer() { if (!copied) { say('Copy a layer first.'); return; } act(() => { const c = clone(copied), at = R.layers.findIndex((l) => l.id === sel); c.id = freeId(c.id.replace(/_\d+$/, '')); delete c.part; delete c.locked; R.layers.splice(at < 0 ? R.layers.length : at + 1, 0, c); sel = c.id; }); }
function removeLayer(id) {
  const i = R.layers.findIndex((l) => l.id === id); if (i < 0 || barred(R.layers[i].locked)) return;
  if (R.layers.some((x) => x.method === 'granular' && x.params.source === 'layer' && x.params.sourceLayer === id)) { say('Another layer is made from this one. Mute it instead.'); return; }
  const order = listed().order, at = order.indexOf(id), next = order[at + 1] ?? order[at - 1] ?? '*'; act(() => { R.layers.splice(i, 1); sel = next; }); say('Layer deleted. Undo brings it back.');
}
function moveLayer(id, by) { const g = listed().groups.find((x) => x.layers.some((l) => l.id === id)), to = g.layers[g.layers.findIndex((l) => l.id === id) + by]; if (to) edit('', () => { const a = R.layers.findIndex((l) => l.id === id), [l] = R.layers.splice(a, 1); R.layers.splice(R.layers.findIndex((x) => x.id === to.id) + (by > 0 ? 1 : 0), 0, l); }); }
function changeMethod(id, m) { const l = layer(id); if (barred(l.locked) || l.method === m) return; act(() => { const n = AF.createLayer(m, id), f = l.params.freq; l.method = m; l.params = n.params; l.env = n.env; l.mods = []; for (const k of Object.keys(l.trim)) l.trim[k] = 0; delete l.part; if (typeof f === 'number' && 'freq' in n.params) l.params.freq = clamp(f, METHODS[m].params.freq.min, METHODS[m].params.freq.max); }); }
const methodMenu = (anchor, id) => menu(anchor, 'How it is made', ['How it is made', ...Object.entries(METHODS).filter(([, m]) => !m.recorded).map(([k, m]) => [m.label, () => changeMethod(id, k), { on: layer(id).method === k, sub: m.help }])]);
/** Adds a bare layer, or a building block that makes several. New ones start at the playhead. */
function addMenu(anchor) {
  const at = +(cursor / stretch()).toFixed(4);
  menu(anchor, 'Add', [SERVER && 'From a prompt', SERVER && ['AI sound', () => addAi(at), { sub: 'MOSS makes it from your prompt, on this PC. Then you cut, move and shape it like any layer.' }], 'One layer', ...Object.entries(METHODS).filter(([, m]) => !m.recorded).map(([k, m]) => [m.label, () => act(() => { const l = AF.createLayer(k, freeId(k)); l.start = at; R.layers.push(l); R = AF.fillRecipe(R); sel = l.id; }), { sub: m.help }]),
    'A part, made of several layers', ...Object.entries(PARTS).map(([k, p]) => [p.label, () => act(() => addPart(k, at)), { sub: p.help }])]);
}
function addPart(kind, start = 0) { let id = kind, n = 2; while (R.parts.some((x) => x.id === id)) id = `${kind}${n++}`; setParts((p) => { p.push({ ...AF.createPart(kind, id), start: Math.min(start, PARTS[kind].params.start.max) }); }); open = id; sel = phone.matches || mode !== 'layers' ? R.layers.find((l) => l.part === id)?.id ?? sel : `part:${id}`; }
const removePart = (id) => { act(() => { setParts((p) => { p.splice(p.findIndex((x) => x.id === id), 1); }); }); say('Part removed. Undo brings it back.'); };
function layerMenu(anchor, id) {
  const l = layer(id), p = partOf(id); if (id === '*') { menu(anchor, 'Master', ['Master', ['Randomise all layers', () => randomise('*')], ['Mute nothing', () => act(() => R.layers.forEach((x) => { delete x.mute; delete x.solo; })), { off: !R.layers.some((x) => x.mute || x.solo) }]]); return; }
  if (p) { menu(anchor, partTitle(p), [partTitle(p), ['Hear alone', () => hear(only((x) => x.part === p.id && !x.mute))], ['Reset to its controls', () => act(() => { R = AF.resetPart(R, p.id); }), { title: 'Drops changes made to its layers by hand' }], ['Remove part', () => removePart(p.id)]]); return; }
  const g = listed().groups.find((x) => x.layers.some((y) => y.id === id)).layers, i = g.findIndex((x) => x.id === id);
  menu(anchor, nameOf(l), [nameOf(l), ['Hear alone', () => hear(only((x) => x.id === id))], ['Rename', () => renameLayer(anchor, id)], ...(isTape(l) ? [['Split at the playhead', () => splitAtHead(id), { off: l.locked || !l.params.file, title: 'Makes two layers of it, cut where the playhead is' }]] : [['Change how it is made', () => methodMenu(anchor, id), { off: l.locked }], ['Randomise', () => randomise(id), { off: l.locked }]]), ['Duplicate', () => duplicate(id)], ['Copy', () => copyLayer(id)], ['Paste', pasteLayer, { off: !copied, title: 'Also works in another sound' }],
    ['Bring back what was cut', () => { if (!barred(l.locked)) act(() => clearCut(layer(id))); }, { off: l.locked || !isCut(l), title: 'Removes the cuts and fades of its clip' }],
    ['Play it backwards', () => { if (!barred(l.locked)) act(() => { layer(id).reverse = !l.reverse; }); }, { on: !!l.reverse, off: l.locked }], ['Move up', () => moveLayer(id, -1), { off: i === 0 }], ['Move down', () => moveLayer(id, 1), { off: i === g.length - 1 }], phone.matches && ['Clips stick to the grid', () => { prefs.snap = !prefs.snap; keepPrefs(); }, { on: prefs.snap }], ['Delete', () => removeLayer(id), { off: l.locked }]]);
}

// ---------- cards
const knobs = (fields, cols, size) => h('div', { className: 'knobs', style: cols ? `--cols:${cols}` : '' }, ...fields.map((f) => controlFor(f, size)));
/** A device: a head with its name and main choices, and what is inside. on and flip make it switchable. */
function card(title, { cls = '', on, flip, main = [], more, name } = {}, ...body) {
  const led = on && h('button', { className: 'power live', 'aria-label': `${title} on or off`, title: 'On or off', onclick: flip }, h('i', { className: 'led' })), el = h('div', { className: `card ${cls}` }, h('div', { className: 'ch' }, led, name ?? h('span', { className: 'gap', textContent: title }), ...main.map((f) => choice(f, { bare: true })), more ? h('button', { className: 'more', 'aria-label': `More for ${title}`, title: 'More', onclick: (e) => menu(e.currentTarget, title, [title, ...more()]) }, icon('dots', 16)) : null), h('div', { className: 'cb' }, ...body));
  if (led) { led.sync = () => { const v = on(); el.classList.toggle('bypass', !v); led.setAttribute('aria-pressed', String(v)); }; led.sync(); } return el;
}
/** A picture above its knobs. On a phone, where height is short, it sits beside them if there are few. */
function beside(graph, fields, big) { if (!phone.matches || big || fields.length > 3) return [graph, knobs(fields, phone.matches ? 0 : fields.length)]; const k = knobs(fields); graph.style.gridColumn = `span ${4 - fields.length}`; k.prepend(graph); return [k]; }
const isMain = (f) => f.d.type === 'enum';
function soundCard(id) {
  const l = layer(id), fs = Object.entries(METHODS[l.method].params).filter(([, d]) => AF.isVisible(d, l.params)).map(([k]) => paramField(id, k)), lists = fs.filter(isMain), first = ['wave', 'color', 'material', 'model', 'source', 'routing'].includes(lists[0]?.k) ? [lists[0]] : [], rest = fs.filter((f) => !first.includes(f)), graph = spectrumGraph(l, colourOf(id), () => layer(id)?.locked);
  if (phone.matches) { const pick = rest.filter((f) => f.d.type !== 'num' && f.d.type !== 'int'); return h('div', { className: 'flat' }, knobs(rest.filter((f) => !pick.includes(f))), h('div', { className: 'picks' }, ...[...first, ...pick].map((f) => controlFor(f)), h('button', { className: 'method', onclick: (e) => methodMenu(e.currentTarget, id) }, h('span', { className: 'gap', textContent: METHODS[l.method].label }), h('span', { className: 'cap', textContent: 'How it is made' }))), graph); }
  return card(METHODS[l.method].label, { cls: 'sound', main: first, name: h('button', { className: 'title gap', title: `${METHODS[l.method].help} Click to change how this layer is made.`, onclick: (e) => methodMenu(e.currentTarget, id) }, METHODS[l.method].label, icon('down', 14)) }, graph, knobs(rest, Math.max(2, Math.ceil(rest.length / 2))));
}
const envFields = (id) => Object.entries(AF.ENV).filter(([k]) => layer(id).env.sustain > 0 || !['sustainTime', 'release'].includes(k)).map(([k, d]) => field(d, () => layer(id)?.env, k, `${id}.env.${k}`, { locked: () => layer(id)?.locked }));
function envCard(id) { const graph = envGraph(layer(id), colourOf(id), () => layer(id)?.locked), fs = envFields(id); return phone.matches ? h('div', { className: 'flat fill' }, graph, knobs(fs, Math.min(5, fs.length))) : card('Envelope', { cls: 'grow' }, graph, h('div', { className: 'nums sc' }, ...fs.map(number))); }
function repeatCard(id) {
  const at = () => layer(id)?.repeat, fs = simpleFields(AF.REPEAT, at, `${id}.rep`, { locked: () => layer(id)?.locked });
  return card('Repeat', { more: () => [['One hit only', () => { if (!barred(layer(id).locked)) act(() => { at().count = 1; }); }]] }, ...beside(repeatGraph(() => layer(id)), fs));
}
function wobbleCard(id, j) {
  const at = () => layer(id)?.mods[j], lock = { locked: () => layer(id)?.locked }, P = METHODS[layer(id).method].params, can = ['level', ...Object.keys(P).filter((k) => P[k].auto && (AF.isVisible(P[k], layer(id).params) || k === at().param))];
  const what = field({ type: 'enum', label: 'Setting that moves', options: can, names: Object.fromEntries(can.map((k) => [k, k === 'level' ? 'Level' : SHORT[P[k].label] ?? P[k].label])), def: 'level' }, at, 'param', `${id}.mod${j}.param`, lock), fs = simpleFields(AF.MOD, at, `${id}.mod${j}`, lock);
  return card('Wobble', { main: [what], more: () => [['Remove', () => { if (!barred(layer(id).locked)) act(() => layer(id).mods.splice(j, 1)); }]] }, ...beside(wobbleGraph(at, () => oneLength(id)), fs));
}
/** Effects as devices. EQ bands that follow each other share one. Each group: [first, how many]. */
function effectGroups(id) { const list = effectsOf(id), out = []; for (let i = 0; i < list.length; i++) { let n = 1; if (list[i].type === 'eq') while (list[i + n]?.type === 'eq') n++; out.push([i, n]); i += n - 1; } return out; }
function effectMenu(id, i, n) {
  const list = () => effectsOf(id), groups = effectGroups(id), at = groups.findIndex((g) => g[0] === i), change = (fn) => { if (!barred(layer(id)?.locked)) act(fn); };
  return [['Move earlier', () => change(() => list().splice(groups[at - 1][0], 0, ...list().splice(i, n))), { off: at <= 0 }], ['Move later', () => change(() => list().splice(i + groups[at + 1][1], 0, ...list().splice(i, n))), { off: at >= groups.length - 1 }],
    ['Duplicate', () => change(() => list().splice(i + n, 0, ...clone(list().slice(i, i + n))))], ['Back to defaults', () => change(() => { for (let j = i; j < i + n; j++) list()[j] = AF.createEffect(list()[j].type); })], ['Remove', () => change(() => list().splice(i, n))]];
}
const powerOf = (id, i, n = 1) => ({ on: () => effectsOf(id)?.slice(i, i + n).some((e) => !e.bypass) ?? false, flip: () => { if (barred(layer(id)?.locked)) return; act(() => { const g = effectsOf(id).slice(i, i + n), off = g.some((e) => !e.bypass); g.forEach((e) => { if (off) e.bypass = true; else delete e.bypass; }); }); } });
function effectCard(id, i) {
  const at = () => effectsOf(id)?.[i], E = EFFECTS[at().type], fs = Object.keys(E.params).map((k) => effectField(id, i, k)), rest = fs.filter((f) => !isMain(f));
  return card(E.label, { ...powerOf(id, i), main: fs.filter(isMain), more: () => effectMenu(id, i, 1) }, ...beside(effectGraph(at().type, at, `${id}.fx${i}`, () => layer(id)?.locked), rest, at().type === 'filter'));
}
function eqCard(id, i, n) {
  const base = `${id}.eq${i}`, chosen = () => eqPick(base, n), choose = (j) => eqPicks.set(base, j), band = () => effectsOf(id)?.[i + chosen()], lock = { locked: () => layer(id)?.locked }, show2 = () => { built.dev = ''; refresh(); }, D = EFFECTS.eq.params, f = (k) => field(D[k], band, k, `${id}.eq${i}.${k}`, { ...lock, short: { freq: 'Pitch', q: 'Q' }[k] });
  const bands = h('div', { className: 'bands' }, ...Array.from({ length: n }, (_, j) => { const b = h('button', { className: 'band live', style: `--c:${PALETTE[j % PALETTE.length]}`, textContent: j + 1, 'aria-label': `Band ${j + 1}`, onclick: () => { choose(j); showValues(); } }); b.sync = () => { b.classList.toggle('on', j === chosen()); b.setAttribute('aria-pressed', String(j === chosen())); }; b.sync(); return b; }), h('button', { className: 'band', style: '--c:transparent', textContent: '+', 'aria-label': 'Add a band', title: 'Add a band. You can also double-click the graph.', onclick: () => { if (barred(layer(id)?.locked)) return; choose(n); act(() => effectsOf(id).splice(i + n, 0, { ...AF.createEffect('eq'), freq: [250, 3000, 80, 8000, 700][n % 5], gain: 0 })); } }));
  return card('EQ', { cls: 'eq', ...powerOf(id, i, n), main: [f('shape')], more: () => [n > 1 && [`Remove band ${chosen() + 1}`, () => { if (barred(layer(id)?.locked)) return; const j = chosen(); choose(Math.max(0, j - 1)); act(() => effectsOf(id).splice(i + j, 1)); }], ...effectMenu(id, i, n)] },
    eqGraph(() => effectsOf(id) ?? [], i, n, id, base, () => layer(id)?.locked, show2), phone.matches ? knobs(['freq', 'gain', 'q'].map(f)) : null, h('div', { className: 'nums sc' }, bands, ...(phone.matches ? [] : ['freq', 'gain', 'q'].map((k) => number(f(k))))));
}
/** Adds an effect at the end of the chain, or a repeat or wobble. */
function addButton(id) {
  const l = layer(id), free = (fn, name) => () => { if (barred(layer(id)?.locked)) return; act(fn); [...$('devbody').querySelectorAll('.card')].filter((c) => c.querySelector('.ch .gap')?.textContent === name).pop()?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); };
  return h('button', { className: 'add', onclick: (e) => menu(e.currentTarget, 'Add', [...(l ? ['Movement', ['Repeat', free(() => { layer(id).repeat.count = 3; }, 'Repeat'), { off: l.repeat.count > 1, sub: 'Plays the layer several times, like a rattle or a burst.' }], ['Wobble', free(() => { layer(id).mods.push({ param: 'freq' in l.params ? 'freq' : 'level', wave: 'sine', rate: 6, depth: 0.1 }); }, 'Wobble'), { sub: 'Swings a setting up and down, for vibrato and flutter.' }]] : []),
    'Effects', ...Object.entries(EFFECTS).map(([k, x]) => [x.label, free(() => { effectsOf(id).push(AF.createEffect(k)); const [i, n] = effectGroups(id).pop(); if (k === 'eq') eqPicks.set(`${id}.eq${i}`, n - 1); }, x.label), { sub: x.help }])]) }, icon('plus', 18), h('span', { textContent: 'Add effect' }));
}
/** How long the clip is, in the recipe's own seconds. Less cuts off its end, and it can't be longer than its sound. */
const lengthField = (id, lock) => { const now2 = () => { const c = clipOf(id); return +((c.to - c.from) / stretch()).toFixed(4); }, most = () => { const c = clipOf(id); return Math.max(0.0021, +((c.to + c.right - c.from) / stretch()).toFixed(4)); }, d = { type: 'num', label: 'Length', unit: 's', min: 0.002, get max() { return most(); }, get def() { return most(); }, log: true, get help() { return isTape(layer(id)) ? 'How much of the recording is heard. Less cuts off its end.' : 'How much of the sound is heard. Less cuts off its end. To make the sound itself longer, use Hold and Decay.'; } };
  return field(d, () => layer(id), 'length', `${id}.length`, { ...lock, get: () => (layer(id) ? now2() : 0), put: (v) => { const l = layer(id), c = clipOf(id); setEdge(l, clone(l), c, 'right', c.from + v * stretch()); } }); };
const fadeField = (id, k, lock) => field(AF.TRIM[k], () => layer(id)?.trim, k, `${id}.${k}`, { ...lock, put: (v) => setFade(layer(id), clipOf(id), k, v * stretch()) });
function placeFields(id) {
  const lock = { locked: () => layer(id)?.locked }, own = (k) => field(AF.LAYER[k], () => layer(id), k, `${id}.${k}`, { ...lock, short: k === 'pitch' ? 'Transpose' : undefined });
  const level = levelField(id), back = field({ type: 'bool', label: 'Backwards', def: false, help: 'Plays the layer in reverse.' }, () => layer(id), 'reverse', `${id}.reverse`, { ...lock, put: (v) => { if (v) layer(id).reverse = true; else delete layer(id).reverse; } }), clip = [own('start'), lengthField(id, lock), fadeField(id, 'fadeIn', lock), fadeField(id, 'fadeOut', lock)];
  return phone.matches ? [level, own('pan'), own('pitch'), own('link'), ...clip, back] : [level, own('pan'), own('pitch'), own('link'), back, ...clip];
}
const placeCard = (id) => { const fs = placeFields(id); return phone.matches ? h('div', { className: 'flat' }, knobs(fs)) : card('Level and place', {}, knobs(fs, 5)); };

/** Whether a clip is cut or faded, so that the sound may be quieter than its final level. */
const cutsCount = () => AF.isVisible(AF.MASTER.afterCuts, R.master) && (R.master.afterCuts || R.layers.some((l) => !l.mute && isCut(l)));
function masterCards() {
  const m = () => R.master, loop = R.master.loop, level = [field(AF.MASTER.normalize, m, 'normalize', 'master.normalize'), field(AF.MASTER.target, m, 'target', 'master.target'), ...(cutsCount() ? [field(AF.MASTER.afterCuts, m, 'afterCuts', 'master.afterCuts')] : [])], P = simpleFields(AF.PERFORM, () => R.perform, 'perform'), V = simpleFields(AF.VARIATION, () => R.variation, 'vary'), S = simpleFields(AF.SPACE, () => R.space, 'space');
  const loopOn = field({ ...AF.MASTER.loop, label: 'Seamless loop' }, m, 'loop', 'master.loop', { put: setLoop }), len = field({ ...AF.MASTER.duration, ...(loop ? { min: 0.5, max: 30, log: true, def: 4 } : {}), label: 'Length', zero: 'automatic' }, m, 'duration', 'master.duration', { put: (v) => setParts(null, { duration: v }), short: 'Length' }), fade = field(AF.MASTER.crossfade, m, 'crossfade', 'master.crossfade', { put: (v) => setParts(null, { crossfade: v }) });
  return { play: () => card('Force and size', {}, knobs(P, P.length)), space: () => card('Place', { main: [S[0]] }, S.length > 1 ? knobs(S.slice(1), S.length - 1) : null, h('p', { className: 'hint', textContent: AF.SPACE.place.help })), level: () => card('Final level', { main: [level[0]] }, knobs(level.slice(1), level.length - 1)), loop: () => card(loop ? 'Loop' : 'Length', {}, knobs([loopOn, len, ...(loop ? [fade] : [])], loop ? 3 : 2)), vary: () => card('Random takes', {}, knobs(V, V.length)) };
}
function setLoop(on) { setParts(null, on ? { loop: true, duration: R.master.duration || 4, crossfade: Math.min(R.master.crossfade || 0.3, 1) } : { loop: false, duration: 0 }); if (!on) stop(); view.auto = true; }
function partCards(id) {
  const p = R.parts.find((x) => x.id === id), fs = Object.entries(PARTS[p.kind].params).filter(([, d]) => AF.isVisible(d, p)).map(([k]) => partField(id, k)), own = R.layers.filter((l) => l.part === id), reset = () => act(() => { R = AF.resetPart(R, id); });
  return [card(PARTS[p.kind].label, { cls: 'sound', more: () => [['Reset its layers', reset, { title: 'Drops changes made to its layers by hand' }], ['Remove part', () => removePart(id)]] }, knobs([...fs.filter(isMain), ...fs.filter((f) => !isMain(f))], phone.matches ? 0 : Math.ceil(fs.length / 2))),
    card('Its layers', { cls: 'about' }, h('p', { className: 'hint', textContent: `${PARTS[p.kind].help} These controls build all its layers together, and what you change in a layer by hand stays.` }), h('div', { className: 'chips' }, ...own.map((l) => h('button', { style: `box-shadow:inset 4px 0 0 ${colourOf(id === l.part ? `part:${id}` : l.id)}`, textContent: nameOf(l), onclick: () => select(l.id) }))), h('div', { className: 'row' }, h('button', { textContent: 'Reset its layers', title: 'Drops changes made to its layers by hand', onclick: reset })))];
}

// ---------- mixer
function strip(id) {
  const l = layer(id), level = id === '*' ? field({ ...AF.MASTER.target, fader: true }, () => R.master, 'target', 'master.target', { name: 'Final level' }) : levelField(id), name = l ? nameOf(l) : 'Master';
  const el = h('div', { className: 'strip live', 'data-id': id }, h('button', { className: 'nm sc', style: `background:${colourOf(id)}`, title: name, textContent: name, onclick: () => select(id) }), l ? knob(field(AF.LAYER.pan, () => layer(id), 'pan', `${id}.pan`, { locked: () => layer(id)?.locked }), { size: 36 }) : h('span', { className: 'cap', textContent: 'Final level' }),
    h('div', { className: 'desk' }, fader(level, { upright: true }), ...(l ? [id] : ['*L', '*R']).map((k) => h('div', { className: 'meter up', 'data-lvl': k }, h('i')))), readout(level), l ? h('div', { className: 'ms' }, ...flags(id).slice(0, 2)) : h('div', { className: 'ms' }));
  el.sync = () => { el.classList.toggle('sel', sel === id); el.classList.toggle('dim', !!layer(id) && quiet(layer(id))); }; return el;
}

// ---------- curves, in a large view
/** The setting shown in the large curve view: the one chosen, or the first that has a curve. */
function pickedCurve(id) { const all = movable(id); return all.find((f) => f.id === curvePick) ?? all.find((f) => isCurve(f.get())) ?? all[0]; }
function showCurve(f) { curvePick = f.id; if (phone.matches) pocket = 'curves'; else tab = 'curves'; refresh(); }
function curveBoard(id, f) {
  const colour = colourOf(id), L = 58, low = 24; let T = 0; const el = screenBox((g, w, H) => {
    if (!held || !T) T = Math.max(f.span(), f.get().points[f.get().points.length - 1][0], 0.02) * 1.02; const W = w - L - 10, k = W / T, s = stems[id], st = tickStep(T / W, 64);
    if (s && layer(id)) { const c = clipOf(id), sc = stretch(); if (!(c.back && f.inside)) trace(g, uncut[id] ?? s, sound.sampleRate, { from: L, to: Math.min(w - 10, L + Math.floor((f.inside ? c.one : c.whole) / sc * k)), at: (x) => (uncut[id] ? 0 : starts[id] ?? 0) + (x - L) / k * sc, mid: (H - low) / 2, tall: (H - low) / 2 - 6, peak: peakOfStem[id], colour: '#262c31', bend: 0.75 }); }
    g.font = `13px ${FONT}`; g.fillStyle = C.soft; g.textAlign = 'right'; for (const [y, t] of el.levels()) { g.fillText(t, L - 8, y + 4); g.globalAlpha = 0.16; g.fillRect(L, Math.round(y), W, 1); g.globalAlpha = 1; }
    g.textAlign = 'left'; for (let i = 0; i * st <= T; i++) { const x = L + i * st * k; if (x < w - 40) g.fillText(tickText(i * st, T) + (i ? '' : T < 1 ? ' ms' : ' s'), x + 4, H - 6); g.globalAlpha = 0.3; g.fillRect(Math.round(x), H - low, 1, low); g.globalAlpha = 1; } el.paint(g, w, H);
  }, `${curveName(f)} over time`, 'board');
  const W = () => el.canvas.clientWidth - L - 10; curvePad(el, f, { x: (t) => L + t / T * W(), t: (x) => (x - L) / W() * T, colour, low, pen: () => penOn || tool === 'draw' }); return el;
}
function curveCards(id) {
  const all = movable(id), f = pickedCurve(id); if (!f) return [h('p', { className: 'hint blank', textContent: 'Nothing here can change over time yet. Add an effect, or use the envelope.' })];
  const has = isCurve(f.get()), list = phone.matches ? h('select', { 'aria-label': 'Setting', onchange: (e) => { curvePick = e.target.value; refresh(); } }, ...all.map((x) => h('option', { value: x.id, textContent: `${isCurve(x.get()) ? '• ' : ''}${curveName(x)}`, selected: x.id === f.id })))
    : h('div', { className: 'pickers' }, ...all.map((x) => { const v = h('span', { className: 'num' }), b = h('button', { className: `live${x.id === f.id ? ' on' : ''}${isCurve(x.get()) ? ' has' : ''}`, 'aria-pressed': String(x.id === f.id), onclick: () => { curvePick = x.id; refresh(); } }, h('span', { className: 'gap', textContent: curveName(x) }), v); b.sync = () => { v.textContent = shown(x); }; return b; }));
  const pen = h('button', { className: penOn ? 'on' : '', 'aria-pressed': String(penOn), title: 'Draw the curve with one stroke', onclick: () => { penOn = !penOn; built.dev = ''; refresh(); } }, icon('pencil', 16), 'Draw'), shape = has && h('select', { className: 'live', 'aria-label': 'Shape between points', title: 'Shape between points', onchange: () => { if (put(f, { ...f.get(), curve: shape.value })) auto(); } }, ...AF.CURVES.map((k) => h('option', { value: k, textContent: CURVE_WORDS[k] }))); if (shape) shape.sync = () => { if (isCurve(f.get())) shape.value = f.get().curve || 'exp'; };
  const back = has && h('button', { textContent: phone.matches ? 'Remove' : 'Back to one value', title: 'Back to one value', onclick: () => { if (!barred(f.locked?.())) act(() => f.put(f.get().points[0][1])); } }), empty = h('div', { className: 'well blank' }, h('p', { textContent: `${curveName(f)} stays at ${shown(f)}.` }), h('button', { className: 'main', textContent: 'Change it over time', onclick: () => { curvePick = f.id; makeCurve(f); } }));
  if (phone.matches) return [h('div', { className: 'row tight' }, list, ...(has ? [pen, back] : [])), has ? curveBoard(id, f) : empty, has ? h('div', { className: 'row' }, h('span', { className: 'hint gap', textContent: 'Tap to add a point. Between points:' }), shape) : ''];
  return [list, h('div', { className: 'curves' }, has ? curveBoard(id, f) : empty, has ? h('div', { className: 'row' }, pen, shape, h('span', { className: 'hint gap', textContent: 'Click to add a point, drag to move it, double-click to remove it' }), back) : null)];
}

// ---------- the panel
function tabsNow() {
  if (partOf()) return [['devices', 'Controls'], ['mixer', 'Mixer']]; if (!phone.matches) return [['devices', 'Devices'], ['curves', 'Curves'], ['mixer', 'Mixer']];
  return sel === '*' ? [['out', 'Output'], ['fx', 'Effects'], ['place', 'Place'], ['mixer', 'Mixer']] : [['sound', isTape(layer()) ? 'Prompt' : 'Sound'], isTape(layer()) ? ['cut', 'Cut'] : ['env', 'Envelope'], ['fx', 'Effects'], ['place', 'Place'], ['curves', 'Curves']];
}
const tabNow = () => { const want = phone.matches ? pocket : tab, all = tabsNow().map((x) => x[0]); return all.includes(want) ? want : all[0]; };
/** What the panel holds now: [text that changes when it must be rebuilt, function that builds it]. */
function plan() {
  const id = sel, t = tabNow(), small = phone.matches, l = layer(id), p = partOf(id), fx = l || id === '*' ? [...effectGroups(id).map(([i, n]) => [`fx${i}:${effectsOf(id)[i].type}:${n}`, () => (effectsOf(id)[i].type === 'eq' ? eqCard(id, i, n) : effectCard(id, i))]), ['add', () => addButton(id)]] : [];
  if (t === 'mixer') return [...listed().order, '*'].map((x) => [`${x}:${layer(x) && nameOf(layer(x))}:${colourOf(x)}`, () => strip(x)]);
  if (p) return [[`part:${p.kind}:${R.layers.filter((x) => x.part === p.id).map((x) => nameOf(x)).join()}:${visibleKeys(p)}`, () => partCards(p.id)]];
  if (t === 'curves') { const f = pickedCurve(id); return [[`${f?.id}:${penOn}:${movable(id).map((x) => x.id + isCurve(x.get())).join()}`, () => curveCards(id)]]; }
  if (!l) { const M = masterCards(), s = `${R.master.loop}:${R.space.place === 'none'}`, all = { play: ['play', M.play], space: [`space${s}`, M.space], level: [`level:${cutsCount()}`, M.level], loop: [`loop${s}`, M.loop], vary: ['vary', M.vary] }; return small ? { out: [all.play, all.level, all.loop, all.vary], fx, place: [all.space] }[t] : [all.play, all.space, ...fx, all.level, all.loop, all.vary]; }
  if (isTape(l)) { // an AI sound: its prompt box, the tries, and the recording that plays
    const A = ['ai', () => aiCard(id)], T = triesOf(l.ai.shelf).length ? [['tries', () => triesCard(id)]] : [], C2 = l.params.file ? [['tape', () => tapeCard(id)]] : [], N2 = [`rep:${l.repeat.count > 1}`, () => repeatCard(id)], W2 = l.mods.map((m, j) => [`mod${j}:${m.param}`, () => wobbleCard(id, j)]), O2 = ['place', () => placeCard(id)];
    return small ? { sound: [A, ...T], cut: C2.length ? C2 : [['notape', () => h('p', { className: 'hint blank', textContent: 'Once it has a sound, this is where you choose the piece of it that plays.' })]], fx: [...W2, ...fx], place: [O2, N2] }[t] : [A, ...T, ...C2, ...(l.repeat.count > 1 ? [N2] : []), ...W2, ...fx, O2];
  }
  const seen = Object.entries(METHODS[l.method].params).filter(([, d]) => AF.isVisible(d, l.params)).map(([k]) => k).join(), S = [`sound:${l.method}:${seen}`, () => soundCard(id)], E2 = [`env:${l.env.sustain > 0}`, () => envCard(id)], N = [`rep:${l.repeat.count > 1}`, () => repeatCard(id)], W = l.mods.map((m, j) => [`mod${j}:${m.param}`, () => wobbleCard(id, j)]), O = ['place', () => placeCard(id)];
  return small ? { sound: [S], env: [E2], fx: [...W, ...fx], place: [O, N] }[t] : [S, E2, ...(l.repeat.count > 1 ? [N] : []), ...W, ...fx, O];
}
const deviceShape = () => JSON.stringify([phone.matches, sel, tabNow(), layer() && nameOf(layer()), colourOf(sel), plan().map((x) => x[0])]);
let panelOf = '';
function buildDevices() {
  const id = sel, l = layer(), p = partOf(), small = phone.matches, colour = colourOf(id), name = l ? nameOf(l) : p ? partTitle(p) : 'Master', t = tabNow(), body = $('devbody'), was = document.activeElement, focus = was?.dataset?.f; let caret = null; try { if (focus && was.matches('textarea,input[type=text]')) caret = [was.selectionStart, was.selectionEnd]; } catch { /* it has none */ }
  const tabs = tabsNow().map(([k, text2]) => h('button', { textContent: text2, className: k === t ? 'on' : '', 'aria-pressed': String(k === t), onclick: () => { if (small) pocket = k; else tab = k; shut(); refresh(); } })), more = h('button', { className: 'sq', 'aria-label': `More for ${name}`, title: 'More', onclick: (e) => layerMenu(e.currentTarget, id) }, icon('dots', 20));
  if (small) $('devhead').replaceChildren(h('div', { className: 'dh1' }, h('div', { className: 'who sc', style: `color:${colour}`, textContent: name }), ...(l ? flags(id, 18) : []), more), h('div', { className: 'tabs' }, ...tabs));
  else {
    const shared = h('button', { className: 'hint live', title: 'Force and size are shared by all layers. Open Make to change them.', onclick: () => setMode('make') }); shared.sync = () => { const a = R.perform.force, b = R.perform.size; shared.hidden = a === 0.5 && b === 0.5; shared.textContent = `Played ${[a !== 0.5 && wordOf(AF.PERFORM.force, a), b !== 0.5 && wordOf(AF.PERFORM.size, b)].filter(Boolean).join(' and ')}, see Make`; };
    $('devhead').replaceChildren(h('div', { className: 'plate sc', style: `background:${colour}`, textContent: name }), h('div', { className: 'tabs' }, ...tabs), h('span', { className: 'gap' }), shared, id === '*' ? '' : h('button', { textContent: 'Hear alone', onclick: () => hear(only((x) => (l ? x.id === id : x.part === p.id && !x.mute))) }), p || isTape(l) ? '' : h('button', { textContent: l ? 'Randomise' : 'Randomise all', title: l ? 'Changes this layer a little at random' : 'Changes every unlocked layer a little', onclick: () => randomise(id) }), more);
  }
  $('dev').style.setProperty('--c', colour); $('dev').classList.toggle('desks', t === 'mixer'); body.className = `${t} ${t === 'mixer' ? 'mix' : small ? 'pocket' : t === 'curves' ? 'board' : 'chain'}`; const at = `${id}${t}`; body.replaceChildren(...plan().flatMap((x) => x[1]())); if (at !== panelOf) { body.scrollTop = body.scrollLeft = 0; panelOf = at; }
  if (focus) { const e = body.querySelector(`[data-f="${CSS.escape(focus)}"]`); e?.focus({ preventScroll: true }); if (caret && e?.setSelectionRange) e.setSelectionRange(...caret); } findMeters();
}
