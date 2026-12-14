# Local Fighter Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deterministic, locally playable 2–4 player platform fighter on a Battlefield-style stage, deployed to GitHub Pages.

**Architecture:** A pure deterministic sim (`step(state, inputs) -> state`) using integer fixed-point math, fully separate from rendering and input. Characters are data files. A fixed 60 fps loop feeds keyboard/gamepad input to the sim; the renderer only reads state.

**Tech Stack:** TypeScript, Vite, Vitest, HTML Canvas 2D, GitHub Actions for Pages deploy.

**Spec:** `docs/superpowers/specs/2026-12-08-platform-fighter-design.md`

This is plan 1 of 3. Plan 2 (online: Firebase lobby, Trystero WebRTC, lockstep, then rollback + checksum exchange) and plan 3 (friend characters) follow once this sim exists. This plan keeps the sim snapshot-able and deterministic so they can build on it.

## Global Constraints

- Sim is deterministic: integer / fixed-point math only (`FP = 256` units per pixel), no `Math.random`, no `Date`/`performance.now`, no `Math.sin/cos` at runtime (use the committed trig table), fixed player iteration order (by index).
- Sim state is plain serializable data (no classes, Maps, functions) so it can be cloned and rolled back.
- `step` is pure: it returns a new state and never mutates its input.
- Simulation runs at 60 fps fixed timestep; rendering never writes to sim state.
- Up to 4 players, free-for-all, stocks. One stage: Battlefield-style (one solid main platform, three soft floating platforms).
- Original characters only: no Nintendo names, art, music or stage. Placeholder art is coloured rectangles with a name label.
- Static build only (GitHub Pages): Vite `base: './'`.

## Review Focus

1. Tab hidden or throttled, then restored: the loop must cap catch-up steps (max 5 per rendered frame) instead of spiralling. Test in Task 8.
2. Two players KO'd on the same frame on their last stock: match ends as a draw (no winner), not a crash or an arbitrary winner. Test in Task 5.
3. One attack's active window overlapping a target for many frames: it must hit each target at most once per move use. Test in Task 5.
4. Gamepad unplugged mid-match: that player's input becomes neutral, the game keeps running. Test in Task 8.
5. Simultaneous opposite directions (LEFT+RIGHT) or both sticks released: treated as neutral, no NaN or drift. Test in Task 3.

---

## File Structure

```
package.json, tsconfig.json, vite.config.ts, vitest.config.ts, index.html
.github/workflows/deploy.yml
scripts/gen-trig.mjs                  one-off generator for the trig table
src/sim/fixed.ts                      fixed-point helpers
src/sim/rng.ts                        seeded PRNG
src/sim/trig.ts                       generated integer sin/cos table (committed literal)
src/sim/types.ts                      GameState, PlayerState, FrameInput, BTN
src/sim/stage.ts                      Stage type + BATTLEFIELD
src/sim/state.ts                      createGame, cloneState, checksum
src/sim/physics.ts                    movement, gravity, platforms, blast zones
src/sim/moves.ts                      move state machine (startup/active/endlag)
src/sim/combat.ts                     hit detection, damage, knockback, hitstun
src/sim/defense.ts                    shield, dodge, ledge grab
src/sim/step.ts                       step(): orchestrates the above in a fixed order
src/characters/types.ts               CharacterDef, MoveDef, HitboxDef
src/characters/bruiser.ts             first archetype
src/characters/index.ts               CHARACTERS registry
src/input/keyboard.ts, gamepad.ts     raw device -> FrameInput
src/render/draw.ts, hud.ts            canvas drawing, HUD, debug overlay
src/app/loop.ts                       fixed-timestep loop
src/app/main.ts                       wires it together
tests/*.test.ts                       one test file per sim module
```

---

### Task 1: Scaffold, fixed-point, PRNG, trig table

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `scripts/gen-trig.mjs`, `src/sim/fixed.ts`, `src/sim/rng.ts`, `src/sim/trig.ts`
- Test: `tests/fixed.test.ts`, `tests/rng.test.ts`, `tests/trig.test.ts`

**Interfaces:**
- Produces:
  - `FP: 256`; `toFixed(px: number): number`; `toPx(f: number): number`; `fmul(a: number, b: number): number` (truncating); `fdiv(a: number, b: number): number`
  - `type Rng = { s: number }`; `createRng(seed: number): Rng`; `nextU32(r: Rng): number` (mutates `r`); `nextInt(r: Rng, max: number): number`
  - `sinFP(deg: number): number`, `cosFP(deg: number): number`: degrees normalised to 0..359, results in fixed-point (`FP` = 1.0)

