# Ekansh to spec, in the 2.5D look — design

Date: 2026-12-15. Sources of truth: `docs/design/ekansh.md` (the fighter) and `docs/design/rules.md`
(the look and the frame rules). `docs/fighterdesigns.md` is reference only and will be removed.
This spec replaces the sticker-bomb art direction.

## Intent

Get **one fighter, Ekansh, looking and playing really well**, end to end, so he becomes the bar
and the template that Prem, Marco and later fighters are brought up to. "Done" means: every number
in `ekansh.md` (except grabs and throws) is in the game and checked by a test, and the game looks
like `rules.md`: 3D models and stage on a 2D gameplay plane, real lighting, hit freeze, smears,
layered hit sparks, launch smoke, a 3D shield, blast-zone pillars, and bottom HUD cards.

## Goals

1. **Ekansh's full kit from `ekansh.md`**: jab sequence, tilts, dash attack, three smashes, five
   aerials, four specials, with the doc's frames, damage (to 0.1%), hit counts, coverage and shield
   advantage.
2. **The game rules those moves need**, added to the shared sim so every fighter gets them: hit
   freeze (hitlag), shield stun, decimal damage, jumpsquat and out-of-shield options, a stored
   charge special, homing and scaling projectiles, a reflector, held moves, helpless fall with
   landing lag, jab chains, angled forward tilt, pull-in hits, and tilt vs. smash input on side
   special.
3. **The 2.5D renderer**: three.js (WebGL) replaces Canvas 2D entirely, covering the `rules.md`
   sections 1–5.
4. **Ekansh as a polished 3D character** with heroic proportions, a glowing laptop, snappy posed
   animation, smears and trails, and four facial states.
5. **Roster cleanup**: Gecko and Bruiser are removed from the game. Prem and Marco stay playable
   (same move data) and draw as temporary coloured 3D boxes.

## Non-goals

- **Grabs and throws.** Deferred by the owner. Ekansh's grab and throw section in `ekansh.md`
  stays unimplemented, and no grab button is added.
- Prem's and Marco's own design docs (`prem.md` etc.) and their 3D models. They are the next
  fighters after Ekansh.
- Online play, audio, menus beyond the existing training page and picker.
- Jab-lock (`ekansh.md`, jab) as its own mechanic. Only what falls out of the jab hits is kept.

## Anti-goals (a failure even if it technically works)

- Anything flat: 2D sprites, paper cutouts, cel-shaded outlines, unlit flat colours (`rules.md` §1).
- Floaty, tweened attacks. Strikes must snap from anticipation to the active pose (`rules.md` §2).
- A sim that stops being deterministic. All new rules are integer math in the sim. Visual-only
  effects (particles, shake, trails, camera) live in the renderer and never feed back.
- Frame data that drifts from the doc without a test noticing.

## Constraints (carried from the existing sim)

- Deterministic integer sim, fixed-point `FP = 256`, `step` pure, plain serializable state, every
  new state field in the checksum mixers (mapped-type guard), no `-0`.
- Original names only; no Nintendo characters, stages or move names.
- Keyboard training page stays the default and only mode. The existing controls stay; no new keys
  are needed (grab is deferred).
- `npm test` and `npm run build` pass at the end of every task.

## Approaches considered (picked: A)

- **A. three.js for rendering, sim unchanged in shape (picked).** The sim stays the authority. A
  new `src/render3d/` builds a three.js scene that reads `GameState` each frame. three.js is the
  standard WebGL library, ships PBR materials, shadows, post-processing (bloom, depth of field) and
  room-environment reflections with no downloaded assets. Cost: one runtime dependency (~150 KB gz).
- B. Raw WebGL2 by hand. No dependency, but PBR, shadows and post-processing are weeks of
  plumbing for no gain the owner can see.
- C. A game engine (PlayCanvas, Babylon). It would bring an editor, physics and a loop the
  deterministic sim must not hand over to. Too heavy for what is a renderer swap.

The owner approved: three.js; generic boxes for Prem and Marco; Gecko and Bruiser removed; grabs
deferred; the work split into three parts in this order: **1 sim rules → 2 Ekansh data → 3 the
2.5D look**, each with its own plan and owner review.

