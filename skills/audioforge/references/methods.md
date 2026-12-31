# Methods

Every layer is made by one of these. The settings go into its `params`. A setting that takes a curve can change over time: `{ "curve": "exp", "points": [[0, 900], [0.3, 90]] }`.

## osc

A waveform through a filter. Lasers, UI blips, thumps, drones, power-ups.

Default env: {"attack":0.002,"hold":0.02,"decay":0.3}

- wave: sine | triangle | saw | square. Default saw. Sine is pure, saw is bright, square is hollow.
- freq: 10 to 16000 Hz. Default 220, takes a curve. Pitch of the wave.
- pulseWidth: 0.03 to 0.97. Default 0.5, takes a curve. Square wave only: 0.5 is hollow, the edges are thin and nasal. Only for wave: square.
- voices: 1 to 9. Default 1. Stacked copies for a thicker, wider sound.
- detune: 0 to 200 cents. Default 15, takes a curve. Pitch spread between voices.
- width: 0 to 1. Default 0. How far voices are spread left and right.
- sub: 0 to 1. Default 0. Adds a sine one octave below.
- filter: none | lowpass | highpass | bandpass | notch. Default none. Built-in filter. A curve on cutoff is the classic subtractive sweep.
- cutoff: 20 to 20000 Hz. Default 2000, takes a curve. Filter frequency.
- resonance: 0 to 1. Default 0.15, takes a curve. Emphasis at the cutoff. Above 0.9 it whistles.

## noise

Filtered noise. Wind, whooshes, explosions, steam, impact debris.

Default env: {"attack":0.002,"hold":0.02,"decay":0.4}

- color: white | pink | brown | crackle. Default white. White is hissy, pink is balanced, brown is rumbling, crackle is sparse pops.
- density: 1 to 5000 /s. Default 80, takes a curve. Pops per second, for crackle only. Only for color: crackle.
- width: 0 to 1. Default 0. 0 is mono, 1 is fully different left and right.
- filter: none | lowpass | highpass | bandpass | notch. Default lowpass. Built-in filter. A curve on cutoff is the classic subtractive sweep.
- cutoff: 20 to 20000 Hz. Default 4000, takes a curve. Filter frequency.
- resonance: 0 to 1. Default 0.15, takes a curve. Emphasis at the cutoff. Above 0.9 it whistles.

## fm

One wave bends another. Metallic hits, zaps, bells, sci-fi and robots.

Default env: {"attack":0.001,"hold":0.01,"decay":0.5}

- freq: 10 to 12000 Hz. Default 300, takes a curve. Pitch of the carrier you hear.
- ratio: 0.01 to 20 x. Default 1.41, takes a curve. Modulator pitch relative to the carrier. Whole numbers sound tonal, fractions sound metallic.
- index: 0 to 30. Default 4, takes a curve. How strongly it bends. More is brighter and harsher. Usually falls over time.
- ratio2: 0.01 to 20 x. Default 3, takes a curve. Pitch of the second modulator.
- index2: 0 to 30. Default 0, takes a curve. 0 turns the second modulator off.
- routing: stack | parallel. Default parallel. Stack: second bends the first, for chaos. Parallel: both bend the carrier.
- feedback: 0 to 1. Default 0, takes a curve. Modulator bends itself. High values turn into noise.

## modal

A set of ringing resonances. Struck or scraped metal, wood, glass, stone, drums.

Default env: {"attack":0,"hold":1.2,"decay":0.3}

- material: metal | bell | plate | wood | glass | stone | plastic | membrane | custom. Default metal. Sets the pattern of resonances and how high ones fade.
- freq: 20 to 8000 Hz. Default 400, takes a curve. Lowest resonance. Lower means a bigger object.
- decay: 0.01 to 12 s. Default 0.8. Time for the lowest resonance to fade by 60 dB.
- damping: 0 to 3. Default 1. Multiplies how much faster high resonances die than low ones.
- modes: 1 to 48. Default 12. How many resonances. More is denser.
- stretch: 0.5 to 1.6. Default 1. Spreads or squeezes the pattern. Off 1 makes strange materials.
- brightness: 0 to 1. Default 0.5. Level of the high resonances.
- irregular: 0 to 1. Default 0.1. Random detuning, so no two objects match.
- exciter: strike | scrape. Default strike. Strike is one hit. Scrape keeps feeding rough noise in.
- hardness: 0 to 1. Default 0.7. Soft mallet to steel hammer.
- noise: 0 to 1. Default 0.15. Short burst of noise at the hit.
- scrapeTime: 0.02 to 10 s. Default 0.5. How long the scrape lasts. Only for exciter: scrape.
- roughness: 0 to 1. Default 0.5. Smooth hiss to gritty bumps. Only for exciter: scrape.
- partials: [[ratio, level, ring], ...]. Default [[1,1,1],[2.7,0.6,0.7],[5.1,0.3,0.4]]. Rows of ratio, level, ring multiplier. Material must be custom. Only for material: custom.

## physical

Simulated objects: plucked strings, blown pipes, bowed friction, creaks, liquid.

Default env: {"attack":0.002,"hold":1,"decay":0.3}

