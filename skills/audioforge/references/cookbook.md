# Cookbook: sounds that no block covers

Each entry is ready for `make_sound`: pass its `layers` and `set`, and give it a name. Then change what the person asked for. The names of the layers say what each one does, so it is clear which one to turn.

Finished recipes to learn from: `guide` with `ui_click`, `coin_pickup`, `laser_zap`, `magic_sparkle`, `jump_8bit`, `creature_growl` or `bow_shot`.

Things that hit, break, burn, splash or move through air are better made from blocks. A gun reload is two or three small metal `impact` blocks. A button on a machine is an `impact` with `size` 0.05.

## UI

### Confirm

Two short notes going up. The second one carries the meaning, so it is a little louder and longer.

```json
{
  "layers": [
    {
      "id": "notes",
      "name": "Two notes",
      "method": "additive",
      "params": { "freq": 880, "partials": 4, "tilt": 1.6, "ring": 0.5 },
      "env": { "attack": 0.001, "hold": 0.03, "decay": 0.12 },
      "repeat": { "count": 2, "interval": 0.085, "pitchStep": 5, "gainStep": 2 }
    },
    {
      "id": "tick",
      "name": "Tick",
      "method": "modal",
      "gain": -4,
      "params": { "material": "plastic", "freq": 2400, "decay": 0.05 },
      "env": { "hold": 0.01, "decay": 0.02 },
      "repeat": { "count": 2, "interval": 0.085 }
    }
  ],
  "set": { "master.target": -6, "perform.natural": 0.25, "variation": { "pitch": 0.3, "gain": 0.5 } }
}
```

### Deny

Two low, hollow notes going down. Falling pitch and a rougher wave read as "no".

```json
{
  "layers": [
    {
      "id": "buzz",
      "name": "Two buzzes",
      "method": "osc",
      "params": { "wave": "square", "freq": 233, "filter": "lowpass", "cutoff": 1500 },
      "env": { "attack": 0.002, "hold": 0.055, "decay": 0.05 },
      "repeat": { "count": 2, "interval": 0.12, "pitchStep": -4 }
    },
    {
      "id": "thud",
      "name": "Soft thud",
      "method": "osc",
      "gain": -2,
      "params": { "wave": "sine", "freq": { "curve": "exp", "points": [[0, 190], [0.05, 95]] } },
      "env": { "hold": 0.01, "decay": 0.07 },
      "repeat": { "count": 2, "interval": 0.12 }
    }
  ],
  "set": { "master.target": -6, "perform.natural": 0.25, "variation": { "pitch": 0.3, "gain": 0.5 } }
}
```

### Reward

A quick rising arpeggio of bells with sparkle on top and a wide tail.

```json
{
  "layers": [
    {
      "id": "bells",
      "name": "Rising bells",
      "method": "additive",
      "params": { "freq": 523, "partials": 8, "tilt": 1.3, "stretch": 1.01, "ring": 1.6, "width": 0.5 },
      "env": { "attack": 0.002, "hold": 0.15, "decay": 0.7 },
      "repeat": { "count": 4, "interval": 0.09, "pitchStep": 4, "gainStep": 1 }
    },
    {
      "id": "sparkle",
      "name": "Sparkle",
      "method": "granular",
      "gain": -11,
      "start": 0.25,
      "params": {
        "source": "sine",
        "freq": 4200,
        "spread": 20,
        "density": { "curve": "exp", "points": [[0, 90], [0.9, 8]] },
        "size": 45,
        "shape": "percussive",
        "width": 1
      },
      "env": { "attack": 0.02, "hold": 0.2, "decay": 0.8 }
    }
  ],
  "set": { "master.effects": [{ "type": "reverb", "size": 0.7, "decay": 1.6, "mix": 0.22 }] }
}
```

## Retro and sci-fi

### Power-up

A chip wave that climbs in steps. Retrigger restarts the slide, which gives the ladder.

