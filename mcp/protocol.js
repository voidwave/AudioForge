// The Model Context Protocol over stdin and stdout, one JSON message per line. No dependencies.
// Speaks the 2026-07-28 revision, where every request describes itself in _meta, and the earlier ones that open with "initialize".
const MODERN = ['2026-07-28'], EARLIER = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'], K = 'io.modelcontextprotocol/', SKILLS = `${K}skills`;
const FRESH = { ttlMs: 300000, cacheScope: 'private' }; // how long a client may keep a list
const KEPT = new Set(['server/discover', 'tools/list', 'prompts/list', 'resources/list', 'resources/templates/list', 'resources/read', 'skills/list', 'skills/get']);
export class RpcError extends Error { constructor(code, message, data) { super(message); this.code = code; this.data = data; } }
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** Checks what a tool was called with against its schema. Objects and lists that arrive as JSON text are read. */
export function readInput(schema, given) {
  const wrong = [], props = schema.properties || {}, out = {};
  if (given !== undefined && !isObj(given)) return { wrong: ['The arguments must be an object.'], out };
  for (const [k, v0] of Object.entries(given || {})) {
    if (v0 === null || v0 === undefined) continue; const d = Object.hasOwn(props, k) ? props[k] : null; if (!d) { wrong.push(`There is no "${k}". Known: ${Object.keys(props).join(', ') || 'nothing'}.`); continue; }
    let v = v0; const types = [d.type].flat(), is = (t) => (t === 'array' ? Array.isArray(v) : t === 'object' ? isObj(v) : t === 'integer' ? Number.isInteger(v) : typeof v === t);
    if (typeof v === 'string' && !types.includes('string')) try { v = JSON.parse(v); } catch { /* reported below, unless one word was meant as a list */ }
    if (types.includes('array') && !Array.isArray(v) && (isObj(v) || typeof v === 'string')) v = [v];
    if (d.type && !types.some(is)) wrong.push(`"${k}" must be ${types.map((t) => ({ array: 'a list', object: 'an object', string: 'text', boolean: 'true or false', integer: 'a whole number', number: 'a number' })[t]).join(' or ')}.`);
    else if (d.enum && !d.enum.includes(v)) wrong.push(`"${k}" must be one of: ${d.enum.join(', ')}.`);
    else if (d.items?.enum && v.some((x) => !d.items.enum.includes(x))) wrong.push(`"${k}" can hold: ${d.items.enum.join(', ')}.`);
    else if (typeof v === 'number' && ((d.minimum !== undefined && v < d.minimum) || (d.maximum !== undefined && v > d.maximum))) wrong.push(`"${k}" must be ${d.minimum} to ${d.maximum}.`); else out[k] = v;
  }
  for (const k of schema.required || []) if (!(k in out) && !wrong.some((w) => w.startsWith(`"${k}"`))) wrong.push(`"${k}" is missing.`);
  return { wrong, out };
}

/**
 * Serves until stdin closes. tools: [{ name, title, description, inputSchema, annotations, run(input, { signal, progress }) }], where run gives
 * a text or a list of content blocks. prompts: [{ name, title, description, arguments, text(args) }]. files: [{ uri, name, description, mimeType, text }].
 * skills: [{ uri, frontmatter, resources }]. hello(client) runs when it is known which program is on the other side: { name, title }.
 */
