// How Claude's tools and the running app talk: one line of JSON each way, over a pipe that only this user can reach.
import { connect, createServer } from 'node:net';
import { createHash } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';

const who = () => { try { return userInfo().username; } catch { return process.env.USERNAME || ''; } };
export const linkPath = () => { const id = process.env.AUDIOFORGE_LINK || `audioforge-${createHash('sha256').update(who()).digest('hex').slice(0, 12)}`; return process.platform === 'win32' ? `\\\\.\\pipe\\${id}` : join(tmpdir(), `${id}.sock`); };

/** Who is at work here. The tools put in the name of the AI program that started them. */
export const me = { who: 'Claude' };
/** Asks the app something, such as { do: 'open', name: 'door' }. Gives null when the app is not running. */
export function ask(message, wait = 2500) {
  return new Promise((ok) => {
    let text = '', done = (x) => { done = () => {}; clearTimeout(timer); socket.destroy(); ok(x); }; const socket = connect(linkPath()), timer = setTimeout(() => done(null), wait);
    socket.setEncoding('utf8'); socket.on('connect', () => socket.write(`${JSON.stringify({ ...message, who: me.who })}\n`)); socket.on('error', () => done(null)); socket.on('close', () => done(null));
    socket.on('data', (d) => { text += d; if (text.includes('\n')) try { done(JSON.parse(text.slice(0, text.indexOf('\n')))); } catch { done(null); } });
  });
}
/** The app's side. answer(message) gives what is sent back. */
export function listen(answer, fail = () => {}) {
  const path = linkPath(), server = createServer((socket) => {
    let text = ''; socket.setEncoding('utf8'); socket.on('error', () => {}); socket.setTimeout(15000, () => socket.destroy());
    socket.on('data', async (d) => {
      text += d; if (text.length > 1e5) { socket.destroy(); return; } const end = text.indexOf('\n'); if (end < 0) return; const line = text.slice(0, end); text = '';
      let reply; try { reply = await answer(JSON.parse(line)); } catch (e) { reply = { error: e.message }; } if (!socket.destroyed) socket.end(`${JSON.stringify(reply ?? {})}\n`);
    });
  });
  server.on('error', fail); if (process.platform !== 'win32') rmSync(path, { force: true }); server.listen(path); return server;
}
