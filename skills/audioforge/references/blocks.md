# Building blocks

Each block turns physical controls into a few linked layers. All of them take `start` (seconds) and `level` (dB).

## impact

One object hits another: slams, punches, drops, clangs.

- material: metal | sheet metal | wood | hollow wood | stone | glass | ceramic | plastic | ice | rubber | flesh | dirt | drum. Default wood. What gets hit.
- striker: soft | wood | metal | stone. Default wood. What does the hitting. Harder is brighter.
- size: 0 to 1 (tiny, small, medium, large, huge). Default 0.5. Size of the object. Bigger is lower and rings longer.
- ring: 0 to 1 (dead, held, normal, free, singing). Default 0.5. Held tight, or free to ring.
- weight: 0 to 1 (none, a little, some, a lot, full). Default 0.5. Low thump under the hit.
- rattle: 0 to 1 (none, a little, some, a lot, full). Default 0. Loose pieces shaking afterwards.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## scrape

Dragging and grinding: blades, crates, chalk.

- material: metal | sheet metal | wood | hollow wood | stone | glass | ceramic | plastic | ice. Default metal. What is dragged.
- size: 0 to 1 (tiny, small, medium, large, huge). Default 0.4. Size of the object. Bigger is lower and rings longer.
- roughness: 0 to 1 (polished, smooth, worn, rough, jagged). Default 0.5. Smooth hiss to gritty bumps.
- pressure: 0 to 1 (light, gentle, firm, heavy, screeching). Default 0.5. More pressure brings out screech and body.
- length: 0.1 to 10 s. Default 0.7. How long it lasts. Ignored when looping.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## roll

Balls, barrels, boulders and wheels.

- material: metal | sheet metal | wood | hollow wood | stone | glass | ceramic | plastic | ice. Default stone. What is rolling.
- size: 0 to 1 (tiny, small, medium, large, huge). Default 0.6. Size of the object. Bigger is lower and rings longer.
- speed: 0 to 1 (crawling, slow, steady, fast, racing). Default 0.5. How fast it turns.
- bumps: 0 to 1 (smooth, even, worn, rough, rubble). Default 0.4. Smooth floor to rubble.
- slowing: 0 to 1 (steady, slightly, gradually, soon, quickly). Default 0.4. Whether it comes to a stop.
- length: 0.1 to 10 s. Default 2. How long it lasts. Ignored when looping.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## break

Shattering, snapping and crumbling.

- material: glass | ceramic | wood | stone | ice | metal | plastic | bone. Default glass. What breaks.
- size: 0 to 1 (tiny, small, medium, large, huge). Default 0.5. Size of the object. Bigger is lower and rings longer.
- pieces: 0 to 1 (two, few, several, many, dust). Default 0.6. How many fragments fly off.
- settle: 0 to 1 (instant, short, normal, long, endless). Default 0.5. How long pieces keep falling.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## splash

Things hitting or moving in liquid.

- liquid: water | mud | slime | lava. Default water. Thicker liquids are lower and slower.
- size: 0 to 1 (tiny, small, medium, large, huge). Default 0.5. Size of what falls in.
- spray: 0 to 1 (none, a little, some, a lot, full). Default 0.5. Fine drops thrown up.
- bubbles: 0 to 1 (none, a little, some, a lot, full). Default 0.5. Gurgling underneath.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## whoosh

Fast movement through air: swings, dashes, arrows.

- size: 0 to 1 (tiny, small, medium, large, huge). Default 0.4. Size of what is moving.
- speed: 0 to 1 (drifting, slow, brisk, fast, instant). Default 0.6. Faster is shorter and brighter.
- edge: 0 to 1 (blunt, rounded, flat, sharp, razor). Default 0.3. A thin blade whistles, a club does not.
- pass: 0 to 1 (none, a little, some, a lot, full). Default 0. Moves from left to right.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## blast

Explosions, gunshots and heavy magic.

- size: 0 to 1 (tiny, small, medium, large, huge). Default 0.6. Size of the explosion.
- crack: 0 to 1 (none, a little, some, a lot, full). Default 0.6. Sharp shock at the start.
- fire: 0 to 1 (none, a little, some, a lot, full). Default 0.6. Burning roar after the bang.
- debris: 0 to 1 (none, a little, some, a lot, full). Default 0.4. Pieces raining down.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## step

One step. Use Random takes for a walk.

- surface: wood | stone | gravel | snow | metal | grass | leaves | mud | sand | water | carpet. Default gravel. What is stepped on.
- shoe: boot | shoe | bare | armour. Default boot. What is on the foot.
- size: 0 to 1 (mouse, child, person, brute, giant). Default 0.5. Weight of whoever is walking.
- drag: 0 to 1 (stomp, run, walk, stroll, sneak). Default 0.5. Stomp, or a slow roll of the foot.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## burn

Torches, campfires and burning buildings.

- size: 0 to 1 (tiny, small, medium, large, huge). Default 0.4. Size of the fire.
- crackle: 0 to 1 (none, a little, some, a lot, full). Default 0.5. Snaps and pops.
- hiss: 0 to 1 (none, a little, some, a lot, full). Default 0.35. Steam and gas.
- length: 0.1 to 20 s. Default 4. How long it lasts. Ignored when looping.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## wind

