// ---------- wiring
for (const e of document.querySelectorAll('[data-icon]')) e.replaceWith(icon(e.dataset.icon, 20));
addEventListener('input', (e) => { if (e.target.type === 'range') fillOf(e.target); }, true);
const on = (id, fn) => { $(id).onclick = fn; }, option = (v, t) => h('option', { value: v, textContent: t });
for (const b of document.querySelectorAll('#modes button')) b.onclick = () => setMode(b.dataset.m);
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();

// Playback. Browsers only allow sound after a first tap or key press.
for (const k of ['pointerup', 'keydown']) addEventListener(k, () => wake(), { capture: true, once: true });
on('play', () => { if (sounding()) stop(); else if (take) { take = 0; auto(true); } else play(); chase = sounding() || wantPlay; }); on('home', () => { setCursor(0); $('tl').scrollLeft = 0; if (voice?.main) play(sound, 0); });
on('take', () => { wake(); take = 1 + Math.floor(Math.random() * 1e6); auto(true); });
const showCycle = () => { $('cycle').classList.toggle('on', prefs.cycle); $('cycle').setAttribute('aria-pressed', String(prefs.cycle)); }; on('cycle', () => { prefs.cycle = !prefs.cycle; keepPrefs(); showCycle(); }); showCycle(); label();
$('autoplay').checked = prefs.auto; $('volume').value = prefs.volume; fillOf($('volume')); $('autoplay').onchange = (e) => { prefs.auto = e.target.checked; keepPrefs(); }; $('volume').oninput = (e) => { prefs.volume = +e.target.value; if (out) out.gain.value = prefs.volume; keepPrefs(); };
on('undo', () => step(undo, redo)); on('redo', () => step(redo, undo));

// Make and Refine
$('addPart').append(option('', 'Add a part…'), ...Object.entries(PARTS).map(([k, p]) => option(k, p.label))); $('addPart').onchange = (e) => { const k = e.target.value; e.target.value = ''; if (k) act(() => addPart(k)); };
$('words').append(...Object.keys(AF.WORDS).map((w) => h('button', { textContent: w[0].toUpperCase() + w.slice(1), onclick: () => tune({ words: [w] }) })));
on('reach', () => tune({ goals: { ...aims } })); on('halt', () => { if (job) slow.halt(job.id); }); on('abA', () => before && hear(before)); on('abB', () => play(sound, 0)); on('abU', () => step(undo, redo));
on('breed', breed); on('keep', () => chooseVersion(false)); on('keepMore', () => chooseVersion(true)); drawSpread();

// New sounds, and the menu of the open one
const startCard = (t, sub, fn) => h('button', { onclick: fn }, t, h('small', { textContent: sub }));
$('presets').append(...Object.entries(AF.EVENT_PRESETS).map(([k, p]) => startCard(p.label, p.parts.map((x) => PARTS[x.kind].label.toLowerCase()).join(' + '), () => begin(k, AF.makeEvent(k, p.parts, p)))));
$('kinds').append(...Object.entries(PARTS).map(([k, p]) => startCard(p.label, p.help, () => begin(k, AF.makeEvent(k, [{ kind: k }])))));
$('bare').append(...Object.entries(METHODS).filter(([, m]) => !m.recorded).map(([k, m]) => startCard(m.label, `${m.help.split('.')[0]}.`, () => begin(k, { ...AF.createRecipe(k), layers: [AF.createLayer(k, k)] }, 'layers'))));
$('sound').onchange = async (e) => { const n = e.target.value; keepDraft(); stop(); wake(); if (await load(n)) auto(); }; on('new', () => $('dNew').showModal()); let sure = false;
on('menu', () => {
  sure = false; $('nName').value = current; $('nErr').hidden = true; $('del').textContent = 'Delete'; $('del').hidden = !!EXAMPLES[current]; $('save').hidden = $('revert').hidden = SERVER; $('revert').disabled = !saved || !dirty(); $('save').textContent = 'Save recipe file';
  $('delInfo').textContent = SERVER ? 'Every change is saved by itself.' : 'Your sounds are kept in this browser. Save makes a recipe file you can keep elsewhere.'; drawPast(); if (APP) showPlace(); $('dMenu').showModal();
});
on('save', async () => { await save(); $('dMenu').close(); }); on('dup', async () => { const r = clone(R), n = freeName(`${current}_copy`); $('dMenu').close(); keepDraft(); addDraft(n, r); await load(n); say(`Now editing ${n}.`); });
on('revert', async () => { $('dMenu').close(); await load(current, { fresh: true }); auto(); }); $('dMenu').querySelector('form').onsubmit = (e) => { e.preventDefault(); rename(); };
on('del', async () => {
  if (!SERVER && !sure) { sure = true; $('del').textContent = 'Tap again to delete'; return; } const n = current; if (SERVER && dirty()) await save(); try { await forget(n); } catch (e) { say(e.message); return; }
  $('dMenu').close(); await leave(); say(`${n} deleted.`, ...(SERVER ? [['Bring it back', () => bringBack(n)]] : []));
});
on('theirs', () => load(current, { fresh: true })); on('mine', () => { fileVersion = versions[current] || ''; $('conflict').hidden = true; keepDraft(); });

// The desktop app
if (APP) { document.body.classList.add('app'); on('claude', showClaude); on('showDir', () => appDo('showFolder', { name: current })); on('setDir', async () => { await save(); const r = await appDo('chooseFolder'); if (r.folder) location.reload(); }); on('xShow', () => appDo('showExports')); on('xDir', async () => { const r = await appDo('chooseExports'); if (r.exports) { where = r; drawExport(); } }); }