## Online readiness (rollback, not built here)

Online play is already decided in `2026-12-08-platform-fighter-design.md`:
- up to 4 players over a WebRTC mesh
- a Firebase lobby with room codes
- hosting on GitHub Pages
- delay-based lockstep first, then rollback

Nothing online is built in this work, but every part must keep that path open:

- **Inputs are the only thing sent.** Every new rule reads player intent only through `FrameInput`
  (buttons + stick). No new input source, no wall clock, no `Math.random`, and no floats in the
  sim. Held moves, charge and thrust steering read the same bits peers exchange.
- **State is small, plain and fully hashed.** Every new field (`hitlag`, `shieldstun`,
  `storedCharge`, `thrustAngle`, projectile `power`/`age`/`dmgScale`, `events`, ...) goes in the
  checksum mixers. Desync detection compares checksums.
- **The sim is fast enough to re-simulate.** Rollback replays up to ~8 frames inside one rendered
  frame. A benchmark test keeps one 4-player `step` under 0.5 ms on the dev machine. If
  `cloneState` (JSON) turns out to be the cost, a structured clone is a later swap with the same
  contract.
- **The renderer is rollback-safe.**
  - It draws only from the newest `GameState` and its own visual memory.
  - Effects started from `events` are keyed by `(frame, kind, attacker, target)`, so a re-simulated
    frame never spawns a duplicate spark, pillar or shake.
  - A state that jumps back a few frames just re-poses fighters (poses are a pure function of
    state).
  - Effects whose events vanish after a rollback fade out instead of popping.
- **The static site stays light.**
  - Everything is procedural: no model or texture downloads.
  - three.js is tree-shaken.
  - One self-hosted font.
  - The build stays a static `dist/` that GitHub Pages serves under any subpath.
- **There is no local-only coupling.** The renderer and HUD take the list of players from state,
  not from "P1 is the keyboard". So a later lobby can seat any player at any keyboard, and the
  2–4 player cards and camera already handle four fighters.

---

## Part 1 — Sim rules

Each rule is generic (data-driven from `MoveDef` / `ProjectileDef`), tested with synthetic
characters, and applies to Prem and Marco too.

### 1.1 Decimal damage

`percent` and every `damage` become **tenths of a percent** (integers: 1.7% = 17). Prem's and
Marco's existing damage values are multiplied by 10, so they play the same. Knockback divides the
tenths back out, so launch strength is unchanged for them. `lastHit.damage` is in tenths. The HUD
shows one decimal place.

### 1.2 Frame-number convention

The docs count frames from **1** ("starts on frame 17"). The sim's `statusFrame` counts from 0. A
doc frame N is `statusFrame` N−1. A move's "total frames" T is `startup + active + endlag` = T. A
doc "frames a–b" window is `activeFrom = a−1, activeTo = b−1`. `startup` is the first active doc frame
minus 1, and `active` spans first to last active frame. This is stated once in
`src/characters/types.ts` and used by a test helper so the data can be written in doc numbers.

### 1.3 Hitlag (hit freeze), `rules.md` §2

- On a connecting hit (to body or shield), attacker and defender both freeze for
  `hitlag = clamp(3 + floor(damageTenths / 25), 3, 15)` frames. 1.8% gives 3, 7.5% gives 6,
  26% gives 13. Projectile hits freeze only the target.
- A frozen player's `statusFrame`, position, velocity and timers do not advance; inputs are
  ignored except that a held charge or held move stays held. New `PlayerState.hitlag`.
- Several hits on one frame use the largest hitlag.
- Doc frame numbers are counted without hitlag (as the shield-advantage figures are), so frame
  data tests run with the freeze accounted for.

### 1.4 Shield stun and shield advantage

- A shielded hit puts the defender in `shieldstun` frames (new field): the shield stays up, and the
  defender cannot drop it, jump, dodge or attack.
- A hitbox or projectile may set `shieldstun` explicitly. Otherwise
  `shieldstun = floor(damageTenths * 8 / 100) + 2` (≈ 0.8 × damage + 2).
