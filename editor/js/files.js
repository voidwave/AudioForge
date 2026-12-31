// ---------- Export and files
let downloads = null; window.claude?.use?.('downloads').then((d) => { downloads = d; }, () => {});
/** Hands a file to the person: through the page's host where there is one, otherwise as a normal download. */
async function give(filename, bytes, type) {
  const data = new Blob([bytes], { type });
  if (window.claude?.use) { downloads ??= await window.claude.use('downloads'); if (!downloads) throw new Error('Downloads are not available in this view.'); return downloads.save({ filename, data }); }
  const a = h('a', { href: URL.createObjectURL(data), download: filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}
function zip(files) { // uncompressed zip
  const T = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }), parts = [], dir = []; let off = 0, size = 0;
  for (const [n, b] of files) {
    let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); c = (c ^ 0xffffffff) >>> 0; const name = new TextEncoder().encode(n);
    const head = (central) => {
      const v = new DataView(new ArrayBuffer(central ? 46 : 30)); let o = 0; const s = (x) => { v.setUint16(o, x, true); o += 2; }, u = (x) => { v.setUint32(o, x, true); o += 4; };
      u(central ? 0x02014b50 : 0x04034b50); if (central) s(20); s(20); s(0x800); s(0); s(0); s(33); u(c); u(b.length); u(b.length); s(name.length); s(0); if (central) { s(0); s(0); s(0); u(0); u(off); } return new Uint8Array(v.buffer);
    };
    const entry = head(true), local = head(false); dir.push(entry, name); size += entry.length + name.length; parts.push(local, name, b); off += local.length + name.length + b.length;
  }
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true); return new Blob([...parts, ...dir, e.buffer]);
}
const safeName = (s) => s.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}_ .-]+/gu, '_').replace(/\.{2,}/g, '.').replace(/^[^\p{L}\p{N}_]+/u, '').slice(0, 80).replace(/[ .]+$/, '') || 'sound';

// The same sound in other materials.
let mats = null, famPart = null; const fam = () => AF.familyOf(R, famPart) || AF.familyOf(R), titleOf = (id) => partTitle(R.parts.find((p) => p.id === id));
function drawFamily() {
  const f = fam(); $('xFam').hidden = !f; if (!f) return; mats ??= new Set(); famPart = f.part;
  $('xPart').replaceChildren(...f.choices.map((id) => h('option', { value: id, textContent: titleOf(id), selected: id === f.part }))); $('xPart').parentElement.hidden = f.choices.length < 2;
  $('xWhat').textContent = `${titleOf(f.part)} is ${f.now} now${f.together.length ? `. ${f.together.map(titleOf).join(' and ')} changes with it` : ''}.`;
  $('xMats').replaceChildren(...f.options.filter((x) => x !== f.now).map((x) => h('button', { type: 'button', textContent: x, className: mats.has(x) ? 'on' : '', 'aria-pressed': String(mats.has(x)), onclick: () => { if (!mats.delete(x)) mats.add(x); drawFamily(); } }))); $('xOpen').disabled = !mats.size;
}
function drawExport() { drawFamily(); if (document.activeElement !== $('text')) $('text').value = text(); $('textErr').hidden = true; $('xInfo').textContent = APP ? `Files go to ${where.exports}` : SERVER ? 'Files go to the wav folder next to your recipes.' : 'Several files arrive as one zip.'; }
const kin = () => { const f = fam(); return f && mats?.size ? AF.family(R, [...mats].filter((x) => f.options.includes(x) && x !== f.now), f.part) : []; };
/** over: also replace files that AudioForge did not make. */
async function exportFiles(over = false) {
  $('xGo').disabled = true; $('xProg').hidden = false; $('xProg').value = 0; $('xAsk').hidden = true; const taken = [];
  try {
    const nm = safeName(current), list = [{ name: nm, recipe: R }, ...kin().map((x) => ({ name: safeName(`${nm}_${x.option.replace(/\W+/g, '_')}`), recipe: x.recipe }))];
    await giveTapes(R); const { files } = await slow.run('files', { list, takes: clamp(Math.round(+$('xTakes').value || 0), 0, 50), layers: $('xLayers').checked, bits: +$('xBits').value, mono: $('xMono').checked, sampleRate: +$('xRate').value || undefined }, (p) => { $('xProg').value = p; });
    if (SERVER) for (const [f, b] of files) try { await api(`/api/export?file=${encodeURIComponent(f)}${over ? '&replace' : ''}`, { method: 'PUT', body: b }); } catch (e) { if (e.status !== 409) throw e; taken.push(f); } else if (files.length === 1) await give(files[0][0], files[0][1], 'audio/wav'); else await give(`${nm}.zip`, zip(files), 'application/zip');
    const n = files.length - taken.length; if (taken.length) { $('xAskText').textContent = `${taken.slice(0, 3).join(', ')}${taken.length > 3 ? ` and ${taken.length - 3} more` : ''} in that folder ${taken.length > 1 ? 'were' : 'was'} not made by AudioForge, so ${taken.length > 1 ? 'they were' : 'it was'} left alone.`; $('xAsk').hidden = false; }
    if (n) say(SERVER ? `${n} file${n > 1 ? 's' : ''} written.` : 'Exported.', ...(APP ? [['Show files', () => appDo('showExports')]] : []));
  } catch (err) { say(`Export did not finish: ${err?.message || err?.code || 'declined'}`); }
  $('xGo').disabled = false; $('xProg').hidden = true;
}