// Export
$('xForm').onsubmit = (e) => { e.preventDefault(); exportFiles(); }; on('xReplace', () => exportFiles(true)); $('xPart').onchange = (e) => { famPart = e.target.value; mats = new Set(); drawFamily(); };
on('xOpen', async () => { const list = await addSounds(kin().map((x) => ({ name: safeName(`${current}_${x.option.replace(/\W+/g, '_')}`), recipe: x.recipe }))); if (!list.length) return; say(`${list.length} new sound${list.length > 1 ? 's' : ''} in the list.`); mats = new Set(); drawFamily(); });
on('copy', async () => { try { await navigator.clipboard.writeText($('text').value); say('Copied.'); } catch { $('text').select(); say('Select all and copy.'); } }); on('openFile', () => $('file').click()); $('file').onchange = async (e) => { const f = e.target.files[0]; if (f) $('text').value = await f.text(); e.target.value = ''; };
on('apply', async () => { // a recipe with another name is another sound, so the open one stays as it is
  try { const r = AF.readRecipe($('text').value), n = safeName(r.name || current); $('text').blur(); if ([current, safeName(R.name || current)].includes(n)) { act(() => { R = r; }); say('Applied.'); } else { await begin(n, r, 'export'); say(`${current} is a new sound in the list.`); } } catch (e) { $('textErr').textContent = e.message; $('textErr').hidden = false; }
});

// Keys. In Layers they work like in other audio software.
const LAYER_KEYS = {
  1: () => setTool('move'), 2: () => setTool('env'), 3: () => setTool('draw'), m: () => layer() && flipLayer(sel, 'mute'), s: () => layer() && flipLayer(sel, 'solo'), l: () => layer() && flipLayer(sel, 'locked'), delete: () => removeLayer(sel), backspace: () => removeLayer(sel), d: () => duplicate(sel), h: () => layer() && hear(only((x) => x.id === sel)),
  '+': () => zoomTo(view.pps * 1.5), '=': () => zoomTo(view.pps * 1.5), '-': () => zoomTo(view.pps / 1.5), 0: zoomFit, arrowup: () => selectNext(-1), arrowdown: () => selectNext(1), arrowleft: (e) => nudgeClip(-1, e.shiftKey), arrowright: (e) => nudgeClip(1, e.shiftKey),
};
addEventListener('keydown', (e) => {
  const t = e.target, k = e.key.toLowerCase(), m = e.ctrlKey || e.metaKey, typing = t.matches?.('input:not([type=range]):not([type=checkbox]),textarea,select') || document.querySelector('dialog[open]');
  if (m && k === 's') { e.preventDefault(); if (SERVER) { if (R) save().then((ok) => ok && say('Saved. Every change is saved by itself.')); } else save(); return; } if (k === 'escape' && !$('pop').hidden) { shut(true); return; } if (typing || !R) return;
  if (m) { const key2 = { z: () => $(e.shiftKey ? 'redo' : 'undo').click(), y: () => $('redo').click(), d: () => mode === 'layers' && duplicate(sel), c: mode === 'layers' && !String(getSelection()) && (() => copyLayer(sel)), v: mode === 'layers' && pasteLayer }[k]; if (key2) { e.preventDefault(); key2(); } return; }
  if (e.altKey || !$('pop').hidden) return; if (k === ' ') { if (t.matches?.('summary,input[type=checkbox]')) return; e.preventDefault(); if (!e.repeat) $('play').click(); return; } if (k === 'home') { $('home').click(); return; } if (k === 'r') { $('cycle').click(); return; }
  if (mode === 'layers' && LAYER_KEYS[k] && !(k.startsWith('arrow') && t.type === 'range')) { e.preventDefault(); LAYER_KEYS[k](e); }
});
addEventListener('keyup', (e) => { if (e.key === ' ' && e.target.matches?.('button')) e.preventDefault(); }); // Space always plays, also when a button was pressed last

// Sizes
wireTracks(); phone.addEventListener('change', () => { shut(); if (R) { view.auto = true; view.pps = 0; rebuild(); drawScreen(); } });
new ResizeObserver(() => { if (mode !== 'layers') drawScreen(); if (choices.length && mode === 'refine') drawVersions(); }).observe($('view')); document.fonts?.ready.then(() => { if (R) { for (const c of document.querySelectorAll('canvas.lane')) c.last = null; showValues(); drawScreen(); } });

async function start(hot) {
  if (SERVER) { await poll(true); try { taste = await api('/api/taste'); } catch { /* none yet */ } } else taste = store.get('audioforge:taste');
  const s = hot?.drafts ? hot : store.get(key()); if (s?.drafts) Object.assign(drafts, s.drafts); setMode(['make', 'refine', 'layers', 'export'].includes(s?.mode) ? s.mode : 'make');
  const first = [s?.current, 'door_slam', ...names, ...Object.keys(drafts)].find((n) => n && (names.includes(n) || drafts[n])); if (!(first && await load(first))) for (const n of names) if (await load(n)) break;
  if (!R) await blank(); drawVersions(); if (SERVER) setInterval(poll, 1500); if (APP) appReady();
}
const hot = window.claude?.hot; hot?.snapshot?.(() => { if (R) keepDraft(); return { drafts, current, mode }; }); if (hot?.ready) hot.ready(start); else start(hot?.data);
