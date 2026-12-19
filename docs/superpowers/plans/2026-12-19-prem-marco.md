# Prem and Marco to Spec Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Prem (`docs/design/prem.md`) and Marco (`docs/design/marco.md`) to spec, as Ekansh was built: every doc number checked by a test, 3D models, move effects and HUD meters. Grabs and throws are excluded.

**Architecture:**
- **Shared sim rules:** the generic systems both kits need are added to the deterministic sim, data-driven through `MoveDef` / `HitboxDef` / `ProjectileDef` / `CharStats`, and tested with synthetic characters.
- **Character data:** each character's data is rewritten from its doc in doc frame numbers (`docMove` / `dhb` / `advStun`) and checked against a transcribed doc table, as for Ekansh.
- **Rendering:** the 3D models, poses, faces and effects follow the Part 3 renderer's patterns (`src/render3d/fighters/ekansh3d.ts`, `src/render3d/fx/*`).

**Tech Stack:** TypeScript, Vitest, three.js r187 (unchanged; no new dependencies).

**Spec:**
- Fighter docs: `docs/design/prem.md`, `docs/design/marco.md`.
- Look rules: `docs/design/rules.md`.
- Engine spec and online readiness: `docs/superpowers/specs/2026-12-15-ekansh-2-5d-design.md`.
- Owner decisions (2026-12-19), binding:
  - Token Budget: 100 tokens.
  - Token costs: energized smash 25, energized (flicked) aerial 15, jab 3 finisher 10, side, up and down special 20 each, neutral special by stage (Token 10, Paragraph 15, Context Orb 25, Full Output 40).
  - Cooldown: at 0 tokens, "Context Limit Reached" lasts 660 frames. During it, smashes and aerials use their plastic versions and specials are locked; then the meter refills to full. There is no trickle refill.
  - The meter shows on Prem's HUD card.
  - Tablet item: when the budget empties, the tablet drops at Prem's feet for 600 frames. Any fighter standing on it presses ATTACK to pick it up; the next ATTACK throws it (fast, 18.0%, heavy knockback).
  - Grabs and throws are deferred.

## Global Constraints

- **Deterministic sim:**
  - Integers only, FP = 256; no -0.
  - Every new state field has a checksum mixer (mapped-type guards in `src/sim/state.ts`), and the pinned checksum is re-pinned with a comment.
  - `step` stays pure.
  - Player intent is read only through `FrameInput`.
- **Doc numbers:**
  - Doc frame N = `statusFrame` N−1; doc total T = startup + active + endlag.
  - Damage is stored in tenths.
  - Shield advantage for ground moves and specials: `shieldstun = adv + (T − h)`, measured with `measureShieldAdvantage`.
  - Shield advantage for aerials: `shieldstun = adv + landingLag`.
  - Projectile life = doc active frames + 1, because life counts down before hits are checked.
- **One character length = 36 px.**
- **Grabs and throws are not implemented.** Down throw bury, back throw and the rest are skipped.
- **Angled forward smash / forward tilt (Marco) is not implemented.** Keyboard diagonals read as up or down, and the owner removed angled tilts for Ekansh for the same reason. This is recorded as a ruling.
- **Original names only.** Docs mention another game's stage ("Battlefield", "Final Destination") only as a size reference: "Battlefield platforms" means this stage's soft platforms, and "two-thirds of Final Destination" is 400 px.
- **Rendering never writes `GameState`.**
- **Commits:** every task ends with `npm test` and `npm run build` passing, then one commit.

## Review Focus

1. **Prem in token cooldown:** specials are locked (no move starts), smashes and aerials use plastic versions, and after 660 frames he is back to 100 tokens, exactly once. A KO during cooldown does not reset or extend it oddly. Pinned in Task 1.
2. **A fighter holding an item who is KO'd or hit:** the item drops (or is removed on KO). It never stays attached to a respawning fighter, and two fighters can't hold one item. Pinned in Task 1.
3. **A lock (Prem's drain, Marco's vacuum) whose holder is hit, KO'd, or reaches a ledge:** the victim is always released, never stuck in `held`. Pinned in Task 1.
4. **Marco's armor pool at 0 under multi-hits (Prem's pillar, the up special rotor):** one break, one dizzy, and no negative pool. Pinned in Task 1.
5. **Marco hit while his hat is out:** the hat drops, side special is unavailable until he walks over it, and catching a returning hat restores it. A KO restores the hat. Pinned in Task 1.