- [ ] **Step 1: Scaffold.** `npm init`, add `vite`, `typescript`, `vitest` as dev dependencies, scripts `dev`, `build`, `test`. `vite.config.ts` sets `base: './'`. `index.html` has a full-window `<canvas id="game">` and loads `src/app/main.ts`.
- [ ] **Step 2: Write failing tests**

```ts
test('fixed round trip', () => { expect(toPx(toFixed(10))).toBe(10) })
test('fmul truncates toward zero', () => { expect(fmul(toFixed(1.5), toFixed(2))).toBe(toFixed(3)); expect(fmul(-3, 128)).toBe(-2) })
test('rng same seed same sequence', () => { const a = createRng(7), b = createRng(7); for (let i = 0; i < 100; i++) expect(nextU32(a)).toBe(nextU32(b)) })
test('nextInt in range', () => { const r = createRng(1); for (let i = 0; i < 1000; i++) { const n = nextInt(r, 6); expect(n >= 0 && n < 6).toBe(true) } })
test('trig table', () => { expect(sinFP(0)).toBe(0); expect(sinFP(90)).toBe(FP); expect(cosFP(0)).toBe(FP); expect(cosFP(180)).toBe(-FP); expect(sinFP(-90)).toBe(-FP); expect(sinFP(450)).toBe(FP) })
```

- [ ] **Step 3: Run `npx vitest run`**: expect FAIL (modules missing).
- [ ] **Step 4: Implement** `fixed.ts` and `rng.ts` (use mulberry32 or xorshift32 on a 32-bit state stored in `r.s`). Write `scripts/gen-trig.mjs` to print a 360-entry `Math.round(Math.sin(d*PI/180)*256)` array; run it once and paste the output into `src/sim/trig.ts` as a literal array (so runtime never calls `Math.sin`). `sinFP`/`cosFP` index it with `((deg % 360) + 360) % 360` (cos = sin of deg+90).
- [ ] **Step 5: Run tests**: expect PASS.
- [ ] **Step 6: Commit** `feat: scaffold, fixed-point, rng, trig table`

---

### Task 2: Types, stage, state, snapshot, checksum

**Files:**
- Create: `src/sim/types.ts`, `src/sim/stage.ts`, `src/sim/state.ts`
- Test: `tests/state.test.ts`

**Interfaces:**
- Consumes: `Rng`, `createRng`, `toFixed` (Task 1)
- Produces:
  - `BTN = { LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8, JUMP: 16, ATTACK: 32, SPECIAL: 64, SHIELD: 128 }`
  - `interface FrameInput { buttons: number; sx: number; sy: number }` (stick −127..127, 0 = neutral); `NEUTRAL: FrameInput`
  - `type Status = 'idle'|'run'|'jump'|'fall'|'attack'|'hitstun'|'shield'|'dodge'|'ledge'|'dead'`
  - `interface PlayerState { id: number; charId: string; x: number; y: number; vx: number; vy: number; facing: 1|-1; grounded: boolean; onPlatform: number; jumpsLeft: number; status: Status; statusFrame: number; moveId: string|null; percent: number; stocks: number; hitstun: number; shield: number; invuln: number; respawn: number; hitIds: number[] }` (all positions/velocities fixed-point; `onPlatform` is −1 when airborne; `hitIds` holds ids of players already hit by the current move use)
  - `interface GameState { frame: number; rng: Rng; players: PlayerState[]; winner: number | null /* −1 = draw */; over: boolean }`
  - `interface Platform { id: number; x1: number; x2: number; y: number; solid: boolean }`; `interface Stage { platforms: Platform[]; blast: { left: number; right: number; top: number; bottom: number }; spawns: { x: number; y: number }[] }`; `BATTLEFIELD: Stage` (one solid main platform, three soft platforms: two lower side ones and one higher centre one; four spawn points above the main platform; blast zones well outside the platforms)
  - `createGame(charIds: string[], stocks: number, seed: number): GameState`; `cloneState(s: GameState): GameState` (deep copy); `checksum(s: GameState): number` (32-bit integer over all sim fields in fixed order)

- [ ] **Step 1: Write failing tests**

