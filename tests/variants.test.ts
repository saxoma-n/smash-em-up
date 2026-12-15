import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import type { MoveDef } from '../src/characters/types'
import { toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'

const f = toFixed
const mv = (extra: Partial<MoveDef> = {}): MoveDef => ({ startup: 2, active: 2, endlag: 10, hitboxes: [hb(20, 0, 10, 10, 1, 1, 1, 45, 5, 2, 3)], ...extra })
const VAR = synthChar('var', {
  jab: mv({ chain: { next: 'jab2', from: 3, to: 8 } }),
  jab2: mv({ chain: { next: 'jab3', from: 3, to: 8 } }),
  jab3: mv(),
  ftilt: mv(), ftiltHi: mv(), ftiltLo: mv(),
  sspecial: mv(), sspecialSmash: mv(),
})
const DEFS = defsWith(VAR)

function idle(id = 'var'): GameState {
  const g = createGame([id, 'tester'], 3, 1, { defs: DEFS })
  g.players.forEach((p, i) => { p.x = i === 0 ? 0 : f(200); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle'; p.facing = 1 })
  return g
}

// Feeds P1 a list of inputs (prev = the previous entry); returns P1's moveId after each step.
function feed(g: GameState, inputs: FrameInput[], first: FrameInput = NEUTRAL): (string | null)[] {
  let s = g, prev = first
  return inputs.map(inp => {
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE, DEFS)
    prev = inp
    return s.players[0].moveId
  })
}
const ATK: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: 0 }

test('ATTACK inside the chain window cancels jab into jab2, outside it does not', () => {
  const inside = feed(idle(), [ATK, NEUTRAL, NEUTRAL, NEUTRAL, ATK])
  expect(inside[0]).toBe('jab')
  expect(inside[4]).toBe('jab2')
  const early = feed(idle(), [ATK, NEUTRAL, ATK, NEUTRAL])
  expect(early).toEqual(['jab', 'jab', 'jab', 'jab'])
})

test('jab2 chains into jab3', () => {
  const ids = feed(idle(), [ATK, NEUTRAL, NEUTRAL, NEUTRAL, ATK, NEUTRAL, NEUTRAL, NEUTRAL, ATK])
  expect(ids[8]).toBe('jab3')
})

test('ftilt angles up and down, and falls back to ftilt for characters without the variants', () => {
  const hi: FrameInput = { buttons: BTN.ATTACK, sx: 100, sy: -50 }
  const lo: FrameInput = { buttons: BTN.ATTACK, sx: 100, sy: 50 }
  const flat: FrameInput = { buttons: BTN.ATTACK, sx: 100, sy: 0 }
  const held = (i: FrameInput) => ({ ...i, buttons: 0 })
  expect(feed(idle(), [hi], held(hi))[0]).toBe('ftiltHi')
  expect(feed(idle(), [lo], held(lo))[0]).toBe('ftiltLo')
  expect(feed(idle(), [flat], held(flat))[0]).toBe('ftilt')
  expect(feed(idle('tester'), [hi], held(hi))[0]).toBe('ftilt')
})

test('a flick with SPECIAL picks sspecialSmash; a held side tilt picks sspecial', () => {
  expect(feed(idle(), [{ buttons: BTN.SPECIAL | BTN.RIGHT, sx: 0, sy: 0 }])[0]).toBe('sspecialSmash')
  expect(feed(idle(), [{ buttons: BTN.SPECIAL | BTN.RIGHT, sx: 0, sy: 0 }], { buttons: BTN.RIGHT, sx: 0, sy: 0 })[0]).toBe('sspecial')
})