- model: string | pipe | bowed | creak | liquid. Default string. What is being simulated.
- freq: 20 to 6000 Hz. Default 220, takes a curve. Pitch. For creak it is the body, for liquid the average bubble.
- decay: 0.02 to 12 s. Default 1.2. How long it rings. Only for model: string or creak.
- brightness: 0 to 1. Default 0.6. High frequency content. Only for model: string or pipe or bowed or creak.
- position: 0.02 to 0.5. Default 0.15. Where it is plucked or bowed. Near the end is thin. Only for model: string or bowed.
- force: 0 to 1. Default 0.7, takes a curve. Breath or bow pressure. Pipes need about 0.5 before they speak. Only for model: pipe or bowed.
- noise: 0 to 1. Default 0.15, takes a curve. Turbulence in the pipe or roughness of the bow. Only for model: pipe or bowed.
- rate: 0.5 to 800 /s. Default 40, takes a curve. Slips per second for creak, bubbles per second for liquid. Only for model: creak or liquid.
- irregular: 0 to 1. Default 0.4. Uneven timing and size. Only for model: creak or liquid.
- bubble: 0.005 to 0.5 s. Default 0.05. How long each bubble rings. Only for model: liquid.
- rise: 0 to 3. Default 0.6. How much each bubble chirps upward. Only for model: liquid.

## granular

Many tiny fragments. Fire, rain, debris, magic sparkles, swarms. Can chop up another layer.

Default env: {"attack":0.05,"hold":0.5,"decay":0.5}

- source: noise | sine | saw | click | layer. Default noise. What each grain is made of. Layer uses another layer as raw material.
- sourceLayer: layer id. Default none. Id of the layer to chop up. It can be muted. Only for source: layer.
- density: 0.5 to 2000 /s. Default 60, takes a curve. Grains per second.
- size: 1 to 500 ms. Default 25, takes a curve. Length of each grain.
- sizeSpread: 0 to 1. Default 0.4. Random length of each grain.
- freq: 20 to 16000 Hz. Default 2000, takes a curve. Centre pitch of the grains. Only for source: noise or sine or saw or click.
- spread: 0 to 48 st. Default 12, takes a curve. Random pitch range per grain, in semitones.
- tone: 0 to 1. Default 0.5. Noise and click grains: 0 is broad noise, 1 is a pitched ping. Only for source: noise or click.
- position: 0 to 1. Default 0.2, takes a curve. Where in the source layer grains are taken from. Curve it to scrub. Only for source: layer.
- jitter: 0 to 1. Default 0.1. Random offset around the position. Only for source: layer.
- shape: smooth | percussive | reversed. Default smooth. Percussive starts sharp, for debris and rain.
- levelSpread: 0 to 1. Default 0.5. Random loudness per grain.
- width: 0 to 1. Default 0.6. Random position left and right.

## additive

Stacked sine waves with exact control of tone. Chimes, organs, magic, alien tones.

Default env: {"attack":0.005,"hold":0.1,"decay":0.8}

- freq: 20 to 8000 Hz. Default 440, takes a curve. Pitch of the first partial.
- partials: 1 to 64. Default 12. How many sine waves.
- tilt: 0 to 3. Default 1, takes a curve. How fast upper partials get quieter. 0 is very bright.
- even: 0 to 1. Default 1. 0 leaves only odd partials, for a hollow tone.
- stretch: 0.5 to 1.6. Default 1. 1 is harmonic. Slightly above 1 is bell-like.
- ring: 0.02 to 20 s. Default 4. Natural fade of the first partial.
- damping: 0 to 2. Default 0.6. How much faster upper partials fade.
- shimmer: 0 to 1. Default 0. Slow random movement of each partial.
- shimmerRate: 0.1 to 30 Hz. Default 5. Speed of the shimmer.
- width: 0 to 1. Default 0. Spreads partials left and right.
- custom: [[ratio, level, ring], ...]. Default []. Optional rows of ratio, level, ring multiplier. Replaces the generated partials.

## retro

Fixed sliders in the style of sfxr. Coins, jumps, 8-bit lasers and explosions.

Default env: {"attack":0,"hold":0.05,"decay":0.2}

- wave: square | saw | sine | triangle | noise. Default square. Basic chip waveform.
- freq: 20 to 8000 Hz. Default 440. Pitch at the start.
- slide: -300 to 300 st/s. Default 0. Pitch movement in semitones per second.
- slideAccel: -1000 to 1000 st/s². Default 0. Bends the slide over time.
- minFreq: 0 to 4000 Hz. Default 0. The sound stops if it slides below this.
- vibrato: 0 to 12 st. Default 0. Depth of the wobble.
- vibratoRate: 0.5 to 60 Hz. Default 8. Speed of the wobble.
- jump: -36 to 36 st. Default 0. One sudden change, as in a coin sound.
- jumpTime: 0 to 2 s. Default 0.08. When the jump happens.
- duty: 0.03 to 0.97. Default 0.5. Square wave width. Only for wave: square.
- dutySweep: -4 to 4 /s. Default 0. Change of width per second. Only for wave: square.
- retrigger: 0 to 1 s. Default 0. Restarts the pitch movement at this interval. 0 is off.
- bits: 1 to 16. Default 8. Lower is crunchier.
- rate: 1000 to 48000 Hz. Default 22050. Lower is grittier.

## recording

A sound that the AI model MOSS made from a prompt, in the app. It is cut, moved, pitched, repeated and given effects like any layer.

Default env: {}

- file: id of a recording. Default none. Which recording plays: its id in the folder of sounds. The app sets it. Empty is silent.
- seconds: 0 to 60 s. Default 0. How long the recording is. The app sets it together with the file.
- speed: 0.25 to 4 x. Default 1. How fast it plays. Faster is also higher and shorter, like a tape.
