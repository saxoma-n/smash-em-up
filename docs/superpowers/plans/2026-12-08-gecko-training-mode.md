# Gecko + Training Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A training page (default) where the owner plays a new original character, Gecko, against a standing bruiser dummy. Gecko has a full moveset: tilts, dash attack, three smashes, five aerials, a projectile, a dash, a once-per-airtime recovery and a ground pound.

**Architecture:** Four sim systems land first, each tested with synthetic character data: multi-hit hit groups, projectiles in `GameState`, per-frame move motion keyframes, and stick-direction move selection. Then the Gecko data goes in, in two tasks. Then training mode (a `createGame` option, `lastHit`, `resetDummy`), then the renderer and HUD additions, then the app wiring and a controls footer generated from `src/input/keyboard.ts`.

**Tech Stack:** TypeScript, Vite, Vitest, Canvas 2D (unchanged).

**Spec:** `docs/superpowers/specs/2026-12-08-gecko-training-mode-design.md`, which extends `docs/superpowers/specs/2026-12-08-platform-fighter-design.md`. Earlier rulings: `.superpowers/sdd/2026-12-08-local-fighter-core/progress.md`.

## Global Constraints

- Deterministic sim: integers only, fixed-point `FP = 256` units per px; `fmul`/`fdiv` round toward -infinity (floor), not truncation (Ruling 5).
- No `-0` anywhere in state: add `+ 0` to any value made by negation or `facing *` mirroring (JSON round trip must stay `toEqual`).
- No `Math.random`, `Date`, `performance.now` or `Math.sin/cos` in `src/sim` or `src/characters`. Use `sinFP`/`cosFP` (degrees, normalised 0..359).
- State is plain serializable data. Every new `PlayerState` field goes into `PLAYER_MIXERS` (its mapped type makes a missing mixer a compile error). New `Projectile` and `GameState` fields get the same mapped-type guard (`PROJECTILE_MIXERS`, `GAME_MIXERS`, added in Task 2).
- `step` is pure. Players are processed in index order, projectiles in array order.
- y grows downward; stick `+sy` = down; stick values are -127..127. `p.x/p.y` are the FEET; the body centre is `(x, y - height/2)`.
- Hitbox `x/y` are the box CENTRE offset from the attacker's body centre with the attacker facing right; `w/h` are full sizes. Angles are degrees counter-clockwise facing right (0 = forward, 90 = up, 270 = straight down), mirrored by facing. `baseKb`/`kbGrowth` are fixed-point px/frame (growth per 100%, weight 100) (Ruling 10).
- `statusFrame` is 0 on the frame a move starts; a move occupies `0 .. startup+active+endlag-1`.
- Original characters only. Gecko's moves, names and shapes are our own. Use generic move names ("forward smash") and no Nintendo character, stage or move names. Frame data is a plausibility benchmark only (Ruling 1).
- Existing tests stay green. The only edits allowed to existing tests: re-pinning `checksum output is pinned` in `tests/state.test.ts` when a task adds hashed fields (the comment must name the field), and adding `group: 0` to test hitbox builders.
- Every task ends with `npm test` and `npm run build` (tsc type-checks `tests/` too) passing, then one commit.

## Review Focus

1. A projectile whose owner is KO'd mid-flight: it is removed on the KO frame and never hits anyone afterwards. Pinned in Task 2.
2. A projectile meeting a shield: the shield loses `damage * 256` HP and the target takes no percent and no launch. The projectile is destroyed, so it never hits a player standing behind the shield on a later frame. Pinned in Task 2.
3. Multi-hit across move boundaries: hit keys from one move use never block or leak into the next. The ground pound's landing shockwave (an `onLand` switch) can hit a target the dive already hit. Pinned in Tasks 1 and 3.
4. Up-special infinite recovery: a second up special in the same airtime starts nothing; landing, ledge grab and respawn re-arm it, and being hit does not. No other Gecko move ends higher than it started when used in mid-air. Pinned in Tasks 4 and 6.
5. Training reset while projectiles are live or mid-combo: the reset clears every projectile and `lastHit`, the dummy equals a freshly created dummy, and P1, `frame` and `rng` are untouched. Pinned in Task 7.

---

## File Structure

```
src/characters/types.ts    + HitboxDef.group, HitStats, ProjectileDef, MotionKey, MoveDef.spawn/motion/onLand, MOVE_IDS
src/characters/build.ts    NEW: shared hb() pixel builder (moved out of bruiser.ts)
src/characters/gecko.ts    NEW: Gecko data
src/characters/index.ts    register gecko; validateCharacters grows per task
src/sim/types.ts           + Projectile, LastHit, GameState.projectiles/training/lastHit, PlayerState.upSpecialUsed
src/sim/projectiles.ts     NEW: MAX_PROJECTILES, spawnProjectiles, stepProjectiles
src/sim/combat.ts          hitKey, group-aware hits, projectile hits, lastHit, training KOs, owner cleanup
src/sim/moves.ts           motionAt, direction-aware selectMove with fallbacks, startMove arms upSpecialUsed
src/sim/physics.ts         motion keyframes, onLand switch, re-arm on landing
src/sim/defense.ts         re-arm on ledge grab
src/sim/state.ts           createGame opts, GAME/PROJECTILE mixers, resetDummy
src/sim/step.ts            optional defs param; projectile phase
src/render/draw.ts         projectiles + their F3 boxes
src/render/hud.ts          MOVE_NAMES, training readout
src/render/controls.ts     NEW: keyLabel, controlsHtml (footer generated from keyboard.ts)
src/input/keyboard.ts      + UI_KEYS
src/app/mode.ts            NEW: parseMode, dummyInput
src/app/main.ts, index.html, README.md
tests/projectiles.test.ts, motion.test.ts, gecko.test.ts, training.test.ts, app.test.ts (new) + existing files
```

