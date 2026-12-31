// A folder of sounds: one recipe per .json file. Everything that reads or writes it goes through here, so nothing is ever lost:
// earlier versions are kept, deleted sounds are only moved aside, and a file that someone else changed is never overwritten.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync, renameSync, rmSync, utimesSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { media } from './media.js';
import { validateRecipe } from './recipe.js';
import { decodeWav } from './wav.js';

const oops = (code, text) => Object.assign(new Error(text), { code });
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i; // Windows keeps these for itself
/** What is wrong with a name for a sound, or '' if it is fine. */
export const nameProblem = (n) => (typeof n !== 'string' || !/^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_ .-]{0,99}$/u.test(n) || n.includes('..') || /[ .]$/.test(n) ? 'Use letters, numbers, spaces, dots, dashes and underscores in names.' : RESERVED.test(n) ? `Windows does not allow the name "${n}".` : '');
/** Turns any text into a name that works. */
export const cleanName = (s, or = 'sound') => { const n = String(s).normalize('NFC').replace(/[^\p{L}\p{M}\p{N}_ .-]+/gu, '_').replace(/\.{2,}/g, '.').replace(/^[^\p{L}\p{N}_]+/u, '').slice(0, 80).replace(/[ .]+$/, '') || or; return RESERVED.test(n) ? `_${n}` : n; };

const wait = (ms) => { const t = Date.now() + ms; while (Date.now() < t); };
/** Writes a whole file or nothing. Another program may hold the old one for a moment (virus scanner, cloud sync), so it tries again. */
export function put(file, data) {
  mkdirSync(dirname(file), { recursive: true }); const tmp = `${file}.${process.pid}.tmp`; writeFileSync(tmp, data);
  for (let i = 1; ; i++) try { renameSync(tmp, file); return; } catch (e) { if (i > 5) { try { writeFileSync(file, data); return; } catch { throw e; } finally { rmSync(tmp, { force: true }); } } wait(i * 15); }
}
const json = (file, or = null) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return or; } };
const KEEP = 40, SITTING = 120000; // versions of each sound, and how long edits in the app count as one version

// Recordings, such as the sounds MOSS makes: WAV files in .audioforge/media, each named by its content. A layer plays one by that name.
const MEDIA = /^[a-f0-9]{16,64}$/, SHELF = /^[a-z0-9]{6,40}$/, ASIDE = 7 * 864e5, folders = new Set();
const TRY = { id: 'string', at: 'number', seconds: 'number', prompt: 'string', negative: 'string', steps: 'number', guidance: 'number', shift: 'number', seed: 'number', suffix: 'boolean', took: 'number', engine: 'string', model: 'string' };
/** What is kept about a try: only these, so nothing else gets into the folder through the page. */
const tidyTry = (e) => Object.fromEntries(Object.entries(TRY).filter(([k, t]) => typeof e?.[k] === t && (t !== 'number' || Number.isFinite(e[k]))).map(([k, t]) => [k, t === 'string' ? e[k].slice(0, 2000) : e[k]]));
const spots = (dir, id) => [join(dir, '.audioforge', 'media', `${id}.wav`), join(dir, '.audioforge', 'media', 'aside', `${id}.wav`)];
/** Lets the recipes of this folder find their recordings when they are rendered. */
export function recordingsIn(dir) { dir = resolve(dir); folders.delete(dir); folders.add(dir); return dir; }
media.source((id) => { if (!MEDIA.test(id)) return null; for (const dir of [...folders].reverse()) for (const f of spots(dir, id)) if (existsSync(f)) return decodeWav(readFileSync(f)); return null; });

