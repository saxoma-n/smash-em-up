import type { CharacterDef } from '../../src/characters/types'
import { toFixed } from '../../src/sim/fixed'
import { MAIN_STAGE } from '../../src/sim/stage'
import { createGame } from '../../src/sim/state'
import { step } from '../../src/sim/step'
import { NEUTRAL, type FrameInput, type GameState } from '../../src/sim/types'

const f = toFixed

// A training match with every player idle on the main platform at xs[i] px; player 0 faces right,
// the others face player 0.
export function onGround(defs: Record<string, CharacterDef>, ids: string[], xs: number[]): GameState {
  const g = createGame(ids, 3, 1, { defs, training: true })
  g.players.forEach((p, i) => {
    p.x = f(xs[i]); p.y = 0; p.vx = 0; p.vy = 0; p.grounded = true; p.onPlatform = 0; p.jumpsLeft = 2; p.status = 'idle'
    p.facing = i === 0 ? 1 : xs[i] < xs[0] ? 1 : -1
  })
  return g
}

// Steps n frames; input(i, frame) gives player i's input (NEUTRAL by default). Returns every state.
export function runFrames(s: GameState, defs: Record<string, CharacterDef>, n: number,
  input: (i: number, frame: number) => FrameInput = () => NEUTRAL): GameState[] {
  const out: GameState[] = []
  let prev = s.players.map(() => NEUTRAL as FrameInput)
  for (let k = 0; k < n; k++) {
    const inp = s.players.map((_, i) => input(i, k))
    s = step(s, inp, prev, MAIN_STAGE, defs)
    prev = inp
    out.push(s)
  }
  return out
}