---

### Task 1: Multi-hit hit groups (heavy)

**Files:**
- Modify: `src/characters/types.ts`, `src/characters/bruiser.ts` (`hb()` takes `group = 0` as a 12th param), `src/characters/index.ts`, `src/sim/combat.ts:52-77`
- Test: `tests/combat.test.ts` (its `hb()` helper gains `group: 0`), `tests/characters.test.ts`

**Interfaces:**
- Produces:
  - `HitboxDef.group: number`: a non-negative integer, 0 for single-hit moves.
  - `hitKey(target: number, group: number): number` in `combat.ts` = `group * 8 + target`. Group 0 gives the bare target id, so existing hitIds and checksum pins are unchanged.
  - Rule: an attacker hits a target at most once per group per move use. Per frame it lands at most one hit on a given target: the first listed active, overlapping box whose key is not yet in `hitIds`.
  - `validateCharacters` throws on a group that is negative or not an integer.

- [ ] **Step 1: Write the failing tests** in `tests/combat.test.ts`. Use a synthetic def `MULTI = { ...def, moves: { ...def.moves, multi: { startup: 1, active: 3, endlag: 2, hitboxes: [g0 @f1, g1 @f2, g2 @f3] } } }`, where every box is `hb({ w: f(80), h: f(80), damage: 2, group: k, activeFrom: k+1, activeTo: k+1 })`. Re-pin the target each frame as the existing once-only test does.

```ts
test('hitKey: group 0 is the target id; distinct for targets 0..3 x groups 0..7', () => {
  expect(hitKey(3, 0)).toBe(3)
  const keys = new Set<number>(); for (let t = 0; t < 4; t++) for (let g = 0; g < 8; g++) keys.add(hitKey(t, g))
  expect(keys.size).toBe(32)
})
test('multi-hit: one box per group lands once per group', () => {
  // run 'multi' through its active frames against t
  expect(t.percent).toBe(6); expect([...a.hitIds].sort()).toEqual([hitKey(1, 0), hitKey(1, 1), hitKey(1, 2)])
})
test('two boxes of the same group never hit one target twice in a move use, even on different frames', () => { /* both group 1, frames 1 and 3 */ expect(t.percent).toBe(2) })
test('two groups overlapping on the same frame land one hit that frame (first listed), the other next frame', () => {
  // groups 0 and 1 both active on frames 1..2, damages 3 and 5
  // after frame 1: expect(t.percent).toBe(3); after frame 2: expect(t.percent).toBe(8)
})
test('hit keys never carry into the next move use (multi-hit re-hit across moves)', () => {
  // finish 'multi' (advanceMove clears hitIds), startMove 'multi' again
  expect(t.percent).toBe(12)
})
```

In `tests/characters.test.ts`:

```ts
test('validation rejects a hitbox group that is negative or non-integer', () => { /* group -1 and 1.5 */ expect(() => validateCharacters(bad)).toThrow(/group/) })
```

- [ ] **Step 2: Run** `npx vitest run tests/combat.test.ts tests/characters.test.ts`. Expected: FAIL (`hitKey` is not exported).
- [ ] **Step 3: Implement** the field, `hitKey`, the group-aware detection in `resolveHits` (record `hitKey(target.id, hb.group)`), the validation, and `group: 0` in bruiser's `hb()`.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS (all 120 old tests plus the new ones).
- [ ] **Step 5: Commit** `feat: multi-hit hit groups (hits once per group per move use)`

---

### Task 2: Projectiles in GameState (heavy)

**Files:**
- Create: `src/sim/projectiles.ts`, `tests/projectiles.test.ts`
- Modify: `src/sim/types.ts`, `src/characters/types.ts`, `src/characters/index.ts`, `src/sim/combat.ts`, `src/sim/state.ts`, `src/sim/step.ts`, `tests/state.test.ts` (re-pin)

**Interfaces:**
- Consumes: `hitKey` and the group rule from Task 1; `knockback`, `breakShield`, `checkKOs`.
- Produces:
  - `interface Projectile { owner: number; kind: number; x: number; y: number; vx: number; vy: number; facing: 1 | -1; life: number }`. `x/y` is the box centre; `kind` indexes the owner's `CharacterDef.projectiles`.
  - `GameState.projectiles: Projectile[]`; `createGame` sets `[]`.
  - `type HitStats = Pick<HitboxDef, 'damage' | 'baseKb' | 'kbGrowth' | 'angle' | 'hitstun'>`; `knockback(percent, weight, hb: HitStats)`.
  - `interface ProjectileDef extends HitStats { move: string /* move id credited in lastHit (Task 7) */; w: number; h: number; vx: number; vy: number; gravity: number; life: number }`; `CharacterDef.projectiles?: ProjectileDef[]`.
  - `MoveDef.spawn?: { frame: number; kind: number; x: number; y: number }`: on `statusFrame === frame`, fire one projectile at body centre + `(facing * x, y)`, with `vx = facing * def.vx + 0`, `vy = def.vy`, `life = def.life`.
  - `MAX_PROJECTILES = 8` per game. A spawn at the cap is skipped.
  - `spawnProjectiles(state: GameState, defs: Record<string, CharacterDef>): void`: players in index order, skipping dead or respawning players.
  - `stepProjectiles(state: GameState, defs: Record<string, CharacterDef>, stage: Stage): void`: per projectile, `vy += gravity`, then `x += vx`, `y += vy`, `life--`. It is removed at `life <= 0` or once its centre leaves the blast zone. Projectiles ignore platforms.
  - `resolveHits` also detects projectile hits, after player hits, from the same pre-frame state. A projectile skips its owner and any out-of-play or invulnerable target, and launches along `projectile.facing`. Shield handling is the same as for player hits. Every projectile that hit anything this frame (shield included) is removed after the hits apply.
  - `checkKOs` removes every projectile whose `owner` was KO'd this frame (stock lost or dead).
  - `step(state, inputs, prevInputs, stage = MAIN_STAGE, defs: Record<string, CharacterDef> = CHARACTERS)`. The order after the player loop is `spawnProjectiles → stepProjectiles → resolveHits → checkKOs → tickTimers`; update the header comment.
  - `state.ts`: `PROJECTILE_MIXERS` (mapped over `keyof Projectile`) and `GAME_MIXERS` (mapped over `keyof GameState`). The order is frame, rng, winner, over, players, then projectiles as count plus fields.
  - `validateCharacters` throws when `spawn.kind` does not index `projectiles`.

