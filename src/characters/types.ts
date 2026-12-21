// Character definitions are plain data. All stats are fixed-point (256 = 1 px), per frame,
// except maxJumps (a count), weight (unitless, 100 = mid-weight) and the frame counts
// dodgeFrames / dodgeInvuln.
export interface CharStats {
  runSpeed: number // max ground speed
  airSpeed: number // max air drift speed
  airAccel: number // air drift accel per frame (also the air deceleration with a neutral stick)
  groundAccel: number // run accel per frame
  friction: number // ground deceleration per frame with a neutral stick
  gravity: number // added to vy each airborne frame
  fallSpeed: number // max downward vy
  jumpVel: number // ground jump speed (applied upward)
  doubleJumpVel: number // air jump speed (applied upward)
  maxJumps: number // ground jump + air jumps
  weight: number
  width: number
  height: number
  shieldMax: number // full shield, fixed-point shield HP: 256 = 1 HP, and a hit costs damage * 256
  dodgeFrames: number // frames a dodge lasts
  dodgeInvuln: number // invulnerable frames from the start of a dodge (<= dodgeFrames)
  ledgeRange: number // max distance (each axis) from the hanging position at which a ledge is grabbed
  // Token Budget (MoveDef.energy): `max` tokens, refilled to max every `refresh` frames on a rolling timer
  // that never stops; emptying it locks energy moves until that next refresh.
  tokens?: { max: number; refresh: number }
  // Carb Armor pool (MoveDef.armor windows draw on it): `max` tenths; regenRate tenths a frame once
  // regenDelay frames passed without a hit; the hit that empties it launches with breakStun extra hitstun.
  armor?: { max: number; regenDelay: number; regenRate: number; breakStun: number }
}

// One hitbox of a move. Geometry is fixed-point, relative to the attacker's centre with the
// attacker facing right (combat mirrors x and angle for facing -1): (x, y) is the box centre
// offset (y-down, so negative y is above the centre), w/h the full box size.
// Frame window: activeFrom..activeTo inclusive, in frames since move start (see sim/moves.ts).
export interface HitboxDef {
  x: number
  y: number
  w: number
  h: number
  damage: number // tenths of a percent added to the target (17 = 1.7%)
  baseKb: number // launch speed at 0% (fixed-point px/frame, weight 100)
  kbGrowth: number // extra launch speed per 100% target damage (fixed-point px/frame, weight 100)
  angle: number // launch angle in degrees, facing right; 0 = forward, 90 = straight up
  hitstun: number // base hitstun frames
  activeFrom: number
  activeTo: number
  group: number // multi-hit: a move hits each target at most once per group per move use (0 = single-hit)
  shieldstun?: number // frames a shield hit stuns the defender; default shieldstunFor (sim/combat.ts)
  pull?: true // instead of a launch, sets the target's velocity toward the box centre (sim/combat.ts PULL_MAX)
  // Multi-hit: the box may hit the same target again every `rehit` frames of its window (effective
  // group = group + 64 * floor((statusFrame - activeFrom) / rehit)).
  rehit?: number
  bury?: number // a grounded target is planted for this many frames (status 'buried') instead of launched
  hitlag?: number // freeze frames for this hitbox's hits, instead of hitlagFor (sim/combat.ts)
}

// Hit stats shared by hitboxes and projectiles (what knockback and hitstun read).
export type HitStats = Pick<HitboxDef, 'damage' | 'baseKb' | 'kbGrowth' | 'angle' | 'hitstun' | 'shieldstun' | 'pull' | 'hitlag'>

export interface Spawn { frame: number; kind: number; x: number; y: number }

// Every spawn of a move (spawn, then spawns).
export const spawnsOf = (m: MoveDef): Spawn[] => [...(m.spawn ? [m.spawn] : []), ...(m.spawns ?? [])]

