import type { CharacterDef } from '../../src/characters/types'
import { toFixed } from '../../src/sim/fixed'
import { startMove } from '../../src/sim/moves'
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