- [ ] **Step 1: Write the failing tests** in `tests/projectiles.test.ts`. Build a synthetic `SHOOTER` from bruiser: move `special` has `hitboxes: []` and `spawn { frame: 3, kind: 0, x: f(20), y: 0 }`; `projectiles: [{ move: 'special', w: f(10), h: f(10), vx: f(4), vy: 0, gravity: 0, life: 30, damage: 5, baseKb: f(2), kbGrowth: f(2), angle: 30, hitstun: 10 }]`. Pass `{ bruiser: SHOOTER }` as defs.

```ts
test('spawn fires one projectile on the spawn frame at body centre + mirrored offset', () => {
  // p facing -1, statusFrame 3: expect(s.projectiles).toEqual([{ owner: 0, kind: 0, x: p.x - f(20), y: p.y - (h >> 1), vx: -f(4), vy: 0, facing: -1, life: 30 }])
  // statusFrame 2 or 4: no spawn
})
test('projectile integrates vx/vy with gravity and is removed after life frames', () => { /* gravity f(1): after 2 steps vy === 2*f(1), y === y0 + 3*f(1); life 30 -> present after 29 steps, gone after 30 */ })
test('projectile leaving the blast zone is removed', ...)
test('spawn is skipped while MAX_PROJECTILES are live', () => { /* 8 live -> still 8 */ })
test('projectile hit: damage, hitstun, launch along the projectile facing, projectile removed', () => { expect(t.percent).toBe(5); expect(Math.sign(t.vx)).toBe(-1 /* facing -1 */); expect(s.projectiles).toEqual([]) })
test('owner is never hit by its own projectile; an invulnerable target lets it pass and it stays live', ...)
test('shielded target: shield -= damage*256, no percent or launch, projectile destroyed, player behind never hit', () => {
  // review focus 2: shield at x+40px, open target at x+60px, step 20 frames
  expect(shielder.percent).toBe(0); expect(shielder.shield).toBe(st.shieldMax - 5 * 256 /* minus SHIELD_DRAIN per held frame */)
  expect(behind.percent).toBe(0); expect(s.projectiles).toEqual([])
})
test('owner KO-d: its projectiles vanish on the KO frame and never hit; other owners keep theirs', () => {
  // review focus 1: owner 0 outside blast, projectiles of 0 and 1 live -> after checkKOs only owner 1's remain
})
test('through step: a fired projectile hits a target 100 px away', () => {
  // step(s, [SPECIAL, NEUTRAL], prev, MAIN_STAGE, { bruiser: SHOOTER }) then NEUTRAL; within 40 frames
  expect(t.percent).toBe(5)
})
```

In `tests/state.test.ts`:

```ts
test('checksum covers the projectile count and every projectile field', () => {
  // state with one projectile; mutate each key of Projectile (+1 / flip facing) and push a second one
  expect(checksum(c), k).not.toBe(base)
})
test('state with live projectiles survives a JSON round trip (no -0)', () => { expect(JSON.parse(JSON.stringify(g))).toEqual(g) })
```

