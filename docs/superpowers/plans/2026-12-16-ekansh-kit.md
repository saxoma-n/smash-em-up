# Ekansh Kit (Part 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite Ekansh from `docs/design/ekansh.md` (everything except grabs and throws), with every doc number checked by a test, and make angled forward tilt reachable from the keyboard.

**Architecture:**
- **Data:** `src/characters/ekansh.ts` is rebuilt on the Part 1 sim rules, written in the doc's own frame numbers through two small builders in `src/characters/build.ts`.
- **Doc table:** `tests/fixtures/ekansh-doc.ts` transcribes the doc's numbers as a table. `tests/ekansh-frames.test.ts` checks the data against it: static checks for frames and damage, sim measurements for shield advantage, out-of-shield timing and charge timing.
- **Out of scope:** no sim rule changes except the angled-tilt input (Task 1).

**Tech Stack:** TypeScript, Vitest (unchanged).

**Spec:** `docs/superpowers/specs/2026-12-15-ekansh-2-5d-design.md`, Part 2. Fighter doc: `docs/design/ekansh.md`. Sim rules from Part 1: `docs/superpowers/plans/2026-12-15-sim-rules.md` (merged in PR #2).

## Global Constraints

- **Frame convention:** doc frame N = `statusFrame` N−1; doc total T = `startup + active + endlag`; a doc window "a–b" = `activeFrom a−1, activeTo b−1`.
- **Damage** is stored in tenths (`hb()` takes percent). Totals that must hold: forward smash 18.3%, up smash 17.5%, up air 13.0%.
- **Shield advantage, ground moves and specials:** `shieldstun = adv + (T − h)`, where h is the doc frame of that hit. It is set on every hitbox of a move that has a doc advantage, and measured in the sim with `measureShieldAdvantage`.
- **Shield advantage, aerials:** `shieldstun = adv + landingLag`, the platform-fighter convention of hitting a shield and then landing. It is checked by formula, not in the sim.
- **One character length = 36 px** (Ekansh's shoulder width).
  - Forward tilt reach is about 2.5 lengths, 90 px from the body centre.
  - The forward smash beam reaches about 3.5–4 lengths, 140 px from the body centre.
- **Grabs and throws are not implemented**, and no grab input is added.
- **Determinism:** integers only, no `-0`, original names only.
- **Existing tests** may change only where they assert Ekansh's old estimates (`tests/ekansh.test.ts` is rewritten) or the old diagonal → up-tilt mapping for a character that now has angled tilts.
- Every task ends with `npm test` and `npm run build` passing, then one commit.

## Review Focus

1. **A charged blast that is reflected back at Ekansh:** the power-scaled damage times 1.5, credited to the reflector, never his own hitbox. Pinned in Task 5.
2. **Up special used, then landing, then a second up special in the same airtime after a ledge grab:** helpless only after the move. Ledge grab and landing both re-arm it. Pinned in Task 5.
3. **Holding down special in the air:** the air stall happens once per airtime even when the reflector is held for a long time, and the held reflector still reflects after the stall ends. Pinned in Task 5.
4. **The diagonal tilt rule on characters without angled tilts:** Prem and Marco keep up tilt / down tilt on keyboard diagonals. Pinned in Task 1.
5. **The forward smash beam against a crouching or short target:** the beam's bottom edge sits above a 30 px-tall hurtbox on the ground. Pinned in Task 3.

---

### Task 1: Angled forward tilt from keyboard diagonals

**Files:**
- Modify: `src/sim/moves.ts`, `src/input/keyboard.ts` (comment only)
- Test: `tests/variants.test.ts`, `tests/input.test.ts`

**Interfaces:**
- Produces this rule in `selectMove`'s grounded ATTACK branch. When no flick is read and the stick is diagonal (`|sx| >= 64 && |sy| >= 64`, digital buttons folded in as today) and the character has `ftiltHi` (for up) or `ftiltLo` (for down), the move is `ftiltHi`/`ftiltLo`. Otherwise selection is unchanged: a diagonal still picks up tilt or down tilt for characters without the variants.
- Smash flicks win as today: a direction newly pressed on the same frame as ATTACK is still read first.
- Ruling for the owner: keyboard W+D+O (D and W held, then O) gives Ekansh's up-angled forward tilt; W alone + O stays up tilt.

- [ ] **Step 1:** Write the failing tests:
  - `tests/variants.test.ts` `keyboard diagonal + ATTACK picks the angled tilt`: a character with variants, input `readKeyboard(new Set(['KeyD','KeyW','KeyO']))` with prev `readKeyboard(new Set(['KeyD','KeyW']))`, gives `ftiltHi`. The same with S gives `ftiltLo`.
  - `a diagonal on a character without variants is still up tilt`: TESTER gives `utilt`.
  - `pure up is still up tilt for a character with variants`.
- [ ] **Step 2:** Run `npx vitest run tests/variants.test.ts`. Expected: the first test FAILs (it gets `utilt`).
- [ ] **Step 3:** Implement the rule in `selectMove`. Update the diagonal comment in `keyboard.ts` (Ruling 15) to point to it.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: pass.
- [ ] **Step 5:** Commit: `feat: keyboard diagonals pick angled forward tilts when a character has them`.

### Task 2: Doc table, builders, stats and ground normals

**Files:**
- Create: `tests/fixtures/ekansh-doc.ts`, `tests/ekansh-frames.test.ts`
- Modify: `src/characters/build.ts`, `src/characters/ekansh.ts`, `tests/ekansh.test.ts` (rewrite its old-estimate tests; keep the registry, validity and 3000-frame mash tests)

**Interfaces:**
- Produces, in `build.ts`:
  - `docMove(total: number, first: number, last: number): { startup: number; active: number; endlag: number }`, which returns `{ startup: first − 1, active: last − first + 1, endlag: total − last }`.
  - `dhb(x, y, w, h, damage, baseKb, kbGrowth, angle, hitstun, docFrom, docTo, group = 0, extra: Partial<HitboxDef> = {}): HitboxDef`. It is `hb()` with doc frames (`activeFrom = docFrom − 1`) and `extra` spread last (for `shieldstun` and `pull`).
  - `advStun(adv: number, total: number, h: number): number`, which returns `adv + total − h`.
- Produces, in `ekansh-doc.ts`:
  - `export interface DocHit { from: number; to: number; damage: number }` (damage in tenths).
  - `export interface DocMove { total: number; hits: DocHit[]; adv?: number; landingLag?: number }`.
  - `export const EKANSH_DOC: Record<string, DocMove>`, which grows one block per task. Where the doc lists a sweetspot pair, each box is its own DocHit with the same window. Pure transcription of `ekansh.md`; no derived numbers.
- Produces, in `tests/ekansh-frames.test.ts`, the table checks every later task relies on. For each id in `EKANSH_DOC`:
  - the move's total equals `total`
  - its hitboxes' doc windows and damages equal `hits`, as a multiset of `{from, to, damage}`
  - `adv` is measured with `measureShieldAdvantage` for ground moves, and checked with the aerial formula when `landingLag` is set

**Stats** (unchanged from today unless listed): `width f(34)`, `height f(56)`.

**Ground moves** (box px relative to the body centre, facing right; kb in px/frame):

| id | T | hits: doc frames, % | box x, y, w, h | angle, baseKb, growth, hitstun | other |
|---|---|---|---|---|---|
| jab | 25 | 5–6: 1.7 | 22, −8, 26, 22 | 80, 1.5, 0.5, 8 | `chain: { next: 'jab2', from: 6, to: 18 }` |
| jab2 | 25 | 4–6: 1.8 | 22, −8, 28, 22 | 80, 1.5, 0.5, 8 | `chain: { next: 'jab3', from: 6, to: 18 }` |
| jab3 | 37 | 6–8: 1.0 (g0); 12–13: 4.5 (g1) | 22, −8, 28, 22; 30, −8, 40, 30 | 70, 1.5, 0, 6; 40, 4, 5, 14 | |
| ftilt | 33 | 7–8: 13.0; 9–10: 10.5; 11–12: 8.0 | 47, −8, 86, 18 | 35, 4.5, 7, 16 | adv −14; all three windows group 0 (ruling below) |
| ftiltHi | 33 | same windows and damage | 45, −24, 84, 18 | 50, 4.5, 7, 16 | adv −14 |
| ftiltLo | 33 | same windows and damage | 45, 8, 84, 16 | 20, 4.5, 7, 16 | adv −14 |
| utilt | 37 | 5–7: far 10.0 and close 9.0; 8–9: far 8.0 and close 9.0 | far 22, −40, 34, 28; close −4, −38, 30, 34 | 88, 4, 6.5, 15 | adv −22; all group 0 (one hit) |
| dtilt | 40 | 8–10: 14.0 | 42, 22, 60, 12 | 80, 4, 6.5, 16 | adv −19 |
| dashattack | 45 | 10–11: 11.0 (big); 12–14: 11.0 (small) | big 30, −4, 48, 32; small 26, −4, 36, 24 | 45, 4, 6, 15 | adv −20; motion `[{frame: 0, vx: f(2.5)}, {frame: 14}]`; group 0 |

Ruling for ftilt (one doc hit, three decaying windows): all three windows share group 0, so a target is hit at most once, by whichever window touches first. That is the doc's "decays in strength over time". The DocMove rows still list all three windows.

Ruling for jab chains: the doc gives no cancel window. `from: 6, to: 18` (statusFrames) starts right after the hit and ends before the jab's last 6 frames.

- [ ] **Step 1:** Write the failing tests:
  - `docMove/dhb/advStun` unit tests: `docMove(77, 17, 40)` → `{16, 24, 37}`; `dhb(..., 17, 17).activeFrom === 16`; `advStun(-31, 77, 40) === 6`.
  - `ekansh-frames.test.ts` table checks for the rows above.
  - `jab chains jab → jab2 → jab3 with ATTACK presses`.
  - `ftilt reaches about 2.5 character lengths and hits strictly in front`: the box's far edge is between 85 and 95 px, and no box has `x − w/2 < 0` or `y + h/2 < −height/2`.
  - `dtilt reaches a ledge-hanging opponent`: with Ekansh standing 10 px from the right edge facing out, and a TESTER hanging on that ledge (`status 'ledge'`, hang position as in `defense.ts`), a dtilt hits.
  - `dash attack is bigger on frames 10–11 than on 12–14`.
- [ ] **Step 2:** Run `npx vitest run tests/ekansh-frames.test.ts tests/ekansh.test.ts`. Expected: FAIL (the builders are missing; the moves have their old numbers).
- [ ] **Step 3:** Implement the builders, the stats and the table's moves. Set `shieldstun: advStun(adv, T, from)` on each box of a move with `adv`. Rewrite `tests/ekansh.test.ts`: keep its registry/validity and mash tests, and drop the old-estimate kit test.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: pass.
- [ ] **Step 5:** Commit: `feat: Ekansh ground normals to spec (jab chain, tilts, dash attack)`.

### Task 3: Smash attacks

**Files:**
- Modify: `src/characters/ekansh.ts`, `tests/fixtures/ekansh-doc.ts`, `tests/ekansh-frames.test.ts`, `tests/helpers/advantage.ts`

**Interfaces:**
- Consumes the Task 2 builders and the table checks.
- Produces `measureShieldAdvantage(..., { dx })` accepting a negative `dx`: the dummy stands behind the attacker, facing toward it.

| id | T | hits | box | angle, baseKb, growth, hitstun | other |
|---|---|---|---|---|---|
| fsmash | 77 | ticks 1.8 at 17, 21, 25, 29, 33, 37 (groups 0–5); final 7.5 at 40 (group 6) | ticks 76, −12, 124, 14; final 78, −12, 128, 20 | ticks `pull: true`, hitstun 8; final 30, 6, 8.5, 22 | adv −31; `chargeFrame: 8` |
| usmash | 55 | 11–12: 3.0 (g0), 15–16: 2.5 (g1), 19–20: 2.5 (g2), 23–24: 2.5 (g3), 27–28: 7.0 (g4) | g0 22, −22, 30, 30; g1 12, −46, 34, 30; g2 0, −60, 38, 30; g3 −12, −50, 34, 30; g4 0, −54, 60, 52 | ticks `pull: true`, hitstun 8; finisher 88, 6, 8, 22 | adv −22; `chargeFrame: 6` |
| dsmash | 52 | front 9: 11.5 (g0); back 23–25: 14.0 (g1) | front 30, 18, 42, 20; back −36, 14, 54, 28 | front 30, 5, 7.5, 18; back 155, 6, 9, 20 | front adv −35, back adv −19 (each hit's own shieldstun); `chargeFrame: 4` |

- [ ] **Step 1:** Write the failing tests:
  - the table rows, with total damage checks: fsmash 183, usmash 175
  - `fsmash: the six ticks pull and the finisher launches`
  - `fsmash reaches 3.5 to 4 character lengths`: the far edge is between 126 and 144 px
  - `the fsmash beam passes over a 30 px-tall grounded target`: the beam's bottom edge (`y + h/2` relative to Ekansh's centre, converted to height above the feet) is above 30 px
  - `usmash sweeps front to back`: the tick box x values are non-increasing; the finisher covers above the head
  - `dsmash front hit is in front, back hit is behind`
  - `dsmash advantage: −35 measured with the dummy in front, −19 with it behind`, using `measureShieldAdvantage(EKANSH, 'dsmash', { dx: -26 })`
  - `usmash out of shield is frame 11` (`measureOosFrame`)
- [ ] **Step 2:** Run `npx vitest run tests/ekansh-frames.test.ts`. Expected: FAIL on the new rows.
- [ ] **Step 3:** Implement the moves and the negative-`dx` placement in the helper.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: pass.
- [ ] **Step 5:** Commit: `feat: Ekansh smash attacks to spec (firewall stream, data column, dual-boot surge)`.

### Task 4: Aerials

**Files:**
- Modify: `src/characters/ekansh.ts`, `tests/fixtures/ekansh-doc.ts`, `tests/ekansh-frames.test.ts`

All aerials are `movable: true`. `shieldstun = adv + landingLag`.

| id | T | hits | box | angle, baseKb, growth, hitstun | LL | adv | other |
|---|---|---|---|---|---|---|---|
| nair | 41 | 8–10 front; 11–12 over; 13–16 behind; 17–21 under: all 10.0, group 0 | front 24, −4, 30, 44; over 0, −40, 46, 26; behind −24, −4, 30, 44; under 0, 34, 46, 26 | 50, 4, 5.5, 15 | 11 | −7 | |
| fair | 43 | projectile: 12–16 at 8.0, 17–20 at 6.0 | — | — | 12 | −1 | `spawn: { frame: 11, kind: FAIR, x: f(26), y: f(-6) }`; motion `[{ frame: 11, vx: f(-1.5) }, { frame: 18 }]` |
| bair | 47 | 9–10: 13.0; 11: 11.0 (group 0) | −30, −10, 42, 28 | 145, 5, 8, 18 (late: 145, 4, 6.5, 16) | 11 | −6 | |
| uair | 59 | 1.8 at 17, 20, 23, 26, 29 (groups 0–4); 4.0 at 34 (group 5) | ticks 0, −46, 28, 44; final 0, −50, 34, 50 | ticks `pull: true`, hitstun 7; final 88, 5, 7, 18 | 13 | −11 | |
| dair | 54 | 20–21: tip 15.0 and base 10.0; 22–25: far 12.0 and close 8.0 (all group 0, listed tip, base, far, close) | tip 0, 48, 26, 16; base 0, 28, 30, 18; far 0, 40, 52, 24; close 0, 24, 30, 16 | tip 270, 4, 6, 20; base 300, 3, 5, 16; far 40, 4.5, 7, 18; close 50, 3, 5, 14 | 17 | −12 | |

The fair projectile (`projectiles[FAIR]`): `{ move: 'fair', w: f(22), h: f(16), vx: f(6), vy: 0, gravity: 0, life: 9, damage: 80, baseKb: f(3), kbGrowth: f(5), angle: 40, hitstun: 14, decay: { after: 5, damage: 60 }, shieldstun: 11 }`. DocMove for fair: `hits: []`. The projectile's windows are checked separately. Its move total is 43 (`docMove(43, 12, 12)`).

The projectile indices are named constants in `ekansh.ts`: `const BLAST = 0, PACKET = 1, PAYLOAD = 2, FAIR = 3`.

- [ ] **Step 1:** Write the failing tests:
  - the table rows, with total uair damage 130
  - `aerial shield advantage = shieldstun − landingLag` for every aerial row
  - `nair covers front, overhead, behind and under in that order`
  - `nair out of shield is frame 11 and bair is frame 12` (`measureOosFrame`)
  - `fair: the spark spawns on doc frame 12, lives 9 frames, deals 8.0 for 5 frames then 6.0, and pushes Ekansh back`
  - `uair hits strictly overhead`: every box is above the head (`y + h/2 < −height/2 + 8`)
  - `dair tip spikes straight down`: the first box in the list has angle 270 and sits lowest
- [ ] **Step 2:** Run `npx vitest run tests/ekansh-frames.test.ts`. Expected: FAIL on the new rows.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: pass.
- [ ] **Step 5:** Commit: `feat: Ekansh aerials to spec`.

### Task 5: Specials

**Files:**
- Modify: `src/characters/ekansh.ts`, `tests/fixtures/ekansh-doc.ts`, `tests/ekansh-frames.test.ts`, `src/render/hud.ts` (MOVE_NAMES)

**Neutral special, Compile Blast:**
- `nspecial`: `{ startup: 12, active: 1, endlag: 1, hitboxes: [], chargeSpecial: { enter: 12, max: 132, fireMove: 'nspecialFire', cancelFrames: 4 } }`.
- `nspecialFire`: `docMove(39, 3, 3)`, `spawn: { frame: 2, kind: BLAST, x: f(24), y: f(-6) }`.
- Projectile BLAST:
  - Base: `w f(12), h f(12), vx f(3), damage 40, baseKb f(2), kbGrowth f(1.5), angle 25, hitstun 8, life 60`.
  - `full: { w: f(40), h: f(42), vx: f(7), damage: 260, baseKb: f(7), kbGrowth: f(9) }`. 42 px tall around y −6 spans from above the head down to the knees.

**Side special, Packet Missile:**

| id | build | spawn | projectile |
|---|---|---|---|
| `sspecial` (homing packet) | `docMove(46, 27, 27)` | frame 26, kind PACKET, x f(24), y f(-6) | `w f(14), h f(12), vx f(2.2), life 95, damage 75, angle 45, baseKb f(3.5), kbGrowth f(4), hitstun 14, homing { accel: 16, maxVy: 384 }, shieldstun advStun(-10, 46, 27) = 9` |
| `sspecialSmash` (overclocked payload) | `docMove(49, 23, 23)` | frame 22, kind PAYLOAD, x f(24), y f(-6) | `w f(22), h f(12), vx f(7), life 71, damage 145, angle 30, baseKb f(5), kbGrowth f(8.5), hitstun 18, shieldstun advStun(-12, 49, 23) = 14` |

**Up special, Overclock Thruster:**
- `{ startup: 14, active: 30, endlag: 6, movable: true, hitboxes: [], thrust: { from: 14, to: 43, speed: f(4.5), minAngle: 10, turnRate: 6 }, freefall: true, landingLag: 14, freefallLandingLag: 18 }`.
- The thrust's duration and speed are not in the doc. These are the spec's builder calls.

**Down special, Firewall Reflector:**
- `{ startup: 2, active: 21, endlag: 15, hold: { frame: 22, button: BTN.SPECIAL }, airStall: { frames: 12 } }`.
- Pulse hitbox: `dhb(22, −4, 28, 44, 2.0, 3, 0, 30, 10, 3, 3, 0, { shieldstun: advStun(-32, 38, 3) })`, i.e. low set knockback.
- `reflect: { from: 3, to: 22, x: f(16), y: f(-6), w: f(28), h: f(60), damageMul: 384, speedMul: 486 }`.

**MOVE_NAMES additions:** `jab2: 'jab 2'`, `jab3: 'jab 3'`, `ftiltHi: 'forward tilt (up)'`, `ftiltLo: 'forward tilt (down)'`, `sspecialSmash: 'side special (smash)'`, `nspecialFire: 'neutral special'`.

- [ ] **Step 1:** Write the failing tests:
  - Compile Blast timing:
    - `Compile Blast: charging starts on doc frame 13, full after 132 frames, shield cancel 4, stored fire on frame 3, immediate fire on frame 15, move 39 frames, shot lives 60 frames`
    - `the shot grows from a 4.0% ping to a 26.0% beam from above the head to the knees`
  - Compile Blast coverage: `the blast fires strictly in front`. The spawn x is > 0, and a target directly above Ekansh is not hit.
  - Packet Missile:
    - `homing packet: fires on doc frame 27, 46-frame move, 7.5%, lives 95 frames, follows a target's height, and is slower than Ekansh's run`
    - `overclocked payload: doc frame 23, 49 frames, 14.5%, lives 71 frames, flies straight and fast`
    - `side special shield advantage: −10 and −12` (measured, `dx` 26)
  - Overclock Thruster:
    - `up special: thrust from doc frame 15, no damage, freefall after, landing lag 14 in the move and 18 from freefall`
    - `up special re-arms after landing and after a ledge grab` (Review Focus 2)
  - Firewall Reflector:
    - `down special: pulse on frame 3 (2.0%, −32 on shield), reflects from frame 4, 38 frames when tapped, 15 frames of endlag after a long hold, out of shield on frame 6`
    - `the reflector returns a charged blast at 1.5x damage and 1.9x speed, credited to the reflector` (Review Focus 1): mirror match, Ekansh vs. Ekansh
    - `held in the air: one air stall per airtime, still reflecting after the stall` (Review Focus 3)
  - Readout: `every Ekansh move id has a MOVE_NAMES entry`.
- [ ] **Step 2:** Run `npx vitest run tests/ekansh-frames.test.ts tests/render.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the specials, projectiles and MOVE_NAMES.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: pass. `tests/online.test.ts` now exercises charge, reflect, hold, air stall, thrust, pull, homing, decay and chains through Ekansh. That closes the Part 1 deferred minor.
- [ ] **Step 5:** Commit: `feat: Ekansh specials to spec (compile blast, packet missile, overclock thruster, firewall reflector)`.

---

## Self-review notes

- **Doc coverage:** each move section of `ekansh.md` (jab, tilts, dash attack, smashes, aerials, four specials) maps to a table row in T2–T5. Grabs and throws are excluded by the owner. The keyboard angled tilt is the Part 1 deferral, in T1.
- **Builder calls**, where the doc gives words rather than numbers: boxes, angles, knockback, chain windows, thrust speed and duration, homing turn rate, packet speeds, the ftilt group choice, smash `chargeFrame`s.
