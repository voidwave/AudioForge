// Every method, effect and setting is described here once. The engine, the validator,
// the editor's controls and `audioforge methods` all read this file.
//
// Fields: type num|int|enum|bool|list|media|text, min/max/def, log (slider is logarithmic),
// auto (accepts a curve over time), pitch (moves with the layer's pitch), when (only shown/used if),
// fixed (a fact about the layer that no control, random change or search may turn).

const num = (label, unit, min, max, def, help, o = {}) => ({ type: 'num', label, unit, min, max, def, help, ...o });
const int = (label, min, max, def, help, o = {}) => ({ type: 'int', label, unit: '', min, max, def, help, ...o });
const pick = (label, options, def, help, o = {}) => ({ type: 'enum', label, options, def, help, ...o });
const A = { auto: true }, L = { log: true }, AL = { auto: true, log: true }, ALP = { auto: true, log: true, pitch: true };

const FILTER = {
  filter: pick('Filter', ['none', 'lowpass', 'highpass', 'bandpass', 'notch'], 'none', 'Built-in filter. A curve on cutoff is the classic subtractive sweep.'),
  cutoff: num('Cutoff', 'Hz', 20, 20000, 2000, 'Filter frequency.', { ...ALP, hideWhen: { filter: ['none'] } }),
  resonance: num('Resonance', '', 0, 1, 0.15, 'Emphasis at the cutoff. Above 0.9 it whistles.', { ...A, hideWhen: { filter: ['none'] } }),
};

