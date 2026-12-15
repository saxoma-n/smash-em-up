import type { CharacterDef } from '../characters/types'
import { horizontal, isDown, STICK_DOWN } from './physics'
import type { Stage } from './stage'
import { BTN, type FrameInput, type PlayerState, type Status } from './types'

// Shield, dodge and ledge grab.
//
// Step order (Task 7): defense -> move advance/select -> movement -> resolveHits -> checkKOs ->
// tickTimers, players in index order. applyDefense relies on it in two places:
// - Invulnerability is set here and read by resolveHits before tickTimers counts it down, so a
//   dodge is invulnerable on exactly dodgeInvuln frames and a hanging player on LEDGE_INVULN frames.
// - Leaving a ledge with JUMP only releases the ledge (jumps refilled); the jump itself is the
//   ordinary air jump physics.ts performs on the same JUMP press later in the frame. UP has no
//   meaning to physics, so for UP the same jump is applied here.
//
// Shield units: p.shield is fixed-point shield HP (256 = 1 HP). A shielded hit costs
// floor(damage * 256 / 10) (damage is in tenths), i.e. one shield HP per percent the hit would have dealt.

export const SHIELD_DRAIN = 40 // shield lost per frame while held (~0.16 HP/frame)
export const SHIELD_REGEN = 20 // shield regained per frame while not shielding (~0.08 HP/frame)
export const SHIELD_BREAK_STUN = 60 // frames stunned when the shield breaks
// Ledge hang limits. While status === 'ledge', statusFrame counts hang frames (0 on the grab frame).
export const LEDGE_INVULN = 30 // hang frames 0..29 are invulnerable; after that the hanger can be hit
export const LEDGE_MAX_HANG = 300 // on hang frame 300 the player is forced to let go
export const LEDGE_REGRAB_COOLDOWN = 60 // set on any release; no grab while > 0 (tickTimers counts down)

// Statuses from which shield and dodge may start (with hitstun 0, on the ground).
const CAN_DEFEND: readonly Status[] = ['idle', 'run', 'shield']

// A grabbable ledge: the corner (x, y) of a platform top, and side = the direction from the
// ledge toward the stage (+1 for a left end, -1 for a right end), which a hanging player faces.
export interface Ledge { x: number; y: number; side: 1 | -1 }

// Only solid platforms have ledges (both ends); soft platforms can be jumped through from below,
// so they have none. On MAIN_STAGE that is the main platform only. Order: by platform, left first.
export function ledges(stage: Stage): Ledge[] {
  const out: Ledge[] = []
  for (const pl of stage.platforms) {
    if (!pl.solid) continue
    out.push({ x: pl.x1, y: pl.y, side: 1 }, { x: pl.x2, y: pl.y, side: -1 })
  }
  return out
}

// Where a player hangs: body just outside the ledge, top of the body level with the platform top.
function hangPos(l: Ledge, def: CharacterDef): { x: number; y: number } {
  return { x: l.x - l.side * (def.stats.width >> 1), y: l.y + def.stats.height }
}

// Index of the ledge a hanging player holds: the nearest one (hangers are snapped next to it).
function heldLedge(q: PlayerState, ls: Ledge[]): number {
  let best = -1
  let bestD = 0
  for (let i = 0; i < ls.length; i++) {
    const d = Math.abs(q.x - ls[i].x) + Math.abs(q.y - ls[i].y)
    if (best === -1 || d < bestD) { best = i; bestD = d }
  }
  return best
}

const isUp = (i: FrameInput) => (i.buttons & BTN.UP) !== 0 || i.sy <= -STICK_DOWN
const pressed = (input: FrameInput, prev: FrameInput, btn: number) =>
  (input.buttons & btn) !== 0 && (prev.buttons & btn) === 0
// Any stick direction (digital or analog past the thresholds).
const anyDir = (i: FrameInput) => horizontal(i) !== 0 || isDown(i) || isUp(i)

function setStatus(p: PlayerState, s: Status): void {
  if (p.status === s) return
  p.status = s
  p.statusFrame = 0
}

// Breaks p's shield: shield empty, stunned for SHIELD_BREAK_STUN frames using the hitstun timer
// (tickTimers returns the player to idle/fall when it runs out). Used by drain and by combat.
export function breakShield(p: PlayerState): void {
  p.shield = 0
  p.status = 'hitstun'
  p.statusFrame = 0
  p.hitstun = SHIELD_BREAK_STUN
  p.shieldstun = 0
  p.stallLeft = 0
  p.moveId = null
  p.vx = 0
}