- [ ] **Step 2: Run** `npx vitest run tests/projectiles.test.ts tests/state.test.ts`. Expected: FAIL (the module does not exist).
- [ ] **Step 3: Implement** the types, `projectiles.ts`, the combat additions, the mixers, the `step` wiring and the validation. Re-pin `checksum output is pinned` with the comment "re-pinned when projectiles joined the hash".
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: projectiles in game state (spawn, flight, hits, shield, owner KO cleanup)`

---

### Task 3: Move motion keyframes and landing switch (heavy)

**Files:**
- Create: `tests/motion.test.ts`
- Modify: `src/characters/types.ts`, `src/characters/index.ts`, `src/sim/moves.ts`, `src/sim/physics.ts:53-140`

**Interfaces:**
- Consumes: `applyMovement(p, input, prev, def, stage)`, `advanceMove`, `resolveHits`, `step(..., defs)` (Task 2).
- Produces:
  - `interface MotionKey { frame: number; vx?: number; vy?: number; gravityScale?: number }`. `vx/vy` are fixed-point px/frame with vx facing right; `gravityScale` is in FP units (256 = normal gravity).
  - `MoveDef.motion?: MotionKey[]`, with frames strictly ascending.
  - `motionAt(m: MoveDef, statusFrame: number): MotionKey | undefined`: the last key with `frame <= statusFrame`.
  - Physics, while `status === 'attack'`: gravity is multiplied by the active key's `gravityScale ?? 256`, as `fmul(gravity, scale)`. The key's `vx` overrides `p.vx` every frame it is active, as `facing * vx + 0`, after friction and drift. Its `vy` overrides `p.vy` every frame, after gravity, and may exceed `fallSpeed`. If `vy < 0` while grounded, the player leaves the ground on that frame (`grounded = false`, `onPlatform = -1`). A key with no fields releases control back to normal physics. A hit (`moveId = null`) ends all motion.
  - `MoveDef.onLand?: string`: landing mid-move switches to that move (`moveId = onLand`, `statusFrame = 0`, `hitIds = []`) instead of applying `landingLag`.
  - `validateCharacters` throws on motion frames that are not strictly ascending, and on an `onLand` that names a missing move.

- [ ] **Step 1: Write the failing tests** in `tests/motion.test.ts`. They use synthetic moves on a bruiser clone and drive `advanceMove` then `applyMovement` per frame, as `step` does.

```ts
test('motionAt: last key at or before statusFrame, undefined before the first key', () => { expect(motionAt(m, 0)).toBeUndefined(); expect(motionAt(m, 5)).toBe(m.motion![1]) })
test('held vx key: vx === facing*vx each active frame (overrides friction), released by an empty key', () => {
  // grounded, facing -1, key {frame 0, vx f(6)}, {frame 10}
  // frames 0..9: expect(p.vx).toBe(-f(6)); frame 10 onward: friction decays it
})
test('vy key holds vertical speed; gravityScale 0 freezes vy; gravityScale 128 halves gravity', ...)
test('a negative vy key lifts a grounded player off the ground that frame', () => { expect(p.grounded).toBe(false); expect(p.onPlatform).toBe(-1); expect(p.y).toBeLessThan(0) })
test('no motion once a hit interrupts the move (moveId null)', ...)
test('landing mid-move with onLand switches to that move at statusFrame 0 with empty hitIds, no landingLag skip', () => { expect(p.moveId).toBe('land'); expect(p.statusFrame).toBe(0); expect(p.hitIds).toEqual([]) })
test('onLand shockwave can hit a target the airborne part already hit', () => {
  // review focus 3: a.hitIds = [hitKey(1,0)] during the dive; land; advance to the shockwave's active frame
  resolveHits(g, defs); expect(t.percent).toBeGreaterThan(0)
})
test('validation rejects unsorted motion frames and an onLand naming a missing move', ...)
```

- [ ] **Step 2: Run** `npx vitest run tests/motion.test.ts`. Expected: FAIL (`motionAt` is not exported).
- [ ] **Step 3: Implement** the types, `motionAt`, the physics hooks (gravity scale, overrides before integration, lift-off before the ground-glue block, the `onLand` branch ahead of the `landingLag` branch) and the validation.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: data-driven move motion keyframes and onLand move switch`

---

### Task 4: Direction-aware move selection and once-per-airtime up special (heavy)

**Files:**
- Modify: `src/characters/types.ts`, `src/sim/moves.ts:34-64`, `src/sim/types.ts`, `src/sim/state.ts`, `src/sim/physics.ts` (landing), `src/sim/defense.ts:146-157` (grab), `src/sim/combat.ts` (`checkKOs`), `tests/state.test.ts` (re-pin)
- Test: `tests/moves.test.ts`

**Interfaces:**
- Consumes: `CharStats.runSpeed`; landing and ledge-grab code paths.
- Produces:
  - `MOVE_IDS = ['jab','ftilt','utilt','dtilt','dashattack','fsmash','usmash','dsmash','nair','fair','bair','uair','dair','nspecial','sspecial','uspecial','dspecial'] as const` in `characters/types.ts`.
  - `selectMove(p, input, prev, def: CharacterDef = CHARACTERS[p.charId]): string | null`. Its existing signature still works.
  - `PlayerState.upSpecialUsed: number` (0 or 1). `createGame` sets 0, and it is added to `PLAYER_MIXERS`. `startMove` sets it to 1 when the move started is `uspecial`. Landing, ledge grab and a respawn in `checkKOs` set it back to 0. Being hit does not.
  - Selection table (the existing `vertical` / `horizontal` / deadzone / flick rules; ATTACK still beats SPECIAL):
    - ATTACK in the air: up → `uair`; down → `dair`; toward facing → `fair`; away from facing → `bair`; neutral → `nair`.
    - ATTACK on the ground, vertical: a flick (`|sy| > 100` while `|stickY(prev)| <= 100`) → `usmash`/`dsmash`; otherwise → `utilt`/`dtilt`.
    - ATTACK on the ground, horizontal: a flick → `fsmash`. Otherwise, if `status === 'run'`, `|vx| >= runSpeed` and the stick points toward facing → `dashattack`. Otherwise → `ftilt`. Neutral → `jab`.
    - SPECIAL: up → `uspecial`, or null when `upSpecialUsed === 1`; down → `dspecial`; horizontal → `sspecial`; neutral → `nspecial`.
  - Fallbacks, applied when the chosen id is missing from `def.moves` (the first present id wins, otherwise null): `fsmash: ['smash','ftilt']`, `usmash: ['utilt']`, `dsmash: ['dtilt']`, `dashattack: ['ftilt']`, `bair|uair|dair: ['nair']`, and `*special: ['special']`. With these, bruiser behaves exactly as today. The once-per-airtime rule applies only when the resolved id is `uspecial`.
  - `startMove` turns to the stick for `fsmash`, `smash` and `ftilt` on the ground (as today), and for `sspecial` on the ground or in the air.