- For Ekansh, explicit values are derived from the doc so the doc's advantage holds exactly:
  `shieldstun = advantage + (T − h)`, where h is the hit's doc frame and T the move's total frames.
  For example, forward smash's final hit: −31 + 77 − 40 = 6.
- **Advantage is checked in the real sim**: a test runs each move into a shielding dummy and
  measures `(frame the defender can act) − (frame the attacker can act)`; it must equal the doc.

### 1.5 Jumpsquat and out-of-shield options

- Jumping takes a **3-frame jumpsquat** (new status `jumpsquat`) before leaving the ground, for
  every fighter. It is the standard platform-fighter rule, and it is what makes the doc's
  out-of-shield numbers come out right: neutral air 8 + 3 = 11, back air 9 + 3 = 12, down special
  3 + 3 = 6.
- From shield (once shield stun is over) a fighter may: jump (to an aerial), up smash, or up
  special, without dropping the shield first.
- A test checks Ekansh's out-of-shield figures from `ekansh.md` (up smash 11, neutral air 11,
  back air 12, down special 6).

### 1.6 Moves with variants and chains

- **Jab chain**: `MoveDef.chain = { next, from, to }`. Pressing ATTACK while `statusFrame` is in
  `from..to` cancels into `next` (jab → jab2 → jab3).
- **Angled forward tilt**: optional `ftiltHi` / `ftiltLo`, picked when the stick also leans
  up/down past the deadzone; it falls back to `ftilt`.
- **Side special, tilt vs. smash**: a stick flick on the same frame as SPECIAL (the same flick
  test smashes use) picks `sspecialSmash` if the character has it; otherwise `sspecial`.

### 1.7 Held moves

`MoveDef.hold = { frame, release }`. While the starting button stays held at `statusFrame = frame`,
the move stays at that frame. When it is released, the move jumps to `statusFrame = release`. A
`minFrames` guarantees the minimum length. It is used by the reflector (38 frames minimum, 15 frames
of endlag on release).

### 1.8 Stored charge special

- New `PlayerState.storedCharge` (0..`chargeMax` frames), kept through other actions and lost on KO.
- `MoveDef.chargeSpecial = { enter, max, fireMove, cancelFrames }`. Pressing SPECIAL with less than
  full charge plays the enter frames (Ekansh: 12), then charges one frame per frame. During charging:
  SPECIAL fires (`fireMove`); SHIELD stops and stores (4 frames); reaching `max` (132) stores and
  ends the move. Pressing SPECIAL with full charge goes straight to `fireMove`.
- The fire move's projectile takes `power = storedCharge / max` (FP) at spawn. Charge then resets
  to 0.

### 1.9 Projectile extensions

- **Scaling**: `ProjectileDef.full?` gives the fully charged size, speed, damage and knockback.
  A projectile instance lerps from base to full by its `power`.
- **Damage decay by age**: `ProjectileDef.decay = { after, damage }` (forward air: 8.0% for the
  first 5 frames, then 6.0%).
- **Homing**: `ProjectileDef.homing = { maxTurn }`. Each frame its `vy` steers toward the nearest
  opponent's body-centre y, at most `maxTurn` per frame. Horizontal speed stays constant.
- **Explicit shield stun** and **hitlag** as for hitboxes.
- **Reflect**: see 1.10.
- Projectile instances gain `power`, `age`, `dmgScale` (FP) and `reflected` fields, all hashed.

### 1.10 Reflector

- `MoveDef.reflect = { from, to, x, y, w, h, damageMul, speedMul }` (FP multipliers; Ekansh:
  1.5× damage, 1.9× speed). While active, any opponent projectile overlapping the box is
  reflected instead of hitting the reflector's owner. Its owner and facing change to the reflecting
  player, vx is reversed and scaled by the speed multiplier, and the damage multiplier is applied.
  Reflected projectiles are processed before hits on the same frame.
- **Air stall**: `MoveDef.airStall = { frames }` zeroes vy for those frames, only on the first use
  per airtime (new flag, reset on landing like `upSpecialUsed`).

### 1.11 Helpless fall and landing lag

