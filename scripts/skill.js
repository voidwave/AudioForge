// Writes the parts of Claude's skill that come straight from the schema, so they always match the engine. Run it after changing a setting.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EFFECTS, EVENT_PRESETS, METHODS, PARTS } from '../src/index.js';
import { describeBlock, describeSettings, SHARED } from '../src/describe.js';

const section = (name, text) => `## ${name}\n\n${text.slice(name.length + 2)}`, each = (o, f) => Object.keys(o).map((k) => section(k, f(k))).join('\n\n');
export const references = () => ({
  blocks: `# Building blocks\n\nEach block turns physical controls into a few linked layers. All of them take \`start\` (seconds) and \`level\` (dB).\n\n${each(PARTS, describeBlock)}\n\n## Presets\n\n${Object.entries(EVENT_PRESETS).map(([k, { label, parts, ...rest }]) => `- ${k} (${label}): ${JSON.stringify(parts)}${Object.keys(rest).length ? ` with ${JSON.stringify(rest)}` : ''}`).join('\n')}\n`,
  methods: `# Methods\n\nEvery layer is made by one of these. The settings go into its \`params\`. A setting that takes a curve can change over time: \`{ "curve": "exp", "points": [[0, 900], [0.3, 90]] }\`.\n\n${each(METHODS, describeSettings)}\n`,
  effects: `# Effects and shared settings\n\nEffects are a list on a layer or on the master, in order: \`"effects": [{ "type": "drive", "amount": 8 }]\`.\n\n${each(EFFECTS, describeSettings)}\n\n# Settings every layer or sound has\n\n${each(SHARED, describeSettings)}\n`,
});
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const [k, text] of Object.entries(references())) { const f = new URL(`../skills/audioforge/references/${k}.md`, import.meta.url); writeFileSync(f, text); console.log(`Wrote ${fileURLToPath(f)}`); }