```ts
test('createGame places N players at distinct spawns with given stocks', () => { const g = createGame(['bruiser','bruiser','bruiser'], 3, 1); expect(g.players).toHaveLength(3); expect(new Set(g.players.map(p => p.x)).size).toBe(3); expect(g.players.every(p => p.stocks === 3 && p.percent === 0)).toBe(true) })
test('cloneState is deep', () => { const g = createGame(['bruiser','bruiser'], 3, 1); const c = cloneState(g); c.players[0].x += 1; c.rng.s += 1; expect(g.players[0].x).not.toBe(c.players[0].x); expect(g.rng.s).not.toBe(c.rng.s) })
test('checksum equal for clones, differs after change', () => { const g = createGame(['bruiser','bruiser'], 3, 1); const c = cloneState(g); expect(checksum(c)).toBe(checksum(g)); c.players[1].percent = 5; expect(checksum(c)).not.toBe(checksum(g)) })
test('stage has one solid and three soft platforms', () => { expect(BATTLEFIELD.platforms.filter(p => p.solid)).toHaveLength(1); expect(BATTLEFIELD.platforms.filter(p => !p.solid)).toHaveLength(3) })
```

- [ ] **Step 2: Run tests**: expect FAIL.
- [ ] **Step 3: Implement** the types and the three functions above. `createGame` rejects fewer than 2 or more than 4 players by throwing. Snapshot-ability: `JSON.parse(JSON.stringify(state))` must deep-equal the state (assert this in a test too).
- [ ] **Step 4: Run tests**: expect PASS.
- [ ] **Step 5: Commit** `feat: sim types, battlefield stage, snapshot, checksum`

---

### Task 3: Movement physics

**Files:**
- Create: `src/characters/types.ts` (stats part only), `src/characters/bruiser.ts` (stats only), `src/characters/index.ts`, `src/sim/physics.ts`
- Test: `tests/physics.test.ts`

**Interfaces:**
- Consumes: `PlayerState`, `FrameInput`, `BTN`, `Stage`, `fmul`, `toFixed` (Tasks 1–2)
- Produces:
  - `interface CharStats { runSpeed: number; airSpeed: number; airAccel: number; groundAccel: number; friction: number; gravity: number; fallSpeed: number; jumpVel: number; doubleJumpVel: number; maxJumps: number; weight: number; width: number; height: number }` (all fixed-point per frame)
  - `interface CharacterDef { id: string; name: string; color: string; stats: CharStats; moves: Record<string, MoveDef> }` (`MoveDef` is added in Task 4; use a forward-declared placeholder type here)
  - `CHARACTERS: Record<string, CharacterDef>` with `bruiser` registered
  - `applyMovement(p: PlayerState, input: FrameInput, prev: FrameInput, def: CharacterDef, stage: Stage): void` (mutates the player, called by `step` on its cloned state): ground run with accel/friction, jump and double jump on the JUMP rising edge (`input` pressed, `prev` not pressed), gravity and fast-fall cap, landing on solid and soft platform tops (soft: only when falling and previous bottom was above the top), drop-through soft platform on DOWN, no horizontal control while `hitstun > 0`

- [ ] **Step 1: Write failing tests** (build a state with `createGame`, set fields directly, call `applyMovement` in a loop)

```ts
test('gravity accelerates but caps at fallSpeed', ...)          // 200 frames airborne: vy === stats.fallSpeed
test('grounded player stays on main platform', ...)              // 60 frames idle on main platform: y unchanged, grounded true
test('run accelerates to runSpeed and no further', ...)
test('releasing stick decelerates to exactly 0 (no drift)', ...)
test('jump then double jump then no third jump', ...)            // jumpsLeft goes maxJumps -> 0; third press changes nothing; landing resets jumpsLeft
test('holding jump does not re-trigger (edge only)', ...)
test('soft platform: rising through it does not land, falling onto it lands', ...)
test('DOWN on soft platform drops through, on solid does not', ...)
test('LEFT+RIGHT together behaves as neutral', ...)             // review focus 5
test('stick at 0 and no buttons gives vx converging to 0, no NaN', ...)
test('no horizontal control during hitstun', ...)
```