// ---------- naming, saving and watching the folder
const freeName = (b) => { let n = 2, x = b; const low = new Set([...names, ...Object.keys(drafts), ...Object.keys(EXAMPLES)].map((y) => y.toLowerCase())); while (low.has(x.toLowerCase())) x = `${b}_${n++}`; return x; }; // files on Windows don't tell A from a
const addDraft = (n, r) => { drafts[n] = { text: AF.recipeToText(AF.fillRecipe({ ...r, name: n })), base: '', version: '' }; };
const nameUrl = (n) => `/api/recipe?name=${encodeURIComponent(n)}`;
let unsaved = '', soonT, queue = Promise.resolve(), writing = 0, writes = 0, note = ''; // unsaved: why the last save failed. note: a few words kept with the next version
const saveSoon = (wait = 500) => { clearTimeout(soonT); soonT = setTimeout(() => (held ? saveSoon() : save()), wait); };
/** Saves the open sound. Saves wait for each other, so each one builds on the version before it. */
function save() { if (!SERVER) return saveCopy(); clearTimeout(soonT); return (queue = queue.then(write)); }
async function write() {
  if (!R || (names.includes(current) && !dirty())) return true; const n = current, t = text(), isNew = !names.includes(n), what = note; writing++; note = '';
  try {
    const r = await api(`${nameUrl(n)}&base=${encodeURIComponent(isNew ? '' : fileVersion)}&what=${encodeURIComponent(what)}`, { method: 'PUT', body: t }); writes++; versions[n] = r.version; if (isNew) names.push(n); if (unsaved) { unsaved = ''; say('Saved again.'); }
    if (n === current) { saved = t; fileVersion = r.version; $('conflict').hidden = true; keepDraft(); } else if (drafts[n]?.text === t) delete drafts[n]; return true;
  } catch (e) {
    const why = e.status ? e.message : 'the server is not running'; note = what; if (e.status === 409) $('conflict').hidden = false; else { if (unsaved !== why) say(`Not saved: ${why}`); unsaved = why; listSounds(); saveSoon(5000); } return false; // the draft stays, and it tries again
  } finally { writing--; }
}
/** Without a folder, Save hands over the recipe as a file. */
async function saveCopy() { try { await give(`${safeName(current)}.json`, text(), 'application/json'); say('Recipe file saved.'); } catch (e) { say(`Not saved: ${e?.message || 'declined'}. Copy the recipe text on the Export tab.`); } return false; }
/** Someone else changed the open sound. That counts as one more edit, so Undo goes back to what was here. */
async function takeOver() {
  const n = current, at = writes; let f, r; try { f = await api(nameUrl(n)); r = JSON.parse(f.text); const c = AF.validateRecipe(r); if (c.errors.length) throw new Error(c.errors[0]); } catch (e) { say(`${n} was changed, but can't be opened: ${e.message}`); return false; }
  if (n !== current || held || writing || at !== writes || dirty()) return false; fileVersion = versions[n] = f.version; const was = JSON.stringify(R); R = AF.fillRecipe(r); rev++; saved = text(); if (JSON.stringify(R) === was) return false;
  undo.push(was); redo = []; lastKey = ''; shut(); changed(); return true;
}
/** Looks at the folder of sounds. A file that Claude or another program changed is shown at once, unless there are edits here. Gives true when the open sound changed. */
async function poll(first, quiet) {
  const at = writes; let f; try { f = await api('/api/files'); } catch { return false; } /* the server is not running just now */ if (writing || at !== writes) return false; // our own save came in between
  if (first) folder = f.dir; names = f.files.map((x) => x.name); const list = JSON.stringify(names); for (const x of f.files) versions[x.name] = x.version; if (poll.last !== list) { poll.last = list; if (!first) listSounds(); }
  const v = versions[current]; if (first || held || !names.includes(current) || v === fileVersion) return false;
  if (dirty()) { $('conflict').hidden = false; return false; } if (poll.bad === v) return false; poll.bad = v; const done = await takeOver(); if (done && !quiet) say('Updated from disk.', ['Undo', () => step(undo, redo)]); return done;
}
async function forget(n) { if (SERVER && names.includes(n)) { await api(nameUrl(n), { method: 'DELETE' }); names = names.filter((x) => x !== n); } delete drafts[n]; }
/** The open sound is gone, so nothing of it may be saved any more. Opens the next one. */
async function leave() { clearTimeout(saveT); clearTimeout(soonT); delete drafts[current]; saved = text(); stop(); await another(); }
async function bringBack(n) { try { await api(`/api/undelete?name=${encodeURIComponent(n)}`, { method: 'POST' }); await poll(false, true); await load(n); } catch (e) { say(e.message); } }
async function blank() { const p = AF.EVENT_PRESETS.door_slam; addDraft('door_slam', AF.makeEvent('door_slam', p.parts, p)); return load('door_slam'); }
/** Opens whatever comes next in the list. */
async function another() { const next = [...names, ...Object.keys(drafts)].filter((n) => n !== current).sort()[0]; if (!(next && await load(next))) await blank(); }
/** Starts a new sound from a recipe and plays it. */
async function begin(n, r, m = 'make') { keepDraft(); const x = freeName(n); addDraft(x, r); $('dNew').close(); stop(); wake(); if (mode !== m) setMode(m); await load(x); auto(true); }
/** Several new sounds at once, without opening them. */
async function addSounds(list) { const made = []; for (const { name, recipe } of list) { const n = freeName(name); addDraft(n, recipe); if (SERVER) try { const r = await api(`${nameUrl(n)}&base=`, { method: 'PUT', body: drafts[n].text }); writes++; versions[n] = r.version; names.push(n); delete drafts[n]; } catch (e) { say(`Not saved: ${e.message}`); } made.push(n); } keepDraft(); return made; }
/** Gives the open sound another name. An example keeps its original. */
async function rename() {
  const n = $('nName').value.trim().normalize('NFC'), old = current, bad = (t) => { $('nErr').textContent = t; $('nErr').hidden = false; }; if (n === old) { $('dMenu').close(); return; }
  if (!/^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_ .-]*$/u.test(n) || n.includes('..') || n.endsWith('.')) { bad('Use letters, numbers, spaces, dashes and underscores.'); return; } if (n.toLowerCase() !== old.toLowerCase() && freeName(n) !== n) { bad('That name is taken.'); return; }
  if (SERVER) { if (!(await save())) { bad('The sound could not be saved, so it keeps its name.'); return; } try { await api(`/api/rename?name=${encodeURIComponent(old)}&to=${encodeURIComponent(n)}`, { method: 'POST' }); } catch (e) { bad(e.message); return; } delete drafts[old]; await poll(true); await load(n); $('dMenu').close(); return; }
  const r = { ...clone(R), name: n }; clearTimeout(saveT); addDraft(n, r); if (EXAMPLES[old]) delete drafts[old]; await load(n); if (!EXAMPLES[old]) try { await forget(old); } catch (err) { say(err.message); } keepDraft(); $('dMenu').close();
}