// One projectile type. Sizes, speeds and gravity are fixed-point; vx is facing right (mirrored by
// facing at spawn); gravity is added to vy each frame; life is in frames.
export interface ProjectileDef extends HitStats {
  move: string // move id credited for its hits
  w: number
  h: number
  vx: number
  vy: number
  gravity: number
  life: number
  // Fully charged size, speed and hit stats; an instance lerps base -> full by its power (0..256).
  full?: { w: number; h: number; vx: number; damage: number; baseKb: number; kbGrowth: number }
  decay?: { after: number; damage: number } // damage becomes decay.damage once it has flown more than `after` frames
  homing?: { accel: number; maxVy: number } // vy steers toward the nearest opponent's body centre (FP per frame)
  // Platform tops: 'bounce' reflects vy x0.55 and flies on; 'burst' ends it (spawning onContact, if any).
  floor?: 'bounce' | 'burst'
  onContact?: { spawn: number } // on a player, shield or 'burst' floor hit: removed, projectiles[spawn] appears in its place
  pierce?: true // not removed by its hits; hits each target once, or once per `rehit` frames of its age
  rehit?: number
  finalHit?: { at: number } & HitStats // at age `at` it hits everything it overlaps with these stats, then expires (at < life)
  // Flies outFrames, then accelerates back to its owner (returnHit stats); the owner catches it by
  // touch (catchLag frames of landing lag). The owner's hatOff tracks it (sim/projectiles.ts).
  boomerang?: { outFrames: number; accel: number; returnHit: HitStats; catchLag: number }
  color?: string // render only: the generic orb's colour (default: the character's)
  sustain?: true // life does not count down while the owner's move is held on its hold frame
}

// One motion keyframe, active from statusFrame `frame` until the next key. vx/vy are fixed-point
// px/frame (vx facing right) and override velocity while active; gravityScale is FP (256 = normal).
// A key with no fields hands control back to normal physics.
export interface MotionKey { frame: number; vx?: number; vy?: number; gravityScale?: number }

