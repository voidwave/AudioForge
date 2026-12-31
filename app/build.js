// Packs the app. node app/build.js extension   dist/AudioForge.mcpb, for the Claude app
//                node app/build.js windows     the same, and dist/AudioForge-Setup-<version>.exe
// Needs npm ci in this folder (or a folder with Electron for Windows in ELECTRON_DIR), and NSIS (makensis on the PATH, or MAKENSIS).
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tools } from '../mcp/tools.js';
import { side } from './icon.js';
import { zip } from './zip.js';

const here = fileURLToPath(new URL('.', import.meta.url)), root = resolve(here, '..'), dist = join(root, 'dist'), pack = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')), { version, description } = pack;
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])), mb = (f) => `${(statSync(f).size / 1e6).toFixed(1)} MB`;
const small = (main) => JSON.stringify({ name: 'audioforge', productName: 'AudioForge', version, type: 'module', ...(main && { main }) }, null, 2); // the package.json that is shipped

/** The one-click extension: the server and what it needs, as a zip with a description of itself. */
function extension() {
  const manifest = {
    manifest_version: '0.3', name: 'audioforge', display_name: 'AudioForge', version, description: 'Makes and edits layered game sound effects on this computer.',
    long_description: 'Ask Claude for a sound effect, and it builds it from physical events and layers, checks it by measuring, and saves it on this computer. You hear and edit the same sounds in the AudioForge app: every layer, with knobs, curves and effects. Export WAV files for any game engine.\n\nEverything runs on this computer, and nothing is sent anywhere else.',
    author: { name: 'AudioForge' }, icon: 'icon.png', keywords: ['sound effects', 'sfx', 'audio', 'game development', 'wav'],
    server: { type: 'node', entry_point: 'mcp/index.js', mcp_config: { command: 'node', args: ['${__dirname}/mcp/index.js'], env: {} } }, // the braces are for Claude to fill in
    tools: tools.map((t) => ({ name: t.name, description: t.annotations.title })), prompts_generated: true, compatibility: { platforms: ['win32', 'darwin', 'linux'], runtimes: { node: '>=18' } },
  };
  const files = ['mcp', 'src', 'skills', 'examples'].flatMap((d) => walk(join(root, d))).map((f) => [relative(root, f).replaceAll('\\', '/'), readFileSync(f)]), out = join(dist, 'AudioForge.mcpb');
  mkdirSync(dist, { recursive: true }); writeFileSync(out, zip([['manifest.json', Buffer.from(JSON.stringify(manifest, null, 2))], ['icon.png', readFileSync(join(here, 'icon.png'))], ['package.json', Buffer.from(small())], ...files])); console.log(`${out}, ${mb(out)}`); return out;
}

/** Electron for Windows with the app inside, under its own name and icon. */
async function program(target) {
  const from = process.env.ELECTRON_DIR || join(here, 'node_modules', 'electron', 'dist'), fetch = join(here, 'node_modules', 'electron', 'install.js');
  if (!process.env.ELECTRON_DIR && existsSync(fetch)) execFileSync(process.execPath, [fetch], { stdio: 'inherit', env: { ...process.env, ELECTRON_INSTALL_PLATFORM: 'win32', ELECTRON_INSTALL_ARCH: 'x64' } }); // downloads it once, and checks it
  if (!existsSync(join(from, 'electron.exe'))) throw new Error(`No Electron for Windows in ${from}. Run npm ci in ${here}, or set ELECTRON_DIR.`);
  rmSync(target, { recursive: true, force: true }); cpSync(from, target, { recursive: true, filter: (f) => !/default_app\.asar$/.test(f) && !(/[\\/]locales[\\/].+\.pak$/.test(f) && !/en-(US|GB)\.pak$/.test(f)) }); // the app speaks English
  const app = join(target, 'resources', 'app'); for (const d of ['src', 'mcp', 'skills', 'examples', 'editor']) cpSync(join(root, d), join(app, d), { recursive: true });
  mkdirSync(join(app, 'app')); for (const f of ['main.js', 'connect.js', 'forget.js', 'icon.png']) cpSync(join(here, f), join(app, 'app', f)); writeFileSync(join(app, 'package.json'), small('app/main.js')); cpSync(extension(), join(target, 'resources', 'AudioForge.mcpb'));
  const { NtExecutable, NtExecutableResource, Data, Resource } = await import('resedit'), exe = NtExecutable.from(readFileSync(join(target, 'electron.exe')), { ignoreCert: true }), res = NtExecutableResource.from(exe), lang = { lang: 1033, codepage: 1200 };
  const icons = Data.IconFile.from(readFileSync(join(here, 'icon.ico'))).icons.map((i) => i.data); for (const g of Resource.IconGroupEntry.fromEntries(res.entries)) Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, icons);
  const info = Resource.VersionInfo.fromEntries(res.entries)[0]; info.setFileVersion(`${version}.0`, 1033); info.setProductVersion(`${version}.0`, 1033); info.removeStringValue(lang, 'SquirrelAwareVersion'); info.setStringValues(lang, { ProductName: 'AudioForge', FileDescription: 'AudioForge', CompanyName: 'AudioForge', InternalName: 'AudioForge', OriginalFilename: 'AudioForge.exe', LegalCopyright: '', FileVersion: version, ProductVersion: version }); info.outputToResourceEntries(res.entries);
  res.outputResource(exe); writeFileSync(join(target, 'electron.exe'), Buffer.from(exe.generate())); renameSync(join(target, 'electron.exe'), join(target, 'AudioForge.exe')); renameSync(join(target, 'LICENSE'), join(target, 'LICENSE.electron.txt'));
  console.log(`${target}, ${(walk(target).reduce((n, f) => n + statSync(f).size, 0) / 1e6).toFixed(0)} MB unpacked`);
}
function installer(source) {
  // The uninstaller removes exactly the files that were installed, one by one, so nothing else in that folder can be lost.
  const files = walk(source).map((f) => relative(source, f).replaceAll('/', '\\')), dirs = [...new Set(files.flatMap((f) => { const p = f.split('\\').slice(0, -1); return p.map((_, i) => p.slice(0, i + 1).join('\\')); }))].sort((a, b) => b.length - a.length), esc = (s) => s.replaceAll('$', '$$');
  const list = join(dist, 'uninstall.nsh'), picture = join(dist, 'side.bmp'), out = join(dist, `AudioForge-Setup-${version}.exe`); writeFileSync(picture, side()); writeFileSync(list, [...files.map((f) => `Delete "$INSTDIR\\${esc(f)}"`), ...dirs.map((d) => `RMDir "$INSTDIR\\${esc(d)}"`)].join('\r\n')); rmSync(out, { force: true });
  const usual = ['C:\\Program Files (x86)\\NSIS\\makensis.exe', 'C:\\Program Files\\NSIS\\makensis.exe'].find(existsSync), flag = process.platform === 'win32' ? '/' : '-';
  execFileSync(process.env.MAKENSIS || usual || 'makensis', [`${flag}V2`, ...Object.entries({ VERSION: version, SOURCE: source, FILES: list, SIDE: picture, OUT: out }).map(([k, v]) => `${flag}D${k}=${v}`), join(here, 'installer.nsi')], { stdio: 'inherit' }); console.log(`${out}, ${mb(out)}`);
}
const what = process.argv[2], target = join(dist, 'windows');
if (what === 'extension') extension(); else if (what === 'windows') { await program(target); installer(target); } else if (what === 'program') await program(target); else if (what === 'installer') installer(target); else { console.error('Say what to build: extension or windows. (windows is program and then installer.)'); process.exitCode = 1; }
