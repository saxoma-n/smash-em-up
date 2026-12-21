import { CHARACTERS, type CharacterDef } from '../characters'
import { checkKOs, resolveHits, tickResources, tickTimers } from './combat'
import { applyDefense } from './defense'
import { itemAction, updateItems } from './items'
import { updateLocks } from './locks'
import { advanceMove, chainMove, selectMove, startMove } from './moves'
import { applyJumpsquat, applyLag, applyMovement, pushApart } from './physics'
import { spawnProjectiles, stepProjectiles } from './projectiles'
import { MAIN_STAGE, type Stage } from './stage'
import { cloneState } from './state'
import { BTN, type FrameInput, type GameState, type PlayerState } from './types'

// Input buffer: a press of one of BUFFERED that starts nothing is kept for BUFFER unfrozen frames
// and replayed (with the input of the frame before it) once the player can act.
export const BUFFER = 6
const BUFFERED = BTN.ATTACK | BTN.SPECIAL | BTN.JUMP | BTN.C_LEFT | BTN.C_RIGHT | BTN.C_UP | BTN.C_DOWN
const clearBuffer = (p: PlayerState) => { p.bufIn = null; p.bufPrev = null; p.bufAge = 0 }

// Advances the match by one frame. Pure: returns a new state and never mutates its arguments.
// inputs[i] / prevInputs[i] are player i's input this frame and last frame (edges are read from
// the pair). defs maps charId to character data (tests pass synthetic characters). Order, players
// always in index order and projectiles in array order:
//   1. per player: tickResources, then defense -> jumpsquat -> landing lag -> move advance/chain ->
//      item pickup/throw or move select -> movement (a player in hitlag only counts it down; a 'held'
//      or 'buried' player does none of it). Dead players are skipped entirely; players waiting to
//      respawn only tick resources and stay parked at spawn.
//   2. pushApart -> updateLocks -> updateItems -> spawnProjectiles -> stepProjectiles -> resolveHits (players, then projectiles) -> checkKOs
//   3. tickTimers for every player that is not dead and was not frozen this frame
//   4. frame++
// Defense must run before movement: a ledge JUMP is released by defense and jumped by physics on
// the same frame, and invulnerability set by defense is read by resolveHits before tickTimers.
// A finished match (state.over) is returned as an unchanged clone; the frame does not advance.
export function step(state: GameState, inputs: readonly FrameInput[], prevInputs: readonly FrameInput[],
  stage: Stage = MAIN_STAGE, defs: Record<string, CharacterDef> = CHARACTERS): GameState {
  const n = state.players.length
  if (inputs.length !== n || prevInputs.length !== n) {
    throw new Error(`step: expected ${n} inputs, got ${inputs.length} (prev ${prevInputs.length})`)
  }
  const s = cloneState(state)
  if (s.over) return s
  s.events = []

  const frozen: boolean[] = []
  const emptied: number[] = [] // players whose Token Budget ran dry this frame
  for (let i = 0; i < n; i++) {
    const p = s.players[i]
    if (p.status === 'dead') continue
    const def = defs[p.charId]
    tickResources(p, def)
    if (p.respawn > 0) continue
    const fresh = (inputs[i].buttons & ~prevInputs[i].buttons & BUFFERED) !== 0
    if (fresh) { p.bufIn = inputs[i]; p.bufPrev = prevInputs[i]; p.bufAge = 0 }
    // Hitlag: frozen in place (no defense, move, movement or timers); hitboxes stay live in resolveHits.
    if (p.hitlag > 0) { p.hitlag--; frozen[i] = true; continue }
    if (p.status === 'held' || p.status === 'buried') continue // locks.ts places the held; tickTimers unburies
    const chargeBefore = p.storedCharge
    const input = inputs[i]
    const prev = prevInputs[i]
    if (p.bufIn && !fresh && ++p.bufAge > BUFFER) clearBuffer(p)
    const replay = p.bufIn !== null && !fresh // a buffered press may be replayed this frame
    const status0 = p.status, move0 = p.moveId, tokens0 = p.tokens
    applyDefense(p, input, prev, def, stage, s.players)
    applyJumpsquat(p, def, input)
    applyLag(p)
    // A running move advances; one that ends this frame frees the player to start the next.
    if (p.status === 'attack') advanceMove(p, def, input, prev)
    const chained = chainMove(p, input, prev, def)
    if (chained !== null) startMove(p, chained, input, def)
    const itemUsed = itemAction(s, p, input, prev, defs)
    if (itemUsed) clearBuffer(p) // a pickup or throw spent the press
    let id = itemUsed ? null : selectMove(p, input, prev, def)
    let moveIn = input
    if (id === null && replay && !itemUsed && p.bufIn) { id = selectMove(p, p.bufIn!, p.bufPrev!, def); moveIn = p.bufIn! }
    if (id !== null) { startMove(p, id, moveIn, def); clearBuffer(p) }
    const jumps = p.jumpsLeft, squat = p.status === 'jumpsquat'
    applyMovement(p, input, prev, def, stage, replay && p.bufIn !== null && (p.bufIn.buttons & BTN.JUMP) !== 0)
    // The press was spent: on a jump, or (fresh) on anything that changed the status or move this frame
    // (a chain, an item throw, a stored special's fire), so it is never replayed.
    if (p.jumpsLeft < jumps || (!squat && p.status === 'jumpsquat') || (fresh && (p.status !== status0 || p.moveId !== move0))) clearBuffer(p)
    if (tokens0 > 0 && p.tokens === 0) emptied.push(p.id)
    const max = def.moves.nspecial?.chargeSpecial?.max
    if (max !== undefined && chargeBefore < max && p.storedCharge >= max) {
      s.events.push({ kind: 'chargeFull', x: p.x, y: p.y, attacker: p.id, target: p.id, damage: 0, angle: 0 })
    }
  }

  pushApart(s, defs, stage, frozen)
  updateLocks(s, inputs, frozen, defs)
  updateItems(s, defs, stage, emptied)
  spawnProjectiles(s, defs, frozen)
  stepProjectiles(s, defs, stage)
  resolveHits(s, defs, inputs)
  checkKOs(s, stage)
  s.players.forEach((p, i) => { if (p.status !== 'dead' && !frozen[i]) tickTimers(p, s.events.some(e => e.kind === 'shield' && e.target === i)) })
  s.frame++
  return s
}
