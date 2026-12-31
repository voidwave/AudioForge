// What Claude knows about AudioForge: the skill in skills/audioforge, and every setting straight from the schema.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { EFFECTS, EVENT_PRESETS, METHODS, PARTS, recipeToText } from '../src/index.js';
import { describeBlock, describeSettings, listPresets, SHARED } from '../src/describe.js';
import { examples } from '../src/bundle.js';

const folder = new URL('../skills/audioforge/', import.meta.url), read = (f) => readFileSync(new URL(f, folder), 'utf8'), URI = 'skill://audioforge/';
const [, front, body] = read('SKILL.md').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/), frontmatter = Object.fromEntries(front.split(/\r?\n/).map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim().replace(/^"(.*)"$/, '$1')]));
const DOCS = { recipe: 'The recipe format: layers, curves, envelopes, cuts, levels, loops', blocks: 'Every building block with its controls, and the presets', methods: 'Every method for layers written by hand, with its settings', effects: 'Every effect, and the settings all layers and sounds share', cookbook: 'Ready layers for UI, sci-fi, magic, machines and ambience' };
const paths = ['SKILL.md', ...readdirSync(new URL('references/', folder)).filter((f) => f.endsWith('.md')).sort().map((f) => `references/${f}`)];
/** The skill's files, as resources. */
export const files = paths.map((p) => { const doc = p.replace(/^.*\/|\.md$/g, ''); return { uri: URI + p, name: p, title: p === 'SKILL.md' ? 'Making sounds with AudioForge' : DOCS[doc] || doc, description: p === 'SKILL.md' ? frontmatter.description : DOCS[doc] || doc, mimeType: 'text/markdown', text: read(p) }; });
export const skills = [{ uri: `${URI}SKILL.md`, frontmatter, resources: files.map((f) => ({ uri: f.uri, digest: `sha256:${createHash('sha256').update(f.text).digest('hex')}`, size: Buffer.byteLength(f.text) })) }];

const preset = (k) => { const { label, parts, ...rest } = EVENT_PRESETS[k]; return `Preset ${k} (${label}) is made of these blocks: ${JSON.stringify(parts)}${Object.keys(rest).length ? `\nWith: ${JSON.stringify(rest)}` : ''}`; };
let shown; const example = () => (shown ??= examples());
// The cookbook is long, so it is given as a list first and entry by entry after that.
const [cookIntro, ...cook] = files.find((f) => f.name.endsWith('cookbook.md')).text.split(/\n(?=##+ )/), key = (x) => x.toLowerCase().replace(/\W+/g, '_'), entries = Object.fromEntries(cook.filter((x) => x.startsWith('### ')).map((x) => [key(x.slice(4, x.indexOf('\n'))), x.trim()]));
const cookbook = () => `${cookIntro.trim()}\n\nAsk for an entry by name to get its layers:\n${Object.entries(entries).map(([k, x]) => `- ${k}: ${x.split('\n')[2]}`).join('\n')}\n\n${cook.at(-1).trim()}`;
const TOPICS = () => `Topics: ${Object.keys(DOCS).join(', ')}, presets, examples.\nBlocks: ${Object.keys(PARTS).join(', ')}.\nMethods: ${Object.keys(METHODS).join(', ')}.\nEffects: ${Object.keys(EFFECTS).join(', ')}.\nSettings: ${Object.keys(SHARED).join(', ')}.\nPresets: ${Object.keys(EVENT_PRESETS).join(', ')}.\nCookbook: ${Object.keys(entries).join(', ')}.\nExamples: ${Object.keys(example()).join(', ')}.`;
function topic(asked) {
  const t = asked.trim().replace(/^.*\/|\.md$/g, '').toLowerCase().replace(/[ -]+/g, '_'), has = (o) => Object.hasOwn(o, t), found = [];
  if (t === 'cookbook') found.push(cookbook()); else if (has(DOCS)) found.push(files.find((f) => f.name === `references/${t}.md`).text); if (has(entries)) found.push(entries[t]); if (t === 'presets') found.push(`Presets\n${listPresets()}`); if (t === 'examples') found.push(`Examples are finished recipes to learn from. Ask for one by name.\n${Object.entries(example()).map(([k, r]) => `- ${k}: ${r.description || r.layers.map((l) => l.method).join(' + ')}`).join('\n')}`);
  if (has(PARTS)) found.push(describeBlock(t)); if (has(METHODS) || has(EFFECTS) || has(SHARED)) found.push(describeSettings(t)); if (has(EVENT_PRESETS)) found.push(preset(t));
  if (has(example()) && !has(EVENT_PRESETS)) found.push(`Example ${t}, a finished recipe:\n${recipeToText(example()[t])}`);
  return found.length ? found.join('\n\n') : `Nothing about "${asked}".\n${TOPICS()}`;
}
export const guideText = (topics = []) => (topics.length ? topics.map(topic).join('\n\n---\n\n') : `${body.trim()}\n\n## What guide can look up\n\n${TOPICS()}`);
