import type { CharacterDef, CharStats } from '../characters/types'
import { fmul } from './fixed'
import { cosFP, sinFP, stickAngle } from './trig'
import { motionAt } from './moves'
import type { Stage } from './stage'
import { BTN, type FrameInput, type GameState, type PlayerState, type Status } from './types'

const STICK_DEADZONE = 24 // |sx| below this is neutral
export const SHORT_HOP = 179 // x0.7 jump speed when JUMP is released before jumpsquat ends (about half the height)
export const FAST_FALL = 410 // x1.6 fall speed while DOWN is held in the air, from the apex on
export const JUMPSQUAT = 3 // frames on the ground between a ground jump press and leaving the ground
export const STICK_DOWN = 64 // sy at or above this counts as DOWN (y grows downward, so +sy = down)

// Launches (rules.md "Movement & Knockback"): launch velocity is knockback x1.5 (LAUNCH_MUL); in
// hitstun it decays KB_DECAY per airborne frame (split over the axes by their share, rising vy only),
// gravity is halved, and a hitstun landing at BOUNCE_MIN or faster bounces up at BOUNCE_KEEP.
export const LAUNCH_MUL = 384
export const KB_DECAY = 77
export const HITSTUN_GRAVITY = 128
export const BOUNCE_MIN = 2048
export const BOUNCE_KEEP = 128

// One airborne hitstun frame of velocity: knockback decay, then half gravity (capped at fallSpeed).
export function hitstunStep(p: { vx: number; vy: number }, st: CharStats): void {
  const ax = Math.abs(p.vx), ay = p.vy < 0 ? -p.vy : 0
  const dx = ay === 0 ? KB_DECAY : Math.floor((KB_DECAY * ax) / (ax + ay))
  p.vx = approach(p.vx, 0, dx)
  if (ay > 0) p.vy = approach(p.vy, 0, KB_DECAY - dx)
  p.vy = Math.min(p.vy + fmul(st.gravity, HITSTUN_GRAVITY), st.fallSpeed)
}

// Movement statuses this module owns; anything else (attack, hitstun, ...) is left alone.
const MOVE_STATUSES: readonly Status[] = ['idle', 'run', 'jump', 'fall']

// -1, 0 or 1. Digital LEFT/RIGHT win over the stick; both held is neutral.
export function horizontal(input: FrameInput): number {
  const l = (input.buttons & BTN.LEFT) !== 0
  const r = (input.buttons & BTN.RIGHT) !== 0
  if (l || r) return l === r ? 0 : r ? 1 : -1
  if (input.sx >= STICK_DEADZONE) return 1
  if (input.sx <= -STICK_DEADZONE) return -1
  return 0
}

export function isDown(input: FrameInput): boolean {
  return (input.buttons & BTN.DOWN) !== 0 || input.sy >= STICK_DOWN
}

// Moves v toward target by at most step, never overshooting.
function approach(v: number, target: number, step: number): number {
  if (v < target) return Math.min(v + step, target)
  if (v > target) return Math.max(v - step, target)
  return v
}

function setStatus(p: PlayerState, s: Status): void {
  if (!MOVE_STATUSES.includes(p.status) || p.status === s) return
  p.status = s
  p.statusFrame = 0
}

function platformById(stage: Stage, id: number) {
  return stage.platforms.find(pl => pl.id === id)
}

function leaveGround(p: PlayerState, maxJumps: number): void {
  p.grounded = false
  p.onPlatform = -1
  // Leaving the ground without jumping forfeits the ground jump, keeps the air jumps.
  p.jumpsLeft = Math.min(p.jumpsLeft, maxJumps - 1)
  // A shield only exists on the ground: sliding off an edge drops it (no airborne shield frame).
  if (p.status === 'shield') { p.status = 'fall'; p.statusFrame = 0 }
}

// Jumpsquat: a ground jump press puts the player in 'jumpsquat' (statusFrame 0, set by
// applyMovement); this runs right after defense, before move selection, and launches the jump on
// the JUMPSQUAT-th frame, so an aerial pressed on that frame comes out on time (out-of-shield
// aerial = JUMPSQUAT + its startup). A hit during jumpsquat replaces the status: no jump follows.
// JUMP still held on that frame gives a full hop, released a short hop.
export function applyJumpsquat(p: PlayerState, def: CharacterDef, input: FrameInput): void {
  if (p.status !== 'jumpsquat') return
  if (++p.statusFrame < JUMPSQUAT) return
  p.vy = (input.buttons & BTN.JUMP) !== 0 ? -def.stats.jumpVel : -fmul(def.stats.jumpVel, SHORT_HOP)
  p.jumpsLeft--
  p.grounded = false
  p.onPlatform = -1
  p.status = 'jump'
  p.statusFrame = 0
}

