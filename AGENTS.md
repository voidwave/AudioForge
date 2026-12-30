# Making sounds with AudioForge

Guide for an AI. You describe a sound as a JSON recipe, render it, read the measurements, and adjust. The person then edits the layers.

`af` below is short for `node bin/audioforge.js`.

## Loop

1. **Start from what happens.** `af events` lists building blocks (impact, scrape, roll, break, splash, whoosh, blast, step, burn, wind, creak, rattle) and presets. A door slam is a latch, a thud and a rattle:
   ```sh
   af make sounds/slam.json door_slam
   af make sounds/crate.json --part "impact material=hollow wood size=0.6" --part "break material=wood size=0.4 start=0.03"
   ```
   For UI, sci-fi, magic and retro sounds no block fits. Write layers instead, from the closest file in `examples/`.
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
- Look settings up, don't guess names. `af methods` lists methods and effects, `af methods <name>` every setting of one. Also: `env`, `repeat`, `trim`, `layer`, `mods`, `variation`, `master`, `perform`, `space`.

## Recipe

```json
{
  "format": "audioforge/1",
  "name": "zap",
  "seed": 1,
  "layers": [
    {
      "id": "beam", "name": "Beam sweep", "method": "osc",
      "gain": -3, "pan": 0, "start": 0, "pitch": 0, "link": 1,
      "params": { "wave": "saw", "freq": { "curve": "exp", "points": [[0, 2600], [0.28, 160]] } },
      "env": { "attack": 0.002, "hold": 0.03, "decay": 0.28 },
      "effects": [{ "type": "drive", "amount": 8 }],
      "mods": [{ "param": "freq", "wave": "sine", "rate": 30, "depth": 0.05 }],
      "repeat": { "count": 1, "interval": 0.1 }
    }
  ],
  "perform": { "force": 0.5, "size": 0.5, "natural": 0.3 },
  "space": { "place": "room", "distance": 3 },
  "master": { "effects": [], "normalize": "peak", "target": -1 },
  "variation": { "pitch": 1, "gain": 1.5, "force": 0.12 }
}
```

- Anything left out uses its default.
- **Perform** changes every layer at once. `force` makes a hit louder, brighter and longer, or gentler. `size` makes it lower and slower, or higher and quicker. 0.5 changes nothing. `natural` adds small drifts in pitch, timing and level. A layer's `link` sets how much it follows force: 0 ignores it.
- **Space** adds a real place: early echoes from its shape, a matching tail, air dulling with `distance` in metres, and `wall` for sounds heard through one. Prefer it to a `reverb` effect.
- **Curves** replace a number with `points` of `[seconds, value]`, counted from the start of the layer before any cut. `curve` is `exp` (best for Hz), `linear`, `smooth` or `hold`. Only settings marked `[curve]` accept one.
- **Envelope** sets the length: attack + hold + decay. With `sustain` above 0, `sustainTime` and `release` follow. Methods that ring by themselves (`modal`, `physical`, `additive`) need enough `hold` to be heard fully.
- **Trim** plays only a piece of a layer, like the edges and fades of a clip: `"trim": { "from": 0.1, "to": 0.8, "fadeOut": 0.05 }`, in seconds of the uncut sound with all its repeats. Pitch, level and hits stay exactly the same. When you raise `from`, raise `start` by as much to keep the rest in place. To change how long each hit rings, use the envelope instead.
- **Mods** wobble one setting. `"param": "level"` wobbles the loudness, for gusts and flicker.
- **Levels:** every layer is brought to the same peak before its effects, so `gain` is directly its peak in dB. The master then sets the final level. It is worked out before cuts, so a cut never makes the rest louder. If cuts took away the loudest part, `master.afterCuts: true` brings the level back up. A solo is as loud as the layer is in the mix.
- **Order:** method, envelope, repeat, cut, reverse, fades, layer effects, gain and pan, then space, then master effects.
- Also per layer: `mute`, `solo`, `reverse`. Any effect: `bypass`. For your own comments: `notes`.
- A `granular` layer can use another layer as material: `"source": "layer", "sourceLayer": "<id>"`. Mute the source to hear only the grains.
- **Loops:** set `master.duration`, `master.loop: true` and `master.crossfade`. Blocks adapt by themselves. Give layers you write `attack: 0` and a `hold` longer than duration + crossfade.
- Two to five layers is usual for a hand-written sound: a transient (first 30 ms), a body, and a tail or texture.

## Reading the measurements

| Measurement | Use |
| --- | --- |
| `peak at` | Impacts and UI should peak within about 10 ms. Later feels sluggish. |
| `-20 dB by` | How long the sound feels. UI under 0.1 s, hits 0.1 to 0.4 s, explosions 1 s or more. |
| `brightness` | Average frequency. Roughly: thuds under 1 kHz, hits 2 to 5 kHz, glass and sparks above 5 kHz. |
| `noisiness` | 0 is a clear tone, 1 is hiss. |
| `energy` | Balance by band. Nearly all sub and bass is lost on phones. |
| `loudness vs mix` | A layer 20 dB or more below the mix is hard to hear. |
| `loudness` | Compare sounds in one game. `normalize: "loudness"` with a shared `target` evens them out. |
| `problem` | A likely fault and its fix. Ignore it when the sound is meant to be that way. |

These figures are starting points, not rules. `--only <layer>` measures one layer. `af compare a.wav b.json` puts two sounds side by side.

## Common moves

- More punch: a 5 to 20 ms noise or modal transient, `transient` with attack up, or a fast downward pitch curve on a sine.
- Bigger: raise `perform.size`, add a sine sub layer falling to 35 to 60 Hz.
- Less synthetic: `perform.natural` around 0.4, `irregular` or `jitter`, a quiet noise layer, a place.
- Harsh: lower `cutoff`, `brightness` or FM `index`; use `drive` with `soft`.
- Variety for a repeated sound: set `variation`, then render with `-v 6`.

## Working on the code

`src/schema.js` describes every setting once, and the validator, editor and `methods` command all read it. Add a method in `src/methods.js`, an effect in `src/effects.js`, a building block in `src/events.js` or a place in `src/space.js`, and its entry in the schema. Run `npm test`. No dependencies.

The editor is `editor/index.html`, `editor/style.css` and the scripts in `editor/js`. `src/bundle.js` lists the scripts in order and joins them into one page, so they share one scope and a top-level name may be used only once. Every change to the recipe goes through `edit()` or `act()` in `state.js`, which also gives undo.