```json
{
  "layers": [
    {
      "id": "climb",
      "name": "Climb",
      "method": "retro",
      "params": { "wave": "square", "freq": 523, "slide": 90, "retrigger": 0.09, "duty": 0.2, "dutySweep": 0.5 },
      "env": { "hold": 0.3, "decay": 0.25 }
    },
    {
      "id": "lift",
      "name": "Lift",
      "method": "osc",
      "gain": -4,
      "params": {
        "wave": "saw",
        "freq": { "curve": "exp", "points": [[0, 260], [0.5, 2100]] },
        "filter": "highpass",
        "cutoff": { "curve": "exp", "points": [[0, 500], [0.5, 2500]] }
      },
      "env": { "attack": 0.05, "hold": 0.3, "decay": 0.2 }
    }
  ]
}
```

### Teleport

Air and a shimmering tone rush up, cut off, and a low thump lands where they stop.

```json
{
  "layers": [
    {
      "id": "rush",
      "name": "Air rush",
      "method": "noise",
      "gain": -4,
      "params": {
        "filter": "bandpass",
        "cutoff": { "curve": "exp", "points": [[0, 300], [0.55, 7000]] },
        "resonance": 0.45,
        "width": 0.8
      },
      "env": { "attack": 0.5, "hold": 0.03, "decay": 0.06 }
    },
    {
      "id": "swirl",
      "name": "Swirl",
      "method": "fm",
      "gain": -3,
      "params": {
        "freq": { "curve": "exp", "points": [[0, 180], [0.55, 1500]] },
        "ratio": 1.5,
        "index": { "curve": "linear", "points": [[0, 1], [0.55, 6]] }
      },
      "env": { "attack": 0.35, "hold": 0.18, "decay": 0.05 },
      "effects": [{ "type": "flanger", "rate": 1.2, "depth": 0.8, "mix": 0.6 }]
    },
    {
      "id": "land",
      "name": "Landing",
      "method": "osc",
      "start": 0.56,
      "params": { "wave": "sine", "freq": { "curve": "exp", "points": [[0, 240], [0.12, 48]] } },
      "env": { "hold": 0.03, "decay": 0.3 },
      "effects": [{ "type": "drive", "amount": 6 }]
    },
    {
      "id": "dust",
      "name": "Leftover sparks",
      "method": "granular",
      "gain": -3,
      "start": 0.57,
      "params": {
        "source": "sine",
        "freq": 3000,
        "spread": 30,
        "density": { "curve": "exp", "points": [[0, 120], [0.5, 8]] },
        "size": 30,
        "shape": "percussive",
        "width": 1
      },
      "env": { "attack": 0.002, "hold": 0.1, "decay": 0.5 }
    }
  ],
  "set": { "master.effects": [{ "type": "reverb", "size": 0.6, "decay": 1.2, "mix": 0.18 }] }
}
```

### Shield hit

A hard spark, then an energy field that rings and wobbles as it settles.

```json
{
  "layers": [
    {
      "id": "spark",
      "name": "Spark",
      "method": "noise",
      "gain": -2,
      "params": { "filter": "highpass", "cutoff": 2500 },
      "env": { "attack": 0, "hold": 0.004, "decay": 0.05 },
      "effects": [{ "type": "drive", "amount": 10 }]
    },
    {
      "id": "field",
      "name": "Energy field",
      "method": "fm",
      "params": {
        "freq": { "curve": "exp", "points": [[0, 620], [0.5, 340]] },
        "ratio": 1.41,
        "index": { "curve": "exp", "points": [[0, 8], [0.5, 0.6]] }
      },
      "env": { "attack": 0.001, "hold": 0.04, "decay": 0.55 },
      "mods": [{ "param": "level", "wave": "sine", "rate": 24, "depth": 0.5 }],
      "effects": [{ "type": "ring", "freq": 70, "mix": 0.35 }]
    },
    {
      "id": "push",
      "name": "Push",
      "method": "osc",
      "gain": -4,
      "params": { "wave": "sine", "freq": { "curve": "exp", "points": [[0, 210], [0.1, 70]] } },
      "env": { "hold": 0.01, "decay": 0.16 }
    }
  ],
  "set": { "variation.pitch": 1.5 }
}
```

## Machines and energy

### Electricity, loop

A mains buzz that flickers, with irregular crackle on top.

