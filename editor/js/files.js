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
const safeName = (s) => (s.replace(/[^\w .-]+/g, '_').replace(/^[^\w]+/, '') || 'sound').slice(0, 80);

// The same sound in other materials.
let mats = null, famPart = null; const fam = () => AF.familyOf(R, famPart) || AF.familyOf(R), titleOf = (id) => partTitle(R.parts.find((p) => p.id === id));
function drawFamily() {
  const f = fam(); $('xFam').hidden = !f; if (!f) return; mats ??= new Set(); famPart = f.part;
  $('xPart').replaceChildren(...f.choices.map((id) => h('option', { value: id, textContent: titleOf(id), selected: id === f.part }))); $('xPart').parentElement.hidden = f.choices.length < 2;
  $('xWhat').textContent = `${titleOf(f.part)} is ${f.now} now${f.together.length ? `. ${f.together.map(titleOf).join(' and ')} changes with it` : ''}.`;
  $('xMats').replaceChildren(...f.options.filter((x) => x !== f.now).map((x) => h('button', { type: 'button', textContent: x, className: mats.has(x) ? 'on' : '', 'aria-pressed': String(mats.has(x)), onclick: () => { if (!mats.delete(x)) mats.add(x); drawFamily(); } }))); $('xOpen').disabled = !mats.size;
}
function drawExport() { drawFamily(); if (document.activeElement !== $('text')) $('text').value = text(); $('textErr').hidden = true; $('xInfo').textContent = SERVER ? 'Files go to the wav folder next to your recipes.' : 'Several files arrive as one zip.'; }
const kin = () => { const f = fam(); return f && mats?.size ? AF.family(R, [...mats].filter((x) => f.options.includes(x) && x !== f.now), f.part) : []; };
async function exportFiles() {
  $('xGo').disabled = true; $('xProg').hidden = false; $('xProg').value = 0;
  try {
    const nm = safeName(current), list = [{ name: nm, recipe: R }, ...kin().map((x) => ({ name: safeName(`${nm}_${x.option.replace(/\W+/g, '_')}`), recipe: x.recipe }))];
    const { files } = await slow.run('files', { list, takes: clamp(Math.round(+$('xTakes').value || 0), 0, 50), layers: $('xLayers').checked, bits: +$('xBits').value, mono: $('xMono').checked, sampleRate: +$('xRate').value || undefined }, (p) => { $('xProg').value = p; });
    if (SERVER) for (const [f, b] of files) await api(`/api/export?file=${encodeURIComponent(f)}`, { method: 'PUT', body: b }); else if (files.length === 1) await give(files[0][0], files[0][1], 'audio/wav'); else await give(`${nm}.zip`, zip(files), 'application/zip');
    say(SERVER ? `${files.length} file${files.length > 1 ? 's' : ''} written to the wav folder.` : 'Exported.');
  } catch (err) { say(`Export did not finish: ${err?.message || err?.code || 'declined'}`); }
  $('xGo').disabled = false; $('xProg').hidden = true;
}

// ---------- naming, saving and watching the folder
const freeName = (b) => { let n = 2, x = b; while (names.includes(x) || drafts[x] || EXAMPLES[x]) x = `${b}_${n++}`; return x; };
const addDraft = (n, r) => { drafts[n] = { text: AF.recipeToText(AF.fillRecipe({ ...r, name: n })), base: '', version: '' }; };
async function save() {
  if (!SERVER) { try { await give(`${safeName(current)}.json`, text(), 'application/json'); say('Recipe file saved.'); } catch (e) { say(`Not saved: ${e?.message || 'declined'}. Copy the recipe text on the Export tab.`); } return false; }
  const t = text();
  try { const r = await api(`/api/recipe?name=${encodeURIComponent(current)}&base=${encodeURIComponent(names.includes(current) ? fileVersion : '')}`, { method: 'PUT', body: t }); saved = t; fileVersion = versions[current] = r.version; if (!names.includes(current)) names.push(current); keepDraft(); say('Saved.'); return true; } catch (e) { if (e.status === 409) $('conflict').hidden = false; else say(`Not saved: ${e.message}`); return false; }
}
/** Looks at the folder of recipes. A file that an AI or another program changed is shown at once, unless there are edits here. */
async function poll(first) {
  try {
    const f = await api('/api/files'); if (first) folder = f.dir; names = f.files.map((x) => x.name); const list = JSON.stringify(names); for (const x of f.files) versions[x.name] = x.version; if (poll.last !== list) { poll.last = list; if (!first) listSounds(); }
    const v = versions[current]; if (first || held || !names.includes(current) || v === fileVersion) return;
    if (dirty()) $('conflict').hidden = false; else if (poll.bad !== v) { poll.bad = v; if (await load(current, { fresh: true })) say('Updated from disk.'); }
  } catch { /* the server is not running just now */ }
}
const forget = async (n) => { if (SERVER && names.includes(n)) { await api(`/api/recipe?name=${encodeURIComponent(n)}`, { method: 'DELETE' }); names = names.filter((x) => x !== n); } delete drafts[n]; };
async function blank() { const p = AF.EVENT_PRESETS.door_slam; addDraft('door_slam', AF.makeEvent('door_slam', p.parts, p)); return load('door_slam'); }
/** Starts a new sound from a recipe and plays it. */
async function begin(n, r, m = 'make') { keepDraft(); const x = freeName(n); addDraft(x, r); $('dNew').close(); stop(); wake(); if (mode !== m) setMode(m); await load(x); auto(true); }
/** Gives the open sound another name. An example keeps its original. */
async function rename() {
  const n = $('nName').value.trim(), old = current, bad = (t) => { $('nErr').textContent = t; $('nErr').hidden = false; }; if (n === old) { $('dMenu').close(); return; }
  if (!/^\w[\w .-]*$/.test(n) || n.includes('..')) { bad('Use letters, numbers, spaces, dashes and underscores.'); return; } if (names.includes(n) || drafts[n] || EXAMPLES[n]) { bad('That name is taken.'); return; }
  const onDisk = SERVER && names.includes(old), r = { ...clone(R), name: n }; clearTimeout(saveT); addDraft(n, r); if (EXAMPLES[old]) delete drafts[old]; await load(n);
  if (onDisk && !(await save())) { bad('The renamed file could not be saved, so the old one was kept.'); return; } if (!EXAMPLES[old]) try { await forget(old); } catch (err) { say(err.message); } keepDraft(); $('dMenu').close();
}
