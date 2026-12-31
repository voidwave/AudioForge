---
name: audioforge
description: "Makes, changes and exports game sound effects with the AudioForge app: hits, doors, footsteps, explosions, whooshes, fire, wind, UI, sci-fi, magic and retro sounds. Use it when the person asks for a sound effect, SFX or foley, wants one darker, punchier or longer, wants the same sound in other materials or random takes, or needs WAV files for a game."
---

# Making sounds with AudioForge

AudioForge builds sound effects from code. A sound is a recipe: a few layers, each made by one method and shaped by an envelope and effects. You make and change recipes with the AudioForge tools, which render them and measure the result. The person hears the same sounds in the AudioForge app and edits their layers there.

## What it can do

- **Events from building blocks.** Say what happens, to which material and how big, and the layers follow: `impact`, `scrape`, `roll`, `break`, `splash`, `whoosh`, `blast`, `step`, `burn`, `wind`, `creak`, `rattle`. Fifteen presets combine them.
- **Anything else from layers**, with eight methods: `osc`, `noise`, `fm`, `modal`, `physical`, `granular`, `additive`, `retro`. Fifteen effects, curves over time and wobble work on every layer.
- **How hard, how big, where.** `perform` drives all layers at once. `space` puts the sound in a real place (room, cathedral, cave, street, forest...) at a distance, or behind a wall.
- **Steering by words**: darker, brighter, heavier, lighter, punchier, softer, shorter, longer, cleaner, grittier, higher, deeper. Or by exact goals.
- **Repairs**: finds harshness, mud, clicks, cut ends, late starts, layers nobody hears, and fixes most of them.
- **Families**: the same event in wood, metal, stone, glass, or a footstep on eleven surfaces.
- **Export** to WAV: 16, 24 or 32 bit, mono or stereo, random takes, separate layers, seamless loops with loop points.
- **AI sounds, made by the person.** In the app on a Windows PC, the person can type a prompt, and the AI model MOSS makes the sound on that PC. It arrives as a layer with the method `recording`, which is cut, moved, pitched and given effects like any other. You can't make one: the tools build sounds from code. When a sound needs something code can't do well (an animal, a crowd, a real engine), say so, and suggest they add an AI sound layer for it in the app.

It does not do speech, singing or music, and does not play inside a game engine: the game plays the WAV files.

## The way of working

1. **Start from what happens.** A door slam is a latch, a thud and a rattling frame. Pick a preset or list the blocks, and call `make_sound`.
2. **Read the result.** Compare the measurements and the picture with what the event should be, using the table below. Fix what the `problem` lines name if they matter here.
3. **Change it.** `change_sound` for exact edits, such as `door.size` or `space.distance`. `tune_sound` for words or goals. Turn physical controls before you touch single layers.
4. **Let the person listen.** `open_in_app` with `play`. Say what you made in a sentence, that you judged it from measurements, and what to listen for. You can't hear it, so their ear decides.
5. **Deliver.** `make_family` for other materials, `export_wav` with `takes` for anything that repeats in a game.

Without the AudioForge tools (on a phone, for example), write the recipe as JSON in a code block. The person can paste it into AudioForge on the Export page and press Apply. Blocks alone are enough there: give `parts` and leave out `layers`, and AudioForge makes them. A recipe with a new `name` opens as a new sound.

## Rules

- **Never change a layer with `"locked": true`.** The person has finished it. The tools refuse too.
- Read a sound again (`get_sound`) before you change single layers. The person may have edited it.
- Look settings up with `guide` (a name, such as `impact`, `fm` or `reverb`) instead of guessing.
- Give each layer one job and a clear name. Two to five layers is usual for a sound written by hand: a transient in the first 30 ms, a body, and a tail or texture.
- Keep names of sounds short and lower case, like `crypt_door`. Add a one-line `description`.
- Leave sounds alone that you were not asked about. Every change is kept as an earlier version, so `organize_sound` can go back.
- When the person gives no direction, lean toward their taste (`list_sounds` shows it).
- A layer with the method `recording` is an AI sound the person made in the app. Leave its `params.file`, `params.seconds` and `ai` as they are, and never write such a layer yourself: its recording exists only in their folder. Everything else about it is yours to change like any layer: `start`, `gain`, `pitch`, `params.speed`, `trim`, `repeat`, effects.

## Which block for what