// ---------- earlier versions of the open sound
const dayOf = (t) => { const d = new Date(t), day = (x) => new Date(x).setHours(0, 0, 0, 0), ago = Math.round((day(Date.now()) - day(t)) / 864e5), time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return `${ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`; };
const inText = (t) => t.replace(/^\w+day/, (x) => x.toLowerCase()), dateOf = (t) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
async function drawPast() {
  const n = current; let list = []; if (SERVER) try { if (dirty()) await save(); if (names.includes(n)) list = await api(`/api/versions?name=${encodeURIComponent(n)}`); } catch { /* none to show */ } if (n !== current) return;
  const old = list.filter((v) => !v.now), open2 = async (v) => { const r = JSON.parse((await api(`/api/versions?name=${encodeURIComponent(n)}&id=${v.id}`)).text), c = AF.validateRecipe(r); if (c.errors.length) throw new Error(c.errors[0]); return AF.fillRecipe(r); };
  $('pastBox').hidden = !old.length; $('past').replaceChildren(...old.map((v) => h('div', { className: 'item' }, h('p', {}, dayOf(v.id), h('small', { textContent: [v.by === 'app' ? 'You' : v.by === 'file' ? 'Changed outside the editor' : v.by, v.what].filter(Boolean).join(': ') })),
    h('button', { type: 'button', className: 'sq', 'aria-label': 'Hear this version', title: 'Hear it', onclick: async () => { try { hear(await open2(v)); } catch (e) { say(e.message); } } }, icon('play', 16)),
    h('button', { type: 'button', textContent: 'Go back', title: 'Undo brings back the sound as it is now', onclick: async () => { let r; try { r = await open2(v); } catch (e) { say(e.message); return; } $('dMenu').close(); note = `went back to ${dateOf(v.id)}`; act(() => { R = { ...r, name: R.name }; }); say(`Back to ${inText(dayOf(v.id))}.`, ['Undo', () => step(undo, redo)]); } }))));
}