- [ ] **Step 1: Write the failing tests** in `tests/moves.test.ts`. `ALL` is bruiser with every `MOVE_IDS` entry mapped to bruiser's jab data.

```ts
test('grounded vertical: flick picks usmash/dsmash, held picks utilt/dtilt', () => {
  expect(selectMove(p, inp(BTN.ATTACK | BTN.UP), NEUTRAL, ALL)).toBe('usmash'); expect(selectMove(p, inp(BTN.ATTACK | BTN.UP), inp(BTN.UP), ALL)).toBe('utilt')
  expect(selectMove(p, inp(BTN.ATTACK, 0, 127), inp(0, 0, 30), ALL)).toBe('dsmash'); expect(selectMove(p, inp(BTN.ATTACK, 0, 80), inp(0, 0, 80), ALL)).toBe('dtilt')
})
test('dash attack only at full run speed with the stick held forward; flick is still fsmash', () => {
  // run.status='run', vx=runSpeed, facing 1, held RIGHT: 'dashattack'; vx=runSpeed-1: 'ftilt'; RIGHT pressed this frame: 'fsmash'
})
test('airborne direction relative to facing picks fair/bair/uair/dair/nair; keyboard diagonals are vertical', () => {
  // facing 1: RIGHT->fair, LEFT->bair, UP->uair, DOWN->dair, none->nair; facing -1: LEFT->fair; {sx:90, sy:-127}->uair
})
test('SPECIAL + direction picks nspecial/sspecial/uspecial/dspecial; sspecial turns to the stick in the air', () => { startMove(air, 'sspecial', inp(BTN.SPECIAL | BTN.LEFT)); expect(air.facing).toBe(-1) })
test('bruiser keeps its old moves for every new input via fallbacks', () => {
  // grounded: UP flick->'utilt', DOWN flick->'dtilt', RIGHT flick->'smash', full-speed run->'ftilt'; air: LEFT->'nair', UP->'nair'; SPECIAL+any dir->'special'
})
test('a character with neither the move nor a fallback selects nothing', () => { expect(selectMove(p, inp(BTN.ATTACK), NEUTRAL, { ...def, moves: {} })).toBeNull() })
test('up special is once per airtime: re-armed by landing, ledge grab and respawn, not by a hit', () => {
  // review focus 4: startMove(p,'uspecial') -> upSpecialUsed 1; selectMove(fall, SPECIAL|UP, ALL) -> null
  // applyMovement landing -> 0; applyDefense ledge grab -> 0; checkKOs respawn -> 0; resolveHits on p -> stays 1
})
```

The existing field loop in `state.test.ts` covers the new field in the checksum.

- [ ] **Step 2: Run** `npx vitest run tests/moves.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the table, the fallbacks, the flag and its re-arm points. Re-pin the checksum test ("re-pinned when upSpecialUsed joined the hash").
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS. The bruiser tests in `moves.test.ts` and `input.test.ts` pass unchanged.
- [ ] **Step 5: Commit** `feat: direction-aware move selection (smashes, dash attack, aerial and special directions)`

---

### Task 5: Gecko, part 1: stats, ground normals, dash attack, smashes (light)

**Files:**
- Create: `src/characters/build.ts` (move `hb()` out of `bruiser.ts`, unchanged, and export it), `src/characters/gecko.ts`, `tests/gecko.test.ts`
- Modify: `src/characters/bruiser.ts` (import `hb`), `src/characters/index.ts` (register `gecko: GECKO` after bruiser)

**Interfaces:**
- Consumes: `hb()`, `MotionKey`, `MOVE_IDS`, `hitKey`, and `step(..., defs)`.
- Produces: `GECKO: CharacterDef`, with `id: 'gecko'`, `name: 'Gecko'`, and its own colour (a green such as `#5fbf5a`). It carries moves `jab, ftilt, utilt, dtilt, dashattack, fsmash, usmash, dsmash`.
  - Stats (the builder's call): light-to-mid weight (~88), good air control (`airSpeed` and `airAccel` above bruiser's), about 30x44 px. `runSpeed / groundAccel` must be at least 6, so a keyboard ftilt window exists before full run speed.
  - Original move ideas (names in comments only): jab = quick snout snap; ftilt = low tail flick; utilt = head-butt arc overhead; dtilt = low claw swipe; dashattack = belly-slide lunge (a motion key with forward `vx`); fsmash = lunging two-claw rake; usmash = frill flare above the head; dsmash = tail sweep hitting both sides (front box angle < 90, back box at `x < 0` with angle 180-θ so it launches backward, both group 0).

- [ ] **Step 1: Write the failing tests** in `tests/gecko.test.ts`. The sanity loop iterates `Object.keys(GECKO.moves)`, so Task 6 moves are covered automatically.

