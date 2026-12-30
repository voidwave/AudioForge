import { mkdirSync, writeFileSync } from 'node:fs';
import { bundleEngine, bundleEditor } from '../src/bundle.js';
const out = new URL('../dist/', import.meta.url); mkdirSync(out, { recursive: true });
writeFileSync(new URL('audioforge.js', out), bundleEngine());
writeFileSync(new URL('audioforge-editor.html', out), bundleEditor());
console.log('Built dist/audioforge.js and dist/audioforge-editor.html');