export const METHODS = {
  osc: {
    label: 'Oscillator', family: 'Subtractive',
    help: 'A waveform through a filter. Lasers, UI blips, thumps, drones, power-ups.',
    env: { attack: 0.002, hold: 0.02, decay: 0.3 },
    params: {
      wave: pick('Wave', ['sine', 'triangle', 'saw', 'square'], 'saw', 'Sine is pure, saw is bright, square is hollow.'),
      freq: num('Frequency', 'Hz', 10, 16000, 220, 'Pitch of the wave.', ALP),
      pulseWidth: num('Pulse width', '', 0.03, 0.97, 0.5, 'Square wave only: 0.5 is hollow, the edges are thin and nasal.', { ...A, when: { wave: ['square'] } }),
      voices: int('Voices', 1, 9, 1, 'Stacked copies for a thicker, wider sound.'),
      detune: num('Detune', 'cents', 0, 200, 15, 'Pitch spread between voices.', { ...A, minVoices: true }),
      width: num('Stereo width', '', 0, 1, 0, 'How far voices are spread left and right.'),
      sub: num('Sub level', '', 0, 1, 0, 'Adds a sine one octave below.'),
      ...FILTER,
    },
  },
  noise: {
    label: 'Noise', family: 'Subtractive',
    help: 'Filtered noise. Wind, whooshes, explosions, steam, impact debris.',
    env: { attack: 0.002, hold: 0.02, decay: 0.4 },
    params: {
      color: pick('Colour', ['white', 'pink', 'brown', 'crackle'], 'white', 'White is hissy, pink is balanced, brown is rumbling, crackle is sparse pops.'),
      density: num('Crackle density', '/s', 1, 5000, 80, 'Pops per second, for crackle only.', { ...AL, when: { color: ['crackle'] } }),
      width: num('Stereo width', '', 0, 1, 0, '0 is mono, 1 is fully different left and right.'),
      ...FILTER,
      filter: { ...FILTER.filter, def: 'lowpass' },
      cutoff: { ...FILTER.cutoff, def: 4000 },
    },
  },
  fm: {
    label: 'FM', family: 'FM',
    help: 'One wave bends another. Metallic hits, zaps, bells, sci-fi and robots.',
    env: { attack: 0.001, hold: 0.01, decay: 0.5 },
    params: {
      freq: num('Frequency', 'Hz', 10, 12000, 300, 'Pitch of the carrier you hear.', ALP),
      ratio: num('Ratio', 'x', 0.01, 20, 1.41, 'Modulator pitch relative to the carrier. Whole numbers sound tonal, fractions sound metallic.', AL),
      index: num('Amount', '', 0, 30, 4, 'How strongly it bends. More is brighter and harsher. Usually falls over time.', A),
      ratio2: num('Second ratio', 'x', 0.01, 20, 3, 'Pitch of the second modulator.', AL),
      index2: num('Second amount', '', 0, 30, 0, '0 turns the second modulator off.', A),
      routing: pick('Routing', ['stack', 'parallel'], 'parallel', 'Stack: second bends the first, for chaos. Parallel: both bend the carrier.'),
      feedback: num('Feedback', '', 0, 1, 0, 'Modulator bends itself. High values turn into noise.', A),
    },
  },
  modal: {
    label: 'Modal', family: 'Modal',
    help: 'A set of ringing resonances. Struck or scraped metal, wood, glass, stone, drums.',
    env: { attack: 0, hold: 1.2, decay: 0.3 },
    params: {
      material: pick('Material', ['metal', 'bell', 'plate', 'wood', 'glass', 'stone', 'plastic', 'membrane', 'custom'], 'metal', 'Sets the pattern of resonances and how high ones fade.'),
      freq: num('Frequency', 'Hz', 20, 8000, 400, 'Lowest resonance. Lower means a bigger object.', ALP),
      decay: num('Ring time', 's', 0.01, 12, 0.8, 'Time for the lowest resonance to fade by 60 dB.', L),
      damping: num('High damping', '', 0, 3, 1, 'Multiplies how much faster high resonances die than low ones.'),
      modes: int('Resonances', 1, 48, 12, 'How many resonances. More is denser.'),
      stretch: num('Stretch', '', 0.5, 1.6, 1, 'Spreads or squeezes the pattern. Off 1 makes strange materials.'),
      brightness: num('Brightness', '', 0, 1, 0.5, 'Level of the high resonances.'),
      irregular: num('Irregularity', '', 0, 1, 0.1, 'Random detuning, so no two objects match.'),
      exciter: pick('Exciter', ['strike', 'scrape'], 'strike', 'Strike is one hit. Scrape keeps feeding rough noise in.'),
      hardness: num('Hardness', '', 0, 1, 0.7, 'Soft mallet to steel hammer.'),
      noise: num('Contact noise', '', 0, 1, 0.15, 'Short burst of noise at the hit.'),
      scrapeTime: num('Scrape time', 's', 0.02, 10, 0.5, 'How long the scrape lasts.', { ...L, when: { exciter: ['scrape'] } }),
      roughness: num('Roughness', '', 0, 1, 0.5, 'Smooth hiss to gritty bumps.', { when: { exciter: ['scrape'] } }),
      partials: { type: 'list', label: 'Custom resonances', cols: ['ratio', 'level', 'ring'], def: [[1, 1, 1], [2.7, 0.6, 0.7], [5.1, 0.3, 0.4]], help: 'Rows of ratio, level, ring multiplier. Material must be custom.', when: { material: ['custom'] } },
    },
  },
  physical: {
    label: 'Physical', family: 'Physical modelling',
    help: 'Simulated objects: plucked strings, blown pipes, bowed friction, creaks, liquid.',
    env: { attack: 0.002, hold: 1, decay: 0.3 },
    params: {
      model: pick('Model', ['string', 'pipe', 'bowed', 'creak', 'liquid'], 'string', 'What is being simulated.'),
      freq: num('Frequency', 'Hz', 20, 6000, 220, 'Pitch. For creak it is the body, for liquid the average bubble.', ALP),
      decay: num('Ring time', 's', 0.02, 12, 1.2, 'How long it rings.', { ...L, when: { model: ['string', 'creak'] } }),
      brightness: num('Brightness', '', 0, 1, 0.6, 'High frequency content.', { when: { model: ['string', 'pipe', 'bowed', 'creak'] } }),
      position: num('Position', '', 0.02, 0.5, 0.15, 'Where it is plucked or bowed. Near the end is thin.', { when: { model: ['string', 'bowed'] } }),
      force: num('Force', '', 0, 1, 0.7, 'Breath or bow pressure. Pipes need about 0.5 before they speak.', { ...A, when: { model: ['pipe', 'bowed'] } }),
      noise: num('Breath and grit', '', 0, 1, 0.15, 'Turbulence in the pipe or roughness of the bow.', { ...A, when: { model: ['pipe', 'bowed'] } }),
      rate: num('Rate', '/s', 0.5, 800, 40, 'Slips per second for creak, bubbles per second for liquid.', { ...AL, when: { model: ['creak', 'liquid'] } }),
      irregular: num('Irregularity', '', 0, 1, 0.4, 'Uneven timing and size.', { when: { model: ['creak', 'liquid'] } }),
      bubble: num('Bubble length', 's', 0.005, 0.5, 0.05, 'How long each bubble rings.', { ...L, when: { model: ['liquid'] } }),
      rise: num('Bubble rise', '', 0, 3, 0.6, 'How much each bubble chirps upward.', { when: { model: ['liquid'] } }),
    },
  },
  granular: {
    label: 'Granular', family: 'Granular',
    help: 'Many tiny fragments. Fire, rain, debris, magic sparkles, swarms. Can chop up another layer.',
    env: { attack: 0.05, hold: 0.5, decay: 0.5 },
    params: {
      source: pick('Source', ['noise', 'sine', 'saw', 'click', 'layer'], 'noise', 'What each grain is made of. Layer uses another layer as raw material.'),
      sourceLayer: { type: 'layer', label: 'Source layer', def: '', help: 'Id of the layer to chop up. It can be muted.', when: { source: ['layer'] } },
      density: num('Density', '/s', 0.5, 2000, 60, 'Grains per second.', AL),
      size: num('Grain size', 'ms', 1, 500, 25, 'Length of each grain.', AL),
      sizeSpread: num('Size variation', '', 0, 1, 0.4, 'Random length of each grain.'),
      freq: num('Frequency', 'Hz', 20, 16000, 2000, 'Centre pitch of the grains.', { ...ALP, when: { source: ['noise', 'sine', 'saw', 'click'] } }),
      spread: num('Pitch spread', 'st', 0, 48, 12, 'Random pitch range per grain, in semitones.', A),
      tone: num('Tone', '', 0, 1, 0.5, 'Noise and click grains: 0 is broad noise, 1 is a pitched ping.', { when: { source: ['noise', 'click'] } }),
      position: num('Position', '', 0, 1, 0.2, 'Where in the source layer grains are taken from. Curve it to scrub.', { ...A, when: { source: ['layer'] } }),
      jitter: num('Position jitter', '', 0, 1, 0.1, 'Random offset around the position.', { when: { source: ['layer'] } }),
      shape: pick('Grain shape', ['smooth', 'percussive', 'reversed'], 'smooth', 'Percussive starts sharp, for debris and rain.'),
      levelSpread: num('Level variation', '', 0, 1, 0.5, 'Random loudness per grain.'),
      width: num('Stereo width', '', 0, 1, 0.6, 'Random position left and right.'),
    },
  },
  additive: {
    label: 'Additive', family: 'Additive',
    help: 'Stacked sine waves with exact control of tone. Chimes, organs, magic, alien tones.',
    env: { attack: 0.005, hold: 0.1, decay: 0.8 },
    params: {
      freq: num('Frequency', 'Hz', 20, 8000, 440, 'Pitch of the first partial.', ALP),
      partials: int('Partials', 1, 64, 12, 'How many sine waves.'),
      tilt: num('Tilt', '', 0, 3, 1, 'How fast upper partials get quieter. 0 is very bright.', A),
      even: num('Even partials', '', 0, 1, 1, '0 leaves only odd partials, for a hollow tone.'),
      stretch: num('Stretch', '', 0.5, 1.6, 1, '1 is harmonic. Slightly above 1 is bell-like.'),
      ring: num('Ring time', 's', 0.02, 20, 4, 'Natural fade of the first partial.', L),
      damping: num('High damping', '', 0, 2, 0.6, 'How much faster upper partials fade.'),
      shimmer: num('Shimmer', '', 0, 1, 0, 'Slow random movement of each partial.'),
      shimmerRate: num('Shimmer rate', 'Hz', 0.1, 30, 5, 'Speed of the shimmer.', L),
      width: num('Stereo width', '', 0, 1, 0, 'Spreads partials left and right.'),
      custom: { type: 'list', label: 'Custom partials', cols: ['ratio', 'level', 'ring'], def: [], help: 'Optional rows of ratio, level, ring multiplier. Replaces the generated partials.' },
    },
  },
  retro: {
    label: 'Retro', family: 'Retro',
    help: 'Fixed sliders in the style of sfxr. Coins, jumps, 8-bit lasers and explosions.',
    env: { attack: 0, hold: 0.05, decay: 0.2 },
    params: {
      wave: pick('Wave', ['square', 'saw', 'sine', 'triangle', 'noise'], 'square', 'Basic chip waveform.'),
      freq: num('Start frequency', 'Hz', 20, 8000, 440, 'Pitch at the start.', { ...L, pitch: true }),
      slide: num('Slide', 'st/s', -300, 300, 0, 'Pitch movement in semitones per second.'),
      slideAccel: num('Slide change', 'st/s²', -1000, 1000, 0, 'Bends the slide over time.'),
      minFreq: num('Lowest frequency', 'Hz', 0, 4000, 0, 'The sound stops if it slides below this.'),
      vibrato: num('Vibrato', 'st', 0, 12, 0, 'Depth of the wobble.'),
      vibratoRate: num('Vibrato rate', 'Hz', 0.5, 60, 8, 'Speed of the wobble.', L),
      jump: num('Pitch jump', 'st', -36, 36, 0, 'One sudden change, as in a coin sound.'),
      jumpTime: num('Jump time', 's', 0, 2, 0.08, 'When the jump happens.'),
      duty: num('Duty', '', 0.03, 0.97, 0.5, 'Square wave width.', { when: { wave: ['square'] } }),
      dutySweep: num('Duty sweep', '/s', -4, 4, 0, 'Change of width per second.', { when: { wave: ['square'] } }),
      retrigger: num('Retrigger', 's', 0, 1, 0, 'Restarts the pitch movement at this interval. 0 is off.'),
      bits: int('Bits', 1, 16, 8, 'Lower is crunchier.'),
      rate: num('Sample rate', 'Hz', 1000, 48000, 22050, 'Lower is grittier.', L),
    },
  },
  // Not worked out from numbers: it plays a recording, which MOSS made from a prompt. recorded: it has no envelope, and its cut
  // (trim.from and trim.to) is in seconds of the recording itself, so the same piece plays at any speed and in every hit.
  recording: {
    label: 'AI sound', family: 'Recording', recorded: true,
    help: 'A sound that the AI model MOSS made from a prompt, in the app. It is cut, moved, pitched, repeated and given effects like any layer.',
    env: {},
    params: {
      file: { type: 'media', label: 'Recording', def: '', fixed: true, help: 'Which recording plays: its id in the folder of sounds. The app sets it. Empty is silent.' },
      seconds: num('Recorded length', 's', 0, 60, 0, 'How long the recording is. The app sets it together with the file.', { fixed: true }),
      speed: num('Speed', 'x', 0.25, 4, 1, 'How fast it plays. Faster is also higher and shorter, like a tape.', L),
    },
  },
};