```json
{
  "layers": [
    {
      "id": "buzz",
      "name": "Buzz",
      "method": "osc",
      "gain": -4,
      "params": {
        "wave": "saw",
        "freq": 100,
        "voices": 2,
        "detune": 8,
        "filter": "bandpass",
        "cutoff": 1800,
        "resonance": 0.25
      },
      "env": { "attack": 0, "hold": 5, "decay": 0.1 },
      "mods": [{ "param": "level", "wave": "random", "rate": 14, "depth": 0.7 }],
      "effects": [{ "type": "drive", "amount": 12 }]
    },
    {
      "id": "crackle",
      "name": "Crackle",
      "method": "noise",
      "params": { "color": "crackle", "density": 90, "filter": "highpass", "cutoff": 1800, "width": 0.4 },
      "env": { "attack": 0, "hold": 5, "decay": 0.1 },
      "mods": [{ "param": "density", "wave": "random", "rate": 6, "depth": 0.9 }]
    }
  ],
  "set": { "master": { "duration": 4, "loop": true, "crossfade": 0.5, "normalize": "loudness", "target": -22 } }
}
```

### Engine, loop

A low saw for the cylinders, noise that pulses at the same rate, and a rattle above it. Raise freq and rate together for more revs.

```json
{
  "layers": [
    {
      "id": "cylinders",
      "name": "Cylinders",
      "method": "osc",
      "params": {
        "wave": "saw",
        "freq": 68,
        "voices": 2,
        "detune": 12,
        "filter": "lowpass",
        "cutoff": 900,
        "resonance": 0.3
      },
      "env": { "attack": 0, "hold": 5, "decay": 0.1 },
      "mods": [{ "param": "freq", "wave": "random", "rate": 5, "depth": 0.03 }],
      "effects": [{ "type": "drive", "amount": 12 }]
    },
    {
      "id": "exhaust",
      "name": "Exhaust",
      "method": "noise",
      "gain": -1,
      "params": { "color": "pink", "filter": "bandpass", "cutoff": 650, "resonance": 0.15, "width": 0.3 },
      "env": { "attack": 0, "hold": 5, "decay": 0.1 },
      "effects": [{ "type": "tremolo", "rate": 34, "depth": 0.8 }]
    },
    {
      "id": "valves",
      "name": "Valves",
      "method": "granular",
      "gain": -5,
      "params": {
        "source": "click",
        "freq": 2600,
        "spread": 8,
        "tone": 0.5,
        "density": 68,
        "size": 9,
        "shape": "percussive",
        "width": 0.2
      },
      "env": { "attack": 0, "hold": 5, "decay": 0.1 }
    }
  ],
  "set": { "master": { "duration": 4, "loop": true, "crossfade": 0.5, "normalize": "loudness", "target": -20 } }
}
```

### Servo

A small motor starts, holds and stops. The pitch curve is the movement.

```json
{
  "layers": [
    {
      "id": "motor",
      "name": "Motor",
      "method": "osc",
      "params": {
        "wave": "square",
        "pulseWidth": 0.2,
        "freq": { "curve": "smooth", "points": [[0, 160], [0.08, 420], [0.34, 440], [0.45, 180]] },
        "filter": "bandpass",
        "cutoff": 1900,
        "resonance": 0.35
      },
      "env": { "attack": 0.01, "hold": 0.33, "decay": 0.12, "curve": 2 }
    },
    {
      "id": "gears",
      "name": "Gears",
      "method": "noise",
      "gain": -9,
      "params": {
        "color": "pink",
        "filter": "bandpass",
        "cutoff": { "curve": "smooth", "points": [[0, 1200], [0.08, 3200], [0.45, 1300]] },
        "resonance": 0.3
      },
      "env": { "attack": 0.01, "hold": 0.33, "decay": 0.1, "curve": 2 },
      "effects": [{ "type": "tremolo", "rate": 55, "depth": 0.6 }]
    },
    {
      "id": "stop",
      "name": "Stop",
      "method": "modal",
      "gain": 3,
      "start": 0.44,
      "params": { "material": "plastic", "freq": 700, "decay": 0.12 },
      "env": { "hold": 0.04, "decay": 0.04 }
    }
  ],
  "set": { "perform.natural": 0.3 }
}
```

### Alarm, loop

Two notes that alternate twice a second. The square wobble does the switching.

