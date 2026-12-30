// Joins the engine's modules into one plain script, and the editor into one HTML file. No dependencies.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)), read = (f) => readFileSync(root + f, 'utf8');
const ORDER = ['schema', 'dsp', 'analyze', 'wav', 'methods', 'effects', 'recipe', 'space', 'perform', 'render', 'events', 'tune', 'problems'];

export function bundleEngine() {
  const body = ORDER.map((m) => `// --- ${m}\n{ // module\n` + 'MODULE' + `\n}\n`).map((wrap, i) => {
    const src = read(`src/${ORDER[i]}.js`), names = [];
    const code = src.replace(/^import \{([^}]+)\} from '[^']+';\n/gm, (_, list) => `const {${list}} = $m;\n`)
      .replace(/^export (const|function\*?) (\w+)/gm, (_, kind, n) => { names.push(n); return `${kind} ${n}`; }).replace(/^export \{([^}]+)\};\n/gm, '');
    return wrap.replace('MODULE', () => `${code}Object.assign($m, { ${names.join(', ')} });`);
  }).join('');
  const api = [...read('src/index.js').matchAll(/export \{([^}]+)\}/g)].flatMap((m) => m[1].split(',').map((x) => x.trim()));
  return `// AudioForge engine, built from src/. Use: AudioForge.render(recipe)\nvar AudioForge = (() => {\n'use strict';\nconst $m = {};\n${body}return Object.freeze({ ${api.map((n) => `${n}: $m.${n}`).join(', ')} });\n})();\n`;
}
export function examples() {
  return Object.fromEntries(readdirSync(`${root}examples`).filter((f) => f.endsWith('.json')).sort().map((f) => [f.slice(0, -5), JSON.parse(read(`examples/${f}`))]));
}
// The editor's scripts share one scope and run in this order.
const EDITOR = ['base', 'engine', 'state', 'player', 'controls', 'graphs', 'timeline', 'devices', 'steps', 'files', 'main'];
export function bundleEditor({ server = false } = {}) {
  const safe = (x) => JSON.stringify(x).replace(/</g, '\\u003c'), code = (t) => t.replace(/<\/script/gi, '<\\/script');
  const parts = {
    STYLE: read('editor/style.css'), ENGINE: code(bundleEngine()), DATA: `const EXAMPLES = ${safe(server ? {} : examples())}, SERVER = ${server};`,
    APP: code(EDITOR.map((f) => `// --- ${f}\n${read(`editor/js/${f}.js`)}`).join('\n')),
  };
  return read('editor/index.html').replace(/\/\*(STYLE|ENGINE|DATA|APP)\*\//g, (_, k) => parts[k]);
}