- `MoveDef.freefall = true`: when the move ends in the air, the player enters `freefall`. They can
  drift and grab a ledge, but cannot attack, jump or dodge until landing.
- Landing lag becomes a status: `landing` with `lag` frames. Freefall landing uses
  `MoveDef.freefallLandingLag` (Ekansh up special: 18). Landing during the move itself uses
  `landingLag` (14). Aerial landing lag moves onto this same mechanism (same frame counts as today).

### 1.12 Pull-in hits

`HitboxDef.pull = true`: instead of a launch angle, the target's velocity is set toward the
hitbox's centre (capped speed), with the hitbox's hitstun. Forward smash's inner ticks use it so
foes cannot fall out before the finisher.

### 1.13 Steerable up special

`MoveDef.thrust = { from, to, speed, minAngle, maxAngle, turnRate }`. During the thrust frames,
velocity is `speed` along an angle that follows the stick (from 90° straight up down to
`minAngle` ≈ 10° above horizontal, mirrored by facing), turning at most `turnRate` degrees a
frame. That gives "steer smoothly at any angle". Gravity is off. It needs `PlayerState.thrustAngle`.

### 1.14 Hit events for the renderer

`GameState.events` lists this frame's hits, shield hits, reflects, KOs and charge-full moments,
cleared at the start of each step:
`{ kind, x, y, attacker, target, damage, angle, ko }`. x/y is the overlap centre. The renderer
uses it to place sparks, start smoke and pillars, and shake meshes. It is sim data (hashed), so
replays reproduce the effects.

---

## Part 2 — Ekansh

`src/characters/ekansh.ts` is rewritten from `ekansh.md`. Grabs and throws are skipped.

- **Stats**: slow ground speed, floaty, mid-light weight (keep today's numbers as the starting
  point). Hurtbox about 34 × 56 px to match heroic proportions.