```json
{
  "layers": [
    {
      "id": "horn",
      "name": "Horn",
      "method": "osc",
      "params": { "wave": "square", "freq": 740, "voices": 2, "detune": 10, "filter": "lowpass", "cutoff": 3200 },
      "env": { "attack": 0, "hold": 3, "decay": 0.1 },
      "mods": [{ "param": "freq", "wave": "square", "rate": 2, "depth": 0.14 }],
      "effects": [{ "type": "drive", "amount": 6 }]
    }
  ],
  "set": {
    "master": { "duration": 2, "loop": true, "crossfade": 0.02, "normalize": "loudness", "target": -18 },
    "space.place": "hall",
    "space.distance": 6,
    "space.amount": 0.5
  }
}
```

## Magic

### Healing

Soft bells that bloom instead of hitting, over a warm chord with slow shimmer.

```json
{
  "layers": [
    {
      "id": "glow",
      "name": "Glow",
      "method": "additive",
      "params": { "freq": 659, "partials": 10, "tilt": 1.1, "ring": 6, "shimmer": 0.4, "shimmerRate": 6, "width": 0.8 },
      "env": { "attack": 0.25, "hold": 0.35, "decay": 0.9, "curve": 3 },
      "repeat": { "count": 2, "interval": 0.12, "pitchStep": 7, "gainStep": -3 }
    },
    {
      "id": "drops",
      "name": "Light drops",
      "method": "granular",
      "gain": -3,
      "start": 0.15,
      "params": {
        "source": "sine",
        "freq": { "curve": "exp", "points": [[0, 1600], [1.1, 3600]] },
        "spread": 12,
        "density": { "curve": "exp", "points": [[0, 14], [0.5, 40], [1.4, 6]] },
        "size": 110,
        "shape": "percussive",
        "width": 1
      },
      "env": { "attack": 0.2, "hold": 0.5, "decay": 0.8 }
    }
  ],
  "set": {
    "master.effects": [{ "type": "chorus", "mix": 0.3 }, { "type": "reverb", "size": 0.8, "decay": 2.2, "mix": 0.3 }]
  }
}
```

### Dark magic

A low voice-like tone, breath played backwards into the hit, and a heavy drop.

```json
{
  "layers": [
    {
      "id": "breath",
      "name": "Breath in",
      "method": "noise",
      "gain": -1,
      "reverse": true,
      "params": {
        "color": "pink",
        "filter": "bandpass",
        "cutoff": { "curve": "exp", "points": [[0, 2600], [0.45, 500]] },
        "resonance": 0.35,
        "width": 0.7
      },
      "env": { "attack": 0.002, "hold": 0.02, "decay": 0.45, "curve": 1.5 }
    },
    {
      "id": "voice",
      "name": "Voice",
      "method": "osc",
      "start": 0.45,
      "params": {
        "wave": "saw",
        "freq": { "curve": "exp", "points": [[0, 92], [1.1, 55]] },
        "voices": 4,
        "detune": 28,
        "width": 0.6
      },
      "env": { "attack": 0.02, "hold": 0.25, "decay": 0.9, "curve": 3 },
      "effects": [
        {
          "type": "formant",
          "vowel": { "curve": "smooth", "points": [[0, 3], [0.5, 0.5], [1.1, 3.5]] },
          "size": 1.5
        },
        { "type": "drive", "amount": 8 }
      ]
    },
    {
      "id": "drop",
      "name": "Drop",
      "method": "osc",
      "gain": -2,
      "start": 0.45,
      "params": { "wave": "sine", "freq": { "curve": "exp", "points": [[0, 150], [0.25, 36]] } },
      "env": { "hold": 0.05, "decay": 0.6 },
      "effects": [{ "type": "drive", "amount": 8 }]
    }
  ],
  "set": { "space": { "place": "cave", "distance": 4, "amount": 0.6 } }
}
```

## Ambience and bodies

### Rain, loop

A bed of soft noise for the far rain and grains for the near drops.