// Advances one frame of movement for a player. Mutates p (step calls this on a cloned state).
// Order: horizontal control, jump/drop, gravity, integrate, ground/landing resolution.
// bufferedJump: a JUMP press from step's input buffer counts as pressed this frame.
export function applyMovement(p: PlayerState, input: FrameInput, prev: FrameInput, def: CharacterDef, stage: Stage, bufferedJump = false): void {
  if (p.status === 'ledge') return // hanging: defense.ts owns position and velocity
  const st = def.stats
  // Shielding and dodging players do not run, turn, jump or drop (they still slide to a stop).
  const squat = p.status === 'jumpsquat'
  const landing = p.status === 'landing'
  const freefall = p.status === 'freefall'
  // Freefall drifts but cannot jump; landing lag, like jumpsquat, takes no input at all.
  const canAct = p.hitstun <= 0 && p.status !== 'shield' && p.status !== 'dodge' && !squat && !landing
  // A ground jump may also start from shield once shield stun is over (out of shield).
  const oosJump = p.status === 'shield' && p.shieldstun <= 0 && p.hitstun <= 0
  // During a move: no jump or drop, and no run/turn/drift unless the move is movable; a movable
  // (aerial) move only drifts in the air, so its landing lag on the ground cannot run or turn.
  const move = p.status === 'attack' && p.moveId !== null ? def.moves[p.moveId] : undefined
  const attacking = p.status === 'attack'
  const canJump = canAct && !attacking && !freefall
  const key = move ? motionAt(move, p.statusFrame) : undefined
  const dir = canAct && (!attacking || (move?.movable === true && !p.grounded)) ? horizontal(input) : 0

  // Horizontal.
  if (p.grounded) {
    if (dir !== 0) {
      // Reversing brakes and accelerates at once, so turnarounds (dash dancing) are snappy.
      p.vx = approach(p.vx, dir * st.runSpeed, Math.sign(p.vx) === -dir ? st.groundAccel + st.friction : st.groundAccel)
      p.facing = dir as 1 | -1
    } else {
      p.vx = approach(p.vx, 0, st.friction)
    }
  } else if (canAct && (!attacking || move?.movable === true)) {
    p.vx = approach(p.vx, dir * st.airSpeed, st.airAccel)
  }
  if (key?.vx !== undefined) p.vx = p.facing * key.vx + 0

  // Jump (rising edge only) and drop-through (DOWN rising edge on a soft platform).
  const jumpPressed = bufferedJump || ((input.buttons & BTN.JUMP) !== 0 && (prev.buttons & BTN.JUMP) === 0)
  const downPressed = isDown(input) && !isDown(prev)
  if ((canJump || oosJump) && jumpPressed && p.jumpsLeft > 0 && p.grounded) {
    p.status = 'jumpsquat' // applyJumpsquat launches it JUMPSQUAT frames later
    p.statusFrame = 0
  } else if (canJump && jumpPressed && p.jumpsLeft > 0) {
    p.vy = -st.doubleJumpVel
    p.jumpsLeft--
  } else if (canJump && downPressed && p.grounded && platformById(stage, p.onPlatform)?.solid === false) {
    leaveGround(p, st.maxJumps)
    p.y += 1 // start just below the top so the landing check does not catch it again
  }

  // Thrust (MoveDef.thrust): velocity along a stick-steered angle, gravity off.
  const thrust = move?.thrust
  const thrusting = thrust !== undefined && p.statusFrame >= thrust.from && p.statusFrame <= thrust.to
  if (thrusting) {
    const sx = (input.buttons & (BTN.LEFT | BTN.RIGHT)) ? horizontal(input) * 127 : input.sx
    const sy = (input.buttons & BTN.UP) ? -127 : (input.buttons & BTN.DOWN) ? 127 : input.sy
    const want = stickAngle(sx, sy, thrust.minAngle)
    if (p.statusFrame === thrust.from) {
      if (Math.abs(sx) >= STICK_DEADZONE) p.facing = sx > 0 ? 1 : -1
      p.thrustAngle = want
    } else {
      p.thrustAngle += Math.max(-thrust.turnRate, Math.min(thrust.turnRate, want - p.thrustAngle))
    }
    p.vx = p.facing * fmul(thrust.speed, cosFP(p.thrustAngle)) + 0
    p.vy = -fmul(thrust.speed, sinFP(p.thrustAngle)) + 0
    if (p.grounded && p.vy < 0) leaveGround(p, st.maxJumps)
  }

  // A rising motion key lifts a grounded player off before the ground glue below can catch it.
  // Like walking off an edge, that forfeits the ground jump and keeps the air jumps.
  if (key?.vy !== undefined && key.vy < 0 && p.grounded) leaveGround(p, st.maxJumps)

  // Gravity (scaled by the motion key), then the key's vy override, which may exceed fallSpeed.
  // An air stall (MoveDef.airStall) holds vy at 0 instead.
  const stalling = !p.grounded && p.stallLeft > 0
  if (thrusting) { /* velocity set above */ }
  else if (stalling) { p.stallLeft--; p.vy = 0 }
  else if (!p.grounded && p.status === 'hitstun') hitstunStep(p, st)
  else if (!p.grounded) p.vy = Math.min(p.vy + fmul(st.gravity, key?.gravityScale ?? 256), st.fallSpeed)
  // Fast-fall: holding DOWN past the apex (not in hitstun, a thrust or an air stall) falls at FAST_FALL x fallSpeed.
  if (!p.grounded && !thrusting && !stalling && p.vy >= 0 && p.hitstun <= 0 && isDown(input)) p.vy = Math.max(p.vy, fmul(st.fallSpeed, FAST_FALL))
  if (key?.vy !== undefined) p.vy = key.vy

  // Integrate.
  const prevY = p.y
  p.x += p.vx
  p.y += p.vy

  // Ground: stay glued to the platform, or walk off its edge.
  if (p.grounded) {
    const plat = platformById(stage, p.onPlatform)
    if (plat && squat && (p.x < plat.x1 || p.x > plat.x2)) {
      // Jumpsquat holds the player at the edge, so the coming ground jump never costs the air jump.
      p.x = p.x < plat.x1 ? plat.x1 : plat.x2
      p.vx = 0
      p.y = plat.y
      p.vy = 0
    } else if (!plat || p.x < plat.x1 || p.x > plat.x2) {
      leaveGround(p, st.maxJumps)
    } else {
      p.y = plat.y
      p.vy = 0
    }
  }

  // Landing: only while not rising, and only when the feet crossed the top this frame.
  // Solid and soft tops behave the same here; they differ only in drop-through.
  // If several tops were crossed, the highest wins; ties break on the lower platform index.
  if (!p.grounded && p.vy >= 0) {
    let land = -1
    for (let i = 0; i < stage.platforms.length; i++) {
      const pl = stage.platforms[i]
      if (p.x < pl.x1 || p.x > pl.x2) continue
      if (prevY > pl.y || p.y < pl.y) continue
      if (land === -1 || pl.y < stage.platforms[land].y) land = i
    }
    if (land !== -1 && p.status === 'hitstun' && p.vy >= BOUNCE_MIN) {
      p.y = stage.platforms[land].y
      p.vy = -fmul(p.vy, BOUNCE_KEEP)
    } else if (land !== -1) {
      const pl = stage.platforms[land]
      p.y = pl.y
      p.vy = 0
      p.grounded = true
      p.onPlatform = pl.id
      p.jumpsLeft = st.maxJumps
      p.upSpecialUsed = 0
      p.airStallUsed = 0
      p.stallLeft = 0
      // Landing mid-move with onLand switches moves (fresh hitIds, so it can hit the same targets).
      // `move` still names the old move below; nothing after this reads it this frame.
      if (move?.onLand !== undefined) {
        p.moveId = move.onLand
        p.statusFrame = 0
        p.hitIds = []
      } else if (move?.landingLag !== undefined) {
        // Landing mid-move: exactly landingLag frames of 'landing', wherever in the move it lands
        // (the docs give landing lag as a fixed figure); the player acts on the lag-th frame after.
        enterLag(p, move.landingLag)
      } else if (freefall) {
        enterLag(p, p.lag)
      }
    }
  }

  pushOutOfSlabs(p, def, stage)

  if (p.grounded) setStatus(p, p.vx === 0 ? 'idle' : 'run')
  else setStatus(p, p.vy < 0 ? 'jump' : 'fall')
}

