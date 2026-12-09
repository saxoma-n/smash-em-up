# Gecko + Training Mode: Design

Extends `2026-12-08-platform-fighter-design.md`. Everything there still binds (deterministic fixed-point sim, pure `step`, serializable state, original characters only).

## Intent
The owner wants a playtest page to judge whether the engine can express a full, real-feeling moveset: heavy hits, projectiles, multi-hit moves, command specials. They will compare it by feel against a commercial platform fighter they know. Page = one player + a training dummy.

## Goals
- New original character `gecko` (dino-style, our own name/moves/art): a full moveset covering every category below, data-driven in `src/characters/gecko.ts`.
  - Ground normals: jab, forward tilt, up tilt, down tilt, dash attack (attack while running).
  - Smashes (heavy): forward, up, down. Down smash hits both sides.
  - Aerials: neutral (multi-hit), forward, back, up, down (spike).
  - Specials: neutral = projectile; side = dash/charge move; up = recovery (once per airtime, reset on landing or ledge grab); down = ground pound (air stall, then fast dive with a landing shockwave).
- Training mode, now the default page: P1 = gecko on keyboard; dummy = `bruiser` that stands still (our own call; a key toggles dummy shield). Infinite stocks, no match end. Key resets the dummy's percent and position and clears projectiles. HUD shows both percents and the last hit landed (move name, damage) so numbers can be compared.
- A controls + move list footer under the canvas: every key, how to input tilts vs smashes vs aerial directions vs each special.
- Local versus (`?players=`) was removed (owner decision, 2026-12-09): one player per browser; multiplayer will be online only.

## Non-goals
Grabs/throws, charged smashes, rolls/air dodge, AI dummy, online play, a second new character.

## Anti-goals
- Not a copy of any Nintendo character: Gecko's moves, names (generic move names like "forward smash" are fine), shapes and timings are our own. Frame-data benchmark is used only for plausible ranges (spec ruling 1). Numbers are the builder's estimates and are tunable data.
- No sim nondeterminism: no floats, no -0, no hidden state; every new field is in the checksum (compile-time guard stays).

## Approaches considered
- **A. Extend the sim with real systems** (chosen by default; the owner asked to test projectiles, multi-hit, specials): multi-hit hit groups, projectiles in `GameState`, per-frame move velocity keyframes, stick-direction selection for aerials/smashes/specials.
- B. Fake projectiles as long hitboxes and multi-hit as repeated moves. Cheaper but would not test what the owner wants to test. Rejected.

## Design
- **Multi-hit:** `HitboxDef` gains `group` (small int). A move hits each target once per group per move use (hitIds encode target + group). Single-hit moves keep `group: 0`.
- **Projectiles:** `GameState.projectiles: Projectile[]` (plain data: owner, x, y, vx, vy, facing, life, kind index into the owner's character data). Stepped after movement and before hit resolution, in array order; removed on expiry or leaving blast zones; the owner is immune; they hit via the same combat path (shield, damage, launch, hit-once semantics per target per projectile). Capped count (e.g. 8 per game).
- **Move motion:** `MoveDef` gains optional `motion` keyframes (frame, vx?, vy?, gravityScale?) so dashes, recoveries and stalls are data; plus `landingHitbox`/landing behaviour for the ground pound.
- **Input selection:** `selectMove` extended: stick up/down + ATTACK on the ground (flick = smash, held = tilt), airborne direction relative to facing (forward/back/up/down/neutral), dash attack when running, SPECIAL + direction (neutral/side/up/down). Existing keyboard diagonal rule stays.
- **Training mode:** `createGame` option `training: true`: infinite stocks (no stock loss, respawn at spawn on KO), `over` never set. Dummy input is NEUTRAL (or shield when toggled).
- **Air special once:** a new numeric PlayerState field limits up special to once per airtime (hashed).

## Left to the builder
Exact stats (Gecko: light-to-mid weight, good air control), frame data, hitbox shapes, knockback numbers, projectile speed/arc/lifetime, visual style of projectiles (coloured shapes), footer layout.

## Done when
Gecko and the dummy load by default; every move above can be performed with the documented inputs; hitboxes show in the F3 overlay; replay-determinism and snapshot tests still pass with projectiles live; the controls footer matches the real keys.
