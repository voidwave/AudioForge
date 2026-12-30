// Puts the tools, the skill and the starting prompts together and serves them.
import { readFileSync } from 'node:fs';
import { ask, me } from '../src/link.js';
import { files, skills } from './guide.js';
import { serveMcp } from './protocol.js';
import { tools } from './tools.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
export const info = { name: 'audioforge', title: 'AudioForge', version, description: 'Makes and edits layered game sound effects on this computer.' };
export const instructions = `AudioForge makes sound effects from code on this computer. A sound is a recipe: building blocks (impact, scrape, roll, break, splash, whoosh, blast, step, burn, wind, creak, rattle) and layers, rendered to WAV. The person hears and edits the same sounds in the AudioForge app.

Before the first sound in a conversation, call guide. It explains what the app can do, the way of working, and how to read measurements. Call guide with names (impact, fm, reverb, space, cookbook) instead of guessing settings.

- Start from what physically happens: make_sound with a preset or blocks. For UI, sci-fi, magic and retro sounds write layers, starting from the cookbook.
- Every result has measurements, likely problems and a picture. Check them, then use change_sound for exact edits or tune_sound for words like darker or punchier.
- You can't hear. Say that you judged a sound from measurements, use open_in_app with play so the person can listen, and let their ear decide.
- Layers the person locked stay as they are. Read a sound again before you change single layers, because they may have edited it.
- export_wav writes the files for a game, with random takes for sounds that repeat.`;
export const prompts = [
  { name: 'new_sound', title: 'Make a sound', description: 'Makes one sound effect and opens it in AudioForge.', arguments: [{ name: 'what', title: 'What should it sound like?', description: 'For example: a heavy crypt door slamming shut in a stone hall', required: true }], text: ({ what }) => `Make this sound effect with AudioForge: ${what}\n\nCall guide first. Build it, check the measurements and the picture, fix what does not fit, then open it in the app and play it for me.` },
  { name: 'sound_set', title: 'Make a set of sounds', description: 'Plans and makes several matching sounds for a game.', arguments: [{ name: 'what', title: 'What are the sounds for?', description: 'For example: a small dungeon crawler with doors, chests, footsteps and three weapons', required: true }], text: ({ what }) => `Make a set of matching sound effects with AudioForge for this: ${what}\n\nCall guide first. List the sounds you plan in a few words each, then make them. Keep their loudness and space consistent. At the end, tell me what to listen for and ask whether to export them as WAV files.` },
  { name: 'review_sounds', title: 'Check my sounds', description: 'Looks through the folder for problems and uneven loudness.', arguments: [], text: () => 'Look through my AudioForge sounds with list_sounds and measure_sound. Tell me which ones have problems or are much louder or quieter than the others, and what you would change. Don\'t change anything until I say so.' },
];
/** Names the program on the other side, for the person: "claude-ai" and its relatives are all Claude. */
const nameOf = ({ name, title }) => (/claude-code/i.test(name) ? 'Claude Code' : /claude|anthropic|agent-mode/i.test(name) ? 'Claude' : `${title || name}`.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim().slice(0, 40) || 'An AI');
const hello = (client) => { me.who = nameOf(client); ask({ do: 'hello' }); };
export const start = (streams) => serveMcp({ info, instructions, tools, prompts, files, skills, hello }, streams);