export function openLibrary(dir) {
  dir = recordingsIn(dir); const own = (...p) => join(dir, '.audioforge', ...p), version = (f) => String(statSync(f).mtimeMs);
  const file = (n) => { const bad = nameProblem(n); if (bad) throw oops(400, bad); return join(dir, `${n}.json`); }, has = (n) => existsSync(file(n));
  const story = (n) => { const d = own('history', n); return existsSync(d) ? readdirSync(d).filter((f) => /^\d+\.json$/.test(f)).map((f) => +f.slice(0, -5)).sort((a, b) => a - b) : []; }; // times of the versions, oldest first
  const past = (n, id) => json(own('history', n, `${id}.json`));
  function remember(n, text, by, what) {
    const all = story(n), last = all.at(-1), was = last && past(n, last); if (was?.text === text) return;
    const now = Math.max(Date.now(), (last || 0) + 1), same = was && by === 'app' && was.by === 'app' && !what && !was.what && now - (was.since || last) < SITTING;
    put(own('history', n, `${now}.json`), JSON.stringify({ by, what: what || undefined, since: same ? was.since || last : undefined, text })); if (same) rmSync(own('history', n, `${last}.json`), { force: true });
    for (const id of all.slice(0, Math.max(0, all.length + 1 - KEEP))) rmSync(own('history', n, `${id}.json`), { force: true });
  }
  /** Which of these recordings a sound still plays: now, in an earlier version or in a deleted sound. One that waits among the tries of a layer counts too. */
  function used(ids) {
    const found = new Set(), look = (f) => { let t; try { t = readFileSync(f, 'utf8'); } catch { return; } for (const id of ids) if (t.includes(id)) found.add(id); };
    const walk = (d, deep) => { let all; try { all = readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of all) { if (found.size === ids.length) return; if (e.isDirectory()) { if (deep) walk(join(d, e.name), deep - 1); } else if (e.name.endsWith('.json')) look(join(d, e.name)); } };
    walk(dir, 0); walk(own('history'), 1); walk(own('deleted'), 1); walk(own('tries'), 0); return found;
  }
  /** Brings a recording back that was set aside, because something plays it again. */
  const back = (id) => { const [f, aside] = spots(dir, id); if (!existsSync(f) && existsSync(aside)) try { renameSync(aside, f); } catch { /* it still plays from where it is */ } };
  const shelf = (s) => { if (!SHELF.test(s || '')) throw oops(400, 'That is not the name of a shelf of tries.'); return own('tries', `${s}.json`); };
  const lib = {
    dir,
    /** [{ name, version }] in order of name. */
    list() { return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json') && !nameProblem(f.slice(0, -5))).sort().map((f) => { try { return { name: f.slice(0, -5), version: version(join(dir, f)) }; } catch { return null; } }).filter(Boolean) : []; },
    has,
    read(n) { const f = file(n); if (!existsSync(f)) throw oops(404, `There is no sound called "${n}".`); return { text: readFileSync(f, 'utf8'), version: version(f) }; },
    /** Saves a recipe text. base: the version it was made from ('' for a new sound), or undefined to save in any case. by: 'app' for the person, otherwise the name of the program, such as 'Claude'. what: a few words about the change. */
    write(n, text, { base, by = 'app', what = '' } = {}) {
      const f = file(n), check = validateRecipe(JSON.parse(text)); if (check.errors.length) throw oops(400, check.errors[0]);
      try { mkdirSync(dir, { recursive: true }); } catch { throw oops(500, `The folder ${dir} can't be reached. Connect its drive, or choose another folder in the menu of AudioForge.`); }
      const old = existsSync(f) ? readFileSync(f, 'utf8') : null; if (base !== undefined && (old === null ? '' : version(f)) !== base) throw oops(409, 'The file changed on disk.');
      if (old === text) return version(f); if (old !== null) remember(n, old, 'file', ''); // someone may have changed it without us
      for (const [, id] of text.matchAll(/"file":\s*"([a-f0-9]{16,64})"/g)) back(id);
      put(f, text); remember(n, text, by, what); return version(f);
    },
    /** Moved aside, never erased. */
    remove(n) { const f = file(n), t = Date.now(); if (!existsSync(f)) throw oops(404, `There is no sound called "${n}".`); mkdirSync(own('deleted'), { recursive: true }); renameSync(f, own('deleted', `${n}-${t}.json`)); if (existsSync(own('history', n))) renameSync(own('history', n), own('deleted', `${n}-${t}`)); },
    /** Brings back the sound of this name that was deleted last. */
    undelete(n) {
      if (has(n)) throw oops(409, `There is a sound called "${n}" already.`); const t = existsSync(own('deleted')) ? Math.max(0, ...readdirSync(own('deleted')).filter((f) => f.startsWith(`${n}-`) && /^\d+\.json$/.test(f.slice(n.length + 1))).map((f) => +f.slice(n.length + 1, -5))) : 0; if (!t) throw oops(404, `There is no deleted sound called "${n}".`);
      renameSync(own('deleted', `${n}-${t}.json`), file(n)); if (existsSync(own('deleted', `${n}-${t}`))) { rmSync(own('history', n), { recursive: true, force: true }); mkdirSync(own('history'), { recursive: true }); renameSync(own('deleted', `${n}-${t}`), own('history', n)); }
    },
    rename(n, to) {
      const a = file(n), b = file(to); if (!existsSync(a)) throw oops(404, `There is no sound called "${n}".`); if (n === to) return; if (existsSync(b) && n.toLowerCase() !== to.toLowerCase()) throw oops(409, `There is a sound called "${to}" already.`);
      const r = json(a); if (!r) throw oops(400, `"${n}" is not a valid recipe.`); renameSync(a, b); const text = readFileSync(b, 'utf8').replace(/^(\{\s*(?:"format":\s*"[^"]*",\s*)?"name":\s*)"(?:[^"\\]|\\.)*"/, (_, x) => x + JSON.stringify(to)); put(b, text);
      if (existsSync(own('history', n))) { if (n.toLowerCase() !== to.toLowerCase()) rmSync(own('history', to), { recursive: true, force: true }); renameSync(own('history', n), own('history', to)); }
    },
    /** Earlier versions, newest first: [{ id, by, what, now }]. id is also its time. now: it is what the file holds. */
    versions(n) { const text = lib.read(n).text; let found = false; return story(n).reverse().map((id) => { const v = past(n, id); if (!v) return null; const now = !found && v.text === text; found ||= now; return { id, by: v.by, what: v.what || '', now }; }).filter(Boolean); },
    version(n, id) { const v = past(n, Number(id)); if (!v) throw oops(404, `"${n}" has no such version.`); return v; },
    /** Goes back to an earlier version. The one that is replaced stays in the list. */
    restore(n, id, by = 'app') { const v = lib.version(n, id); return lib.write(n, v.text, { by, what: `Went back to the version of ${new Date(+id).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` }); },
    taste: () => json(own('taste.json')),
    setTaste(t) { if (!Number.isFinite(t?.picks) || Object.values(t.lean || {}).some((v) => !Number.isFinite(v))) throw oops(400, 'Bad taste data.'); put(own('taste.json'), JSON.stringify(t, null, 2)); },
    /** Writes a WAV file such as "door.wav" or "door_layers/ring.wav". A file that AudioForge did not make, or that was changed since, is only replaced when asked to. */
    export(name, bytes, { folder = join(dir, 'wav'), replace = false } = {}) {
      if (!isAbsolute(folder)) throw oops(400, 'The export folder must be a full path.'); const parts = name.split('/'); if (parts.length > 2 || !/\.wav$/i.test(name) || parts.some((p) => nameProblem(p))) throw oops(400, 'Bad file name.');
      const f = join(folder, ...parts), key = process.platform === 'win32' ? f.toLowerCase() : f, log = json(own('exports.json'), {}), mark = () => { const s = statSync(f); return `${s.size} ${Math.round(s.mtimeMs)}`; };
      if (existsSync(f) && !replace && log[key] !== mark()) throw oops(409, `${f} exists already and was not made by AudioForge.`);
      put(f, bytes); delete log[key]; log[key] = mark(); put(own('exports.json'), JSON.stringify(Object.fromEntries(Object.entries(log).slice(-3000)))); return f;
    },
    media: {
      /** Keeps a WAV file under the name of its content and says what it is: { id, seconds, sampleRate }. The same sound twice is kept once. */
      put(bytes) {
        let a; try { a = decodeWav(bytes); } catch (e) { throw oops(400, e.message); } if (!a.left.length || !(a.sampleRate >= 4000 && a.sampleRate <= 384000)) throw oops(400, 'The recording is empty.');
        const id = createHash('sha256').update(bytes).digest('hex').slice(0, 32), f = spots(dir, id)[0]; back(id); if (!existsSync(f)) put(f, bytes); return { id, seconds: a.left.length / a.sampleRate, sampleRate: a.sampleRate };
      },
      /** Where the recording is, or null. */
      file: (id) => (MEDIA.test(id || '') && spots(dir, id).find(existsSync)) || null,
      has: (id) => !!lib.media.file(id),
      read(id) { const f = lib.media.file(id); if (!f) throw oops(404, 'That recording is not in the folder of sounds.'); return readFileSync(f); },
    },
    /** The tries of one layer, oldest first: [{ id, at, seconds, prompt, ... }]. id names the recording. */
    tries(s) { const all = json(shelf(s), {})?.tries; return Array.isArray(all) ? all.filter((t) => MEDIA.test(t?.id || '')) : []; },
    /** Puts a recording among the tries of a layer, with how it was made. */
    addTry(s, entry) {
      const f = shelf(s), e = tidyTry(entry); if (!lib.media.has(e.id)) throw oops(400, 'That recording is not in the folder of sounds.'); back(e.id); // a try that was deleted comes back with its recording
      const all = [...lib.tries(s).filter((t) => t.id !== e.id), { ...e, at: e.at > 0 ? e.at : Date.now() }].sort((x, y) => (x.at || 0) - (y.at || 0)); put(f, JSON.stringify({ tries: all })); return all;
    },
    /** Takes a try away. Its recording is set aside, unless a sound still plays it, and erased a week later if nothing asked for it again. */
    removeTry(s, id) {
      const all = lib.tries(s), rest = all.filter((t) => t.id !== id); if (rest.length === all.length) throw oops(404, 'There is no such try.'); put(shelf(s), JSON.stringify({ tries: rest }));
      const [f, aside] = spots(dir, id); if (existsSync(f) && !used([id]).has(id)) try { mkdirSync(dirname(aside), { recursive: true }); renameSync(f, aside); const now = new Date(); utimesSync(aside, now, now); } catch { /* then it stays */ }
      return rest;
    },
    /** Erases the recordings that were set aside long enough ago. Returns how many. */
    tidy(now = Date.now()) {
      const d = own('media', 'aside'); let old; try { old = readdirSync(d).filter((f) => MEDIA.test(f.slice(0, -4)) && f.endsWith('.wav') && now - statSync(join(d, f)).mtimeMs > ASIDE).map((f) => f.slice(0, -4)); } catch { return 0; }
      const keep = old.length ? used(old) : new Set(); let n = 0; for (const id of old) if (keep.has(id)) back(id); else try { rmSync(join(d, `${id}.wav`)); n++; } catch { /* next time */ }
      return n;
    },
  };
  return lib;
}
