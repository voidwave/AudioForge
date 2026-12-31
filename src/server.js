// The editor in a browser. Listens on this machine only, and only touches the folder it was given.
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { aiOptions, createAi } from './ai.js';
import { editorApi } from './api.js';
import { openLibrary } from './library.js';

export function serve(dir, port, log = console.log) {
  mkdirSync(dir, { recursive: true }); const lib = openLibrary(dir), ai = createAi(() => lib, aiOptions()), answer = editorApi(() => lib, { ai }); lib.tidy();
  const read = (req) => new Promise((ok, no) => { const c = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > 2e8) { no(new Error('Too large.')); req.destroy(); } else c.push(d); }); req.on('end', () => ok(Buffer.concat(c))); req.on('error', no); });
  const server = createServer(async (req, res) => {
    const host = `${req.headers.host}`, ours = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && (!req.headers.origin || req.headers.origin === `http://${host}`); // refuse other sites reaching in through the browser
    const url = ours ? new URL(req.url, `http://${host}`) : null, { status, type, data, policy } = ours ? await answer({ method: req.method, path: url.pathname, query: url.searchParams, body: () => read(req) }) : { status: 403, type: 'application/json', data: '{"error":"Not allowed."}' };
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...(policy && { 'content-security-policy': policy }) }); res.end(data);
  });
  server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Try --port ${port + 1}.` : e.message); process.exitCode = 1; });
  server.on('close', () => { ai.close(); });
  server.listen(port, '127.0.0.1', () => log(`AudioForge editor on http://localhost:${server.address().port}  folder ${dir}\nEdits by an AI to these files show up in the editor by themselves. Ctrl+C stops it.`));
  return server;
}