// What an AI sound was asked for: the prompt box and its settings. A layer keeps them under "ai".
export const AI = {
  prompt: { type: 'text', label: 'Prompt', max: 2000, def: '', help: 'What makes the sound, how and where. In English or Chinese.' },
  negative: { type: 'text', label: 'Negative prompt', max: 2000, def: '', help: 'What should not be heard, such as music or voices.' },
  seconds: num('Length', 's', 0.1, 30, 5, 'How long the sound is.', L),
  steps: int('Steps', 1, 200, 100, 'How many passes the model makes. More take longer and sound cleaner: 25 is a draft, 50 is good, 100 is best.'),
  guidance: num('Follow the prompt', '', 1, 12, 4, 'Higher keeps closer to the prompt, lower is freer. 1 ignores the negative prompt and is twice as fast.'),
  shift: num('Schedule shift', '', 0.1, 12, 5, 'Where the model spends its passes. Higher works more on the overall shape, lower on fine detail.'),
  seed: int('Seed', 0, 2147483647, 0, 'The same seed, prompt and settings give the same sound again. 0 takes a new one each time.'),
  tries: int('Tries', 1, 8, 2, 'How many versions are made each time, to choose from.'),
  suffix: { type: 'bool', label: 'Tell the model the length', def: true, help: 'Adds the length to the prompt, which the model was trained with.' },
  shelf: { type: 'text', label: 'Shelf', max: 40, def: '', fixed: true, help: 'Where the tries of this layer are kept. The app sets it.' },
};

