// How the app gets Claude to know it: an extension for the Claude app, one command for Claude Code, and the settings for any other program.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

const windows = process.platform === 'win32';
/** The server is the app itself, asked to run as plain Node. So nothing else has to be installed. */
const server = (root) => ({ command: process.execPath, args: [join(root, 'mcp', 'index.js')], env: { ELECTRON_RUN_AS_NODE: '1' } });
const addArgs = (root) => { const s = server(root); return ['mcp', 'add', '--scope', 'user', '--env', 'ELECTRON_RUN_AS_NODE=1', '--transport', 'stdio', 'audioforge', '--', s.command, ...s.args]; };
const quoted = (a) => (/^[\w./:=\\-]+$/.test(a) ? a : `"${a}"`);

/** Whether Claude Code has this copy of the app on its list. Only looks. */
function isInCode() { try { return JSON.parse(readFileSync(join(process.env.CLAUDE_CONFIG_DIR || homedir(), '.claude.json'), 'utf8')).mcpServers.audioforge.command === process.execPath; } catch { return false; } }
/** What the person can copy when a button does not do it. */
export const connection = (root) => ({ code: isInCode(), command: ['claude', ...addArgs(root)].map(quoted).join(' '), config: JSON.stringify({ mcpServers: { audioforge: server(root) } }, null, 2) });

/** Whether the Claude app is on this PC: something answers claude:// links, or opens .mcpb files. */
export function hasClaude(app) {
  try { if (app.getApplicationNameForProtocol('claude://')) return true; } catch { /* the other sign, then */ }
  return windows && ['HKCU\\Software\\Classes\\.mcpb', 'HKCR\\.mcpb'].some((key) => { try { execFileSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), ['query', key], { stdio: 'ignore', windowsHide: true, timeout: 4000 }); return true; } catch { return false; } });
}
export const extension = (app, root) => (app.isPackaged ? join(process.resourcesPath, 'AudioForge.mcpb') : join(root, 'dist', 'AudioForge.mcpb'));
/** Opens the extension, which makes the Claude app ask whether to install it. */
export async function addToClaude(app, shell, root) {
  const file = extension(app, root); if (!existsSync(file)) return { ok: false, text: 'The file AudioForge.mcpb is missing. Install AudioForge again.' };
  if (hasClaude(app) && !(await shell.openPath(file))) return { ok: true, text: 'Claude is opening. Choose Install there. If nothing happens, open Settings, then Extensions in Claude, and drag in the file AudioForge.mcpb.' };
  shell.showItemInFolder(file); return { ok: false, text: 'Claude did not open by itself. In the Claude app, open Settings, then Extensions, and drag in the file AudioForge.mcpb from the folder that just opened.' };
}

/** Where Claude Code is installed, or null. Programs started from the desktop may not see the newest PATH, so the usual places are checked as well. */
function findCode() {
  const dirs = [...(process.env.PATH || process.env.Path || '').split(delimiter), join(homedir(), '.local', 'bin'), windows && process.env.APPDATA && join(process.env.APPDATA, 'npm'), !windows && '/usr/local/bin', !windows && '/opt/homebrew/bin'].filter(Boolean);
  for (const n of windows ? ['claude.exe', 'claude.cmd'] : ['claude']) for (const d of dirs) if (existsSync(join(d, n))) return join(d, n); return null;
}
function runCode(file, args) {
  return new Promise((ok) => {
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; const opt = { timeout: 30000, windowsHide: true, cwd: homedir(), env }, done = (e, out, err) => ok({ ok: !e, text: `${err || out || e?.message || ''}`.trim() });
    if (/\.cmd$/i.test(file)) execFile(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${[file, ...args].map((a) => `"${a}"`).join(' ')}"`], { ...opt, windowsVerbatimArguments: true }, done); else execFile(file, args, opt, done);
  });
}
const REMOVE = ['mcp', 'remove', '--scope', 'user', 'audioforge'];
export async function addToClaudeCode(root) {
  const file = findCode(); if (!file) return { ok: false, text: 'Claude Code was not found on this PC.' };
  await runCode(file, REMOVE); const r = await runCode(file, addArgs(root)); // remove fails when there is nothing to remove, which is fine
  return r.ok ? { ok: true, text: 'Added. Claude Code has the AudioForge tools from its next session on.' } : { ok: false, text: `Claude Code said: ${r.text.slice(0, 300)}` };
}
export async function removeFromClaudeCode() { const file = isInCode() && findCode(); if (file) await runCode(file, REMOVE); }