```ts
test('gecko is registered and passes validation', () => { expect(CHARACTERS.gecko.name).toBe('Gecko'); expect(() => validateCharacters(CHARACTERS)).not.toThrow() })
test('gecko is lighter than bruiser with better air control, and has a keyboard ftilt window', () => {
  expect(g.weight).toBeLessThan(b.weight); expect(g.airSpeed).toBeGreaterThan(b.airSpeed); expect(g.airAccel).toBeGreaterThan(b.airAccel)
  expect(Math.ceil(g.runSpeed / g.groundAccel)).toBeGreaterThanOrEqual(6)
})
test('every gecko move has sane frame data', () => {
  // startup>=1, active>=1, endlag>=0; boxes inside the active range and covering every active frame
  // (a move with spawn may have no boxes); all numbers integers; angle in 0..359; group >= 0
})
test('ground kit: jab fastest; every smash out-damages and out-grows every tilt and jab', () => { /* over jab,ftilt,utilt,dtilt,dashattack vs fsmash,usmash,dsmash */ })
test('dsmash hits both sides: a front box launching forward, a back box launching backward', () => {
  expect(m.hitboxes.some(h => h.x > 0 && cosFP(h.angle) > 0)).toBe(true); expect(m.hitboxes.some(h => h.x < 0 && cosFP(h.angle) < 0)).toBe(true)
})
test('dash attack lunges forward (motion vx > 0)', ...)
test('through step: dsmash launches a bruiser standing behind gecko away from gecko', () => { expect(Math.sign(t.vx)).toBe(Math.sign(t.x - p.x)) })
```

- [ ] **Step 2: Run** `npx vitest run tests/gecko.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `build.ts` and `gecko.ts` (stats plus these eight moves). The numbers are estimates; leave a comment saying they are tunable.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: gecko character, ground normals, dash attack and smashes`

---

### Task 6: Gecko, part 2: aerials, specials, end-to-end move tests (light data; its tests are the end-to-end gate)

**Files:**
- Modify: `src/characters/gecko.ts`
- Test: `tests/gecko.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1 to 5. Uses `readKeyboard(0, keys)` for the input table.
- Produces: Gecko moves `nair, fair, bair, uair, dair, nspecial, sspecial, uspecial, dspecial, dspecialLand`, plus `GECKO.projectiles` (one kind).
  - nair: a spinning roll, multi-hit. At least 3 low-knockback groups (small `baseKb`, `kbGrowth` 0) and a final launching group.
  - fair: forward chomp. bair: backward tail lash (box `x < 0`, launches backward). uair: upward flip-kick. dair: a stomp spike (angle 250..290).
  - nspecial: spits an arcing glob (`spawn`, `hitboxes: []`; projectile `move: 'nspecial'`).
  - sspecial: a scrambling charge. Motion holds forward `vx` and sets no `vy`; gravity scale is at least 128, so it cannot stall.
  - uspecial: a spring leap. A motion `vy < 0` rise with a hitbox, `movable: true`.
  - dspecial: ground pound. A small hop key (`vy < 0`), a stall key (`gravityScale: 0, vy: 0`), then a dive key (`vy` > `fallSpeed`) held to the end of the move, with a downward hitbox during the dive. `onLand: 'dspecialLand'`.
  - dspecialLand: the shockwave. `startup` 1, with boxes on both sides at the feet. It is never selected directly.

- [ ] **Step 1: Write the failing tests** in `tests/gecko.test.ts`. `EMPTY` is a stage with no platforms and a blast zone of ±5000 px.

```ts
test('gecko has exactly MOVE_IDS plus dspecialLand', () => { expect(Object.keys(GECKO.moves).sort()).toEqual([...MOVE_IDS, 'dspecialLand'].sort()) })
test('every move is reachable with the documented keyboard inputs (through step)', () => {
  // rows [setup, prevKeys, keys, expected]; setup: 'ground' (landed idle, facing right), 'air' (EMPTY, facing right), 'run' (hold KeyD 20 frames)
  // ground: [] [F] jab | [D] [D,F] ftilt | [] [D,F] fsmash | [W] [W,F] utilt | [] [W,F] usmash | [S] [S,F] dtilt | [] [S,F] dsmash | [G] nspecial | [D,G] sspecial | [S,G] dspecial
  // run: [D] [D,F] dashattack ; air: [F] nair | [D,F] fair | [A,F] bair | [W,F] uair | [S,F] dair | [W,G] uspecial
  expect(s.players[0].moveId, name).toBe(expected)
})
test('nair is multi-hit: >= 3 groups and >= 3 hits on an airborne gecko beside it (EMPTY stage, through step)', ...)
test('bair launches backward; dair spikes (vy > 0 on hit)', ...)
test('nspecial fires a glob that hits a bruiser 150 px ahead', () => { expect(t.percent).toBe(GECKO.projectiles![0].damage) })
test('sspecial travels >= 60 px forward and does not gain height', ...)
test('uspecial rises once; a second SPECIAL+UP in the same airtime starts nothing', () => {
  // review focus 4: after the first uspecial ends (status 'fall'), press again
  expect(s.players[0].moveId).toBeNull(); expect(s.players[0].y).toBeGreaterThan(yBefore)
})
test('in mid-air no gecko move except uspecial ends higher than it started (no infinite recovery)', () => {
  // review focus 4: for each air-startable move on EMPTY, startMove, run NEUTRAL until moveId null
  expect(yEnd, id).toBeGreaterThan(y0) // uspecial: toBeLessThan
})
test('dspecial: stall, dive, then the landing shockwave hits bruisers on both sides', () => { /* targets 25 px left and right of the landing spot */ expect(left.percent > 0 && right.percent > 0).toBe(true) })
test('determinism with projectiles live: identical checksums on replay; snapshot and JSON round trip mid-flight resume identically', () => {
  // record 1500 frames gecko vs gecko with lcg inputs (frequent SPECIAL taps); pick a frame with projectiles.length > 0
  // replay twice -> equal sums; cloneState at that frame -> same tail sums; JSON round trip -> toEqual and same tail sums
})
```

- [ ] **Step 2: Run** `npx vitest run tests/gecko.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the data. Tune the numbers until the step-level tests pass. Keep the multi-hit groups low-knockback so the target stays inside the next group's box.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: gecko aerials and specials (projectile, charge, recovery, ground pound)`