const mix = (def = 1) => num('Mix', '', 0, 1, def, 'Dry to fully processed.', A);

export const EFFECTS = {
  filter: { label: 'Filter', help: 'Removes frequencies above or below a point.', params: {
    mode: pick('Mode', ['lowpass', 'highpass', 'bandpass', 'notch'], 'lowpass', 'What is kept.'),
    cutoff: num('Cutoff', 'Hz', 20, 20000, 1500, 'Filter frequency.', AL),
    resonance: num('Resonance', '', 0, 1, 0.1, 'Emphasis at the cutoff.', A),
    slope: pick('Slope', ['12', '24'], '12', 'Steepness in dB per octave.'),
    mix: mix() } },
  eq: { label: 'EQ', help: 'Boosts or cuts around one frequency.', params: {
    shape: pick('Shape', ['bell', 'lowshelf', 'highshelf'], 'bell', 'Bell for one area, shelf for everything past it.'),
    freq: num('Frequency', 'Hz', 20, 20000, 1000, 'Centre frequency.', L),
    gain: num('Gain', 'dB', -24, 24, 6, 'Boost or cut.'),
    q: num('Q', '', 0.2, 12, 1, 'Higher is narrower.', L) } },
  drive: { label: 'Drive', help: 'Distortion. Adds weight, grit and loudness.', params: {
    shape: pick('Shape', ['soft', 'hard', 'fold'], 'soft', 'Soft is warm, hard is harsh, fold is metallic.'),
    amount: num('Amount', 'dB', 0, 48, 12, 'How hard it is pushed.', A), mix: mix() } },
  crush: { label: 'Bitcrush', help: 'Digital grit.', params: {
    bits: num('Bits', '', 1, 16, 8, 'Lower is rougher.', A),
    rate: num('Sample rate', 'Hz', 500, 48000, 12000, 'Lower adds ringing digital tones.', AL), mix: mix() } },
  ring: { label: 'Ring mod', help: 'Multiplies by a tone. Robots and alien metal.', params: {
    freq: num('Frequency', 'Hz', 0.5, 8000, 90, 'Tone frequency.', AL), mix: mix() } },
  tremolo: { label: 'Tremolo', help: 'Pulses the volume or pans it.', params: {
    rate: num('Rate', 'Hz', 0.1, 60, 8, 'Speed.', AL), depth: num('Depth', '', 0, 1, 0.6, 'Strength.', A),
    mode: pick('Mode', ['volume', 'pan'], 'volume', 'Volume pulses, or side to side.') } },
  chorus: { label: 'Chorus', help: 'Moving copies for width and thickness.', params: {
    rate: num('Rate', 'Hz', 0.05, 10, 0.8, 'Speed.', L), depth: num('Depth', 'ms', 0.1, 10, 3, 'Movement.', L), mix: mix(0.5) } },
  flanger: { label: 'Flanger', help: 'Jet-like sweeping comb.', params: {
    delay: num('Delay', 'ms', 0.1, 15, 3, 'Comb position. Curve it for a manual sweep.', AL), rate: num('Rate', 'Hz', 0.02, 10, 0.4, 'Speed.', L),
    depth: num('Depth', '', 0, 1, 0.7, 'Movement.'), feedback: num('Feedback', '', -0.95, 0.95, 0.6, 'Ringing.'), mix: mix(0.5) } },
  phaser: { label: 'Phaser', help: 'Soft sweeping notches.', params: {
    rate: num('Rate', 'Hz', 0.02, 10, 0.6, 'Speed.', L), center: num('Centre', 'Hz', 100, 8000, 900, 'Middle of the sweep.', AL),
    depth: num('Depth', 'oct', 0, 4, 1.5, 'Width of the sweep.'), feedback: num('Feedback', '', 0, 0.95, 0.5, 'Sharpness.'), mix: mix(0.5) } },
  formant: { label: 'Formant', help: 'Vowel shapes. Gives creatures and robots a mouth.', params: {
    vowel: num('Vowel', '', 0, 4, 0, '0 ah, 1 eh, 2 ee, 3 oh, 4 oo. Curve it to talk.', A),
    size: num('Throat size', 'x', 0.4, 2.5, 1, 'Above 1 is a bigger creature.', AL), mix: mix(0.9) } },
  transient: { label: 'Transient', help: 'Sharpens or softens the hit, and lifts or cuts the tail.', params: {
    attack: num('Attack', 'dB', -18, 18, 6, 'Level of the hit.'), sustain: num('Sustain', 'dB', -24, 18, 0, 'Level of the tail.') } },
  compress: { label: 'Compressor', help: 'Evens out level and glues layers together.', params: {
    threshold: num('Threshold', 'dB', -48, 0, -18, 'Level where it starts.'), ratio: num('Ratio', ':1', 1, 20, 4, 'Strength.', L),
    attack: num('Attack', 'ms', 0.1, 100, 5, 'Slower lets the hit through.', L), release: num('Release', 'ms', 5, 1000, 80, 'Recovery time.', L),
    makeup: num('Make-up', 'dB', 0, 24, 6, 'Level added back.') } },
  delay: { label: 'Delay', help: 'Echoes.', params: {
    time: num('Time', 's', 0.005, 1.5, 0.18, 'Gap between echoes.', L), feedback: num('Feedback', '', 0, 0.92, 0.35, 'Number of echoes.'),
    tone: num('Tone', 'Hz', 200, 20000, 5000, 'Each echo is duller than the last below this.', L),
    pingpong: { type: 'bool', label: 'Ping-pong', def: false, help: 'Alternate left and right.' }, mix: mix(0.3) } },
  reverb: { label: 'Reverb', help: 'Room or space around the sound.', params: {
    size: num('Size', '', 0.1, 1, 0.5, 'Small box to cathedral.'), decay: num('Decay', 's', 0.05, 12, 1, 'Time to fade by 60 dB.', L),
    predelay: num('Pre-delay', 'ms', 0, 200, 8, 'Gap before the room answers.'), damping: num('Damping', 'Hz', 500, 20000, 6000, 'Lower is a softer, darker room.', L),
    mix: mix(0.25) } },
  limiter: { label: 'Limiter', help: 'Stops peaks. Use last on the master to get louder.', params: {
    boost: num('Boost', 'dB', 0, 30, 6, 'Level pushed into the limiter.'), ceiling: num('Ceiling', 'dB', -12, 0, -1, 'Highest peak.'),
    release: num('Release', 'ms', 5, 500, 60, 'Recovery time.', L) } },
};