```json
{
  "layers": [
    {
      "id": "bed",
      "name": "Far rain",
      "method": "noise",
      "gain": -6,
      "params": { "color": "pink", "width": 0.9, "filter": "highpass", "cutoff": 500, "resonance": 0 },
      "env": { "attack": 0, "hold": 9, "decay": 0.1 },
      "effects": [{ "type": "filter", "cutoff": 5200 }]
    },
    {
      "id": "drops",
      "name": "Near drops",
      "method": "granular",
      "gain": 1,
      "params": {
        "source": "click",
        "freq": 2200,
        "spread": 30,
        "tone": 0.55,
        "density": 170,
        "size": 8,
        "shape": "percussive",
        "levelSpread": 0.9,
        "width": 1
      },
      "env": { "attack": 0, "hold": 9, "decay": 0.1 }
    },
    {
      "id": "puddles",
      "name": "Puddles",
      "method": "physical",
      "gain": -8,
      "params": { "model": "liquid", "freq": 900, "rate": 9, "bubble": 0.03, "irregular": 0.9 },
      "env": { "attack": 0, "hold": 9, "decay": 0.1 }
    }
  ],
  "set": { "master": { "duration": 8, "loop": true, "crossfade": 1, "normalize": "loudness", "target": -24 } }
}
```

### Thunder

A crack, then rumble that rolls in waves. The canyon adds the echoes.

```json
{
  "layers": [
    {
      "id": "crack",
      "name": "Crack",
      "method": "noise",
      "gain": 3,
      "params": {
        "color": "crackle",
        "density": { "curve": "exp", "points": [[0, 3500], [0.7, 90]] },
        "filter": "lowpass",
        "cutoff": { "curve": "exp", "points": [[0, 9000], [0.7, 1200]] }
      },
      "env": { "attack": 0.002, "hold": 0.2, "decay": 0.6, "curve": 3 },
      "effects": [{ "type": "drive", "amount": 12 }]
    },
    {
      "id": "rumble",
      "name": "Rolling rumble",
      "method": "noise",
      "params": {
        "color": "brown",
        "width": 0.6,
        "filter": "lowpass",
        "cutoff": { "curve": "exp", "points": [[0, 1800], [1.2, 700], [4, 200]] },
        "resonance": 0.1
      },
      "env": { "attack": 0.06, "hold": 0.7, "decay": 3.4, "curve": 3 },
      "mods": [{ "param": "level", "wave": "random", "rate": 3, "depth": 0.75 }],
      "effects": [{ "type": "filter", "mode": "highpass", "cutoff": 40 }, { "type": "drive", "amount": 9 }]
    }
  ],
  "set": { "space": { "place": "canyon", "distance": 60, "amount": 0.8 } }
}
```

### Heartbeat

Two soft thumps, the second a little higher and quieter. Nearly all of it is bass, so raise the chest layer if it must work on a phone. For a loop, set master.duration to about 1 and master.loop to true.

```json
{
  "layers": [
    {
      "id": "beats",
      "name": "Beats",
      "method": "osc",
      "params": { "wave": "sine", "freq": { "curve": "exp", "points": [[0, 92], [0.09, 46]] } },
      "env": { "attack": 0.006, "hold": 0.03, "decay": 0.13 },
      "repeat": { "count": 2, "interval": 0.24, "pitchStep": 2, "gainStep": -4 },
      "effects": [{ "type": "drive", "amount": 20 }]
    },
    {
      "id": "body",
      "name": "Chest",
      "method": "noise",
      "gain": -3,
      "params": { "color": "pink", "filter": "bandpass", "cutoff": 380 },
      "env": { "attack": 0.008, "hold": 0.02, "decay": 0.09 },
      "repeat": { "count": 2, "interval": 0.24, "gainStep": -4 }
    }
  ]
}
```

## How to vary them

- **Darker or friendlier UI:** move `freq` of the notes. Rising intervals of 4, 5 or 7 semitones sound positive, falling ones of 1, 4 or 6 negative.
- **A bigger weapon or spell:** add a sine layer that falls to 40 to 60 Hz, lengthen the decays, and use a larger `space.place`.
- **More energy:** a faster pitch curve, higher FM `index`, more `drive`.
- **Charge-up:** reverse the direction of the curves, a long `attack`, a short `decay`, and `mods` whose `rate` is high.
- **Movement from left to right:** the `tremolo` effect with `mode` "pan" and a `rate` of half a turn over the length, 0.5 / seconds.
- **A creature:** a low `osc` saw or a `creak` with the `formant` effect, its `vowel` curved over time, and `mods` with `wave` "random" on `freq`.
