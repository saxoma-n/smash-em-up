import type { CharacterDef } from '../../src/characters/types'
import { toFixed } from '../../src/sim/fixed'
import { activeHitboxes, startMove } from '../../src/sim/moves'
import { JUMPSQUAT } from '../../src/sim/physics'
import { MAIN_STAGE } from '../../src/sim/stage'
import { createGame } from '../../src/sim/state'
import { step } from '../../src/sim/step'
import { BTN, NEUTRAL, type FrameInput } from '../../src/sim/types'
import { defsWith } from '../fixtures/synth'

const SHIELD: FrameInput = { buttons: BTN.SHIELD, sx: 0, sy: 0 }

// Shield advantage of `moveId` measured in the sim, as the docs define it: the frame the defender can
// act minus the frame the attacker can act, after the move's last hit on shield (negative = the
// defender acts first). The attacker (facing right at x 0) starts the move with startMove; a tester
// at dx (default 26 px) holds shield throughout. opts.input is the attacker's input every frame.
export function measureShieldAdvantage(attacker: CharacterDef, moveId: string, opts: { dx?: number; input?: FrameInput } = {}): number {
  const defs = defsWith(attacker)
  const input = opts.input ?? NEUTRAL
  let s = createGame([attacker.id, 'tester'], 3, 1, { defs, training: true })
  s.players.forEach((p, i) => {
    p.x = i === 0 ? 0 : toFixed(opts.dx ?? 26); p.y = 0; p.grounded = true; p.onPlatform = 0
    p.jumpsLeft = 2; p.status = i === 0 ? 'idle' : 'shield'; p.facing = i === 0 ? 1 : -1
  })
  startMove(s.players[0], moveId, input)
  const aFree: boolean[] = [], dFree: boolean[] = []
  let last = -1
  for (let i = 0; i < 600; i++) {
    s = step(s, [input, SHIELD], [input, SHIELD], MAIN_STAGE, defs)
    if (s.events.some(e => e.kind === 'shield' && e.attacker === 0)) last = i
    const [a, d] = s.players
    aFree.push(a.status !== 'attack' && a.hitlag === 0)
    dFree.push(d.shieldstun === 0 && d.hitlag === 0)
    if (last >= 0 && aFree[i] && dFree[i]) break
  }
  if (last < 0) throw new Error(`${attacker.id} ${moveId} never hit the shield`)
  const A = aFree.findIndex((v, i) => i >= last && v)
  const D = dFree.findIndex((v, i) => i >= last && v)
  return D + 1 - A
}

// Out-of-shield frame of `action`, from a held shield on doc frame 1: the doc frame of the action's
// first active hitbox (or reflect window). Aerials and down special jump first (JUMP pressed on
// frame 1, the action pressed on the first airborne frame); up smash and up special come straight
// out of shield.
export function measureOosFrame(def: CharacterDef, action: 'nair' | 'bair' | 'usmash' | 'uspecial' | 'dspecial'): number {
  const defs = defsWith(def)
  let s = createGame([def.id, 'tester'], 3, 1, { defs, training: true })
  const p0 = s.players[0]
  p0.x = 0; p0.y = 0; p0.grounded = true; p0.onPlatform = 0; p0.jumpsLeft = 2; p0.status = 'shield'; p0.facing = 1
  s.players[1].x = toFixed(250); s.players[1].y = 0; s.players[1].grounded = true; s.players[1].onPlatform = 0; s.players[1].status = 'idle'
  const press: Record<typeof action, FrameInput> = {
    nair: { buttons: BTN.ATTACK, sx: 0, sy: 0 },
    bair: { buttons: BTN.ATTACK | BTN.LEFT, sx: 0, sy: 0 },
    dspecial: { buttons: BTN.SPECIAL | BTN.DOWN, sx: 0, sy: 0 },
    usmash: { buttons: BTN.ATTACK | BTN.UP, sx: 0, sy: 0 }, // releasing shield on the same frame (holding it + a direction spot-dodges)
    uspecial: { buttons: BTN.SPECIAL | BTN.UP, sx: 0, sy: 0 },
  }
  const jumps = action === 'nair' || action === 'bair' || action === 'dspecial'
  let prev: FrameInput = SHIELD
  for (let i = 0; i < 120; i++) {
    let inp: FrameInput = NEUTRAL
    if (jumps) {
      if (i === 0) inp = { buttons: BTN.JUMP | BTN.SHIELD, sx: 0, sy: 0 }
      else if (i === JUMPSQUAT) inp = press[action]
    } else if (i === 0) inp = press[action]
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE, defs)
    prev = inp
    const p = s.players[0]
    const m = p.moveId ? def.moves[p.moveId] : undefined
    const reflecting = (m as { reflect?: { from: number; to: number } } | undefined)?.reflect
    if (activeHitboxes(p, def).length > 0 || (p.status === 'attack' && reflecting && reflecting.from <= p.statusFrame && p.statusFrame <= reflecting.to)) return i + 1
  }
  throw new Error(`${def.id} ${action} never became active out of shield`)
}
