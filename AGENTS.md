# Making sounds with AudioForge

Guide for an AI. You describe a sound as a JSON recipe, render it, read the measurements, and adjust. The person then edits the layers.

`af` below is short for `node bin/audioforge.js`.

## Loop

1. **Start from what happens.** `af events` lists building blocks (impact, scrape, roll, break, splash, whoosh, blast, step, burn, wind, creak, rattle) and presets. A door slam is a latch, a thud and a rattle:
   ```sh
   af make sounds/slam.json door_slam
   af make sounds/crate.json --part "impact material=hollow wood size=0.6" --part "break material=wood size=0.4 start=0.03"
   ```
   For UI, sci-fi, magic and retro sounds no block fits. Write layers instead, from the closest entry in the cookbook or file in `examples/`.
2. **Turn the physical controls.** `af events impact` lists what a block has.
   ```sh
   af set sounds/slam.json door.size=0.8 door.material=metal perform.force=0.7 space.place=hall space.distance=12
   ```
3. **Render and read.** `af render sounds/slam.json --image` writes the WAV, prints measurements and names problems. Open the PNG (waveform above, spectrogram below) if you can view images.
4. **Steer.** `af tune <file> darker shorter` searches for the change and keeps the rest. Exact goals work too: `--goal brightness=1500 --goal length=0.4`. `af problems <file> --fix` repairs common faults.
5. **Refine by hand.** Edit single layers in the JSON for anything the controls can't do.
6. **Deliver.** `af render <file> -v 6` writes random takes. `af family <file> wood,metal,stone -v 4` makes the same event in other materials.
7. Say what you made and that you judged it from measurements. You have not heard it.

`af taste <folder>` tells you what the person tends to pick. Lean that way when they give no direction.

## Rules

- **Never change, remove or reorder a layer with `"locked": true`.** The person has finished it. The commands above respect this too.
- Change blocks with `af set`, not by editing `parts` in the file: `set` rebuilds the layers and keeps hand edits. `af set <file> --part "rattle material=metal"` adds a block and `--remove rattle` takes one out.
- Read the file again before editing, because the person may have saved changes from the editor. Edit it, don't rewrite it from memory.
- Give each layer one job and a clear `name`. Keep each `id` stable, because it also seeds that layer's randomness.
- A layer with the method `recording` is an AI sound that the person made from a prompt in the app. Don't write one yourself, and leave its `params.file`, `params.seconds` and `ai` alone. Its place, level, pitch, speed, cut, repeats and effects are yours to change.
- Look settings up, don't guess names. `af methods` lists methods and effects, `af methods <name>` every setting of one. Also: `env`, `repeat`, `trim`, `layer`, `mods`, `variation`, `master`, `perform`, `space`.

## Reference

Everything about sounds is written down once, in the skill that also ships with the app:

- `skills/audioforge/SKILL.md`: which block or method for what, how to read the measurements, common moves
- `skills/audioforge/references/recipe.md`: the recipe format, curves, envelopes, trims, levels, loops
- `skills/audioforge/references/cookbook.md`: ready layers for UI, sci-fi, magic, machines and ambience
- `skills/audioforge/references/`: `blocks.md`, `methods.md` and `effects.md` list every setting, as `af events` and `af methods` do

## Working on the code

Run `npm test`. The engine, the command line, the server and Claude's tools have no dependencies. Only `app/` has some, to run and pack the app.

- **Engine:** `src/schema.js` describes every setting once, and the validator, editor, command line and guide all read it. Add a method in `src/methods.js`, an effect in `src/effects.js`, a building block in `src/events.js` or a place in `src/space.js`, and its entry in the schema. Then run `node scripts/skill.js`, which writes `blocks.md`, `methods.md` and `effects.md`.
- **Editor:** `editor/index.html`, `editor/style.css` and the scripts in `editor/js`. `src/bundle.js` lists the scripts in order and joins them into one page, so they share one scope and a top-level name may be used only once. Every change to the recipe goes through `edit()` or `act()` in `state.js`, which also gives undo. The same page runs alone (drafts in the browser), with `serve`, and in the app (`SERVER` and `APP` tell which).
- **Folder of sounds:** only `src/library.js` reads and writes it: versions, deleted sounds, exports. `src/edit.js` applies changes by name and guards locked layers. `src/api.js` is what the page can ask for, for the server and the app alike.
- **Claude's tools:** `mcp/tools.js`, with the text Claude gets first in `mcp/server.js`. `mcp/protocol.js` speaks MCP over stdin and stdout, where nothing else may be printed. The tools tell the running app about changes through `src/link.js`.
- **AI sounds:** `src/ai.js` fetches the engine (audio.cpp) and the model (MOSS-SoundEffect) with checksums, starts the engine and makes tries from a prompt. Its `CATALOG` pins every file. A recording is a WAV named by its content in `.audioforge/media` of the folder of sounds, played by the method `recording` through `src/media.js`. The page's side is `editor/js/ai.js`. `test/fake-moss.js` stands in for the engine, and `test/stand-in.js` for the download site: `AUDIOFORGE_AI_CATALOG=<file>` makes `serve` and the app use such a catalog. The app must work without any assistant, so nothing here may depend on Claude's tools.
- **App:** `app/main.js` is the window, `app/connect.js` adds the tools to Claude, `app/build.js` packs it, `app/installer.nsi` is the installer. `cd app`, `npm ci`, then `npm start` to run it and `npm run smoke` to try a packed one. The version is in `package.json`.
