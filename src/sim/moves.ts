import { CHARACTERS } from '../characters'
import type { CharacterDef, HitboxDef, MotionKey, MoveDef } from '../characters/types'
import { BTN, NEUTRAL, type FrameInput, type PlayerState, type Status } from './types'

// Move state machine.
//
// statusFrame while attacking counts frames since the move started: startMove sets it to 0 on
// the frame the move begins, and advanceMove adds 1 on each later frame. A move therefore
// occupies statusFrame 0 .. startup+active+endlag-1; its active frames are
// startup .. startup+active-1, and a hitbox hits on statusFrame in activeFrom..activeTo
// (inclusive). When advanceMove reaches startup+active+endlag the move is over.

const STICK_DEADZONE = 24 // below this on both axes the stick is neutral
const STICK_FLICK = 100 // |sx| or |sy| past this, from at or below it the frame before, is a smash flick
const STICK_MAX = 127
const STICK_ANGLE = 40 // |sy| at or past this (stick still mostly sideways) angles a forward tilt
export const CHARGE_MAX = 60 // frames a smash can charge; full charge = x1.4 damage and base knockback

// Statuses from which a new move may start. Not attack, so a running move (startup, active
// or endlag) can never be interrupted by another.
const ACTIONABLE: readonly Status[] = ['idle', 'run', 'jump', 'fall']

// Stick with digital directions folded in: a held LEFT/RIGHT/UP/DOWN reads as a full tilt,
// so pressing a direction on the same frame as ATTACK counts as a flick. Opposite pairs cancel.
function axis(input: FrameInput, neg: number, pos: number, analog: number): number {
  const n = (input.buttons & neg) !== 0
  const p = (input.buttons & pos) !== 0
  if (n || p) return n === p ? 0 : p ? STICK_MAX : -STICK_MAX
  return analog
}
export const stickX = (i: FrameInput) => axis(i, BTN.LEFT, BTN.RIGHT, i.sx)
export const stickY = (i: FrameInput) => axis(i, BTN.UP, BTN.DOWN, i.sy) // +y = down

const pressed = (input: FrameInput, prev: FrameInput, btn: number) =>
  (input.buttons & btn) !== 0 && (prev.buttons & btn) === 0

// Moves tried in order when a character lacks the selected id (first present wins, else none).
// They keep characters with only jab/ftilt/utilt/dtilt/smash/nair/fair/special working.
const FALLBACKS: Record<string, string[]> = {
  fsmash: ['smash', 'ftilt'], usmash: ['utilt'], dsmash: ['dtilt'], dashattack: ['ftilt'],
  bair: ['nair'], uair: ['nair'], dair: ['nair'],
  nspecial: ['special'], sspecial: ['special'], uspecial: ['special'], dspecial: ['special'],
  ftiltHi: ['ftilt'], ftiltLo: ['ftilt'], sspecialSmash: ['sspecial', 'special'],
}
function resolve(id: string, def: CharacterDef): string | null {
  if (def.moves[id]) return id
  return FALLBACKS[id]?.find(f => def.moves[f] !== undefined) ?? null
}

// Right stick as a direction (-1/0/1 per axis), from the C bits; opposite bits cancel.
const cAxis = (i: FrameInput, neg: number, pos: number) => ((i.buttons & pos) !== 0 ? 1 : 0) - ((i.buttons & neg) !== 0 ? 1 : 0)
const C_ANY = BTN.C_LEFT | BTN.C_RIGHT | BTN.C_UP | BTN.C_DOWN

const flicked = (now: number, before: number) => Math.abs(now) > STICK_FLICK && Math.abs(before) <= STICK_FLICK