---

### Task 1: Shared sim systems (agent: Opus, worktree)

**Files:**
- Modify:
  - `src/characters/types.ts`, `src/characters/index.ts` (validation)
  - `src/sim/{types,state,moves,combat,projectiles,physics,defense,step}.ts`
  - `src/characters/marco.ts` (only to migrate its `armor` windows to the pool; data stays otherwise)
- Create: `src/sim/items.ts`, `src/sim/locks.ts`, `tests/sim-resources.test.ts`, `tests/sim-locks.test.ts`, `tests/sim-items.test.ts`, `tests/sim-projectiles3.test.ts`, `tests/sim-moves2.test.ts`
- Modify tests: `tests/marco.test.ts` (old per-move armor assertions → pool), `tests/state.test.ts` (re-pin)

**Interfaces** (the names later tasks rely on):

- **Resources (`CharStats`):**
  - `tokens?: { max: number; cooldown: number }` (Prem: 100, 660).
  - `armor?: { max: number; regenDelay: number; regenRate: number; breakStun: number }` (Marco: 360 tenths, 90 frames, 1 tenth/frame, 120 frames).
- **New `PlayerState` fields:**
  - Resources: `tokens`, `tokenCooldown`, `armorHp`, `armorWait` (frames since the last hit).
  - Hat: `hatOff` (0 = on, 1 = thrown, 2 = dropped on the floor).
  - Locks: `heldBy` (−1 or id), `holding` (−1 or id).
  - Bury: `buried` (frames).
  - Items: `item` (−1 or an index into `GameState.items`).
- **New `GameState` field:** `items: Item[]`, where `Item = { kind: 'tablet' | 'hat'; owner: number; x; y; vx; vy; life: number; heldBy: number }`.
- **Energy (`MoveDef.energy?: { cost: number; fallback?: string }`):**
  - Starting a move with `energy` while `tokenCooldown > 0` substitutes `fallback`, or starts nothing if there is no fallback (specials locked).
  - Otherwise the cost is deducted, clamped at 0.
  - Reaching 0 starts the cooldown (`tokenCooldown = cooldown`) and drops a `tablet` item at the feet.
  - When the cooldown ends, tokens refill to max.
  - Energized aerials use their own ids with an `E` suffix (`nairE`, `fairE`, `bairE`, `uairE`, `dairE`). They are picked when the aerial comes from the right stick or a stick flick on the ATTACK frame, the character has that id, and it is not in cooldown. Otherwise the plain id is used.
- **Rehit (`HitboxDef.rehit?: number`):** the hitbox may hit the same target again every `rehit` frames of its window (the effective group is `group + 64 × floor((statusFrame − activeFrom) / rehit)`).
- **Hold loop (`MoveDef.loop?: { button: number; from: number; to: number; release: string }`):** while `button` is held at `statusFrame === to`, the move jumps back to `from`. On release it starts `release`. This is the rapid jab.
  - Rapid jab entry: `MoveDef.chain` gains `heldNext?: string`. If ATTACK is still held when the chain window closes, start `heldNext`.
- **Staged charge (`chargeSpecial.stages?: { from: number; fireMove: string }[]`):**
  - Firing picks the last stage with `storedCharge >= from`.
  - `chargeSpecial.storeOnJump?: true` makes JUMP pressed while charging store the charge and start jumpsquat.
  - Stored-charge firing from the air works as now.
