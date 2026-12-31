# Effects and shared settings

Effects are a list on a layer or on the master, in order: `"effects": [{ "type": "drive", "amount": 8 }]`.

## filter

Removes frequencies above or below a point.

- mode: lowpass | highpass | bandpass | notch. Default lowpass. What is kept.
- cutoff: 20 to 20000 Hz. Default 1500, takes a curve. Filter frequency.
- resonance: 0 to 1. Default 0.1, takes a curve. Emphasis at the cutoff.
- slope: 12 | 24. Default 12. Steepness in dB per octave.
- mix: 0 to 1. Default 1, takes a curve. Dry to fully processed.

## eq

Boosts or cuts around one frequency.

- shape: bell | lowshelf | highshelf. Default bell. Bell for one area, shelf for everything past it.
- freq: 20 to 20000 Hz. Default 1000. Centre frequency.
- gain: -24 to 24 dB. Default 6. Boost or cut.
- q: 0.2 to 12. Default 1. Higher is narrower.

## drive

Distortion. Adds weight, grit and loudness.

- shape: soft | hard | fold. Default soft. Soft is warm, hard is harsh, fold is metallic.
- amount: 0 to 48 dB. Default 12, takes a curve. How hard it is pushed.
- mix: 0 to 1. Default 1, takes a curve. Dry to fully processed.

## crush

Digital grit.

- bits: 1 to 16. Default 8, takes a curve. Lower is rougher.
- rate: 500 to 48000 Hz. Default 12000, takes a curve. Lower adds ringing digital tones.
- mix: 0 to 1. Default 1, takes a curve. Dry to fully processed.

## ring

Multiplies by a tone. Robots and alien metal.

- freq: 0.5 to 8000 Hz. Default 90, takes a curve. Tone frequency.
- mix: 0 to 1. Default 1, takes a curve. Dry to fully processed.

## tremolo

Pulses the volume or pans it.

- rate: 0.1 to 60 Hz. Default 8, takes a curve. Speed.
- depth: 0 to 1. Default 0.6, takes a curve. Strength.
- mode: volume | pan. Default volume. Volume pulses, or side to side.

## chorus

Moving copies for width and thickness.

- rate: 0.05 to 10 Hz. Default 0.8. Speed.
- depth: 0.1 to 10 ms. Default 3. Movement.
- mix: 0 to 1. Default 0.5, takes a curve. Dry to fully processed.

## flanger

Jet-like sweeping comb.

- delay: 0.1 to 15 ms. Default 3, takes a curve. Comb position. Curve it for a manual sweep.
- rate: 0.02 to 10 Hz. Default 0.4. Speed.
- depth: 0 to 1. Default 0.7. Movement.
- feedback: -0.95 to 0.95. Default 0.6. Ringing.
- mix: 0 to 1. Default 0.5, takes a curve. Dry to fully processed.

## phaser

Soft sweeping notches.

- rate: 0.02 to 10 Hz. Default 0.6. Speed.
- center: 100 to 8000 Hz. Default 900, takes a curve. Middle of the sweep.
- depth: 0 to 4 oct. Default 1.5. Width of the sweep.
- feedback: 0 to 0.95. Default 0.5. Sharpness.
- mix: 0 to 1. Default 0.5, takes a curve. Dry to fully processed.

## formant

Vowel shapes. Gives creatures and robots a mouth.

- vowel: 0 to 4. Default 0, takes a curve. 0 ah, 1 eh, 2 ee, 3 oh, 4 oo. Curve it to talk.
- size: 0.4 to 2.5 x. Default 1, takes a curve. Above 1 is a bigger creature.
- mix: 0 to 1. Default 0.9, takes a curve. Dry to fully processed.

## transient

Sharpens or softens the hit, and lifts or cuts the tail.

- attack: -18 to 18 dB. Default 6. Level of the hit.
- sustain: -24 to 18 dB. Default 0. Level of the tail.

## compress

Evens out level and glues layers together.

- threshold: -48 to 0 dB. Default -18. Level where it starts.
- ratio: 1 to 20 :1. Default 4. Strength.
- attack: 0.1 to 100 ms. Default 5. Slower lets the hit through.
- release: 5 to 1000 ms. Default 80. Recovery time.
- makeup: 0 to 24 dB. Default 6. Level added back.

## delay

Echoes.

- time: 0.005 to 1.5 s. Default 0.18. Gap between echoes.
- feedback: 0 to 0.92. Default 0.35. Number of echoes.
- tone: 200 to 20000 Hz. Default 5000. Each echo is duller than the last below this.
- pingpong: true | false. Default false. Alternate left and right.
- mix: 0 to 1. Default 0.3, takes a curve. Dry to fully processed.

## reverb

Room or space around the sound.

- size: 0.1 to 1. Default 0.5. Small box to cathedral.
- decay: 0.05 to 12 s. Default 1. Time to fade by 60 dB.
- predelay: 0 to 200 ms. Default 8. Gap before the room answers.
- damping: 500 to 20000 Hz. Default 6000. Lower is a softer, darker room.
- mix: 0 to 1. Default 0.25, takes a curve. Dry to fully processed.

## limiter

Stops peaks. Use last on the master to get louder.

- boost: 0 to 30 dB. Default 6. Level pushed into the limiter.
- ceiling: -12 to 0 dB. Default -1. Highest peak.
- release: 5 to 500 ms. Default 60. Recovery time.

# Settings every layer or sound has

## perform

Drives every layer at once. 0.5 for force and size plays the recipe as written.