// Picks the move to start this frame, or null. Pure: does not touch p.
// ATTACK wins over SPECIAL when both are pressed on the same frame.
export function selectMove(p: PlayerState, input: FrameInput, prev: FrameInput, def: CharacterDef = CHARACTERS[p.charId]): string | null {
  // Out of shield (and out of jumpsquat) only up smash and up special may start.
  const oosOnly = p.status === 'shield' || p.status === 'jumpsquat'
  if (!(ACTIONABLE.includes(p.status) || oosOnly) || p.hitstun > 0 || p.shieldstun > 0) return null
  const id = pickMove(p, input, prev, def)
  if (id === null || (oosOnly && id !== 'usmash' && id !== 'uspecial')) return null
  if (def.moves[id]?.needsHat && p.hatOff !== 0) return null
  return energyMove(p, id, def)
}

// Token cooldown substitution (MoveDef.energy): in cooldown an energy move becomes its fallback, or
// nothing (null) without one. startMove spends the cost.
export function energyMove(p: PlayerState, id: string, def: CharacterDef): string | null {
  const e = def.moves[id]?.energy
  return e && p.tokenCooldown > 0 ? (e.fallback ?? null) : id
}

// The fire move of a stored-charge special for `charge` frames: the last stage reached, or fireMove.
export function fireMoveFor(cs: NonNullable<MoveDef['chargeSpecial']>, charge: number): string {
  let id = cs.fireMove
  for (const st of cs.stages ?? []) if (charge >= st.from) id = st.fireMove
  return id
}

// Energized aerial (id + 'E'), if the character has it and is not in token cooldown.
function energized(id: string, p: PlayerState, def: CharacterDef): string {
  return def.moves[id + 'E'] && p.tokenCooldown === 0 ? id + 'E' : id
}

function pickMove(p: PlayerState, input: FrameInput, prev: FrameInput, def: CharacterDef): string | null {
  const sx = stickX(input)
  const sy = stickY(input)
  const ax = Math.abs(sx)
  const ay = Math.abs(sy)
  const vertical = ay > ax && ay >= STICK_DEADZONE
  const horizontal = !vertical && ax >= STICK_DEADZONE
  if (pressed(input, prev, BTN.ATTACK)) {
    let id: string
    if (!p.grounded) {
      id = vertical ? (sy < 0 ? 'uair' : 'dair') : horizontal ? (Math.sign(sx) === p.facing ? 'fair' : 'bair') : 'nair'
      // A flick on the ATTACK frame, or ATTACK + SPECIAL together, is a smash input: energized aerial.
      const smash = flicked(sx, stickX(prev)) || flicked(sy, stickY(prev)) || pressed(input, prev, BTN.SPECIAL)
      const r = resolve(id, def)
      return r !== null && smash ? energized(r, p, def) : r
    } else if (vertical) id = (flicked(sy, stickY(prev)) ? (sy < 0 ? 'usmash' : 'dsmash') : (sy < 0 ? 'utilt' : 'dtilt'))
    else if (horizontal) {
      if (flicked(sx, stickX(prev))) id = 'fsmash'
      else if (p.status === 'run' && Math.abs(p.vx) >= def.stats.runSpeed && Math.sign(sx) === p.facing) id = 'dashattack'
      else id = ay >= STICK_ANGLE ? (sy < 0 ? 'ftiltHi' : 'ftiltLo') : 'ftilt'
    } else id = 'jab'
    return resolve(id, def)
  }
  // Right stick: a newly pressed C direction is a smash on the ground and an aerial in the air.
  if ((input.buttons & C_ANY & ~prev.buttons) !== 0) {
    const cx = cAxis(input, BTN.C_LEFT, BTN.C_RIGHT)
    const cy = cAxis(input, BTN.C_UP, BTN.C_DOWN)
    if (cx !== 0 || cy !== 0) {
      const up = cy < 0, vert = cy !== 0
      const id = resolve(p.grounded
        ? (vert ? (up ? 'usmash' : 'dsmash') : 'fsmash')
        : (vert ? (up ? 'uair' : 'dair') : cx === p.facing ? 'fair' : 'bair'), def)
      return id !== null && !p.grounded ? energized(id, p, def) : id
    }
  }
  if (pressed(input, prev, BTN.SPECIAL)) {
    const side = flicked(sx, stickX(prev)) ? 'sspecialSmash' : 'sspecial'
    const id = resolve(vertical ? (sy < 0 ? 'uspecial' : 'dspecial') : horizontal ? side : 'nspecial', def)
    const cs = id === 'nspecial' ? def.moves.nspecial.chargeSpecial : undefined
    if (cs && (p.storedCharge > 0 || !p.grounded)) return fireMoveFor(cs, p.storedCharge) // stored (any amount), or in the air: fire
    return id === 'uspecial' && p.upSpecialUsed === 1 ? null : id // once per airtime
  }
  return null
}

