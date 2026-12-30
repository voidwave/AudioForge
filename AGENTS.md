# Making sounds with AudioForge

Guide for an AI. You write a JSON recipe, render it, read the measurements, and adjust. The person then edits the layers.

## Loop

1. `node bin/audioforge.js methods` lists methods and effects. `methods <name>` lists every setting with its range, default and whether it takes a curve. Also: `env`, `repeat`, `layer`, `mods`, `variation`, `master`. Look settings up, don't guess names.
2. Write `<folder>/<name>.json`. Start from the closest file in `examples/`.
3. `node bin/audioforge.js render <file> --image` checks it, writes the WAV and prints measurements. Open the PNG (waveform above, spectrogram below) if you can view images.
4. Compare the numbers with what the sound should be, change the recipe, repeat. `--only <layer>` hears one layer. `compare a.wav b.json` puts two sounds side by side.
5. Say what you made and that you judged it from measurements. You have not heard it.

## Rules

- **Never change, remove or reorder a layer with `"locked": true`.** The person has finished it.
- Read the file again before editing, because the person may have saved changes from the editor. Edit it, don't rewrite it from memory.
- Give each layer one job and a clear `name`. Keep each `id` stable, because it also seeds that layer's randomness.
- Two to five layers is usual: a transient (first 30 ms), a body, and a tail or texture.

## Recipe

```json
{
  "format": "audioforge/1",
  "name": "zap",
  "seed": 1,
  "layers": [
    {
      "id": "beam", "name": "Beam sweep", "method": "osc",
      "gain": -3, "pan": 0, "start": 0, "pitch": 0,
      "params": { "wave": "saw", "freq": { "curve": "exp", "points": [[0, 2600], [0.28, 160]] } },
      "env": { "attack": 0.002, "hold": 0.03, "decay": 0.28 },
      "effects": [{ "type": "drive", "amount": 8 }],
      "mods": [{ "param": "freq", "wave": "sine", "rate": 30, "depth": 0.05 }],
      "repeat": { "count": 1, "interval": 0.1 }
    }
  ],
  "master": { "effects": [{ "type": "reverb", "decay": 0.4, "mix": 0.15 }], "normalize": "peak", "target": -1 },
  "variation": { "pitch": 1, "gain": 1.5 }
}
```

- Anything left out uses its default.
- **Curves** replace a number with `points` of `[seconds, value]`, counted from the start of the layer. `curve` is `exp` (best for Hz), `linear`, `smooth` or `hold`. Only settings marked `[curve]` accept one.
- **Envelope** sets the length: attack + hold + decay. With `sustain` above 0, `sustainTime` and `release` follow. Methods that ring by themselves (`modal`, `physical`, `additive`) need enough `hold` to be heard fully.
- **Levels:** every layer is brought to the same peak before its effects, so `gain` is directly its peak in dB. The master then sets the final level.
- **Order:** method, envelope, repeat, reverse, layer effects, gain and pan, then master effects.
- Also per layer: `mute`, `solo`, `reverse`. Any effect: `bypass`. For your own comments: `notes`.
- A `granular` layer can use another layer as material: `"source": "layer", "sourceLayer": "<id>"`. Mute the source to hear only the grains.
- **Loops:** set `master.duration`, `master.loop: true` and `master.crossfade`. Give each layer `attack: 0` and a `hold` longer than duration + crossfade.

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

These figures are starting points, not rules.

## Common moves

- More punch: a 5 to 20 ms noise or modal transient, `transient` with attack up, or a fast downward pitch curve on a sine.
- Bigger: lower `pitch`, longer decay, a sine sub layer falling to 35 to 60 Hz, reverb.
- Less synthetic: small `irregular` or `jitter`, a quiet noise layer, a random wobble on cutoff.
- Harsh: lower `cutoff`, `brightness` or FM `index`; use `drive` with `soft`.
- Variety for a repeated sound: set `variation`, then render with `-v 6`.

## Working on the code

`src/schema.js` describes every setting once, and the validator, editor and `methods` command all read it. Add a method in `src/methods.js` or an effect in `src/effects.js`, and its entry in the schema. Run `npm test`. No dependencies.
