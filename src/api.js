// What the editor's page asks for, the same in a browser (server.js) and in the app (app/main.js).
import { bundleEditor } from './bundle.js';

/**
 * Answers one request: { method, path, query, body } where body() gives the bytes that were sent. Returns { status, type, data }.
 * lib() gives the open folder. app: the extra things the desktop app can do, by name.
 */
export function editorApi(lib, { app = null, exports = () => undefined } = {}) {
  const json = (data, status = 200) => ({ status, type: 'application/json', data: JSON.stringify(data ?? {}) });
  const routes = {
    'GET /': () => ({ status: 200, type: 'text/html; charset=utf-8', data: bundleEditor({ server: true, app: !!app }) }),
    'GET /api/files': () => json({ dir: lib().dir, files: lib().list() }),
    'GET /api/recipe': (q) => json(lib().read(q.get('name'))),
    'PUT /api/recipe': async (q, text) => json({ version: lib().write(q.get('name'), await text(), { base: q.get('base') || '', what: q.get('what') || '' }) }),
    'DELETE /api/recipe': (q) => json(lib().remove(q.get('name'))),
    'POST /api/rename': (q) => json(lib().rename(q.get('name'), q.get('to'))),
    'GET /api/versions': (q) => json(q.get('id') ? lib().version(q.get('name'), q.get('id')) : lib().versions(q.get('name'))),
    'GET /api/taste': () => ({ status: 200, type: 'application/json', data: JSON.stringify(lib().taste()) }),
    'PUT /api/taste': async (q, text) => json(lib().setTaste(JSON.parse(await text()))),
    'PUT /api/export': async (q, text, body) => json({ path: lib().export(q.get('file') || '', await body(), { folder: exports(), replace: q.has('replace') }) }),
  };
  return async ({ method, path, query, body }) => {
    const text = async () => Buffer.from(await body()).toString('utf8');
    try {
      const act = path.match(/^\/api\/app\/(\w+)$/)?.[1]; if (act && app && method === 'POST' && Object.hasOwn(app, act)) return json(await app[act](JSON.parse((await text()) || '{}')));
      const go = Object.hasOwn(routes, `${method} ${path}`) && routes[`${method} ${path}`]; return go ? await go(query, text, body) : json({ error: 'Not found.' }, 404);
    } catch (e) { return json({ error: e.message }, [400, 404, 409].includes(e.code) ? e.code : e instanceof SyntaxError ? 400 : 500); }
  };
}
