import { expect, test } from 'vitest'
import type { MoveDef } from '../src/characters/types'
import { toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'

const f = toFixed
// A reflector-shaped move: 38 frames, held on frame 22, 15 frames of endlag after release.
const dspecial: MoveDef = { startup: 2, active: 21, endlag: 15, hold: { frame: 22, button: BTN.SPECIAL }, hitboxes: [] }
const stall: MoveDef = { startup: 2, active: 2, endlag: 10, airStall: { frames: 6 }, hitboxes: [] }
const H = synthChar('h', { dspecial, nspecial: stall })
const DEFS = defsWith(H)
const DSP: FrameInput = { buttons: BTN.SPECIAL | BTN.DOWN, sx: 0, sy: 0 }
const HOLD: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
const NSP: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }

function at(grounded: boolean): GameState {
  const g = createGame(['h', 'tester'], 3, 1, { defs: DEFS })
  const p = g.players[0]
  p.x = 0; p.y = grounded ? 0 : f(-400); p.grounded = grounded; p.onPlatform = grounded ? 0 : -1
  p.status = grounded ? 'idle' : 'fall'; p.vy = grounded ? 0 : f(3); p.jumpsLeft = 1
  g.players[1].x = f(250); g.players[1].y = 0; g.players[1].grounded = true; g.players[1].onPlatform = 0; g.players[1].status = 'idle'
  return g
}

function run(g: GameState, inputs: FrameInput[]): GameState[] {
  let s = g, prev: FrameInput = NEUTRAL
  return inputs.map(inp => { s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE, DEFS); prev = inp; return s })
}

test('a held move pauses at hold.frame while the button is held and plays its endlag after release', () => {
  const ss = run(at(true), [DSP, ...Array(60).fill(HOLD), ...Array(30).fill(NEUTRAL)])
  expect(ss[40].players[0].statusFrame).toBe(22)
  expect(ss[60].players[0].statusFrame).toBe(22)
  const after = ss.slice(61)
  expect(after.filter(s => s.players[0].status === 'attack')).toHaveLength(15)
})

test('released early, the move runs its normal length', () => {
  const ss = run(at(true), [DSP, ...Array(50).fill(NEUTRAL)])
  expect(ss.filter(s => s.players[0].status === 'attack')).toHaveLength(38)
})

test('air stall zeroes vy for its frames on the first use only', () => {
  const ss = run(at(false), [NSP, ...Array(20).fill(NEUTRAL), NSP, NEUTRAL, NEUTRAL])
  const y0 = ss[0].players[0].y
  for (let i = 0; i < 6; i++) expect(ss[i].players[0].vy, `frame ${i}`).toBe(0)
  expect(ss[5].players[0].y).toBe(y0)
  expect(ss[6].players[0].vy).toBeGreaterThan(0)
  expect(ss[22].players[0].moveId).toBe('nspecial')
  expect(ss[22].players[0].vy).toBeGreaterThan(0) // second use this airtime: no stall
})

test('landing re-arms the air stall', () => {
  const ss = run(at(false), [NSP, ...Array(120).fill(NEUTRAL)])
  const landed = ss.find(s => s.players[0].grounded)!
  expect(landed.players[0].airStallUsed).toBe(0)
  expect(landed.players[0].stallLeft).toBe(0)
})