export const ENV = {
  attack: num('Attack', 's', 0, 20, 0.002, 'Fade in.', L),
  hold: num('Hold', 's', 0, 30, 0.05, 'Time at full level.', L),
  decay: num('Decay', 's', 0.001, 30, 0.3, 'Fade down to the sustain level.', L),
  sustain: num('Sustain', '', 0, 1, 0, 'Level after decay. 0 ends the sound there.'),
  sustainTime: num('Sustain time', 's', 0, 30, 0.3, 'How long the sustain level lasts.', L),
  release: num('Release', 's', 0.001, 20, 0.2, 'Final fade out.', L),
  curve: num('Curve', '', 0, 12, 5, '0 fades in a straight line, higher drops faster at first.'),
};

export const REPEAT = {
  count: int('Hits', 1, 64, 1, 'How many times the layer plays.'),
  interval: num('Interval', 's', 0.005, 4, 0.1, 'Time between hits.', L),
  speedup: num('Speed-up', 'x', 0.5, 2, 1, 'Each gap is multiplied by this. Below 1 accelerates, like a bounce.'),
  pitchStep: num('Pitch step', 'st', -24, 24, 0, 'Pitch change per hit.'),
  gainStep: num('Level step', 'dB', -24, 6, 0, 'Level change per hit.'),
  jitter: num('Humanise', '', 0, 1, 0, 'Random timing, pitch and level.'),
};