---

### Task 7: Training mode in the sim (heavy)

**Files:**
- Create: `tests/training.test.ts`
- Modify: `src/sim/types.ts`, `src/sim/state.ts`, `src/sim/combat.ts`, `tests/state.test.ts` (re-pin)

**Interfaces:**
- Consumes: `ProjectileDef.move` (Task 2); `GAME_MIXERS`.
- Produces:
  - `createGame(charIds, stocks, seed, opts: { training?: boolean } = {})`. It sets `training` (default false) and `lastHit: null`.
  - `GameState.training: boolean`; `interface LastHit { attacker: number; target: number; move: string; damage: number }`; `GameState.lastHit: LastHit | null`. Both are added to `GAME_MIXERS`.
  - `resolveHits` sets `lastHit` on every unshielded hit it applies, so the last one applied wins. `move` is the attacker's `moveId`, or `ProjectileDef.move` for a projectile hit.
  - `checkKOs` with `training`: a KO never costs a stock (the player always respawns as now), and `over`/`winner` are never set.
  - `resetDummy(s: GameState): GameState` in `state.ts`. It is pure. Every player with index ≥ 1 is replaced by the player `createGame(sameCharIds, sameStocks, 0, { training: s.training })` would produce for that slot. It sets `projectiles = []` and `lastHit = null`, and leaves player 0, `frame`, `rng` and `training` unchanged.

- [ ] **Step 1: Write the failing tests** in `tests/training.test.ts`.

```ts
test('training: KO never costs a stock, the player respawns at its spawn, the match never ends', () => {
  // stocks 1, push the dummy outside the blast zone 3 times through step
  expect(s.players[1].stocks).toBe(1); expect(s.over).toBe(false); expect(s.winner).toBeNull()
})
test('createGame defaults to versus: training false, lastHit null', ...)
test('lastHit records attacker, target, move and damage of the latest unshielded hit; projectile hits use ProjectileDef.move', () => {
  expect(s.lastHit).toEqual({ attacker: 0, target: 1, move: 'jab', damage: jabBox.damage })
  // a shielded hit afterwards leaves lastHit unchanged
})
test('resetDummy clears projectiles and lastHit; dummy equals a fresh dummy; P1, frame, rng untouched; input not mutated', () => {
  // review focus 5: mid-combo state with live projectiles, dummy in hitstun at 87% off-stage, P1 mid-nair with hitIds [1]
  expect(r.projectiles).toEqual([]); expect(r.lastHit).toBeNull()
  expect(r.players[1]).toEqual(createGame(['gecko','bruiser'], 1, 0, { training: true }).players[1])
  expect(r.players[0]).toEqual(s.players[0]); expect(r.frame).toBe(s.frame); expect(r.rng).toEqual(s.rng); expect(checksum(s)).toBe(before)
})
test('checksum covers training and every lastHit field', ...)
```

- [ ] **Step 2: Run** `npx vitest run tests/training.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the changes above. Re-pin the checksum test ("re-pinned when training and lastHit joined the hash").
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: training mode in the sim (infinite stocks, lastHit, resetDummy)`

---

### Task 8: Renderer: projectiles, F3 overlay, training HUD (light)

**Files:**
- Modify: `src/render/draw.ts`, `src/render/hud.ts`
- Test: `tests/render.test.ts` (reuse `fakeCtx`)

**Interfaces:**
- Consumes: `GameState.projectiles/training/lastHit`, `CharacterDef.projectiles`, `MOVE_IDS`.
- Produces:
  - `drawGame` draws each projectile as a filled circle (`arc`) of radius `w/2`, in the owner's `def.color`, at the projectile's centre. With `debug`, it also outlines the projectile's hitbox with `strokeRect`, in the same red as move hitboxes.
  - `MOVE_NAMES: Record<string, string>` exported from `hud.ts`. It holds generic names for every `MOVE_IDS` entry plus `smash`, `special` and `dspecialLand` (e.g. `fsmash: 'forward smash'`, `dspecialLand: 'ground pound shockwave'`). Unknown ids show as raw ids.
  - `drawHud` with `s.training`: shows both percents as now, hides stock icons, and shows the banner text `Last hit: ${MOVE_NAMES[move]} ${damage}%`, or `Last hit: -` when `lastHit` is null. Versus HUD is unchanged.

- [ ] **Step 1: Write the failing tests**

```ts
test('projectiles are drawn at their position; F3 overlay outlines their hitbox', () => {
  expect(calls).toContain(`arc(${toPx(pr.x)},${toPx(pr.y)},${toPx(w) / 2},0,${Math.PI * 2})`)
  expect(calls).toContain(`strokeRect(${toPx(pr.x - w / 2)},${toPx(pr.y - h / 2)},${toPx(w)},${toPx(h)})`) // debug only
})
test('training HUD: both percents, last hit name and damage, no stock icons, no banner', () => { expect(calls.some(c => c.includes('Last hit: forward smash 16%'))).toBe(true) })
test('MOVE_NAMES has a readable name for every MOVE_ID and dspecialLand', ...)
test('renderer never mutates state with projectiles live', () => { expect(JSON.stringify(s)).toBe(snapshot) })
```