Breezes, storms and drafts.

- strength: 0 to 1 (still, breeze, windy, gale, storm). Default 0.5. Breeze to storm.
- gusts: 0 to 1 (even, mild, shifting, gusty, wild). Default 0.5. How uneven it is.
- whistle: 0 to 1 (none, a little, some, a lot, full). Default 0.2. Howling through gaps.
- length: 0.1 to 20 s. Default 5. How long it lasts. Ignored when looping.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## creak

Hinges, floorboards, ropes and old ships.

- material: wood | metal | rope. Default wood. What is creaking.
- size: 0 to 1 (tiny, small, medium, large, huge). Default 0.5. Size of the object. Bigger is lower and rings longer.
- speed: 0 to 1 (ticking, slow, steady, quick, squealing). Default 0.4. Slow ticking to a squeal.
- length: 0.1 to 10 s. Default 1.2. How long it lasts. Ignored when looping.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## rattle

Chains, keys, cutlery and loose parts.

- material: metal | sheet metal | wood | hollow wood | stone | glass | ceramic | plastic | ice. Default metal. What is rattling.
- size: 0 to 1 (tiny, small, medium, large, huge). Default 0.2. Size of the object. Bigger is lower and rings longer.
- amount: 0 to 1 (one, few, several, many, heap). Default 0.5. How many pieces.
- length: 0.1 to 10 s. Default 0.7. How long it lasts. Ignored when looping.
- start: 0 to 20 s. Default 0. When this part begins.
- level: -36 to 12 dB. Default 0. Loudness against the other parts.

## Presets

- door_slam (Door slam): [{"id":"latch","kind":"impact","material":"metal","striker":"metal","size":0.22,"ring":0.25,"weight":0,"level":-3},{"id":"door","kind":"impact","material":"hollow wood","size":0.72,"ring":0.4,"weight":0.9,"start":0.018},{"id":"frame","kind":"rattle","material":"wood","size":0.4,"amount":0.25,"length":0.3,"start":0.06,"level":-7}] with {"space":{"place":"room","distance":3}}
- sword_hit (Sword hit): [{"kind":"impact","material":"metal","striker":"metal","size":0.42,"ring":0.62,"weight":0.4},{"kind":"scrape","material":"metal","size":0.25,"length":0.22,"start":0.01,"level":-12}] with {"space":{"place":"hall","distance":2,"amount":0.6}}
- punch (Punch): [{"kind":"whoosh","size":0.4,"speed":0.85,"edge":0,"level":-10},{"id":"hit","kind":"impact","material":"flesh","striker":"soft","size":0.45,"weight":0.5,"start":0.07}]
- vase_smash (Vase smash): [{"kind":"break","material":"ceramic","size":0.4,"pieces":0.6,"settle":0.45}] with {"space":{"place":"room","distance":2}}
- explosion (Explosion): [{"kind":"blast","size":0.75}] with {"space":{"place":"street","distance":15}}
- gunshot (Gunshot): [{"kind":"blast","size":0.24,"crack":1,"fire":0,"debris":0},{"id":"bolt","kind":"impact","material":"metal","striker":"metal","size":0.2,"ring":0.2,"weight":0,"start":0.05,"level":0}] with {"space":{"place":"street","distance":3}}
- footstep (Footstep): [{"kind":"step","surface":"gravel"}] with {"variation":{"force":0.2,"pitch":1.5}}
- sword_swing (Swing): [{"kind":"whoosh","size":0.35,"speed":0.72,"edge":0.6,"pass":0.4}]
- big_splash (Splash): [{"kind":"splash","size":0.65,"spray":0.7}]
- boulder (Rolling boulder): [{"kind":"roll","material":"stone","size":0.85,"bumps":0.65,"length":3},{"id":"stop","kind":"impact","material":"stone","striker":"stone","size":0.8,"weight":1,"start":2.9,"level":-3}] with {"space":{"place":"cave","distance":6,"amount":0.7}}
- campfire (Campfire loop): [{"kind":"burn","size":0.35}] with {"master":{"duration":6,"loop":true,"crossfade":0.8,"normalize":"loudness","target":-22}}
- wind (Wind loop): [{"kind":"wind"}] with {"master":{"duration":10,"loop":true,"crossfade":1.5,"normalize":"loudness","target":-22}}
- old_gate (Creaky gate): [{"kind":"creak","material":"metal","size":0.6,"length":1.6},{"id":"shut","kind":"impact","material":"sheet metal","striker":"metal","size":0.55,"start":1.65,"rattle":0.4}] with {"space":{"place":"field","distance":4}}
- chain (Chain): [{"kind":"rattle","material":"metal","size":0.28,"amount":0.65,"length":0.9}]
- stone_drag (Stone door): [{"kind":"scrape","material":"stone","size":0.85,"roughness":0.7,"length":2.2},{"id":"stop","kind":"impact","material":"stone","striker":"stone","size":0.85,"weight":1,"start":2.15}] with {"space":{"place":"cave","distance":5}}