// Enters a move selected by selectMove. Grounded forward moves and side special (ground or air)
// turn to face the stick. Starting uspecial spends it until landing, ledge grab or respawn.
export function startMove(p: PlayerState, moveId: string, input: FrameInput, def: CharacterDef | undefined = CHARACTERS[p.charId]): void {
  p.status = 'attack'
  p.statusFrame = 0
  p.moveId = moveId
  p.hitIds = []
  p.charge = 0
  p.holdFrames = 0
  if (moveId === 'uspecial') p.upSpecialUsed = 1
  // Token Budget: spend the cost (nothing in cooldown, where only fallbacks start); emptying it
  // starts the cooldown (items.ts drops the tablet on that frame, tickResources refills at the end).
  const energy = def?.moves[moveId]?.energy
  const tk = def?.stats.tokens
  if (energy && tk && p.tokenCooldown === 0) {
    p.tokens = Math.max(0, p.tokens - energy.cost)
    if (p.tokens === 0) p.tokenCooldown = p.tokenRefresh // locked until the next rolling refresh
  }
  const stall = def?.moves[moveId]?.airStall
  if (stall && !p.grounded && p.airStallUsed === 0) { p.airStallUsed = 1; p.stallLeft = stall.frames }
  const cx = cAxis(input, BTN.C_LEFT, BTN.C_RIGHT)
  const base = moveId.endsWith('Plastic') ? moveId.slice(0, -7) : moveId // plastic variants turn like their energized move
  const sx = cx !== 0 && p.grounded && (base === 'fsmash' || base === 'smash') ? cx * STICK_MAX : stickX(input)
  const turns = base === 'sspecial' || base === 'sspecialSmash' || (p.grounded && (base === 'ftilt' || base === 'ftiltHi' || base === 'ftiltLo' || base === 'smash' || base === 'fsmash'))
  if (turns && Math.abs(sx) >= STICK_DEADZONE) p.facing = sx > 0 ? 1 : -1
}

function chargeTick(p: PlayerState, def: CharacterDef, cs: NonNullable<MoveDef['chargeSpecial']>, input: FrameInput, prev: FrameInput): void {
  p.storedCharge = Math.min(p.storedCharge + 1, cs.max)
  const fire = pressed(input, prev, BTN.SPECIAL) ? energyMove(p, fireMoveFor(cs, p.storedCharge), def) : null
  if (fire !== null) startMove(p, fire, input, def)
  else if (pressed(input, prev, BTN.SHIELD)) endMove(p, 'landing', cs.cancelFrames)
  else if (cs.storeOnJump && pressed(input, prev, BTN.JUMP)) endMove(p, p.grounded ? 'jumpsquat' : 'fall', 0) // applyJumpsquat jumps
  else if (p.storedCharge >= cs.max) endMove(p, p.grounded ? 'idle' : 'fall', 0)
}

function endMove(p: PlayerState, status: Status, lag: number): void {
  p.status = status
  p.statusFrame = 0
  p.lag = lag
  p.moveId = null
  p.hitIds = []
}

