// AudioForge as a desktop app: one window around the same editor, with the sounds in a folder of the person's choice.
// The page talks to this process through src/api.js, as it does with the server, and no port is opened.
import { app, BrowserWindow, dialog, Menu, net, protocol, screen, session, shell } from 'electron';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aiOptions, createAi } from '../src/ai.js';
import { editorApi } from '../src/api.js';
import { openLibrary, put } from '../src/library.js';
import { listen } from '../src/link.js';
import { appData, readSettings, settingsFile, soundFolder } from '../src/settings.js';
import { addToClaude, addToClaudeCode, connection, extension, hasClaude } from './connect.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url))), { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')), HOME = 'app://audioforge/', BAR = 47;
const windows = process.platform === 'win32', wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

app.setPath('userData', appData()); // next to the settings, but what the browser part keeps does not belong in a roaming profile
if (windows && !process.env.AUDIOFORGE_DATA) app.setPath('sessionData', join(process.env.LOCALAPPDATA || appData(), 'AudioForge'));
for (const s of ['disable-component-update', 'disable-background-networking', 'no-pings']) app.commandLine.appendSwitch(s); // it never goes online by itself
app.on('session-created', (s) => { s.setSpellCheckerEnabled(false); s.setSpellCheckerDictionaryDownloadURL(`${HOME}none/`); });
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let settings = readSettings(), win = null, lib = null, ai = null, firstRun = !settings.started, ready, isReady;
const keep = (more) => { settings = { ...settings, ...more }; try { put(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { console.error(`Settings not saved: ${e.message}`); } };
const awaitPage = () => { ready = new Promise((ok) => { isReady = ok; }); }; awaitPage();
const exportsFolder = () => settings.exports || join(lib.dir, 'wav'), AI_FOLDER = 'AudioForge AI';

/** Opens the folder with the sounds. The very first time it gets the examples. */
function openFolder() {
  const dir = soundFolder(settings); try { mkdirSync(dir, { recursive: true }); } catch (e) { console.error(e.message); } lib = openLibrary(dir);
  try { lib.tidy(); } catch (e) { console.error(e.message); } // recordings that were set aside a week ago go now
  if (firstRun && !lib.list().length) for (const f of readdirSync(join(root, 'examples')).filter((x) => x.endsWith('.json'))) try { lib.write(f.slice(0, -5), readFileSync(join(root, 'examples', f), 'utf8'), { base: '', by: 'AudioForge', what: 'as it came with the app' }); } catch (e) { console.error(`${f}: ${e.message}`); }
}
/** Passes something on to the page and gives its answer. */
async function page(message) { await ready; return win ? win.webContents.executeJavaScript(`fromApp(${JSON.stringify(message)})`) : {}; }
function front() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
const pick = async (title, defaultPath) => { const r = await dialog.showOpenDialog(win, { title, defaultPath, buttonLabel: 'Use this folder', properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; };

// What the page can ask for beyond its sounds: POST /api/app/<name>
const actions = {
  ready() { firstRun = false; isReady(); return {}; },
  about: () => ({ version, exports: exportsFolder(), seen: settings.seen || null, started: !firstRun, claude: hasClaude(app), ...connection(root) }),
  addClaude: () => addToClaude(app, shell, root),
  showExtension() { shell.showItemInFolder(extension(app, root)); return {}; },
  addCode: () => addToClaudeCode(root),
  showFolder({ name }) { const f = join(lib.dir, `${name}.json`); if (name && lib.list().some((x) => x.name === name)) shell.showItemInFolder(f); else shell.openPath(lib.dir); return {}; },
  async chooseFolder() { const dir = await pick('Folder for your sounds', lib.dir); if (!dir || resolve(dir) === lib.dir) return {}; keep({ folder: dir }); awaitPage(); openFolder(); return { folder: lib.dir }; },
  async chooseExports() { const dir = await pick('Folder for WAV files', exportsFolder()); if (!dir) return {}; keep({ exports: dir }); return { exports: dir }; },
  showExports() { const dir = exportsFolder(); mkdirSync(dir, { recursive: true }); shell.openPath(dir); return {}; },
  // MOSS, the AI model for sounds: its engine and model are large, so the person can keep them on another drive
  showAi() { mkdirSync(ai.home, { recursive: true }); shell.openPath(ai.home); return {}; },
  async chooseAi() {
    const dir = await pick('Folder for MOSS, the AI model (about 5 GB)', ai.home); if (!dir) return {};
    const home = basename(dir) === AI_FOLDER || existsSync(join(dir, 'moss.json')) ? dir : join(dir, AI_FOLDER); if (resolve(home) === resolve(ai.home)) return {}; // always a folder of its own, because removing MOSS empties it
    mkdirSync(home, { recursive: true }); await ai.move(home); keep({ ai: { ...settings.ai, folder: home } }); return { folder: home };
  },
};

function openWindow() {
  const { x, y, width = 1440, height = 900, maximized } = settings.window || {}, area = screen.getDisplayMatching({ x: x ?? 0, y: y ?? 0, width, height }).workArea;
  const seen = x !== undefined && x < area.x + area.width - 80 && x + width > area.x + 80 && y >= area.y - 8 && y < area.y + area.height - 40; // the screen it was on may be gone
  win = new BrowserWindow({
    ...(seen && { x, y }), width: Math.min(width, area.width), height: Math.min(height, area.height), minWidth: 800, minHeight: 520, show: false, backgroundColor: '#17191c', title: 'AudioForge', icon: join(root, 'app', 'icon.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#212427', symbolColor: '#e8ebed', height: BAR },
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false, spellcheck: false },
  });
  const web = win.webContents, zoomTo = (z) => { const k = Math.min(2, Math.max(0.5, z)); web.setZoomFactor(k); try { win.setTitleBarOverlay({ height: Math.round(BAR * k) }); } catch { /* only where the bar is drawn by us */ } if (k !== (settings.zoom || 1)) keep({ zoom: k }); };
  win.once('ready-to-show', () => { if (maximized) win.maximize(); win.show(); }); web.on('did-finish-load', () => zoomTo(settings.zoom || 1));
  let closing = false; win.on('close', async (e) => {
    if (closing) return; closing = true; e.preventDefault(); const b = win.getNormalBounds(); keep({ window: { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() } });
    await Promise.race([page({ do: 'save' }).catch(() => {}), wait(2500)]); win.destroy();
  });
  win.on('closed', () => { win = null; });
  web.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; }); web.on('will-navigate', (e) => { if (!e.url.startsWith(HOME)) e.preventDefault(); });
  web.on('render-process-gone', (_, { reason }) => { console.error(`The page stopped: ${reason}`); if (reason !== 'clean-exit' && !closing) { awaitPage(); web.reload(); } });
  web.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return; const go = (fn) => { e.preventDefault(); fn(); };
    if (k.key === 'F11') go(() => win.setFullScreen(!win.isFullScreen())); else if (k.key === 'F12' && !app.isPackaged) go(() => web.toggleDevTools());
    else if (k.control && !k.alt && ['+', '=', '-', '0'].includes(k.key)) go(() => zoomTo(k.key === '0' ? 1 : web.getZoomFactor() * (k.key === '-' ? 1 / 1.1 : 1.1)));
  });
  web.on('context-menu', (_, p) => { if (p.isEditable) Menu.buildFromTemplate([{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' }]).popup({ window: win }); else if (p.selectionText) Menu.buildFromTemplate([{ role: 'copy' }]).popup({ window: win }); });
  win.loadURL(HOME);
}

/** What Claude's tools may ask of MOSS: how it is, to make tries from a prompt, and to stop. Setting it up is the person's own step, in the window. Only a trial with a stand-in for MOSS may start that from here. */
async function aiAsk(m) {
  try {
    if (m.what === 'generate') return ai.generate(m.q || {}); if (m.what === 'stop') return await ai.stop(); if (m.what === 'setup') return process.env.AUDIOFORGE_AI_CATALOG ? ai.setup() : { error: 'MOSS is set up in the app, by the person.' };
    const s = ai.state(); return { can: s.can, why: s.why, ready: s.ready, running: s.running, job: s.job, last: s.last, setup: s.setup && { paused: s.setup.paused, error: s.setup.error }, need: s.need.bytes, card: s.card, perStep: s.perStep, guess: s.guess, loads: s.loads, tail: s.tail };
  } catch (e) { return { error: e.message }; }
}
/** Claude's tools call here when they changed something or want something shown. */
function answerTools() {
  listen(async (m) => {
    const who = typeof m.who === 'string' && m.who ? m.who.slice(0, 40) : 'Claude', message = { ...m, who }; if (m.do === 'hello' || Date.now() - (settings.seen?.at || 0) > 60000) { keep({ seen: { who, at: Date.now() } }); if (m.do !== 'hello') await page({ do: 'hello', who }); }
    if (m.do === 'ai') return aiAsk(m); if (m.do === 'open') front(); return page(message);
  }, (e) => console.error(`Claude's tools can't reach this window: ${e.message}`));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', front); app.on('window-all-closed', () => app.quit()); Menu.setApplicationMenu(null);
  let closed = false; app.on('will-quit', (e) => { if (closed || !ai) return; e.preventDefault(); closed = true; Promise.race([ai.close().catch(() => {}), wait(8000)]).then(() => app.quit()); }); // MOSS gives its memory back before the app is gone
  app.whenReady().then(() => {
    openFolder(); keep({ started: true, app: { exe: process.execPath, args: app.isPackaged ? [] : [root], root, version } });
    // MOSS is fetched the way a browser would do it, so a proxy or a company's own certificates work as they do there
    ai = createAi(() => lib, { ...aiOptions(), home: process.env.AUDIOFORGE_AI ? undefined : settings.ai?.folder, fetch: (url, o) => net.fetch(url, o) });
    const answer = editorApi(() => lib, { app: actions, exports: () => settings.exports, ai });
    protocol.handle('app', async (req) => {
      const url = new URL(req.url); if (url.host !== 'audioforge') return new Response('', { status: 404 });
      const { status, type, data, policy } = await answer({ method: req.method, path: url.pathname, query: url.searchParams, body: async () => Buffer.from(await req.arrayBuffer()) });
      return new Response(data, { status, headers: { 'content-type': type, 'cache-control': 'no-store', ...(policy && { 'content-security-policy': policy }) } });
    });
    session.defaultSession.setPermissionRequestHandler((_, what, ok) => ok(what === 'clipboard-sanitized-write')); session.defaultSession.setPermissionCheckHandler((_, what) => what === 'clipboard-sanitized-write');
    answerTools(); openWindow();
  });
}
