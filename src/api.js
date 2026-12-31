// What the editor's page asks for, the same in a browser (server.js) and in the app (app/main.js).
import { randomBytes } from 'node:crypto';
import { bundleEditor, font } from './bundle.js';

/**
 * Answers one request: { method, path, query, body } where body() gives the bytes that were sent. Returns { status, type, data, policy }.
 * lib() gives the open folder. app: the extra things the desktop app can do, by name. ai: MOSS on this computer (ai.js), if it is there.
 */
export function editorApi(lib, { app = null, exports = () => undefined, ai = null } = {}) {
  const json = (data, status = 200) => ({ status, type: 'application/json', data: JSON.stringify(data ?? {}) });
  const moss = () => { if (!ai) throw Object.assign(new Error('MOSS is not part of this.'), { code: 404 }); return ai; };
  const routes = {
    'GET /': () => { const nonce = randomBytes(16).toString('base64'); return { status: 200, type: 'text/html; charset=utf-8', data: bundleEditor({ server: true, app: !!app, nonce }), policy: `default-src 'none'; script-src 'nonce-${nonce}'; worker-src blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` }; },
    'GET /api/files': () => json({ dir: lib().dir, files: lib().list() }),
    'GET /api/recipe': (q) => json(lib().read(q.get('name'))),
    'PUT /api/recipe': async (q, text) => json({ version: lib().write(q.get('name'), await text(), { base: q.get('base') || '', what: q.get('what') || '' }) }),
    'DELETE /api/recipe': (q) => json(lib().remove(q.get('name'))),
    'POST /api/rename': (q) => json(lib().rename(q.get('name'), q.get('to'))),
    'POST /api/undelete': (q) => json(lib().undelete(q.get('name'))),
    'GET /api/versions': (q) => json(q.get('id') ? lib().version(q.get('name'), q.get('id')) : lib().versions(q.get('name'))),
    'GET /api/taste': () => ({ status: 200, type: 'application/json', data: JSON.stringify(lib().taste()) }),
    'PUT /api/taste': async (q, text) => json(lib().setTaste(JSON.parse(await text()))),
    'PUT /api/export': async (q, text, body) => json({ path: lib().export(q.get('file') || '', await body(), { folder: exports(), replace: q.has('replace') }) }),
    // Recordings that layers play, and the tries of a layer
    'GET /api/media': (q) => ({ status: 200, type: 'audio/wav', data: lib().media.read(q.get('id')) }),
    'GET /api/tries': (q) => json(lib().tries(q.get('shelf'))),
    'DELETE /api/tries': (q) => json(lib().removeTry(q.get('shelf'), q.get('id'))),
    'PUT /api/tries': async (q, text) => { const all = JSON.parse(await text())?.tries; if (!Array.isArray(all) || all.length > 64) throw Object.assign(new Error('That is not a list of tries.'), { code: 400 }); let list = lib().tries(q.get('shelf')); for (const t of all) list = lib().addTry(q.get('shelf'), t); return json(list); }, // puts deleted tries back
    // MOSS: what it is doing, and what the person asks of it
    'GET /api/ai': () => json(ai ? ai.state() : { can: false, why: 'MOSS makes sounds in AudioForge on a Windows PC.' }),
    'POST /api/ai/setup': () => json(moss().setup()),
    'POST /api/ai/pause': async () => json(await moss().pause()),
    'POST /api/ai/generate': async (q, text) => json(moss().generate(JSON.parse(await text()))),
    'POST /api/ai/stop': async () => json(await moss().stop()),
    'POST /api/ai/free': async () => json(await moss().free()),
    'POST /api/ai/remove': async () => json(await moss().remove()),
    'PUT /api/ai/settings': async (q, text) => json(await moss().configure(JSON.parse(await text()))),
  };
  return async ({ method, path, query, body }) => {
    const text = async () => Buffer.from(await body()).toString('utf8');
    try {
      const act = path.match(/^\/api\/app\/(\w+)$/)?.[1]; if (act && app && method === 'POST' && Object.hasOwn(app, act)) return json(await app[act](JSON.parse((await text()) || '{}')));
      const file = path.match(/^\/fonts\/([a-z0-9-]+\.woff2)$/)?.[1]; if (file && method === 'GET') return { status: 200, type: 'font/woff2', data: font(file) };
      const go = Object.hasOwn(routes, `${method} ${path}`) && routes[`${method} ${path}`]; return go ? await go(query, text, body) : json({ error: 'Not found.' }, 404);
    } catch (e) { return json({ error: e.message }, [400, 404, 409].includes(e.code) ? e.code : e instanceof SyntaxError ? 400 : e.code === 'ENOENT' ? 404 : 500); }
  };
}