// Jab chains: ATTACK newly pressed while the running move's statusFrame is inside its chain window
// cancels into chain.next, and ATTACK still held on the window's last frame into chain.heldNext (step
// starts it). Null otherwise (or when token cooldown locks the move).
export function chainMove(p: PlayerState, input: FrameInput, prev: FrameInput, def: CharacterDef): string | null {
  if (p.status !== 'attack' || p.moveId === null) return null
  const c = def.moves[p.moveId]?.chain
  if (!c || p.statusFrame < c.from || p.statusFrame > c.to) return null
  if (pressed(input, prev, BTN.ATTACK)) return energyMove(p, c.next, def)
  if (c.heldNext && p.statusFrame === c.to && (input.buttons & BTN.ATTACK) !== 0) return energyMove(p, c.heldNext, def)
  return null
}

function moveLength(def: CharacterDef, moveId: string): number {
  const m = def.moves[moveId]
  if (!m) throw new Error(`unknown move ${moveId} for ${def.id}`)
  return m.startup + m.active + m.endlag
}

// Advances a running move by one frame and ends it after startup+active+endlag frames.
// Ending returns to idle (grounded) or fall (airborne) and clears hitIds.
// input is this frame's: holding ATTACK or any right-stick direction at a move's chargeFrame
// charges it (statusFrame stays put) until release or CHARGE_MAX.
export function advanceMove(p: PlayerState, def: CharacterDef, input: FrameInput = NEUTRAL, prev: FrameInput = NEUTRAL): void {
  if (p.status !== 'attack' || p.moveId === null) return
  const cs = def.moves[p.moveId]?.chargeSpecial
  if (cs) {
    // Stored charge: advance to `enter`, then charge one frame per frame (from the frame it is reached).
    if (p.statusFrame < cs.enter) p.statusFrame++
    if (p.statusFrame === cs.enter) chargeTick(p, def, cs, input, prev)
    return
  }
  // Hold loop: released inside from..to starts the release move; held at `to` goes back to `from`.
  const lp = def.moves[p.moveId]?.loop
  if (lp && p.statusFrame >= lp.from && p.statusFrame <= lp.to) {
    if ((input.buttons & lp.button) === 0 || (lp.max !== undefined && p.holdFrames >= lp.max)) { startMove(p, lp.release, input, def); return }
    p.holdFrames++
    if (p.statusFrame === lp.to) { p.statusFrame = lp.from; p.hitIds = []; return }
  }
  const hold = def.moves[p.moveId]?.hold
  if (hold && p.statusFrame === hold.frame && (input.buttons & hold.button) !== 0 && !(hold.max !== undefined && p.holdFrames >= hold.max)) { p.holdFrames++; return }
  const cf = def.moves[p.moveId]?.chargeFrame
  if (cf === p.statusFrame && p.charge < CHARGE_MAX && (input.buttons & (BTN.ATTACK | C_ANY)) !== 0) {
    p.charge++
    return
  }
  p.statusFrame++
  if (p.statusFrame >= moveLength(def, p.moveId)) {
    const m = def.moves[p.moveId]
    p.status = p.grounded ? 'idle' : m.freefall ? 'freefall' : 'fall'
    if (p.status === 'freefall') p.lag = m.freefallLandingLag ?? 0
    p.statusFrame = 0
    p.moveId = null
    p.hitIds = []
  }
}

// Hitboxes of the current move whose window contains statusFrame (facing right; combat mirrors).
export function activeHitboxes(p: PlayerState, def: CharacterDef): HitboxDef[] {
  if (p.status !== 'attack' || p.moveId === null) return []
  const m = def.moves[p.moveId]
  if (!m) return []
  return m.hitboxes.filter(h => h.activeFrom <= p.statusFrame && p.statusFrame <= h.activeTo)
}

// The motion key in effect at statusFrame: the last key with frame <= statusFrame, if any.
export function motionAt(m: MoveDef, statusFrame: number): MotionKey | undefined {
  let key: MotionKey | undefined
  for (const k of m.motion ?? []) {
    if (k.frame > statusFrame) break
    key = k
  }
  return key
}