// Ends the current move or freefall in `lag` frames of landing lag (none: straight to idle).
function enterLag(p: PlayerState, lag: number): void {
  p.status = lag > 0 ? 'landing' : 'idle'
  p.statusFrame = 0
  p.lag = Math.max(0, lag)
  p.moveId = null
  p.hitIds = []
}

// Landing lag countdown (step runs it after jumpsquat, before move selection, so the player acts on
// the lag-th frame after landing).
export function applyLag(p: PlayerState): void {
  if (p.status !== 'landing') return
  if (--p.lag > 0) return
  p.lag = 0
  p.status = p.grounded ? 'idle' : 'fall'
  p.statusFrame = 0
}

// Solid platforms are slabs (top y, bottom y + depth). A body overlapping one is pushed out along
// the axis of least penetration: down below the slab (vy clamped to >= 0) or out of a side (vx
// clamped to not point into it). Tops are left to landing, which runs first. Overlap is strict,
// so standing on the top and hanging flush against a side (the ledge position) are legal.
function pushOutOfSlabs(p: PlayerState, def: CharacterDef, stage: Stage): void {
  const hw = def.stats.width >> 1
  const h = def.stats.height
  for (const pl of stage.platforms) {
    if (!pl.solid || pl.depth <= 0) continue
    const bottom = pl.y + pl.depth
    if (p.x + hw <= pl.x1 || p.x - hw >= pl.x2 || p.y <= pl.y || p.y - h >= bottom) continue
    const below = bottom - (p.y - h)
    const left = p.x + hw - pl.x1
    const right = pl.x2 - (p.x - hw)
    if (below <= left && below <= right) {
      p.y = bottom + h
      p.vy = Math.max(p.vy, 0)
    } else if (left <= right) {
      p.x = pl.x1 - hw
      p.vx = Math.min(p.vx, 0)
    } else {
      p.x = pl.x2 + hw
      p.vx = Math.max(p.vx, 0)
    }
  }
}