// Which piece of a layer is played, like the edges and fades of a clip in recording software. Pitch, level and hits stay as they are.
export const TRIM = {
  from: num('Cut from the start', 's', 0, 60, 0, 'Leaves out this much of the beginning. What is left begins at the layer\'s start.', L),
  to: num('Cut at', 's', 0, 60, 0, 'Stops the layer at this time of its uncut sound. 0 plays it to the end.', L),
  fadeIn: num('Fade in', 's', 0, 30, 0, 'Fades in from the start of the clip.', L),
  fadeOut: num('Fade out', 's', 0, 30, 0, 'Fades out toward the end of the clip.', L),
};

export const LAYER = {
  gain: num('Level', 'dB', -60, 12, 0, 'Peak level before effects. All methods start at the same peak.'),
  pan: num('Pan', '', -1, 1, 0, 'Left to right.'),
  start: num('Start', 's', 0, 30, 0, 'When the layer begins.'),
  pitch: num('Pitch', 'st', -48, 48, 0, 'Moves the whole layer in semitones.'),
  link: num('Follows force', '', 0, 2, 1, 'How much this layer reacts to the Force control. 0 ignores it, 2 reacts twice as much.'),
};

export const MOD = {
  wave: pick('Shape', ['sine', 'triangle', 'square', 'saw', 'random'], 'sine', 'Movement shape.'),
  rate: num('Rate', 'Hz', 0.05, 100, 6, 'Speed.', L),
  depth: num('Depth', '', 0, 1, 0.1, 'Fraction of the value, so 0.1 is plus or minus 10%. For level, 1 dips to silence.'),
};

export const VARIATION = {
  pitch: num('Pitch', 'st', 0, 12, 1, 'Random pitch range for the whole sound.'),
  force: num('Force', '', 0, 0.5, 0.12, 'Random range of force, so takes differ like real hits do.'),
  gain: num('Layer balance', 'dB', 0, 12, 1.5, 'Random level range per layer.'),
  timing: num('Timing', 's', 0, 0.5, 0.005, 'Random shift of each layer that starts after 0.'),
};

export const MASTER = {
  normalize: pick('Final level', ['peak', 'loudness', 'none'], 'peak', 'Peak sets the highest sample. Loudness matches how loud sounds feel, so a set of sounds sits together.'),
  target: num('Target', 'dB', -60, 0, -1, 'dBFS for peak, LUFS for loudness.'),
  afterCuts: { type: 'bool', label: 'Full level after cuts', def: false, help: 'Off: cuts and fades of clips only cut, and everything else stays as loud as it was. On: the sound is brought back up to its final level after them.', when: { normalize: ['peak', 'loudness'] } },
  duration: num('Length', 's', 0, 60, 0, '0 finds the length automatically.'),
  loop: { type: 'bool', label: 'Seamless loop', def: false, help: 'Blends the end into the start. Needs a length above 0.' },
  crossfade: num('Loop crossfade', 's', 0.01, 5, 0.3, 'How long the blend takes.', L),
};