// Frame data for one move. Total length is startup + active + endlag frames.
export interface MoveDef {
  startup: number // frames before the first active frame
  active: number // frames the move can hit
  endlag: number // recovery frames after the last active frame
  hitboxes: HitboxDef[]
  landingLag?: number // lag frames when landing mid-move (status 'landing')
  // Steerable thrust: on statusFrame from..to the player flies at `speed` (FP px/frame) along an angle
  // (degrees, minAngle..90 above horizontal, facing-relative) that follows the stick, turning at most
  // turnRate a frame; no gravity. Facing is set from the stick on the first frame (sim/physics.ts).
  thrust?: { from: number; to: number; speed: number; minAngle: number; turnRate: number }
  // Stored-charge special (on 'nspecial'): after `enter` frames it charges storedCharge one frame per
  // frame up to max; SPECIAL fires fireMove, SHIELD stores (cancelFrames of lag), full stores and ends.
  // Pressed with full charge, or in the air, it goes straight to fireMove (sim/moves.ts).
  // stages: firing picks the last stage with storedCharge >= from (fireMove is then unused but kept valid);
  // storeOnJump: JUMP while charging stores the charge and starts jumpsquat.
  chargeSpecial?: { enter: number; max: number; fireMove: string; cancelFrames: number; stages?: { from: number; fireMove: string }[]; storeOnJump?: true }
  // Reflector: while statusFrame is in from..to, an opponent projectile overlapping the box (body
  // centre offset, facing right, fixed-point) is turned around: it now belongs to this player, flies
  // at |vx| * speedMul / 256 in this player's facing, and deals damage * damageMul / 256 (sim/combat.ts).
  reflect?: { from: number; to: number; x: number; y: number; w: number; h: number; damageMul: number; speedMul: number }
  // Held moves: while statusFrame === hold.frame and `button` is held, the move does not advance
  // (minimum length = the move's own length; release plays the rest, e.g. the endlag).
  hold?: { frame: number; button: number; max?: number } // max: most frames it may be held (unlimited if absent)
  airStall?: { frames: number } // first use per airtime: vy = 0 and no gravity for `frames` frames
  // ATTACK pressed on statusFrame from..to cancels into next (jab chains); ATTACK still held at `to` starts heldNext.
  chain?: { next: string; from: number; to: number; heldNext?: string }
  // Hold loop (rapid jab): `button` held at statusFrame `to` jumps back to `from` (hitIds cleared);
  // released anywhere in from..to starts `release`.
  loop?: { button: number; from: number; to: number; release: string; max?: number } // max: held frames before it releases on its own
  freefall?: true // ending the move airborne leaves the player helpless ('freefall') until landing
  freefallLandingLag?: number // landing lag out of that freefall (default 0)
  movable?: boolean // aerials: air drift still allowed while the move runs
  // Fires projectiles[kind] on statusFrame === frame from the body centre + (x, y) (facing right).
  spawn?: Spawn
  spawns?: Spawn[] // several shots from one move, each on its own frame (as spawn)
  motion?: MotionKey[] // frames strictly ascending
  onLand?: string // landing mid-move switches to this move (instead of landingLag)
  // Smashes: while the input that started the move is held, the move pauses at this statusFrame
  // (< startup) and charges, up to CHARGE_MAX frames (sim/moves.ts); releasing fires it.
  chargeFrame?: number
  // Carb armor: while statusFrame is in from..to (inclusive) a hit's damage comes out of the
  // CharStats.armor pool and causes no knockback or hitstun; the hit that empties the pool breaks it.
  armor?: { from: number; to: number }
  // Token cost (CharStats.tokens). In cooldown the move becomes `fallback` (none: it cannot start).
  energy?: { cost: number; fallback?: string }
  // Lock (sim/locks.ts): on statusFrame from..to the first opponent whose body overlaps the box (body
  // centre offset, facing right) is held at the box centre and the holder starts onCatch.
  // captureProjectiles: projectiles in the box (opponents', or the holder's own once) are re-fired as onCatch's release aims.
  lock?: { from: number; to: number; x: number; y: number; w: number; h: number; onCatch: string; captureProjectiles?: true }
  // On a holding move: `count` ticks, one every `every` frames, of lerp(min, max, holder percent / 150%)
  // tenths (x behindMul / 256 if the victim faces away); the holder heals the same amount.
  drain?: { every: number; count: number; min: number; max: number; behindMul: number }
  // On a holding move: at statusFrame `frame` the victim is launched with these stats and freed.
  // dirByStick: angle 30 by default, 85 with the stick up, 150 with the stick back.
  release?: HitStats & { frame: number; dirByStick?: true }
  needsHat?: true // cannot start while hatOff !== 0
  // Counter: a melee hit from the front on statusFrame from..to deals no damage; the attacker takes
  // max(min, damage * mul / 256) with these launch stats, both freeze `freeze` frames, and the
  // counterer starts `move` if given.
  counter?: { from: number; to: number; mul: number; min: number; baseKb: number; kbGrowth: number; angle: number; hitstun: number; freeze: number; move?: string }
}

// Move ids selectMove can pick (moves.ts maps missing ones to fallbacks, e.g. fsmash -> smash -> ftilt).
// Optional variants beyond these: jab2/jab3 (via chain), ftiltHi/ftiltLo (angled forward tilt) and
// sspecialSmash (side special with a stick flick); each falls back to its base move.
export const MOVE_IDS = ['jab', 'ftilt', 'utilt', 'dtilt', 'dashattack', 'fsmash', 'usmash', 'dsmash', 'nair', 'fair', 'bair', 'uair', 'dair', 'nspecial', 'sspecial', 'uspecial', 'dspecial'] as const

export interface CharacterDef {
  id: string
  name: string
  color: string
  stats: CharStats
  moves: Record<string, MoveDef>
  projectiles?: ProjectileDef[]
}
