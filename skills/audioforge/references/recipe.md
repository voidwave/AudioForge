# The recipe format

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

Anything left out uses its default. Sounds made from blocks also have `parts`: the blocks with their controls. Change those as `door.size` and the layers follow.

- **Perform** changes every layer at once. `force` makes a hit louder, brighter and longer, or gentler. `size` makes it lower and slower, or higher and quicker. 0.5 changes nothing. `natural` adds small drifts in pitch, timing and level. A layer's `link` sets how much it follows force: 0 ignores it.
- **Space** adds a real place: early echoes from its shape, a matching tail, air dulling with `distance` in metres, and `wall` for sounds heard through one. Prefer it to a `reverb` effect.
- **Curves** replace a number with `points` of `[seconds, value]`, counted from the start of the layer before any cut. `curve` is `exp` (best for Hz), `linear`, `smooth` or `hold`. Only settings that take a curve accept one.
- **Envelope** sets the length: attack + hold + decay. With `sustain` above 0, `sustainTime` and `release` follow. Methods that ring by themselves (`modal`, `physical`, `additive`) need enough `hold` to be heard fully.
- **Trim** plays only a piece of a layer, like the edges and fades of a clip: `"trim": { "from": 0.1, "to": 0.8, "fadeOut": 0.05 }`, in seconds of the uncut sound with all its repeats. Pitch, level and hits stay exactly the same. When you raise `from`, raise `start` by as much to keep the rest in place. To change how long each hit rings, use the envelope instead.
- **Mods** wobble one setting that takes a curve. `"param": "level"` wobbles the loudness, for gusts and flicker.
- **Repeat** plays a layer several times: `count`, `interval`, `speedup` for bounces, `pitchStep` and `gainStep` per hit, `jitter` for human timing.
- **Levels:** every layer is brought to the same peak before its effects, so `gain` is directly its peak in dB. The master then sets the final level. It is worked out before cuts, so a cut never makes the rest louder. If cuts took away the loudest part, `master.afterCuts: true` brings the level back up.
- **Order:** method, envelope, repeat, cut, reverse, fades, layer effects, gain and pan, then space, then master effects.
- Also per layer: `mute`, `solo`, `reverse`, `notes`. Any effect: `bypass`.
- **A layer from a layer:** `granular` can chop up another one: `"source": "layer", "sourceLayer": "<id>"`. Mute the source to hear only the grains.
- **Loops:** set `master.duration`, `master.loop: true` and `master.crossfade`. Blocks adapt by themselves. Give layers you write `attack: 0` and a `hold` longer than duration + crossfade. For ambience, `master.normalize: "loudness"` with a `target` near -22 fits under other sounds.
- **Random takes** differ by `variation`: pitch in semitones, force, level per layer, timing.
- **Ids** also seed a layer's randomness, so keep them. `seed` changes the random details of the whole sound.
- **AI sounds:** a layer with `"method": "recording"` plays a sound that the AI model MOSS made from the person's prompt, in the app. `params.file` names the recording in their folder of sounds and `params.seconds` is its length. `ai` holds the prompt and its settings. Leave those three alone. `params.speed` plays it faster and higher or slower and lower, and `pitch` does the same in semitones. It has no envelope. Its `trim.from` and `trim.to` are seconds of the recording itself, and with `repeat` every hit plays that same piece. Its sounds are where they are in the recording, so read the picture before you cut. `perform.force` changes its level and `perform.size` its speed, and nothing else reaches into it.
- `locked` layers are the person's. Never change, remove or reorder them.
