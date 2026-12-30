// Local editor server. Listens on this machine only, and only touches .json and .wav files in its folder.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { renameSync } from 'node:fs';
import { bundleEditor } from './bundle.js';
import { validateRecipe } from './recipe.js';

const NAME = /^[\w][\w .-]{0,100}$/;
export function serve(dir, port, log = console.log) {
  mkdirSync(dir, { recursive: true });
  const version = (f) => String(statSync(f).mtimeMs), path = (n) => { if (!NAME.test(n || '') || n.includes('..')) throw Object.assign(new Error('Use letters, numbers, spaces, dots, dashes and underscores in names.'), { code: 400 }); return join(dir, `${n}.json`); };
  const body = (req) => new Promise((ok, no) => { const c = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > 2e8) { no(new Error('Too large.')); req.destroy(); } else c.push(d); }); req.on('end', () => ok(Buffer.concat(c))); req.on('error', no); });
  const server = createServer(async (req, res) => {
    const send = (code, data, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(type === 'application/json' ? JSON.stringify(data) : data); };
    try {
      const host = `${req.headers.host}`; // refuse other sites reaching in through the browser
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (req.headers.origin && req.headers.origin !== `http://${host}`)) return send(403, { error: 'Not allowed.' });
      const url = new URL(req.url, `http://${host}`), name = url.searchParams.get('name');
      if (req.method === 'GET' && url.pathname === '/') return send(200, bundleEditor({ server: true }), 'text/html; charset=utf-8');
      if (req.method === 'GET' && url.pathname === '/api/files') return send(200, { dir, files: readdirSync(dir).filter((f) => f.endsWith('.json') && NAME.test(f.slice(0, -5))).sort().map((f) => ({ name: f.slice(0, -5), version: version(join(dir, f)) })) });
      if (req.method === 'GET' && url.pathname === '/api/recipe') { const f = path(name); if (!existsSync(f)) return send(404, { error: 'No such recipe.' }); return send(200, { text: readFileSync(f, 'utf8'), version: version(f) }); }
      if (req.method === 'PUT' && url.pathname === '/api/recipe') {
        const f = path(name), base = url.searchParams.get('base') || '', text = (await body(req)).toString('utf8'), check = validateRecipe(JSON.parse(text));
        if (check.errors.length) return send(400, { error: check.errors[0] });
        if ((existsSync(f) ? version(f) : '') !== base) return send(409, { error: 'The file changed on disk.' });
        writeFileSync(f, text); return send(200, { version: version(f) });
      }
      const taste = join(dir, '.audioforge', 'taste.json');
      if (url.pathname === '/api/taste') {
        if (req.method === 'GET') return send(200, existsSync(taste) ? JSON.parse(readFileSync(taste, 'utf8')) : null);
        if (req.method === 'PUT') { const t = JSON.parse((await body(req)).toString('utf8')); if (!Number.isFinite(t?.picks) || Object.values(t.lean || {}).some((v) => !Number.isFinite(v))) return send(400, { error: 'Bad taste data.' }); mkdirSync(join(dir, '.audioforge'), { recursive: true }); writeFileSync(taste, JSON.stringify(t, null, 2)); return send(200, {}); }
      }
      if (req.method === 'DELETE' && url.pathname === '/api/recipe') { // moved aside, never erased
        const f = path(name); if (!existsSync(f)) return send(404, { error: 'No such recipe.' }); const bin = join(dir, '.audioforge', 'deleted'); mkdirSync(bin, { recursive: true }); renameSync(f, join(bin, `${name}-${Date.now()}.json`)); return send(200, {});
      }
      if (req.method === 'PUT' && url.pathname === '/api/export') {
        const n = url.searchParams.get('file') || ''; if (!/^[\w][\w .-]*(\/[\w][\w .-]*)?\.wav$/.test(n) || n.includes('..')) return send(400, { error: 'Bad file name.' });
        const f = join(dir, 'wav', n); mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, await body(req)); return send(200, { path: f });
      }
      send(404, { error: 'Not found.' });
    } catch (e) { send(e.code === 400 || e instanceof SyntaxError ? 400 : 500, { error: e.message }); }
  });
  server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Try --port ${port + 1}.` : e.message); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => log(`AudioForge editor on http://localhost:${server.address().port}  folder ${dir}\nEdits by an AI to these files show up in the editor by themselves. Ctrl+C stops it.`));
  return server;
}