- force: 0 to 1 (gentle, light, normal, hard, brutal). Default 0.5. Harder is louder, brighter, sharper and longer in every layer at once.
- size: 0 to 1 (tiny, small, as made, large, giant). Default 0.5. Bigger is lower and slower in every layer at once.
- natural: 0 to 1 (none, subtle, natural, loose, wild). Default 0. Small unsteady movement in pitch, tone and level, so nothing sounds frozen.

## space

The place where the sound happens.

- place: none | closet | bathroom | room | hall | cathedral | tunnel | cave | street | forest | field | canyon. Default none. Where the sound happens. Each has its own echoes and tail.
- distance: 1 to 500 m. Default 1. Farther is duller, with more of the place. The volume stays, since games lower it themselves.
- wall: 0 to 1 (open, curtain, door, wall, thick wall). Default 0. Muffles the sound as if something is in the way.
- amount: 0 to 2 (dry, less, real, more, huge). Default 1. How much of the place you hear.

## env

Loudness of each hit over time. Its length is attack + hold + decay, then sustainTime and release if sustain is above 0.

- attack: 0 to 20 s. Default 0.002. Fade in.
- hold: 0 to 30 s. Default 0.05. Time at full level.
- decay: 0.001 to 30 s. Default 0.3. Fade down to the sustain level.
- sustain: 0 to 1. Default 0. Level after decay. 0 ends the sound there.
- sustainTime: 0 to 30 s. Default 0.3. How long the sustain level lasts.
- release: 0.001 to 20 s. Default 0.2. Final fade out.
- curve: 0 to 12. Default 5. 0 fades in a straight line, higher drops faster at first.

## repeat

Plays a layer several times.

- count: 1 to 64. Default 1. How many times the layer plays.
- interval: 0.005 to 4 s. Default 0.1. Time between hits.
- speedup: 0.5 to 2 x. Default 1. Each gap is multiplied by this. Below 1 accelerates, like a bounce.
- pitchStep: -24 to 24 st. Default 0. Pitch change per hit.
- gainStep: -24 to 6 dB. Default 0. Level change per hit.
- jitter: 0 to 1. Default 0. Random timing, pitch and level.

## trim

Plays only a piece of a layer, like the edges and fades of a clip. Pitch, level and hits stay as they are.

- from: 0 to 60 s. Default 0. Leaves out this much of the beginning. What is left begins at the layer's start.
- to: 0 to 60 s. Default 0. Stops the layer at this time of its uncut sound. 0 plays it to the end.
- fadeIn: 0 to 30 s. Default 0. Fades in from the start of the clip.
- fadeOut: 0 to 30 s. Default 0. Fades out toward the end of the clip.

## layer

Settings beside a layer's method. A layer also takes mute, solo and reverse.

- gain: -60 to 12 dB. Default 0. Peak level before effects. All methods start at the same peak.
- pan: -1 to 1. Default 0. Left to right.
- start: 0 to 30 s. Default 0. When the layer begins.
- pitch: -48 to 48 st. Default 0. Moves the whole layer in semitones.
- link: 0 to 2. Default 1. How much this layer reacts to the Force control. 0 ignores it, 2 reacts twice as much.

## mods

Wobbles one setting. A list, each with "param": a setting that takes a curve, or "level" for the loudness.

- wave: sine | triangle | square | saw | random. Default sine. Movement shape.
- rate: 0.05 to 100 Hz. Default 6. Speed.
- depth: 0 to 1. Default 0.1. Fraction of the value, so 0.1 is plus or minus 10%. For level, 1 dips to silence.

## variation

How much random takes differ.

- pitch: 0 to 12 st. Default 1. Random pitch range for the whole sound.
- force: 0 to 0.5. Default 0.12. Random range of force, so takes differ like real hits do.
- gain: 0 to 12 dB. Default 1.5. Random level range per layer.
- timing: 0 to 0.5 s. Default 0.005. Random shift of each layer that starts after 0.

## master

The final sound. "effects" is a list like the one of a layer.

- normalize: peak | loudness | none. Default peak. Peak sets the highest sample. Loudness matches how loud sounds feel, so a set of sounds sits together.
- target: -60 to 0 dB. Default -1. dBFS for peak, LUFS for loudness.
- afterCuts: true | false. Default false. Off: cuts and fades of clips only cut, and everything else stays as loud as it was. On: the sound is brought back up to its final level after them. Only for normalize: peak or loudness.
- duration: 0 to 60 s. Default 0. 0 finds the length automatically.
- loop: true | false. Default false. Blends the end into the start. Needs a length above 0.
- crossfade: 0.01 to 5 s. Default 0.3. How long the blend takes.

## ai

What a layer with the method "recording" was asked for: the prompt for the AI model MOSS and its settings. The app makes the sound from it, on the person's PC.

- prompt: text, up to 2000 characters. Default none. What makes the sound, how and where. In English or Chinese.
- negative: text, up to 2000 characters. Default none. What should not be heard, such as music or voices.
- seconds: 0.1 to 30 s. Default 5. How long the sound is.
- steps: 1 to 200. Default 100. How many passes the model makes. More take longer and sound cleaner: 25 is a draft, 50 is good, 100 is best.
- guidance: 1 to 12. Default 4. Higher keeps closer to the prompt, lower is freer. 1 ignores the negative prompt and is twice as fast.
- shift: 0.1 to 12. Default 5. Where the model spends its passes. Higher works more on the overall shape, lower on fine detail.
- seed: 0 to 2147483647. Default 0. The same seed, prompt and settings give the same sound again. 0 takes a new one each time.
- tries: 1 to 8. Default 2. How many versions are made each time, to choose from.
- suffix: true | false. Default true. Adds the length to the prompt, which the model was trained with.
- shelf: text, up to 40 characters. Default none. Where the tries of this layer are kept. The app sets it.