- **Locks (`src/sim/locks.ts`):**
  - `MoveDef.lock?: { from: number; to: number; x: number; y: number; w: number; h: number; onCatch: string; captureProjectiles?: true }`. While active, the first opponent whose body overlaps the box (not invulnerable, not already held) becomes `held` by the attacker: `heldBy` / `holding` are set, the victim's status is `'held'` and its position follows the holder's catch point, and the holder starts `onCatch`.
  - With `captureProjectiles`, an opponent projectile overlapping the box is turned to the holder's facing and re-fired in the release direction (see `release`), with `dmgScale × 384/256`.
  - `MoveDef.drain?: { every: number; count: number; min: number; max: number; behindMul: number }` (Prem). Each tick damages the victim by `lerp(min, max, clamp(holder.percent / 1500, 0, 1))` tenths, times `behindMul / 256` if the catch was from behind. The holder's percent drops by the same amount (floored at 0). The ticks are hit events.
  - `MoveDef.release?: HitStats & { frame: number; dirByStick?: true }`. At `statusFrame === frame` the victim is launched with these stats and freed.
    - With `dirByStick`, the angle is 30 (forward) by default, 85 with stick up, and 150 with stick back (Marco's spit).
    - A holder that is hit, KO'd, leaves the move, or whose move ends always frees the victim with no launch (Review Focus 3).
- **Projectiles (`ProjectileDef` additions):**
  - `floor?: 'bounce' | 'burst'`: collision with platform tops.
    - `bounce` reflects vy (×0.55) and keeps flying (Marco's meatball).
    - `burst` triggers `onContact`.
  - `onContact?: { spawn: number }`: on hitting a player or shield, or on `floor: 'burst'`, the projectile is removed and spawns `projectiles[spawn]` at its position, owned by the same player (Prem's side special pillar, Context Orb trap).
  - `pierce?: true`: not removed when it hits. With `rehit` on the def, it re-hits a target every `rehit` frames.
  - `finalHit?: { at: number } & HitStats`: on age `at` it hits overlapped targets with these stats, then expires (pillar and trap finisher).
  - `boomerang?: { outFrames: number; accel: number; returnHit: HitStats; catchLag: number }`: flies `outFrames`, then accelerates back toward its owner and uses `returnHit` stats. Overlapping the owner while returning means caught: the projectile is removed, `hatOff = 0`, and the owner gets `catchLag` landing-lag frames.
    - If the owner is hit while it flies, `hatOff = 2`, and the projectile becomes a `hat` item where it is.
  - `sustain?: true`: life does not count down while the owner's move is on its `hold` frame (Prem's held Full Output beam).
  - `MoveDef.needsHat?: true`: the move can't start while `hatOff !== 0` (Marco's side special).
- **Counter (`MoveDef.counter?: { from: number; to: number; mul: number; min: number; baseKb: number; kbGrowth: number; angle: number; hitstun: number; freeze: number }`):** a melee hit inside the window, from in front, does no damage to the counterer. Instead the attacker takes `max(min, damage × mul / 256)` with these launch stats, both freeze for `freeze` frames, and a `counter` event is emitted (new `SimEventKind`). Projectiles in the window use the move's `reflect` (existing).
- **Bury (`HitboxDef.bury?: number`):** a grounded target hit by it gets `buried` frames (status `'buried'`, no launch, no actions). A hit while buried launches normally and clears it.
- **Armor pool:** `MoveDef.armor` windows stay. Inside a window a hit's damage is subtracted from `armorHp` (the target still takes the percent) and causes no launch. At `armorHp <= 0`: `armorHp = 0`, and the hit launches with `breakStun` extra hitstun (dizzy). The pool regenerates `regenRate` per frame once `armorWait >= regenDelay`. `ARMOR_BREAK` and `armorDmg` are removed.
- **Items (`src/sim/items.ts`):** `updateItems(state, inputs, prev, defs, stage)` runs in `step` after movement.
  - Items fall under gravity onto platforms.
  - A fighter overlapping an unheld item with `item === -1` picks it up on a new ATTACK press. A `hat` only for its owner, by touch alone.
  - A fighter holding an item who presses ATTACK throws it. It becomes projectile kind `ITEM_TABLET`: a shared projectile def in `src/sim/items.ts` (w 20, h 26, vx 9 px/frame, life 60, damage 180, baseKb 6, kbGrowth 9, angle 35, hitstun 22).
  - Being hit or KO'd drops or removes a held item (Review Focus 2).
- **Events:** `SimEventKind` gains `'counter' | 'drain' | 'pickup' | 'throw' | 'armorBreak'`.

- [ ] **Step 1:** Write failing tests with synthetic characters for every bullet above. Include the five Review Focus cases, and keep the existing Part 1 rules green.
- [ ] **Step 2:** Run the new test files. Expected: FAIL.
- [ ] **Step 3:** Implement. Migrate Marco's existing `armor` usage to the pool, and update `tests/marco.test.ts` armor assertions to the pool rule.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: pass. `tests/online.test.ts` determinism stays green.
- [ ] **Step 5:** Commit: `feat: shared sim systems for Prem and Marco (tokens, armor pool, locks, items, projectile contact/bounce/boomerang/pierce, counter, bury, rehit, staged charge)`.

### Task 2: Doc tables (agent: Sonnet, worktree, parallel with Task 1)

**Files:** Create `tests/fixtures/prem-doc.ts` and `tests/fixtures/marco-doc.ts`, in exactly the `DocMove` / `DocHit` format of `tests/fixtures/ekansh-doc.ts` (import those types from it).

- **Pure transcription** of every doc number: totals, active windows, per-hit damage in tenths, `adv`, `landingLag`. Grabs and throws are excluded.
- **Move ids, Prem:**
  - Ground: `jab`, `jab2`, `jab3`, `jabRapid` (per-hit 1.0) and `jabRapidEnd` (4.0), `ftilt`, `utilt`, `dtilt`, `dashattack`.
  - Smashes: `fsmash` (energized) and `fsmashPlastic`, `usmash` and `usmashPlastic`, `dsmash` (energized, with shockwaves) and `dsmashPlastic`.
  - Aerials: `nair` (plastic) and `nairE`, `fair` and `fairE`, `bair` and `bairE`, `uair` and `uairE`, `dair` and `dairE`.
  - Specials: `nspecialToken`, `nspecialParagraph`, `nspecialOrb`, `nspecialBeam` (fire moves), `sspecial`, `uspecial`, `dspecial`.
- **Move ids, Marco:**
  - Ground: `jab`, `jab2`, `jab3`, `ftilt`, `utilt`, `dtilt`, `dashattack`.
  - Smashes: `fsmash`, `usmash`, `dsmash`.
  - Aerials: `nair`, `fair`, `bair`, `uair`, `dair`.
  - Specials: `nspecial` (meatball fire), `nspecialVacuum`, `sspecial`, `uspecial`, `dspecial`.
- **Plastic damage:** where the doc gives only a plastic damage (for example "the plastic stylus deals 9.5%"), the plastic move has the same windows as the energized move, with that damage.
- **Missing numbers:** where the doc gives no number, omit it, and list every omission in a comment block at the top of the file.
- **Test:** a small `tests/doc-tables.test.ts` asserts that every row has `total > 0`, every hit window is inside `1..total`, and damage is in 1..400 tenths.
- **Steps:** write the tables and the test, run the tests (they pass: data only), `npm test && npm run build`, then commit `test: Prem and Marco doc tables transcribed from docs/design`.

### Task 3: Prem and Marco 3D models (agent: Opus, worktree, parallel with Task 1)

**Files:**
- Create: `src/render3d/fighters/prem3d.ts`, `src/render3d/fighters/marco3d.ts`
- Modify: `src/render3d/fighters/pose.ts` (pose tables per character), `src/render3d/fighters/index.ts` (`MODELS` gains `prem` and `marco`)
- Test: extend `tests/render3d-pose.test.ts`

**Design** (`rules.md` §2, with heroic proportions, snap poses and four faces, as `ekansh3d.ts`):

- **Prem:**
  - A lean figure with a long cursor stylus.
  - The stylus is energized (an emissive electric-blue blade) when `tokenCooldown` is 0, and short grey plastic otherwise.
  - A floating translucent prompt tablet orbits beside him and is hidden during cooldown.
- **Marco:**
  - A big round chef with an apron and an oversized chef's hat. The hat is hidden when `hatOff !== 0`.
  - He holds a handheld pasta maker for the neutral special.
  - The rigatoni propeller pack shows on his back during the up special.

**Rules:**
- Read the new `PlayerState` fields as optional (`(p as Partial<{ tokenCooldown: number; hatOff: number }>)`) until Task 1 merges.
- Pose every move id listed in Task 2 (and `sspecialCatch`, `dspecialCounter`, `nspecialSpit`, `dspecialDrain`) from the move's frames at runtime, so data changes in Task 4 don't break poses.

**Tests:**
- Every listed move id has a pose entry.
- Each model has all `Joint`s and four faces.
- Hat or stylus visibility follows the fields.
- Fighter views never write state.

**Visual check:** captures of idle, a strike, hurt and launched for each, read before the commit.

**Commit:** `feat: Prem and Marco 3D models with snap poses and faces`.

### Task 4: Prem data (agent: Opus, worktree, after Tasks 1–2 merge)

**Files:** Rewrite `src/characters/prem.ts` from `docs/design/prem.md` on the Task 1 systems, and create `tests/prem-frames.test.ts` (the `ekansh-frames.test.ts` pattern against `PREM_DOC`).

- **Energy:** smashes and aerials carry `energy` with plastic fallbacks; specials carry `energy` without fallbacks.
- **Jab:** jab 3 has `energy` cost 10 with no fallback. It is just jab 3 when out of tokens: give it `energy: { cost: 10, fallback: 'jab3' }` (a self fallback means it's free in cooldown).
- **Neutral special:** staged charge with stages at 0, 39, 84 and 139 frames, store on shield (4 frames) and on jump. Each stage's fire move spawns its projectile:
  - **Token:** a fast short-range spark.
  - **Paragraph:** a mid-range text line.
  - **Context Orb:** slow, with `onContact` that spawns a cross-shaped stationary trap: pierce, 6 hits of 1.5% with `rehit`, then a `finalHit` of 6.0%.
  - **Full Output:** a full-stage piercing beam, 18.0%. With `sustain` and the fire move's `hold`, holding gives 5 hits totalling 20.8%.
- **Side special:** an icon angled downward with `floor: 'burst'` and `onContact` that spawns a pillar. The pillar is pierce, 10 hits of 1.5% every 5 frames, then a `finalHit` of 4.0%, lasting about 90 frames, and tall.
- **Up special:** two downward pulse hitboxes. The first spikes on frames 8–10, then turns horizontal on 11–20. The second is on frame 18. Thrust is upward with slight drift, then freefall, with landing lag 16.
- **Down special:** a `lock` (frames 15–18, a box one character length in front, chest height) leading to `dspecialDrain`: 5 ticks, 28–42 tenths, `behindMul` 320, heal.
- **Tests:** every `PREM_DOC` row; measured shield advantage; the up smash and back air out-of-shield frame 12; a token cost per move; cooldown fallbacks; and the drain heal.
- **Commit:** `feat: Prem built to docs/design/prem.md (all but grabs and throws)`.

### Task 5: Marco data (agent: Opus, worktree, after Tasks 1–2 merge, parallel with Task 4)

**Files:** Rewrite `src/characters/marco.ts` from `docs/design/marco.md`, and create `tests/marco-frames.test.ts` (against `MARCO_DOC`). Replace the old `tests/marco.test.ts` estimate tests; keep its registry and mash tests.

- **Armor:** the stats get `armor: { max: 360, regenDelay: 90, regenRate: 1, breakStun: 120 }`. Armor windows from the doc go on ftilt (5–15), dsmash (6–23), dash attack (7–18), nair (7–25) and the up special during ascent.
- **Neutral special:**
  - Meatball: fires on frame 30, `floor: 'bounce'`, 13.0%, about 95 active frames.
  - Holding SPECIAL continues into `nspecialVacuum` (startup 45, up to 120 frames): `pull` hitboxes with `rehit`, plus a `lock` with `captureProjectiles`, leading to `nspecialSpit` with a `release` of 16.0% and `dirByStick`.
- **Side special:** armor 9–25, spawns on frame 26, a `boomerang` hat (out 11.0%, return 9.0% angled up, `catchLag` 6), and `needsHat`.
- **Up special:** a rotor hitbox above the head with `rehit: 7` over frames 8–167, 2.0% per tick, a 4.0% apex launcher, thrust up with drift, armor during ascent, landing lag 18.
- **Down special:** `counter` (frames 5–26, `mul` 384, `min` 120) plus a `reflect` (×1.4 → 358, ×1.5 → 384), 59 frames on a whiff.
- **Down tilt:** the outer impact has `bury`. Choose a frame count that makes up tilt guaranteed: at least up tilt's startup plus 10.
- **Tests:** every `MARCO_DOC` row, measured shield advantage, armor windows, the counter, the hat and the vacuum spit directions.
- **Commit:** `feat: Marco built to docs/design/marco.md (all but grabs and throws)`.

### Task 6: HUD meters, move names, controls text (agent: Sonnet, worktree, after Task 1 merges, parallel with Tasks 4–5)

**Files:** `src/render3d/hud.ts`, `index.html` (card styles), `src/render/controls.ts`, `tests/render3d-hud.test.ts`, `tests/app.test.ts`.

- **Prem's card:** a token bar (100 → 0). It shows a "Context Limit" state with a refill progress bar during cooldown.
- **Marco's card:** an armor bar.
- **Readout:** `MOVE_NAMES` covers every new id with unique readable names.
- **Controls footer:** the specials section describes the special moves of the character P1 has picked. Strings per character: ekansh, prem, marco. It updates when the picker changes.
- **Tests:** in jsdom. Then `npm test && npm run build`, read captures, commit.

### Task 7: Move effects for Prem and Marco (agent: Opus, worktree, after Tasks 4–5 merge)

**Files:** `src/render3d/fx/*` (new `prem.ts`, `marco.ts`, wired in `index.ts`), `src/render3d/fx/projectiles.ts`, `tests/render3d-fx.test.ts`.

These are effects, not hitbox markers (the owner's rule).

- **Prem:**
  - An electric slash trail on energized stylus swings.
  - Text-spark, paragraph-line, data-orb and cross-trap visuals; a full-stage text beam.
  - The red warning icon and glitching red code pillar.
  - Green code pulses under the up special.
  - Dark prompt-box drain tendrils.
  - The tablet item: on the floor, held, and thrown.
- **Marco:**
  - A meatball with sauce drips.
  - The vacuum vortex.
  - The spinning hat boomerang, and the hat lying on the floor.
  - The rigatoni rotor blur.
  - A marinara splash on a counter.
  - Belly-flop shockwaves.
  - A ground-pound dust ring when burying.
  - An armor sheen and a break burst (`armorBreak` event).
- **Tests:** pure `moveEffects` rules for the new kinds, plus captures read before the commit.
- **Commit:** `feat: Prem and Marco move effects`.

### Task 8: Integration and final review (coordinator)

- Merge order: 1 and 2 → (3) → 4, 5 and 6 → 7. Resolve the `main.ts` / `index.ts` conflicts.
- Run `npm test && npm run build`, then a browser pass with captures of each fighter's kit.
- Then one fresh Opus reviewer for the whole branch, a fix pass, and the report to the owner.

## Execution notes

- **Models:** Opus for Tasks 1, 3, 4, 5 and 7 (sim systems, 3D models, data design and effects). Sonnet for Tasks 2 and 6 (transcription and UI text/meters). Opus for the final review.
- **Worktrees** are created from `main`. Every agent must first `git reset --hard <coordinator branch head>` on its clean worktree and confirm `git merge-base --is-ancestor <head> HEAD`.
- **Captures** go to `.superpowers/sdd/2026-12-19-prem-marco/captures/<task>/`. Helper scripts go in that folder, never the shared scratchpad. Each agent uses its own dev-server port and playwright session.