export function serveMcp({ info, instructions, tools, prompts, files, skills, hello = () => {} }, { input = process.stdin, output = process.stdout, end = () => process.exit(0) } = {}) {
  let client; const meet = (c) => { if (isObj(c) && typeof c.name === 'string' && c.name !== client) { client = c.name; hello(c); } };
  const running = new Map(), send = (m) => output.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`), bare = ({ run, text, ...x }) => x;
  const capabilities = { tools: {}, prompts: {}, resources: {}, extensions: { [SKILLS]: {} } };
  const answers = {
    'server/discover': () => ({ supportedVersions: MODERN, capabilities, instructions }),
    initialize: (p) => ({ protocolVersion: EARLIER.includes(p.protocolVersion) ? p.protocolVersion : EARLIER[0], capabilities, serverInfo: info, instructions }),
    ping: () => ({}),
    'tools/list': () => ({ tools: tools.map(bare) }),
    'prompts/list': () => ({ prompts: prompts.map(bare) }),
    'resources/list': () => ({ resources: files.map((f) => ({ ...bare(f), size: Buffer.byteLength(f.text) })) }),
    'resources/templates/list': () => ({ resourceTemplates: [] }),
    'resources/read': (p, { modern }) => { const f = files.find((x) => x.uri === p.uri); if (!f) throw new RpcError(modern ? -32602 : -32002, `Resource not found: ${p.uri}`, { uri: p.uri }); return { contents: [{ uri: f.uri, mimeType: f.mimeType, text: f.text }] }; },
    'prompts/get': (p) => {
      const x = prompts.find((y) => y.name === p.name); if (!x) throw new RpcError(-32602, `Unknown prompt: ${p.name}`); const lost = (x.arguments || []).find((a) => a.required && !p.arguments?.[a.name]); if (lost) throw new RpcError(-32602, `Missing argument: ${lost.name}`);
      return { description: x.description, messages: [{ role: 'user', content: { type: 'text', text: x.text(p.arguments || {}) } }] };
    },
    'skills/list': () => ({ skills }),
    'skills/get': (p) => { const s = skills.find((x) => x.uri === p.uri); if (!s) throw new RpcError(-32602, `Unknown skill: ${p.uri}`, { uri: p.uri }); return { skill: s }; },
    'tools/call': async (p, { signal, progress }) => {
      const t = tools.find((x) => x.name === p.name); if (!t) throw new RpcError(-32602, `Unknown tool: ${p.name}`);
      const { wrong, out } = readInput(t.inputSchema, p.arguments), text = (s) => [{ type: 'text', text: s }]; if (wrong.length) return { content: text(wrong.join('\n')), isError: true };
      try { const r = await t.run(out, { signal, progress }); return { content: typeof r === 'string' ? text(r) : r, isError: false }; } catch (e) { if (signal.aborted) throw e; if (!e.message) console.error(e); return { content: text(e.message || String(e)), isError: true }; }
    },
  };

  async function request({ id, method, params }) {
    const p = isObj(params) ? params : {}, meta = isObj(p._meta) ? p._meta : {}, asked = meta[`${K}protocolVersion`], modern = asked !== undefined, stop = new AbortController(); running.set(id, stop);
    const token = meta.progressToken, progress = (done, total, message) => { if (token !== undefined && !stop.signal.aborted) send({ method: 'notifications/progress', params: { progressToken: token, progress: done, total, message } }); };
    let reply; meet(method === 'initialize' ? p.clientInfo : meta[`${K}clientInfo`]);
    try {
      if (modern && !MODERN.includes(asked)) throw new RpcError(-32022, 'Unsupported protocol version', { supported: MODERN, requested: asked });
      if (modern && !isObj(meta[`${K}clientCapabilities`])) throw new RpcError(-32602, `Missing ${K}clientCapabilities in _meta`);
      if (!Object.hasOwn(answers, method) || (method === 'server/discover' && !modern)) throw new RpcError(-32601, `Method not found: ${method}`);
      const result = await answers[method](p, { modern, signal: stop.signal, progress });
      reply = { id, result: modern ? { resultType: 'complete', ...result, ...(KEPT.has(method) ? FRESH : {}), _meta: { [`${K}serverInfo`]: info } } : /^skills/.test(method) ? { resultType: 'complete', ...result, ...FRESH } : result };
    } catch (e) { reply = { id, error: { code: e instanceof RpcError ? e.code : -32603, message: e.message, ...(e.data === undefined ? {} : { data: e.data }) } }; }
    running.delete(id); if (!stop.signal.aborted) send(reply); // nobody waits for the answer to a cancelled request
  }
  function take(m) {
    if (Array.isArray(m)) { m.forEach(take); return; }
    if (!isObj(m) || typeof m.method !== 'string') return; // an answer to something, or nonsense
    if (m.id === undefined) { if (m.method === 'notifications/cancelled') running.get(m.params?.requestId)?.abort(); return; }
    if (typeof m.id === 'string' || Number.isInteger(m.id)) request(m);
  }
  let rest = ''; const over = () => { for (const c of running.values()) c.abort(); end(); };
  input.setEncoding('utf8');
  input.on('data', (d) => { const all = (rest + d).split('\n'); rest = all.pop(); for (const line of all) if (line.trim()) { let m; try { m = JSON.parse(line); } catch { console.error('Not JSON:', line.slice(0, 200)); continue; } take(m); } });
  input.on('end', over); input.on('close', over); input.on('error', over); output.on('error', over);
}
