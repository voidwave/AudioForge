#!/usr/bin/env node
// AudioForge for Claude: a local MCP server. Claude starts it and talks to it over stdin and stdout, so nothing else may be printed there.
// node mcp/index.js [--folder <folder with sounds>]
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readSettings } from '../src/settings.js';

console.log = console.info = console.error;
const at = process.argv.indexOf('--folder'); if (at > 0 && process.argv[at + 1]) process.env.AUDIOFORGE_FOLDER = resolve(process.argv[at + 1]);
const here = fileURLToPath(new URL('..', import.meta.url)), versionOf = (root) => { try { return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version; } catch { return '0'; } };
const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split(/[.-]/).map(Number)); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

// The extension in Claude's app carries its own copy. If the installed app is newer, that one does the work, so both always match.
const app = readSettings().app?.root, root = app && existsSync(join(app, 'mcp', 'server.js')) && newer(versionOf(app), versionOf(here)) ? app : here;
const { start } = await import(pathToFileURL(join(root, 'mcp', 'server.js')).href).catch((e) => { console.error(`AudioForge ${versionOf(root)} could not start (${e.message}).`); return import('./server.js'); });
start();
