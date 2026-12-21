# Smash Feel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make hits, launches, movement and the camera feel like a Smash-style platform fighter: weighty hitlag, launches that fly and slow down, short hop / fast-fall / buffer / DI, fighters that push each other, faster horizontal movement, an up smash with per-hit impact, and a camera that zooms in.

**Architecture:** Sim rules live in `src/sim` (fixed-point, deterministic, pure `step`); character numbers in `src/characters`; camera in `src/render3d/camera.ts` + `renderer.ts`. Every rule change is a small change in the module that already owns it, plus a test. No new modules except test files.

**Tech Stack:** TypeScript, vitest, three.js r187.

**Spec:** the playtest critique of 2026-12-21 (conversation), batches: (A) fighter push + movement speeds, (B) up smash + smash-attack reward, (C) critique items 1–4 (knockback, camera, hitlag, movement essentials). `docs/design/*.md` stays the source of truth: every number changed here is written back into `docs/design/rules.md` or `docs/design/ekansh.md` in the same task.

## Global Constraints

- Sim stays integer fixed-point (256 = 1 px), no `Math.sin`/`Math.hypot`/float state in `src/sim`; `step` stays pure and player-order independent.
- New `PlayerState` fields need a mixer in `PLAYER_MIXERS` (`src/sim/state.ts`) and an initial value in `createGame`.
- Hitlag stays within rules.md's 3–15 frames.
- Run `npx vitest run` and `npx tsc --noEmit` before every commit; existing tests that pinned old values are updated to the new values, never deleted.
- Commit per task on branch `feat/smash-feel`; never stage `docs/superpowers/specs/2026-12-08-platform-fighter-design.md` (owner's uncommitted edit).

## Review Focus

- Push near a ledge: a grounded fighter is never pushed off its platform; the pusher stops instead (Task 6 test `push never shoves off a ledge`).
- Push vs pulls: a target in hitstun being pulled through the attacker by up smash is not pushed (Task 6 test `no push in hitstun`).
- Buffered input must not turn a tilt into a smash: the replay uses the stored previous input (Task 5 test `buffered tilt stays a tilt`).
- Fast-fall must not cancel a jump's rise: only applies when `vy >= 0` (Task 4 test `fast-fall waits for the apex`).
- Ground bounce must not loop forever on a slow fall: only at `vy >= BOUNCE_MIN` (Task 2 test `slow hitstun landing does not bounce`).

---

### Task 1: Hitlag that sells impact

**Files:**
- Modify: `src/sim/combat.ts` (hitlagFor, resolveHits hitlag line), `src/characters/types.ts` (HitboxDef `hitlag?`, HitStats pick), `src/render3d/fighters/pose.ts` (hitlagShake)
- Test: `tests/hitlag.test.ts`, `tests/render3d-pose.test.ts`

**Interfaces:**
- Produces: `hitlagFor(damageTenths: number): number` = `clamp(4 + floor(damageTenths * 65 / 1000), 4, 15)`; `HitboxDef.hitlag?: number` (explicit freeze frames, overrides the formula); smash finishers (move has `chargeFrame`) get `min(15, floor(hl * 5 / 4))`.

- [ ] **Step 1: Update `hitlagFor bounds` test** to the new formula: `hitlagFor(0) = 4`, `hitlagFor(18) = 5`, `hitlagFor(75) = 8`, `hitlagFor(130) = 12`, `hitlagFor(260) = 15`, `hitlagFor(2000) = 15`. Add `test('a hitbox hitlag overrides the formula')`: a synthetic move whose hitbox has `hitlag: 7` and damage 25 freezes both players 7. Add `test('smash attacks freeze 25% longer')`: a synthetic move with `chargeFrame` and a 7.5% hitbox freezes `min(15, floor(hitlagFor(75)*5/4))` = 10.
- [ ] **Step 2: Run** `npx vitest run tests/hitlag.test.ts` → FAIL.
- [ ] **Step 3: Implement.** In `resolveHits` the melee hitlag line becomes `counter ? counter.freeze : hb.hitlag ?? smashScale(hitlagFor(hb.damage))`; `Hit` gets the move's `chargeFrame !== undefined` as `smash: boolean` (projectiles false). `hitlagShake` amplitude becomes `2 + hitlag * 0.5` world units (still alternating by frame parity).
- [ ] **Step 4: Update `tests/render3d-pose.test.ts`** expectations for the new shake amplitude; run full suite, fix every test pinning old hitlag values to the new ones (they are computed, so prefer `hitlagFor(...)` over literals).
- [ ] **Step 5: Commit** `feat: hitlag 4 + 0.65/% (smashes x1.25, per-hitbox override), bigger defender shake`.

### Task 2: Launches that fly, then slow down

**Files:**
- Modify: `src/sim/combat.ts` (launch), `src/sim/physics.ts` (hitstun decay, gravity scale, ground bounce), `src/render3d/fx/launch.ts` (predictKO uses the shared step)
- Test: `tests/knockback-feel.test.ts` (new); fix `tests/combat.test.ts` and others pinning launch velocities

**Interfaces:**
- Produces (physics.ts): `LAUNCH_MUL = 384` (x1.5, applied to launch velocity only, not to hitstun), `KB_DECAY = 77` (0.30 px/f per frame, split across axes by L1 share: `decX = floor(KB_DECAY*|vx|/(|vx|+|vy|))`, `decY = KB_DECAY - decX`), `HITSTUN_GRAVITY = 128` (x0.5 of the character's gravity while `status === 'hitstun'`), `BOUNCE_MIN = 2048` (8 px/f), `BOUNCE_KEEP = 205` (x0.8). Export `hitstunStep(p: {vx:number; vy:number}, st: CharStats): void` — one frame of decay + scaled gravity; used by applyMovement and predictKO.

- [ ] **Step 1: Write tests** in `tests/knockback-feel.test.ts` (synthetic player + `launch` + `applyMovement` with NEUTRAL input):
  - `launch speed is 1.5x the knockback`: kb 4096 at angle 0 → `vx = 6144`.
  - `hitstun velocity decays every airborne frame`: after launch at 30°, 10 frames of applyMovement in hitstun: `|vx|` strictly decreasing, and after 10 frames `|vx| === 6144*cos30 - sum of decX` (assert `< ` initial and `> 0`).
  - `hitstun halves gravity`: launch straight up kb 2560 (vy -3840); after one frame `vy === -3840 + KB_DECAY + (gravity >> 1)`.
  - `fast hitstun landing bounces`: player in hitstun, vy 3072 one frame above a platform → after the frame `grounded === false`, `vy === -(3072*205>>8)` approximately (assert `< 0`).
  - `slow hitstun landing does not bounce`: same with vy 1024 → grounded.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** `launch`: `vx/vy` from `fmul(fmul(kb, LAUNCH_MUL), cos/sin)`; hitstun still from unscaled `kb`. physics: when `p.status === 'hitstun' && !p.grounded` call `hitstunStep` instead of the normal gravity line (no air control already). Landing block: if `p.status === 'hitstun' && p.vy >= BOUNCE_MIN` set `p.y = pl.y`, `p.vy = -fmul(p.vy, BOUNCE_KEEP)` and do not land. `predictKO` loop calls `hitstunStep` on a copy instead of its own gravity line.
- [ ] **Step 4: Run full suite**; update tests that pinned old launch velocities/positions (recompute from the new constants; do not loosen KO tests — if a "KOs at N%" test now fails, report the new KO percent in the commit message and update it).
- [ ] **Step 5: Commit** `feat: launches 1.5x faster, decay 0.3 px/f², half gravity in hitstun, ground bounce`.

### Task 3: Directional influence

**Files:** Modify `src/sim/combat.ts` (resolveHits gets inputs), `src/sim/step.ts` (passes inputs). Test: `tests/knockback-feel.test.ts`.

**Interfaces:** `resolveHits(state, defs, inputs: readonly FrameInput[] = [])`; `DI_MAX = 15` degrees. For a launch (not pull/bury/armor-absorbed) with world angle `wa = worldAngle(hb.angle, facing)` and target stick world vector `(swx, swy) = (sx, -sy)` (digital LEFT/RIGHT/UP/DOWN read as ±127 like `selectMove` does), `cross = (cosFP(wa)*swy - sinFP(wa)*swx) >> 8`, `di = clamp(trunc(DI_MAX*cross/127), -DI_MAX, DI_MAX)`, launch with world angle `wa + di` (converted back with `worldAngle(wa + di, facing)` — it is its own inverse).

- [ ] **Step 1: Tests:** `DI up raises a sideways launch` (angle 0 hit, target holds UP → launch angle 15°, i.e. `vy < 0` and `vy === -fmul(fmul(kb,LAUNCH_MUL), sinFP(15))`); `DI along the launch changes nothing`; `no input, no DI` (resolveHits without inputs behaves as before).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run full suite.**
- [ ] **Step 5: Commit** `feat: directional influence, up to 15 degrees`.

### Task 4: Short hop, fast-fall, snappy turnaround

**Files:** Modify `src/sim/physics.ts` (applyJumpsquat takes input; fast-fall; reverse accel), `src/sim/step.ts`. Test: `tests/movement-feel.test.ts` (new); update `tests/jumpsquat.test.ts` calls.

**Interfaces:**
- `applyJumpsquat(p, def, input: FrameInput)`: on launch frame, JUMP held → `jumpVel`, released → `fmul(jumpVel, SHORT_HOP) `, `SHORT_HOP = 179` (x0.7).
- Fast-fall (stateless): airborne, `vy >= 0`, `hitstun <= 0`, status not `ledge`, and `isDown(input)` → after gravity `vy = max(vy, fmul(fallSpeed, FAST_FALL))`, `FAST_FALL = 410` (x1.6). Releasing down returns to the normal cap next frame.
- Ground reverse: when `dir !== 0` and `sign(vx) === -dir`, accelerate by `groundAccel + friction`.

- [ ] **Step 1: Tests:** `a tapped jump is a short hop` (JUMP pressed 1 frame → apex lower than held: `apexTap < apexHeld * 0.6` in height terms); `fast-fall reaches 1.6x fall speed`; `fast-fall waits for the apex` (holding down while rising leaves vy unchanged); `releasing down restores the normal cap`; `turnaround is faster than accelerating` (frames from +runSpeed to -runSpeed ≤ `ceil(2*runSpeed/(groundAccel+friction))`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (step.ts passes `inputs[i]` to applyJumpsquat). **Step 4: Run full suite**; fix tests that hold DOWN in the air expecting normal fall speed by recomputing.
- [ ] **Step 5: Commit** `feat: short hop (x0.7), held fast-fall (x1.6 fall speed), faster turnaround`.

### Task 5: Six-frame input buffer

**Files:** Modify `src/sim/types.ts` (PlayerState `bufIn: FrameInput | null`, `bufPrev: FrameInput | null`, `bufAge: number`), `src/sim/state.ts` (initial nulls/0, mixers), `src/sim/step.ts`, `src/sim/physics.ts` (applyMovement `bufferedJump = false` param ORed into `jumpPressed`). Test: `tests/buffer.test.ts` (new).

**Interfaces:** `BUFFER = 6`. In `step`, before the hitlag check: if this frame newly presses any of `ATTACK|SPECIAL|JUMP|C_*` (vs prev), store `bufIn = input, bufPrev = prev, bufAge = 0`. When not frozen: `bufAge++`; if the real input starts nothing and `bufAge <= BUFFER`, call `selectMove(p, bufIn, bufPrev, def)`; if that starts a move or `bufIn` has JUMP and the player can jump (pass `bufferedJump` to applyMovement), clear the buffer. A fresh real press always wins. Clear the buffer on KO.

- [ ] **Step 1: Tests:** `an attack pressed during landing lag comes out when it ends`; `an attack pressed during hitlag comes out after it` (attacker frozen by its own hit, presses jab again inside the freeze → jab2/new jab starts on the first free frame); `a press older than 6 frames is dropped`; `buffered tilt stays a tilt` (holding RIGHT then ATTACK during endlag → `ftilt`, not `fsmash`); `buffered jump during landing lag jumps`; `checksum covers the buffer` (two states differing only in `bufAge` have different `checksum`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run full suite** (online/determinism tests must still pass).
- [ ] **Step 5: Commit** `feat: 6-frame input buffer for attacks, specials and jumps`.

### Task 6: Fighters push each other

**Files:** Modify `src/sim/physics.ts` (`pushApart`), `src/sim/step.ts` (call after the per-player loop, before `updateLocks`). Test: `tests/push.test.ts` (new).

**Interfaces:** `pushApart(s: GameState, defs: Record<string, CharacterDef>, stage: Stage, frozen: readonly boolean[]): void`. `PUSH_MAX = 768` (3 px/f per fighter per frame). Pairs whose body boxes overlap on both axes; skip a pair if either is dead/respawning/frozen or in `hitstun|held|buried|dodge|ledge` or holding/held. Overlap `ov = (wA+wB)/2 - |xA-xB|`; the left one (lower x; tie → lower id) moves left. Room: a grounded fighter may move at most to its platform edge (`x1`/`x2`), airborne unlimited. `a = min(ceil(ov/2), PUSH_MAX, roomA)`, `b = min(ov - a, PUSH_MAX, roomB)`, `a = min(ov - b, PUSH_MAX, roomA)`. Sum all pair deltas first, then apply (order independent).

- [ ] **Step 1: Tests:** `overlapping fighters separate`; `running into a standing fighter pushes it at reduced speed` (runner at runSpeed into a dummy for 30 frames: dummy moved > 0 and both moved less than `30*runSpeed`; they never overlap by more than `runSpeed`); `push never shoves off a ledge` (dummy at platform edge stays at `x2`, runner stops); `no push in hitstun`; `same result whatever the player order` (swap players, mirror, compare).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run full suite.**
- [ ] **Step 5: Commit** `feat: fighters push each other instead of overlapping`.

### Task 7: Faster horizontal movement (+ rules.md)

**Files:** Modify `src/characters/ekansh.ts`, `marco.ts`, `prem.ts` (stats), `docs/design/rules.md` (new section "Movement & Knockback"). Test: `tests/movement-feel.test.ts`.

**Values (fixed-point):**

| | runSpeed | groundAccel | friction | airSpeed | airAccel |
|---|---|---|---|---|---|
| Ekansh | 870 (3.4) | 218 | 96 | 512 (2.0) | 64 |
| Marco | 819 (3.2) | 205 | 112 | 461 (1.8) | 58 |
| Prem | 1075 (4.2) | 269 | 100 | 614 (2.4) | 77 |

- [ ] **Step 1: Test** `every fighter crosses the main stage in under 3 s` (hold RIGHT from x -290: reaches x 290 within 180 frames) and `Ekansh stays slower than Prem`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Change stats.** Add to rules.md a "Movement & Knockback" section listing: hitlag formula (Task 1), launch x1.5 / decay 0.3 px/f² / half gravity / bounce ≥ 8 px/f (Task 2), DI ±15° (Task 3), short hop x0.7 / fast-fall x1.6 / buffer 6 frames (Tasks 4–5), push 3 px/f no ledge push (Task 6), crossing time < 3 s (this task).
- [ ] **Step 4: Run full suite**; recompute any position-after-running expectations.
- [ ] **Step 5: Commit** `feat: faster run and air drift for all fighters; rules.md movement section`.

### Task 8: Up smash and forward smash pay off (+ ekansh.md)

**Files:** Modify `src/characters/ekansh.ts` (usmash, fsmash), `docs/design/ekansh.md`. Test: `tests/ekansh-frames.test.ts`, `tests/doc-tables.test.ts` (must pass with the edited doc).

**Values:** Up smash: the four ticks get `hitlag: 7`; finisher baseKb 6 → 9; total 55 → 47 ("ends on frame 47"), shield advantage stays -22 (pass 47 to `advStun`). Forward smash: finisher 7.5% → 12.0%, baseKb 6 → 8 (total 22.8%).

- [ ] **Step 1: Tests** (ekansh-frames): `up smash ticks freeze 7 frames each`; `a clean up smash at 0% leaves Ekansh actionable before the target` (headless duel from `tests/helpers/duel.ts`: Ekansh actionable frame < Marco's actionable frame); `forward smash deals 22.8%`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Edit data and the matching lines in ekansh.md** (Up Smash: total frame, hit 1–4 note "each tick freezes 7 frames"; Forward Smash: 12.0% finisher, 22.8% total). **Step 4: Run full suite** (doc-tables included).
- [ ] **Step 5: Commit** `feat: up smash ticks freeze 7f, stronger finisher, 47 frames; forward smash finisher 12%`.

### Task 9: Camera that zooms in

**Files:** Modify `src/render3d/camera.ts`, `src/render3d/renderer.ts`. Test: `tests/render3d-camera.test.ts`.

**Interfaces:** `cameraTarget` frames fighters only (platforms dropped; with no fighter in play it frames the main platform), `PAD = 90`, `MIN_DIST = 420`. `easeCamera(cur, to, dt: number)` (seconds): pan `k = 1 - exp(-8*dt)`; distance uses `rate = to.dist > cur.dist ? 6 : 2` (out fast, in slow). renderer passes `dt = clamp(t - lastT, 0, 0.1)`.

- [ ] **Step 1: Tests:** `close fighters zoom in` (two fighters 30 px apart: `dist` < the dist with them 450 px apart, and `dist >= 420`); `easing is frame-rate independent` (two 1/60 steps ≈ one 1/30 step within 1e-6); `zooms out faster than in`; keep existing blast-zone tests passing.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run full suite + `npx tsc --noEmit`.**
- [ ] **Step 5: Commit** `feat: camera frames fighters (zooms in), frame-rate independent easing`.

### Task 10: Verify in the browser

- [ ] Start `npx vite --host 127.0.0.1 --port 5199 --strictPort`, replay the playtest capture (paused clock, see memory `headless-playtest-capture`): charged fsmash at ~120% (launch flies and decelerates; no floor slide), up smash per-frame (7-frame freezes), close vs far framing (dist differs), run across stage (< 3 s). No page errors. Stop the server.