- [ ] **Step 2: Run tests**: expect FAIL.
- [ ] **Step 3: Implement** `applyMovement` as above in `physics.ts`. Stats numbers for `bruiser` are the builder's call: a mid-weight fighter with a run speed around 2 px/frame, jump apex of roughly 3 character heights, and gravity so a full hop lasts about 40 frames. Pin them in `bruiser.ts` and tune by playing in Task 8.
- [ ] **Step 4: Run tests**: expect PASS.
- [ ] **Step 5: Commit** `feat: movement physics and bruiser stats`

---

### Task 4: Move data and move state machine

**Files:**
- Modify: `src/characters/types.ts`, `src/characters/bruiser.ts`
- Create: `src/sim/moves.ts`
- Test: `tests/moves.test.ts`

**Interfaces:**
- Consumes: `PlayerState`, `FrameInput`, `BTN`, `CharacterDef` (Tasks 2–3)
- Produces:
  - `interface HitboxDef { x: number; y: number; w: number; h: number; damage: number; baseKb: number; kbGrowth: number; angle: number /* degrees, facing right */; hitstun: number; activeFrom: number; activeTo: number /* inclusive, in frames since move start */ }`
  - `interface MoveDef { startup: number; active: number; endlag: number; hitboxes: HitboxDef[]; landingLag?: number; movable?: boolean }`
  - Move ids on `bruiser.moves`: `jab`, `ftilt`, `utilt`, `dtilt`, `nair`, `fair`, `smash` (forward smash), `special`. Each has frame data consistent with its archetype (jab fast, smash slow with high knockback). Use `startup + active + endlag` as total length.
  - `selectMove(p: PlayerState, input: FrameInput, prev: FrameInput): string | null`: from ATTACK rising edge: grounded: stick direction picks jab (neutral), ftilt (left/right), utilt (up), dtilt (down), smash if the stick was flicked past ±100 on the same frame; airborne: nair/fair by facing. SPECIAL rising edge → `special`.
  - `advanceMove(p: PlayerState, def: CharacterDef): void`: increments `statusFrame`, ends the move (status → idle/fall, `moveId` → null, `hitIds` cleared) when `statusFrame >= startup + active + endlag`
  - `activeHitboxes(p: PlayerState, def: CharacterDef): HitboxDef[]` (those whose window contains the current frame)

- [ ] **Step 1: Write failing tests**

```ts
test('ATTACK on ground neutral starts jab, status attack, moveId jab', ...)
test('stick direction selects ftilt/utilt/dtilt', ...)
test('airborne ATTACK selects nair or fair', ...)
test('no new move can start during startup, active or endlag', ...)
test('move ends exactly at startup+active+endlag frames and returns to idle', ...)
test('activeHitboxes is empty during startup, non-empty during active, empty during endlag', ...)
test('every bruiser move has startup>=1, active>=1, endlag>=0 and hitbox windows inside active range', ...)
```