function release(p: PlayerState, def: CharacterDef): void {
  setStatus(p, 'fall')
  p.grounded = false
  p.onPlatform = -1
  p.vx = 0
  p.vy = 0
  p.jumpsLeft = def.stats.maxJumps
  p.ledgeCooldown = LEDGE_REGRAB_COOLDOWN
}

// Handles shield, dodge and ledge for one player for one frame. Mutates p.
// players is the whole player list (p included), read to keep one player per ledge; call in
// index order so that two players reaching a free ledge on the same frame resolve by index.
export function applyDefense(p: PlayerState, input: FrameInput, prev: FrameInput, def: CharacterDef,
  stage: Stage, players: readonly PlayerState[]): void {
  if (p.status === 'dead' || p.respawn > 0) return
  if (p.shieldstun > 0 && p.status === 'shield') return // stuck in shield: no drain, drop or dodge
  const st = def.stats
  const wasHanging = p.status === 'ledge'

  if (wasHanging) {
    if (pressed(input, prev, BTN.JUMP)) {
      release(p, def) // physics performs the jump this frame (see top of file)
    } else if (isUp(input) && !isUp(prev)) {
      release(p, def)
      p.vy = -st.doubleJumpVel
      p.jumpsLeft--
      setStatus(p, 'jump')
    } else if (isDown(input) || ++p.statusFrame >= LEDGE_MAX_HANG) {
      release(p, def)
    } else if (p.statusFrame < LEDGE_INVULN) {
      p.invuln = Math.max(p.invuln, 1) // invulnerable early in the hang
    }
  } else if (p.status === 'dodge') {
    p.statusFrame++
    if (p.statusFrame >= st.dodgeFrames) setStatus(p, p.grounded ? 'idle' : 'fall')
  }

  const shieldHeld = (input.buttons & BTN.SHIELD) !== 0
  const canDefend = p.grounded && p.hitstun <= 0 && CAN_DEFEND.includes(p.status)
  // A direction pressed together with ATTACK, SPECIAL or JUMP is that action out of shield (up smash,
  // up special, a jump), not a spot dodge.
  const acting = pressed(input, prev, BTN.ATTACK) || pressed(input, prev, BTN.SPECIAL) || pressed(input, prev, BTN.JUMP)
  if (canDefend && shieldHeld && anyDir(input) && !anyDir(prev) && !acting) {
    setStatus(p, 'dodge') // spot dodge in place
    p.vx = 0
    p.invuln = Math.max(p.invuln, st.dodgeInvuln)
  } else if (canDefend && shieldHeld) {
    setStatus(p, 'shield')
    p.shield -= SHIELD_DRAIN
    if (p.shield <= 0) breakShield(p)
  } else {
    if (p.status === 'shield') setStatus(p, p.grounded ? 'idle' : 'fall')
    p.shield = Math.min(p.shield + SHIELD_REGEN, st.shieldMax)
  }

  // Ledge grab: falling (not in hitstun), stick toward the stage and not down, within ledgeRange
  // of the hanging position on both axes, feet below the platform top, ledge free. Not on the
  // frame the player let go, nor until ledgeCooldown runs out, so a release cannot instantly regrab.
  if (!wasHanging && p.ledgeCooldown <= 0 && (p.status === 'fall' || p.status === 'freefall') && !p.grounded && p.vy >= 0 && p.hitstun <= 0 && !isDown(input)) {
    const ls = ledges(stage)
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i]
      const h = hangPos(l, def)
      if (horizontal(input) !== l.side || p.y <= l.y) continue
      if (Math.abs(p.x - h.x) > st.ledgeRange || Math.abs(p.y - h.y) > st.ledgeRange) continue
      if (players.some(q => q !== p && q.status === 'ledge' && heldLedge(q, ls) === i)) continue
      p.x = h.x
      p.y = h.y
      p.vx = 0
      p.vy = 0
      p.grounded = false
      p.onPlatform = -1
      p.facing = l.side
      p.jumpsLeft = st.maxJumps
      p.upSpecialUsed = 0
      p.airStallUsed = 0
      p.stallLeft = 0
      setStatus(p, 'ledge')
      p.invuln = Math.max(p.invuln, 1)
      break
    }
  }
}
