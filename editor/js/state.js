// ---------- the open sound, its history and its drafts
let names = Object.keys(EXAMPLES), current = '', R = null, sel = null, mode = 'make', open = null, saved = '', undo = [], redo = [], lastKey = '', lastT = 0, rev = 0; // rev goes up with every change
let fileVersion = '', folder = 'examples', taste = null, prefs = { auto: true, volume: 0.8, snap: true, cycle: false, ...store.get('audioforge:prefs') };
const drafts = {}, versions = {}, key = () => `audioforge:${folder}`, text = () => AF.recipeToText(R), dirty = () => text() !== saved;
const keepPrefs = () => store.set('audioforge:prefs', prefs);
const api = async (path, opt) => { const r = await fetch(path, opt), j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status }); return j; };

// sel is a layer's id, '*' for the master, or 'part:<id>' for a whole part.
const layer = (id = sel) => R.layers.find((l) => l.id === id), partOf = (id = sel) => (id?.startsWith('part:') ? R.parts.find((p) => p.id === id.slice(5)) : undefined);
const stillThere = (id) => id === '*' || !!layer(id) || !!partOf(id);
function mendSelection() { if (!stillThere(sel)) sel = R.layers[0]?.id ?? '*'; if (!R.parts.some((p) => p.id === open)) open = R.parts[0]?.id ?? null; }

// With a folder behind the editor every change is saved by itself, and a draft only lives until then. Without one, drafts are all there is.
function keepDraft() { if (!R) return; if (dirty()) { drafts[current] = { text: text(), base: saved, version: fileVersion }; if (SERVER) saveSoon(); } else delete drafts[current]; store.set(key(), { drafts, current, mode }); listSounds(); }
function listSounds() {
  const all = [...new Set([...names, ...Object.keys(drafts), current])].filter(Boolean).sort();
  $('sound').replaceChildren(...all.map((n) => h('option', { value: n, textContent: (drafts[n] && (!SERVER || unsaved) ? '• ' : '') + n, selected: n === current }))); if (APP) document.title = `${current} - AudioForge`; listUndo();
}
async function load(name, { fresh = false } = {}) {
  let base = '', v = ''; if (SERVER && !fresh && R && name !== current && dirty()) await save();
  if (SERVER && names.includes(name)) { try { const f = await api(`/api/recipe?name=${encodeURIComponent(name)}`); base = f.text; v = f.version; } catch (e) { if (!drafts[name]) { say(e.message); return false; } } }
  else if (EXAMPLES[name]) base = AF.recipeToText(AF.fillRecipe(EXAMPLES[name]));
  let r; const d = fresh ? null : drafts[name];
  try { r = JSON.parse(d ? d.text : base); const c = AF.validateRecipe(r); if (c.errors.length) throw new Error(c.errors[0]); } catch (e) { say(`${name} can't be opened: ${e.message}`); listSounds(); return false; }
  const other = current !== name; current = name; R = AF.fillRecipe(r); rev++; undo = []; redo = []; lastKey = ''; take = 0; $('ab').hidden = true; freshSteps();
  saved = ''; try { if (base) saved = AF.recipeToText(AF.fillRecipe(JSON.parse(base))); } catch { /* the file is broken, the draft is used */ } fileVersion = d ? d.version : v; if (fresh) delete drafts[name];
  $('conflict').hidden = !(SERVER && d && v && d.version !== v);
  if (other) { cursor = 0; freshView(); } mendSelection(); keepDraft(); rebuild(); update(); return true;
}

// Every edit goes through here. Edits with the same key close together, or during one drag, undo as one.
function edit(k, fn) {
  const was = JSON.stringify(R), now = performance.now(); fn(); rev++;
  if (JSON.stringify(R) === was) return false;
  if (!k || k !== lastKey || (now - lastT > 900 && !held)) { undo.push(was); if (undo.length > 200) undo.shift(); } lastKey = k; lastT = now; redo = [];
  changed(); return true;
}
/** An edit that is finished in one go: it is heard at once. */
const act = (fn) => { if (edit('', fn)) auto(); };
let saveT;
function changed() { if ($('msg').dataset.undo === 'true') $('msg').hidden = true; take = 0; $('ab').hidden = true; clearTimeout(saveT); saveT = setTimeout(keepDraft, 250); listUndo(); mendSelection(); refresh(); update(); }
const listUndo = () => { $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; };
function step(from, to) { if (!from.length || held) return; to.push(JSON.stringify(R)); R = JSON.parse(from.pop()); rev++; lastKey = ''; shut(); changed(); auto(); }

// ---------- what is on the page
// Each area has a shape: a text that changes only when its elements must be made again. Otherwise they just show the new values.
const built = {}, areas = { make: [['make', () => makeShape(), () => drawMake()]], refine: [], layers: [['tracks', () => trackShape(), () => buildTracks()], ['dev', () => deviceShape(), () => buildDevices()]], export: [['export', () => text(), () => drawExport()]] };
function refresh() {
  if (!R) return;
  for (const [k, shape, build] of areas[mode]) { const now = shape(); if (built[k] === now) continue; if (held) { later = true; continue; } built[k] = now; build(); }
  if (mode === 'layers') measureView(); showValues();
}
/** Asks every control on the page to show the value it stands for now. */
const showValues = () => { for (const e of document.querySelectorAll('main > section:not([hidden]) .live')) e.sync(); };
function rebuild() { for (const k of Object.keys(built)) delete built[k]; refresh(); }
function setMode(m) {
  mode = m; for (const b of document.querySelectorAll('#modes button')) { const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); $(`m-${b.dataset.m}`).hidden = !on; }
  document.body.dataset.mode = m; $('view').hidden = m === 'layers'; shut(); store.set(key(), { drafts, current, mode });
  if (!R) return; rebuild(); document.querySelector('main').scrollTop = 0;
  if (m !== 'layers' && !pic) update(); else drawScreen(); if (m === 'refine') refineLater();
}