- [ ] **Step 2: Run tests**: expect FAIL.
- [ ] **Step 3: Implement** the schema, the bruiser frame data (builder's call; jab ≈ 3f startup, smash ≈ 14f startup with highest damage/knockback) and the three functions in `moves.ts`.
- [ ] **Step 4: Run tests**: expect PASS.
- [ ] **Step 5: Commit** `feat: move schema, bruiser moves, move state machine`

---

### Task 5: Combat: hits, knockback, hitstun, stocks, match end

**Files:**
- Create: `src/sim/combat.ts`
- Test: `tests/combat.test.ts`

**Interfaces:**
- Consumes: `activeHitboxes`, `HitboxDef` (Task 4); `sinFP`/`cosFP` (Task 1); `PlayerState`, `GameState`, `Stage` (Task 2)
- Produces:
  - `knockback(percent: number, weight: number, hb: HitboxDef): number`: integer: grows with `percent` and `kbGrowth`, shrinks with `weight`; always ≥ `baseKb`
  - `resolveHits(state: GameState, defs: Record<string, CharacterDef>): void`: for each attacker (by index) and each target (by index, not self, not `dead`, `invuln === 0`): if an active hitbox (positioned relative to the attacker, mirrored by `facing`) overlaps the target's hurtbox (centered rectangle from `stats.width/height`) and `target.id` ∉ `attacker.hitIds`: add the id to `attacker.hitIds`, add `damage` to target `percent`, set target velocity from `knockback` and `angle` (mirrored by facing), set `hitstun`, status `hitstun`. Shielded targets take no knockback (shield damage handled in Task 6).
  - `checkKOs(state: GameState, stage: Stage): void`: players outside blast zones lose a stock; if stocks > 0 they enter `respawn` countdown then reappear at a spawn point (`invuln` set for 120 frames, percent 0); else status `dead`. Sets `state.over/winner`: last player alive wins; if all remaining players die on the same frame, `winner = -1`.

- [ ] **Step 1: Write failing tests**

```ts
test('knockback increases with percent, decreases with weight, never below baseKb', ...)
test('hit applies damage, hitstun and velocity away from attacker', ...)
test('facing left mirrors hitbox position and knockback direction', ...)
test('active window overlapping a target for many frames hits once only', ...)   // review focus 3
test('attacker cannot hit self; invulnerable and dead targets are ignored', ...)
test('hitIds is cleared when the move ends (can hit same target with next move)', ...)
test('leaving the blast zone costs a stock, resets percent, respawns invulnerable at a spawn', ...)
test('last stock lost -> status dead; last survivor wins', ...)
test('two players lose last stock on the same frame -> over, winner -1', ...)    // review focus 2
test('same-frame mutual hit: both take damage (order-independent result)', ...)
```

- [ ] **Step 2: Run tests**: expect FAIL.
- [ ] **Step 3: Implement.** Knockback must be calculated from the target's percent *before* this frame's damage is added, for order independence: collect all hits first, then apply. Overlap is AABB on integer coordinates.
- [ ] **Step 4: Run tests**: expect PASS.
- [ ] **Step 5: Commit** `feat: combat, knockback, stocks, match end`

---

### Task 6: Shield, dodge, ledge grab

**Files:**
- Create: `src/sim/defense.ts`
- Modify: `src/sim/combat.ts` (shield damage), `src/characters/types.ts` (add `shieldMax`, `dodgeFrames`, `dodgeInvuln`, `ledgeRange` to `CharStats`), `src/characters/bruiser.ts`
- Test: `tests/defense.test.ts`

**Interfaces:**
- Consumes: `FrameInput`, `BTN`, `PlayerState`, `Stage`, `CharacterDef`
- Produces: `applyDefense(p: PlayerState, input: FrameInput, prev: FrameInput, def: CharacterDef, stage: Stage): void`:
  - SHIELD held on ground (not mid-attack/hitstun) → status `shield`, `shield` drains while held and regenerates when released; at 0 the player is stunned for 60 frames
  - SHIELD + stick direction rising edge → `dodge` for `dodgeFrames`, with `invuln` for `dodgeInvuln` frames
  - falling near a platform edge (within `ledgeRange`, below the top, stick toward the stage) → status `ledge`, position snapped, `invuln` while hanging; JUMP or UP leaves the ledge with a jump; DOWN drops; only one player may hold a ledge at a time

- [ ] **Step 1: Write failing tests**

```ts
test('shield held drains and release regenerates, capped at shieldMax', ...)
test('shield blocks knockback but loses shield equal to damage', ...)
test('shield broken at 0 stuns for 60 frames', ...)
test('dodge grants invuln for dodgeInvuln frames then ends', ...)
test('ledge grab snaps position and grants invuln; jump leaves ledge', ...)
test('second player cannot grab an occupied ledge', ...)
test('cannot shield or dodge during hitstun or attack', ...)
```

- [ ] **Step 2: Run tests**: expect FAIL.
- [ ] **Step 3: Implement** `applyDefense` and the shield branch in `resolveHits`.
- [ ] **Step 4: Run tests**: expect PASS.
- [ ] **Step 5: Commit** `feat: shield, dodge, ledge grab`

---

### Task 7: `step()` and the determinism test

**Files:**
- Create: `src/sim/step.ts`
- Test: `tests/step.test.ts`

**Interfaces:**
- Consumes: everything above
- Produces: `step(state: GameState, inputs: FrameInput[], prevInputs: FrameInput[], stage?: Stage): GameState`: clones `state`, then for each player in index order: defense → move select/advance → movement; then `resolveHits`, `checkKOs`, `frame++`. `inputs.length` must equal `players.length` (throw otherwise). Returns the new state; does nothing if `state.over`.

- [ ] **Step 1: Write failing tests**

```ts
test('step does not mutate its input state', ...)               // checksum before/after equal
test('same seed + same input log -> identical checksum on every frame (2 runs, 2000 frames, scripted inputs for 4 players)', ...)
test('snapshot restore: run 500 frames, clone at 250, resume from clone -> same final checksum', ...)   // rollback prerequisite
test('JSON round trip of state mid-match resumes identically', ...)
test('step throws on wrong input count', ...)
test('no NaN or non-integer in any numeric state field after 5000 random-input frames', ...)
```

Scripted inputs come from a fixed local seeded generator in the test, not `Math.random`.

- [ ] **Step 2: Run tests**: expect FAIL.
- [ ] **Step 3: Implement** `step`.
- [ ] **Step 4: Run the whole suite** (`npx vitest run`): expect PASS.
- [ ] **Step 5: Commit** `feat: step orchestration and determinism tests`

---

### Task 8: Input, loop, renderer: playable locally

**Files:**
- Create: `src/input/keyboard.ts`, `src/input/gamepad.ts`, `src/render/draw.ts`, `src/render/hud.ts`, `src/app/loop.ts`, `src/app/main.ts`
- Test: `tests/loop.test.ts`, `tests/input.test.ts`

**Interfaces:**
- Consumes: `step`, `createGame`, `FrameInput`, `NEUTRAL`, `BTN`, `BATTLEFIELD`, `CHARACTERS`
- Produces:
  - `readKeyboard(player: 0|1, keys: Set<string>): FrameInput`: two default layouts (P1: WASD + F/G/H for attack/special/shield + Space for jump; P2: arrows + `,` `.` `/` + Enter for jump)
  - `readGamepad(pads: (Gamepad | null)[], index: number): FrameInput`: dead zone applied; a null/disconnected pad returns `NEUTRAL`
  - `class FixedLoop { constructor(tick: () => void, render: () => void); frame(nowMs: number): void }`: accumulates time, runs `tick` at 60 Hz, at most **5 ticks per `frame()` call**, discards excess backlog, then calls `render` once
  - `drawGame(ctx: CanvasRenderingContext2D, s: GameState, stage: Stage, debug: boolean): void` (rectangles per player in `def.color`, name label, platforms, blast-zone-aware camera scaling; `debug` draws hurtboxes and active hitboxes); `drawHud(ctx, s)` (percent and stock icons per player; result banner on `over`)
  - `main.ts`: starts a 2-player game by default (`?players=3|4` query for more), `F3` toggles debug, `R` restarts after the match ends. Gamepads fill player slots after keyboard ones.

- [ ] **Step 1: Write failing tests**

```ts
test('FixedLoop runs exactly 60 ticks for 1000 ms of elapsed time', ...)
test('FixedLoop caps at 5 ticks after a 10 s stall and does not spiral afterwards', ...)   // review focus 1
test('readKeyboard maps P1 keys to buttons and stick', ...)
test('readKeyboard LEFT+RIGHT held yields neutral horizontal', ...)                         // review focus 5
test('readGamepad with null pad returns NEUTRAL', ...)                                       // review focus 4
test('readGamepad applies dead zone: tiny stick values give sx = 0', ...)
```

- [ ] **Step 2: Run tests**: expect FAIL.
- [ ] **Step 3: Implement** the modules above. The loop uses `requestAnimationFrame`; the `Gamepad` array is re-read from `navigator.getGamepads()` every tick.
- [ ] **Step 4: Run tests**: expect PASS.
- [ ] **Step 5: Manual playtest** (`npm run dev`): two players run, jump, double jump, land on soft platforms, attack, knock each other off, see percent and stocks, match ends with a banner, `R` restarts. Tune `bruiser` stats and frame data until it feels right; note any changes in the commit message.
- [ ] **Step 6: Commit** `feat: input, fixed loop, renderer, local play`

---

### Task 9: Deploy to GitHub Pages

**Files:**
- Create: `.github/workflows/deploy.yml`
- Modify: `README.md` (what it is, `npm run dev`, controls, how to deploy)

- [ ] **Step 1: Write the workflow:** on push to `main`: checkout, Node setup, `npm ci`, `npm test`, `npm run build`, upload `dist` with `actions/upload-pages-artifact`, deploy with `actions/deploy-pages` (permissions `pages: write`, `id-token: write`).
- [ ] **Step 2: Verify the build locally:** `npm run build && npx vite preview` and confirm the game loads from the preview URL with assets resolving (relative `base`).
- [ ] **Step 3: Enable Pages** in repo settings (Source: GitHub Actions). This is the owner's step: ask them.
- [ ] **Step 4: Commit** `ci: deploy to GitHub Pages`; after pushing, confirm the live URL loads and the game runs.
