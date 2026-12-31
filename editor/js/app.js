// ---------- the desktop app: Claude's work shows up here by itself, and the window knows about folders. Unused in a browser.
const appDo = (action, data = {}) => api(`/api/app/${action}`, { method: 'POST', body: JSON.stringify(data) });
let where = { exports: 'the wav folder' }, linked = null; // linked: how Claude can be connected, and when it was here last
const fresh = { t: 0, made: new Set() }; // sounds that Claude made in quick succession, for one message about all of them

/** What the window passes on: from Claude's tools, or when it is about to close. The answer goes back. */
const passed = {
  state: () => ({ name: current, layer: layer()?.id ?? '' }),
  async save({ name }) { if (R && dirty() && (!name || name === current)) await save(); return {}; },
  async open({ name, play: loud }) {
    for (const d of document.querySelectorAll('dialog[open]')) d.close(); stop(); await poll(false, true); if (!names.includes(name)) return { error: `There is no sound called "${name}" in ${folder}.` };
    if (name !== current) { keepDraft(); if (!(await load(name))) return { error: `"${name}" could not be opened.` }; } $('msg').hidden = true; if (loud) { cursor = 0; auto(true); } return {};
  },
  async changed({ name, who, made, what, from, gone }) {
    const updated = await poll(false, true), listen = () => passed.open({ name, play: true });
    if (gone) { if (name === current) await leave(); say(`${who} deleted ${name}.`, ['Bring it back', () => bringBack(name)]); }
    else if (from) { if (from === current) { clearTimeout(saveT); clearTimeout(soonT); delete drafts[from]; saved = text(); await load(name); } say(`${who} renamed ${from} to ${name}.`); }
    else if (made) { const now = Date.now(); if (now - fresh.t > 8000) fresh.made.clear(); fresh.t = now; fresh.made.add(name); if (fresh.made.size > 1) say(`${who} made ${fresh.made.size} sounds.`, ['Play the last', listen]); else say(`${who} made ${name}.`, ['Open and play', listen]); }
    else if (name !== current) say(`${who} changed ${name}.`, ['Open and play', listen]); else if (updated) say(`${who}: ${what || 'changed this sound'}`, ['Play', () => auto(true)], ['Undo', () => step(undo, redo)]);
    return {};
  },
  hello({ who }) { if (linked) { const first = !linked.seen; linked.seen = { who, at: Date.now() }; if ($('dClaude').open) drawClaude(); else if (first) say(`${who} is connected.`, ['What can I ask?', showClaude]); } showLed(); return {}; },
};
if (APP) window.fromApp = async (m) => (Object.hasOwn(passed, m.do) ? passed[m.do](m) : {});

const showLed = () => $('claude').classList.toggle('lit', !!linked?.seen);
async function learnApp() { linked = await appDo('about'); where = { exports: linked.exports }; showLed(); if (mode === 'export') drawExport(); }
/** Runs once the first sound is open. */
async function appReady() {
  $('textHead').textContent = 'Recipe text'; $('textInfo').textContent = 'The whole sound as text. Change it here, or paste one from somewhere else, then apply. One with another name opens as a new sound.'; $('claude').hidden = false; $('xDirs').hidden = false;
  try { await learnApp(); } catch (e) { say(e.message); } await appDo('ready'); if (linked && !linked.seen && !linked.started) showClaude();
}
const showPlace = () => { $('place').hidden = false; $('dir').textContent = folder; };

// ---------- Connect Claude
const IDEAS = ['Make a heavy stone door that slams shut in a crypt, and play it for me.', 'Make this sound darker and shorter, but keep its metal ring.', 'Make footsteps on wood, snow and gravel, and export 6 random takes of each.', 'Make click, confirm, error and reward sounds for my menu that fit together.', 'Something is off with this sound. Find out what, and fix it.'];
const copyText = async (t, b) => { try { await navigator.clipboard.writeText(t); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); } catch { say('Copying did not work. Select the text instead.'); } };
const copyButton = (t) => h('button', { type: 'button', textContent: 'Copy', onclick: (e) => copyText(t, e.currentTarget) });
let wayNote = {}; // what came of the last try, by way
/** One way to connect: a title, what it is for, and a button that does it. */
function way(id, title, about, button, main, extra) {
  const said = wayNote[id]; return h('div', { className: 'item' }, h('p', {}, h('b', { textContent: title }), h('small', {}, about), said ? h('small', { className: said.ok ? 'good' : 'bad', textContent: said.text }) : null, extra),
    h('button', { type: 'button', className: main ? 'main' : '', disabled: !!said?.busy, textContent: button, onclick: async () => { wayNote[id] = { ok: true, busy: true, text: 'One moment…' }; drawClaude(); try { wayNote[id] = await appDo(id); } catch (e) { wayNote[id] = { ok: false, text: e.message }; } await learnApp().catch(() => {}); drawClaude(); } }));
}
function drawClaude() {
  const { seen } = linked, setup = $('cSetup'), ideas = $('cIdeas'), stuck = wayNote.addCode && !wayNote.addCode.ok; $('cVersion').textContent = `AudioForge ${linked.version}`;
  $('cState').textContent = seen ? `Connected. ${seen.who} was last here: ${inText(dayOf(seen.at))}.` : 'Connect Claude once. After that you ask for sounds in any chat, and they appear in this app, ready to edit.';
  if (seen) ideas.after(setup); else setup.after(ideas); setup.firstElementChild.textContent = seen ? 'Connect again, or connect another program' : 'Connect'; ideas.firstElementChild.textContent = seen ? 'Things to ask' : 'Then ask for things like these';
  $('cAsk').replaceChildren(...IDEAS.map((t) => h('div', { className: 'item' }, h('p', { textContent: t }), copyButton(t))));
  $('cWays').replaceChildren(
    way('addClaude', 'Claude app', linked.claude ? 'For chats in the Claude app on this PC. Claude opens and asks whether to install AudioForge. Choose Install.' : ['The Claude app was not found on this PC. ', h('a', { href: 'https://claude.com/download', target: '_blank', textContent: 'Get it here' }), ', or try anyway.'], 'Add to Claude', !seen, wayNote.addClaude?.ok && !wayNote.addClaude.busy ? h('div', { className: 'row' }, h('button', { type: 'button', textContent: 'Show the file', onclick: () => appDo('showExtension') })) : null),
    way('addCode', 'Claude Code', linked.code ? 'Added. It has the AudioForge tools in every new session.' : 'For Claude in a terminal, in code editors, and in the Code tab of the Claude app.', linked.code ? 'Add again' : 'Add to Claude Code', false, stuck ? h('div', { className: 'stack' }, h('small', { textContent: 'You can also run this in a terminal:' }), h('pre', { textContent: linked.command }), h('div', { className: 'row' }, copyButton(linked.command))) : null),
    h('details', { className: 'item2' }, h('summary', { textContent: 'Other AI programs' }), h('div', { className: 'stack' }, h('p', { className: 'hint', textContent: 'Any program that can use local MCP servers works. Put this in its settings:' }), h('pre', { textContent: linked.config }), h('div', { className: 'row' }, copyButton(linked.config)))));
}
async function showClaude() { try { await learnApp(); } catch (e) { say(e.message); return; } wayNote = {}; drawClaude(); $('cSetup').open = !linked.seen; if (!$('dClaude').open) $('dClaude').showModal(); }