- [ ] **Step 2: Run** `npx vitest run tests/render.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the drawing and HUD changes.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: draw projectiles and their F3 boxes, training HUD with last hit`

---

### Task 9: App wiring, training as the default page, controls footer (light)

**Files:**
- Create: `src/app/mode.ts`, `src/render/controls.ts`, `tests/app.test.ts`
- Modify: `src/input/keyboard.ts`, `src/app/main.ts`, `index.html`, `README.md` (controls section: training is the default page, plus the R/T keys)

**Interfaces:**
- Consumes: `createGame(..., { training })`, `resetDummy`, `KEY_LAYOUTS`, `MOVE_NAMES`, `BTN`.
- Produces:
  - `UI_KEYS = { debug: 'F3', reset: 'KeyR', dummyShield: 'KeyT' } as const` in `keyboard.ts`. `main.ts` reads its keys only from here.
  - `type Mode = { training: true } | { training: false; players: number }`.
  - `parseMode(search: string): Mode`. Only a `players` value that parses as an integer starts versus, clamped to 2..4. Anything else is training.
  - `dummyInput(shield: boolean): FrameInput`: `NEUTRAL`, or `{ buttons: BTN.SHIELD, sx: 0, sy: 0 }`.
  - `keyLabel(code: string): string`: `KeyX` → `X`, `Space` → `Space`, `Comma` → `,`, `Period` → `.`, `Slash` → `/`, `Enter` → `Enter`, `ArrowLeft` → `←` (and so on), `F3` → `F3`.
  - `controlsHtml(): string`: the footer's inner HTML, built from `KEY_LAYOUTS[0]`, `UI_KEYS` and `MOVE_NAMES`. It explains: move, jump, shield, spot dodge; attack neutral = jab; direction then attack = tilt; direction and attack together = smash (up, down and forward); attack while running at full speed = dash attack; aerials by direction relative to facing; special plus none, side, up or down for each of the four specials (up is once per airtime); R resets the dummy; T toggles the dummy's shield; F3 shows hitboxes; `?players=2|3|4` starts versus.
  - `main.ts`. In training mode: `createGame(['gecko','bruiser'], 1, seed, { training: true })`; inputs are `[readKeyboard(0, keys), dummyInput(dummyShield)]`; `UI_KEYS.reset` calls `state = resetDummy(state)`; `UI_KEYS.dummyShield` toggles `dummyShield`. In versus mode the old flow is unchanged (all `'bruiser'`, R restarts after the match). It sets `#controls` innerHTML to `controlsHtml()` at startup.
  - `index.html`: the body is a flex column. The canvas fills the remaining height (`flex: 1; min-height: 0`), and `<footer id="controls">` sits below it (max 35vh, scrolls).

- [ ] **Step 1: Write the failing tests** in `tests/app.test.ts`.

```ts
test('parseMode: default and invalid -> training; ?players=N -> versus clamped 2..4', () => {
  expect(parseMode('')).toEqual({ training: true }); expect(parseMode('?players=abc')).toEqual({ training: true })
  expect(parseMode('?players=3')).toEqual({ training: false, players: 3 }); expect(parseMode('?players=9')).toEqual({ training: false, players: 4 })
})
test('dummyInput is NEUTRAL, or SHIELD held when toggled', ...)
test('footer lists every P1 key and every UI key, labelled from keyboard.ts', () => {
  for (const code of [...Object.values(KEY_LAYOUTS[0]), ...Object.values(UI_KEYS)]) expect(html, code).toContain(keyLabel(code))
  expect(keyLabel('KeyF')).toBe('F'); expect(keyLabel('Comma')).toBe(','); expect(keyLabel('Space')).toBe('Space')
})
test('footer explains every move by name (tilts, smashes, dash attack, aerials, all four specials)', () => { for (const id of MOVE_IDS) expect(html, id).toContain(MOVE_NAMES[id]) })
test('index.html has the controls footer and still loads main.ts', () => { /* readFileSync('index.html') */ expect(src).toContain('id="controls"'); expect(src).toContain('/src/app/main.ts') })
```

- [ ] **Step 2: Run** `npx vitest run tests/app.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the modules, `main.ts`, `index.html` and the README controls section.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS. Then run `npx vite preview` and check that the page responds with 200.
- [ ] **Step 5: Commit** `feat: training mode as the default page with a generated controls footer`

---

## Owner checks (cannot be verified headlessly)

- Feel against the commercial game you know: Gecko's weight, air control and timings, and whether heavy hits feel heavy (all numbers live in `src/characters/gecko.ts`).
- Keyboard ftilt timing: a tilt needs ATTACK within about 6 frames of pressing the direction, or you get a dash attack. Is that comfortable, or do you want a different scheme?
- Whether nair's hits link (the target stays in for every hit) at low and high percent.
- The ground pound: hop, stall, dive speed, and the shockwave reach on both sides.
- Projectile look (a coloured circle), arc and range; whether 8 on screen is enough.
- Dummy shield: a held shield still drains and breaks after about 5 s, as for real players. Keep that, or make the dummy's shield infinite?
- In a real browser: footer layout and canvas sizing at your window size, F3 showing projectile and shockwave boxes, and the HUD last-hit line being readable.
- Training is keyboard-only for P1 (per the spec). Say if you want a gamepad for P1 in training.
- Versus (`?players=`) is still all-bruiser. Say if you want Gecko selectable there.