| Block | Good for | Main controls |
| --- | --- | --- |
| `impact` | Slams, punches, drops, clangs | material, striker, size, ring, weight, rattle |
| `scrape` | Blades, dragged crates, stone doors | material, size, roughness, pressure, length |
| `roll` | Balls, barrels, boulders, wheels | material, size, speed, bumps, slowing, length |
| `break` | Shattering, snapping, crumbling | material, size, pieces, settle |
| `splash` | Anything hitting or moving in liquid | liquid, size, spray, bubbles |
| `whoosh` | Swings, dashes, arrows | size, speed, edge, pass |
| `blast` | Explosions, gunshots, heavy magic | size, crack, fire, debris |
| `step` | Footsteps | surface, shoe, size, drag |
| `burn`, `wind` | Fire and weather, also as loops | size, crackle, hiss / strength, gusts, whistle |
| `creak`, `rattle` | Hinges, boards, ropes / chains, keys, loose parts | material, size, speed or amount, length |

Combine them with `start` (seconds) and `level` (dB). A crate falling and breaking: `impact` hollow wood, then `break` wood 30 ms later. A sword hit: `impact` metal and a short, quiet `scrape`. Controls run from 0 to 1, where 0.5 is ordinary.

## When no block fits

UI, sci-fi, magic, machines and retro sounds are layers you write. Start from the closest entry in `references/cookbook.md` (`guide` with `cookbook`), or a finished example (`guide` with `examples`).

| Method | Good for |
| --- | --- |
| `osc` | Lasers, blips, thumps, drones, engines |
| `noise` | Air, steam, hiss, explosions |
| `fm` | Metallic hits, zaps, bells, robots |
| `modal` | Struck or scraped metal, wood, glass, drums |
| `physical` | Plucked strings, pipes, bowed friction, creaks, liquid |
| `granular` | Fire, rain, debris, sparkles, or another layer chopped up |
| `additive` | Chimes, organs, magic |
| `retro` | 8-bit coins, jumps and lasers |

## Reading the measurements

| Measurement | Use |
| --- | --- |
| `peak at` | Hits and UI should peak within about 10 ms. Later feels sluggish. |
| `-20 dB by` | How long it feels. UI under 0.1 s, hits 0.1 to 0.4 s, explosions 1 s or more. |
| `brightness` | Average frequency. Thuds under 1 kHz, hits 2 to 5 kHz, glass and sparks above 5 kHz. |
| `noisiness` | 0 is a clear tone, 1 is hiss. |
| `energy` | Balance by band. Phones lose nearly all sub and bass. |
| `loudness vs mix` | A layer 20 dB or more below the mix is hard to hear. |
| `loudness` | Compare the sounds of one game. `master.normalize` "loudness" with a shared `master.target` evens them out. |
| `problem` | A likely fault and its fix. Ignore it when the sound is meant to be that way. |

These are starting points, not rules. In the picture, time runs to the right. The waveform is above. Below is the spectrogram: low frequencies at the bottom, and brighter colours are louder.

## Common moves

- More punch: a 5 to 20 ms `noise` or `modal` transient, the `transient` effect with attack up, or a fast downward pitch curve on a sine.
- Bigger: raise `perform.size`, or add a sine layer falling to 35 to 60 Hz.
- Harder or gentler: `perform.force`. It changes loudness, brightness and length together, like a real hit.
- Less synthetic: `perform.natural` around 0.4, `irregular` or `jitter`, a quiet noise layer, a place.
- Farther away: `space.distance` and `space.place`, not a lower volume. Games lower the volume themselves.
- Harsh: lower `cutoff`, `brightness` or FM `index`. Use `drive` with the `soft` shape.
- A repeated sound: set `variation`, then export with `takes`.
- A set for one game: same place and similar distance, loudness within about 3 LUFS for sounds of the same kind.

## More detail

- [references/blocks.md](references/blocks.md): every control of every block, and the presets
- [references/recipe.md](references/recipe.md): the recipe format, curves, envelopes, cuts, levels and loops
- [references/methods.md](references/methods.md): every setting of the eight methods
- [references/effects.md](references/effects.md): every effect, and the settings all layers and sounds share
- [references/cookbook.md](references/cookbook.md): ready layers for UI, sci-fi, magic, machines and ambience

The `guide` tool returns the same texts by name.