- **Reach units**: one "character length" = 36 px (Ekansh's shoulder width).
  - Forward tilt: about 2.5 lengths (≈ 90 px).
  - Forward smash beam: 3.5–4 lengths (≈ 126–144 px), chest high, so short or crouched bodies
    can pass under it.
- **Every move** carries the doc's frames, per-hit damage in tenths, explicit `shieldstun` from the
  doc's advantage, and coverage as the doc describes it:
  - fronts only where it says "strictly in front"
  - neutral air's ring sweeps front → overhead → behind → under by frame windows
  - up smash's arc sweeps front → overhead → behind across its five hits
  - up tilt and down air use sweetspot pairs
  - forward tilt's hits decay over its window
  - dash attack has big then shrunk boxes
- **Specials**:
  - Neutral special: the stored charge from 1.8. The shot runs 4.0% → 26.0%, grows from a small
    orb to a beam from head to knees, and is active 60 frames from release frame 3.
  - Side special: `sspecial` homing packet (fires frame 27, total 46, 7.5%, 95 active frames,
    slow) and `sspecialSmash` overclocked payload (frame 23, total 49, 14.5%, fast, 71 frames).
  - Up special: thrust after 14 startup, then freefall. Landing lag is 14 during the move and 18
    from freefall. No damage.
  - Down special: a pulse on frame 3 (2.0%, low set knockback, −32 on shield), the reflector from
    frame 4, held, 38 minimum frames and 15 frames of endlag on release, plus the air stall.
- **Acceptance tests** (`tests/ekansh-frames.test.ts`) encode `ekansh.md` as a table in doc frame
  numbers and check:
  - move totals, active windows and per-hit damage
  - totals: forward smash 18.3, up smash 17.5, up air 13.0
  - shield advantage measured in the sim
  - out-of-shield frames
  - stored charge timing: enter 12, full at 132, shield cancel 4, stored fire 3
  - projectile lifetimes
  - reflect at 1.5× / 1.9×
  - "no hitbox behind or overhead" where the doc says so

---

## Part 3 — The 2.5D look

### 3.1 Stack

- three.js renders the whole scene. `src/render/` (Canvas 2D) is deleted.
- The HUD, picker and controls footer are HTML/CSS overlays.
- The app loop is unchanged: fixed 60 Hz sim ticks, one render per animation frame.
- three.js addons are used only from `three/examples/jsm`, with no downloaded assets.
  - RoomEnvironment provides PBR reflections.
  - The post-processing chain is RenderPass, bloom, a depth-of-field style blur on the background
    layer, and output with ACES tone mapping and sRGB.

### 3.2 World and camera (`rules.md` §1)

- **Coordinates**: 1 world unit = 1 sim px, and y is flipped (the sim's y is down). The gameplay
  plane is z = 0. Every gameplay object's centre sits on it, and the meshes have real depth on
  both sides.
- **Perspective camera** with a narrow FOV (~28°), placed on +z, looking slightly down.
- **Dynamic framing**: it frames every fighter in play plus the stage, padded, and eases toward
  the target. It zooms in when fighters are close and pulls out as they separate. When a fighter is
  within 150 px of a blast edge, that edge comes into frame. The framing math stays a pure,
  tested function (today's `focusView` grows into it). The distance is solved from the FOV.
- **Lights**:
  - Warm directional key (~3200 K tint) casting one 2048² shadow map over the stage area.
  - Cool hemisphere/ambient fill.
  - A fresnel rim term on every fighter material (added via `onBeforeCompile` to
    `MeshStandardMaterial` / `MeshPhysicalMaterial`), high contrast against the background.
- **Materials**: PBR throughout. Textures are generated procedurally at startup on canvases: a
  brushed-metal normal/roughness map, woven fabric, scuffed leather, and an emissive binary-code
  screen texture. Colour stays vibrant and stylised (saturated albedo, not realism grey).

### 3.3 Stage (`rules.md` §4)

- **Theme (builder's call, owner may change)**: a floating **server-rack platform** above a
  night city of data towers.
  - The main platform is a brushed-metal slab with real depth, glowing vent strips on its front
    face, and a crisp, well-lit top edge.
  - The two side platforms and the top platform are thin floating metal plates with emissive edge
    lines.
- **Background**: distant tower silhouettes, haze planes and drifting light motes on a separate
  layer, behind atmospheric fog and the depth-of-field blur. Lower detail; never competes with the
  fighters.
- **Contact shadows**: besides the shadow map, each fighter projects a soft dark blob onto the
  nearest platform top below its feet. The size and opacity fall off with height. Platform tops
  come from stage data; a pure function finds the nearest one.
- Blast zones are not drawn as lines; their edges show only through the KO pillar.

### 3.4 Ekansh model and animation (`rules.md` §2)

- **Built from primitives** in code (rounded boxes, capsules, spheres, lathe shapes) as a
  hierarchy: pelvis → spine → chest → neck → head; shoulders → upper arm → forearm → hand; hips →
  thigh → shin → foot.
  - Heroic proportions: the head is about 1.3× normal, hands and feet about 1.4×.
  - A readable silhouette: hoodie or jacket in a fabric material, trousers, scuffed leather
    sneakers.
  - The laptop is a brushed-metal base with a hinged lid. Its screen glows with animated scrolling
    binary, which brightens on specials and charge.
- **Pose system**: each move has keyed poses (joint rotations) tied to its frame windows.
  - Anticipation is held through startup and then **snaps** (no interpolation) to the strike pose
    on the first active frame.
  - Recovery eases back over the endlag only.
  - Run, idle, jump, fall, freefall, shield, dodge, ledge, hitstun and tumble get their own poses.
  - The pose is a pure function of `(moveId, statusFrame, status, velocity, facing)`, unit-tested
    for the snap rule.
- **Facial states**: brows, eyes and mouth as small meshes or a canvas decal with four states:
  idle, attacking, heavy damage taken, and launched toward a blast zone.
- **Smears and trails**: during active frames, the laptop tip and the striking hand leave a 3D
  ribbon trail (last ~8 positions, additive, tinted by the move: cyan code, orange for heat moves).
  Fast limbs get a stretched smear mesh along their motion for the first active frame.
- **Hitlag micro-shake**: a frozen defender's mesh jitters a few px, decaying, with the sim
  position untouched.
- **Prem and Marco**: rounded boxes the size of their hurtbox, in their colour, PBR and rim-lit,
  with a small arrow for facing and a squash on hit. No poses. Clearly temporary.

### 3.5 VFX (`rules.md` §3)

- **Layered hit sparks** at each hit event's point:
  - sharp geometric star shards
  - an expanding shockwave ring
  - directional streaks along the launch angle
  - all scaled by damage, high saturation, through bloom
- **Shield hits** spark smaller and in cool colours.
- **Launch smoke**: thick, soft smoke puffs behind a fighter launched hard enough. When a
  prediction shows the launch will cross a blast zone (ballistic sim of the current velocity and
  gravity over the remaining hitstun, done in the renderer), it switches to red/black lightning
  streaks.
- **Shield**: a translucent, reflective sphere (`MeshPhysicalMaterial`, transmission and
  clearcoat). It shrinks with shield HP and shows a crack texture that spreads as it weakens.
- **Blast-zone KO**: a screen-tall pillar of light in the player colour, plus a particle burst at
  the crossing point and a short camera shake.
- **Projectiles** as 3D:
  - the compile blast, a glowing orb that grows into a beam with charge
  - packets, small glowing data cubes trailing bits
  - the forward air burst, a spray of cursor-arrow shards
  - the reflected state, a hexagon glint
- **The reflector**: a shimmering hexagonal barrier mesh.
- **F3 debug**: wireframe hurtboxes and hitboxes drawn on the gameplay plane, on top.

### 3.6 HUD and page (`rules.md` §5; impeccable craft floor applies)

- **Bottom-anchored player cards**, one per player, as an HTML overlay. Each card has:
  - a live 3D portrait of the fighter rendered to a small target
  - a series emblem (Ekansh: a `</>` laptop glyph; boxes for the others)
  - the name
  - stock icons (hidden in training)
  - a big damage percent with a small decimal
- **Typography**: a bold, italic, heavy-stroke condensed display face, self-hosted (Barlow
  Condensed Black Italic, OFL), with a metallic gradient fill and a dark stroke. The damage
  colour shifts white → yellow → orange → deep red by percent.
- **Training readout** (last hit: move name and damage with one decimal) and the result banner in
  the same type system.
- **Picker and controls footer** restyled to the new world, replacing the sticker-sheet styling.
  The visual tokens are recorded in `docs/design/visual-world.md`, next to `rules.md`.

### 3.7 Verification

- **Pure logic** (camera framing, pose evaluation, KO prediction, contact-shadow target, percent
  colour, event → effect mapping) is unit-tested in Vitest.
- **Scene construction** is tested headless: three.js objects build without a WebGL context.
- **Visual checks**: `playwright-cli` drives the dev server in headless Chromium (WebGL via
  SwiftShader) and takes screenshots of:
  - idle
  - each move's active frame
  - a charged beam
  - a reflect
  - a shield break
  - a KO pillar
  - the HUD at 1280×720 and 1920×1080
- **Performance**: 60 fps target on integrated GPUs at 1080p. One shadow map, instanced
  particles, pooled effect meshes, and post-processing at reduced resolution for the blur.

---

## Roster cleanup

- Delete `gecko.ts`, `bruiser.ts`, their tests and their art.
- Tests that used them as stand-ins switch to a test-only fixture character under `tests/`.
  `createGame` gains an optional `defs` argument, as `step` already has, so fixtures need no
  registration.
- The picker lists Ekansh, Prem and Marco. The default is you = Ekansh, dummy = Marco.
- README and controls footer are updated to match.

## Left to the builder (calls already made, owner may override)

- Hitlag and default shield-stun formulas (1.3, 1.4).
- Jumpsquat at 3 frames for everyone (1.5).
- Thrust speed and duration for up special (not in the doc): about 4.5 px/frame for 30 frames.
- Homing turn rate and the packet speeds ("slow", "high-speed" in the doc): about 2.2 and 7 px/frame.
- Knockback angles and growth where the doc gives only words ("strong horizontal", "launches
  upward").
- Stage theme, exact palette and model details, within `rules.md`.
- Splitting each part's plan into tasks, and using parallel agents where tasks are independent
  (for example sim rules versus renderer scaffolding once the state shape is fixed).