// One set of controls that drives every layer together. 0.5 plays the recipe exactly as written.
export const PERFORM = {
  force: num('Force', '', 0, 1, 0.5, 'Harder is louder, brighter, sharper and longer in every layer at once.', { words: ['gentle', 'light', 'normal', 'hard', 'brutal'] }),
  size: num('Overall size', '', 0, 1, 0.5, 'Bigger is lower and slower in every layer at once.', { words: ['tiny', 'small', 'as made', 'large', 'giant'] }),
  natural: num('Natural drift', '', 0, 1, 0, 'Small unsteady movement in pitch, tone and level, so nothing sounds frozen.', { words: ['none', 'subtle', 'natural', 'loose', 'wild'] }),
};

export const SPACE = {
  place: pick('Place', ['none', 'closet', 'bathroom', 'room', 'hall', 'cathedral', 'tunnel', 'cave', 'street', 'forest', 'field', 'canyon'], 'none', 'Where the sound happens. Each has its own echoes and tail.'),
  distance: num('Distance', 'm', 1, 500, 1, 'Farther is duller, with more of the place. The volume stays, since games lower it themselves.', L),
  wall: num('Behind a wall', '', 0, 1, 0, 'Muffles the sound as if something is in the way.', { words: ['open', 'curtain', 'door', 'wall', 'thick wall'] }),
  amount: num('Room amount', '', 0, 2, 1, 'How much of the place you hear.', { hideWhen: { place: ['none'] }, words: ['dry', 'less', 'real', 'more', 'huge'] }),
};