// Fighters push each other apart instead of overlapping (rules.md "Movement & Knockback"): each pair
// whose bodies overlap is separated by the overlap, split between the two and at most PUSH_MAX each per
// frame, so running into someone shoves both along at about half speed. A grounded fighter is never
// pushed past its platform's edge (the other one takes the rest). Fighters that are frozen, launched,
// held, buried, dodging or on a ledge are neither pushed nor push. All pairs are measured before any
// moves, so the result does not depend on player order.
export const PUSH_MAX = 768 // 3 px/f
const NO_PUSH: readonly Status[] = ['dead', 'hitstun', 'held', 'buried', 'dodge', 'ledge']

export function pushApart(s: GameState, defs: Record<string, CharacterDef>, stage: Stage, frozen: readonly boolean[]): void {
  const ps = s.players
  const can = (p: PlayerState, i: number) => !frozen[i] && p.respawn <= 0 && p.holding < 0 && p.heldBy < 0 && !NO_PUSH.includes(p.status)
  const room = (p: PlayerState, dir: -1 | 1) => {
    const pl = p.grounded ? platformById(stage, p.onPlatform) : undefined
    return pl ? Math.max(0, dir < 0 ? p.x - pl.x1 : pl.x2 - p.x) : Infinity
  }
  const dx = ps.map(() => 0)
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j]
      if (!can(a, i) || !can(b, j)) continue
      const sa = defs[a.charId].stats, sb = defs[b.charId].stats
      if (a.y - sa.height >= b.y || b.y - sb.height >= a.y) continue
      const ov = ((sa.width + sb.width) >> 1) - Math.abs(a.x - b.x)
      if (ov <= 0) continue
      const [l, r] = a.x < b.x || (a.x === b.x && a.id < b.id) ? [i, j] : [j, i]
      const rl = room(ps[l], -1), rr = room(ps[r], 1)
      let ml = Math.min(Math.ceil(ov / 2), PUSH_MAX, rl)
      const mr = Math.min(ov - ml, PUSH_MAX, rr)
      ml = Math.min(ov - mr, PUSH_MAX, rl)
      dx[l] -= ml
      dx[r] += mr
    }
  }
  ps.forEach((p, i) => { p.x += dx[i] })
}
