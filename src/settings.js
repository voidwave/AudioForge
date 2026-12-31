// Where the app keeps its settings, and which folder holds the sounds. The app writes this file. Claude's tools only read it.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const windows = process.platform === 'win32';
/** The app's own folder: %APPDATA%\AudioForge on Windows. */
export const appData = () => process.env.AUDIOFORGE_DATA || join(windows ? process.env.APPDATA || join(homedir(), 'AppData', 'Roaming') : process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'AudioForge');
export const settingsFile = () => join(appData(), 'settings.json');
/** { folder, exports, app: { exe, root, version } }. Anything may be missing. */
export function readSettings() { try { const s = JSON.parse(readFileSync(settingsFile(), 'utf8').replace(/^\uFEFF/, '')); return s && typeof s === 'object' ? s : {}; } catch { return {}; } }

/** The Documents folder, which on Windows is often inside OneDrive. */
function documents() {
  if (windows) try {
    const out = execFileSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', 'Personal'], { encoding: 'utf8', windowsHide: true, timeout: 4000 });
    const path = out.match(/REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m)?.[1].replace(/%([^%]+)%/g, (all, k) => process.env[k] ?? all); if (path && !path.includes('%')) return path;
  } catch { /* the usual place, then */ }
  return join(homedir(), 'Documents');
}
let usual; export const defaultFolder = () => (usual ??= join(documents(), 'AudioForge'));
/** The folder with the person's sounds. */
export const soundFolder = (settings = readSettings()) => process.env.AUDIOFORGE_FOLDER || settings.folder || defaultFolder();