// Building blocks. Each turns physical controls into a few linked layers (see events.js).
const SOLIDS = ['metal', 'sheet metal', 'wood', 'hollow wood', 'stone', 'glass', 'ceramic', 'plastic', 'ice', 'rubber', 'flesh', 'dirt', 'drum'];
const w = (label, def, help, words, o = {}) => num(label, '', 0, 1, def, help, { words, ...o });
const AMOUNT = ['none', 'a little', 'some', 'a lot', 'full'];
const sizeOf = (def, help = 'Size of the object. Bigger is lower and rings longer.') => w('Size', def, help, ['tiny', 'small', 'medium', 'large', 'huge']);
const secs = (def, max = 10) => num('Length', 's', 0.1, max, def, 'How long it lasts. Ignored when looping.', L);
const COMMON = {
  start: num('Starts at', 's', 0, 20, 0, 'When this part begins.'),
  level: num('Level', 'dB', -36, 12, 0, 'Loudness against the other parts.'),
};
export const PARTS = {
  impact: { label: 'Impact', help: 'One object hits another: slams, punches, drops, clangs.', params: {
    material: pick('Material', SOLIDS, 'wood', 'What gets hit.'), striker: pick('Hit with', ['soft', 'wood', 'metal', 'stone'], 'wood', 'What does the hitting. Harder is brighter.'),
    size: sizeOf(0.5), ring: w('Ring', 0.5, 'Held tight, or free to ring.', ['dead', 'held', 'normal', 'free', 'singing']), weight: w('Weight', 0.5, 'Low thump under the hit.', AMOUNT), rattle: w('Rattle', 0, 'Loose pieces shaking afterwards.', AMOUNT), ...COMMON } },
  scrape: { label: 'Scrape', help: 'Dragging and grinding: blades, crates, chalk.', params: {
    material: pick('Material', SOLIDS.slice(0, 9), 'metal', 'What is dragged.'), size: sizeOf(0.4), roughness: w('Roughness', 0.5, 'Smooth hiss to gritty bumps.', ['polished', 'smooth', 'worn', 'rough', 'jagged']), pressure: w('Pressure', 0.5, 'More pressure brings out screech and body.', ['light', 'gentle', 'firm', 'heavy', 'screeching']), length: secs(0.7), ...COMMON } },
  roll: { label: 'Roll', help: 'Balls, barrels, boulders and wheels.', params: {
    material: pick('Material', SOLIDS.slice(0, 9), 'stone', 'What is rolling.'), size: sizeOf(0.6), speed: w('Speed', 0.5, 'How fast it turns.', ['crawling', 'slow', 'steady', 'fast', 'racing']), bumps: w('Bumpiness', 0.4, 'Smooth floor to rubble.', ['smooth', 'even', 'worn', 'rough', 'rubble']), slowing: w('Slowing down', 0.4, 'Whether it comes to a stop.', ['steady', 'slightly', 'gradually', 'soon', 'quickly']), length: secs(2), ...COMMON } },
  break: { label: 'Break', help: 'Shattering, snapping and crumbling.', params: {
    material: pick('Material', ['glass', 'ceramic', 'wood', 'stone', 'ice', 'metal', 'plastic', 'bone'], 'glass', 'What breaks.'), size: sizeOf(0.5), pieces: w('Pieces', 0.6, 'How many fragments fly off.', ['two', 'few', 'several', 'many', 'dust']), settle: w('Settling', 0.5, 'How long pieces keep falling.', ['instant', 'short', 'normal', 'long', 'endless']), ...COMMON } },
  splash: { label: 'Splash', help: 'Things hitting or moving in liquid.', params: {
    liquid: pick('Liquid', ['water', 'mud', 'slime', 'lava'], 'water', 'Thicker liquids are lower and slower.'), size: sizeOf(0.5, 'Size of what falls in.'), spray: w('Spray', 0.5, 'Fine drops thrown up.', AMOUNT), bubbles: w('Bubbles', 0.5, 'Gurgling underneath.', AMOUNT), ...COMMON } },
  whoosh: { label: 'Whoosh', help: 'Fast movement through air: swings, dashes, arrows.', params: {
    size: sizeOf(0.4, 'Size of what is moving.'), speed: w('Speed', 0.6, 'Faster is shorter and brighter.', ['drifting', 'slow', 'brisk', 'fast', 'instant']), edge: w('Edge', 0.3, 'A thin blade whistles, a club does not.', ['blunt', 'rounded', 'flat', 'sharp', 'razor']), pass: w('Fly past', 0, 'Moves from left to right.', AMOUNT), ...COMMON } },
  blast: { label: 'Blast', help: 'Explosions, gunshots and heavy magic.', params: {
    size: sizeOf(0.6, 'Size of the explosion.'), crack: w('Crack', 0.6, 'Sharp shock at the start.', AMOUNT), fire: w('Fire', 0.6, 'Burning roar after the bang.', AMOUNT), debris: w('Debris', 0.4, 'Pieces raining down.', AMOUNT), ...COMMON } },
  step: { label: 'Footstep', help: 'One step. Use Random takes for a walk.', params: {
    surface: pick('Surface', ['wood', 'stone', 'gravel', 'snow', 'metal', 'grass', 'leaves', 'mud', 'sand', 'water', 'carpet'], 'gravel', 'What is stepped on.'), shoe: pick('Foot', ['boot', 'shoe', 'bare', 'armour'], 'boot', 'What is on the foot.'), size: w('Weight', 0.5, 'Weight of whoever is walking.', ['mouse', 'child', 'person', 'brute', 'giant']), drag: w('Heel to toe', 0.5, 'Stomp, or a slow roll of the foot.', ['stomp', 'run', 'walk', 'stroll', 'sneak']), ...COMMON } },
  burn: { label: 'Fire', help: 'Torches, campfires and burning buildings.', params: {
    size: sizeOf(0.4, 'Size of the fire.'), crackle: w('Crackle', 0.5, 'Snaps and pops.', AMOUNT), hiss: w('Hiss', 0.35, 'Steam and gas.', AMOUNT), length: secs(4, 20), ...COMMON } },
  wind: { label: 'Wind', help: 'Breezes, storms and drafts.', params: {
    strength: w('Strength', 0.5, 'Breeze to storm.', ['still', 'breeze', 'windy', 'gale', 'storm']), gusts: w('Gusts', 0.5, 'How uneven it is.', ['even', 'mild', 'shifting', 'gusty', 'wild']), whistle: w('Whistle', 0.2, 'Howling through gaps.', AMOUNT), length: secs(5, 20), ...COMMON } },
  creak: { label: 'Creak', help: 'Hinges, floorboards, ropes and old ships.', params: {
    material: pick('Material', ['wood', 'metal', 'rope'], 'wood', 'What is creaking.'), size: sizeOf(0.5), speed: w('Speed', 0.4, 'Slow ticking to a squeal.', ['ticking', 'slow', 'steady', 'quick', 'squealing']), length: secs(1.2), ...COMMON } },
  rattle: { label: 'Rattle', help: 'Chains, keys, cutlery and loose parts.', params: {
    material: pick('Material', SOLIDS.slice(0, 9), 'metal', 'What is rattling.'), size: sizeOf(0.2), amount: w('Amount', 0.5, 'How many pieces.', ['one', 'few', 'several', 'many', 'heap']), length: secs(0.7), ...COMMON } },
};
export const SUSTAINED = ['burn', 'wind', 'roll'];

export const CURVES = ['exp', 'linear', 'smooth', 'hold'];

export function isVisible(def, params) {
  const test = (cond) => Object.entries(cond).every(([k, v]) => v.includes(params[k]));
  if (def.when && !test(def.when)) return false;
  if (def.hideWhen && test(def.hideWhen)) return false;
  if (def.minVoices && !(params.voices > 1)) return false;
  return true;
}
