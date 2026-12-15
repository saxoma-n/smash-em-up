import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import { toFixed } from '../src/sim/fixed'
import { JUMPSQUAT } from '../src/sim/physics'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { measureOosFrame } from './helpers/advantage'
import { synthChar, TESTER } from './fixtures/synth'

const f = toFixed
const JUMP: FrameInput = { buttons: BTN.JUMP, sx: 0, sy: 0 }
const OOS = synthChar('oos', {
  nair: { startup: 7, active: 2, endlag: 10, hitboxes: [hb(0, 0, 40, 40, 5, 2, 2, 45, 10, 7, 8)] },
  bair: { startup: 8, active: 2, endlag: 10, hitboxes: [hb(-20, 0, 30, 30, 5, 2, 2, 135, 10, 8, 9)] },
  usmash: { startup: 10, active: 2, endlag: 20, hitboxes: [hb(0, -30, 30, 30, 5, 2, 2, 90, 10, 10, 11)] },
  dspecial: { startup: 2, active: 2, endlag: 20, hitboxes: [hb(20, 0, 20, 20, 2, 2, 0, 45, 10, 2, 3)] },
})

function grounded(): GameState {
  const g = createGame(['tester', 'tester'], 3, 1)
  g.players.forEach((p, i) => { p.x = i === 0 ? 0 : f(200); p.y = 0; p.grounded = true; p.onPlatform = 0; p.jumpsLeft = 2; p.status = 'idle' })
  return g
}

test('ground jump leaves the ground on the 4th frame', () => {
  expect(JUMPSQUAT).toBe(3)
  let s = grounded()
  let prev: FrameInput = NEUTRAL
  for (let i = 0; i < 3; i++) {
    const inp = i === 0 ? JUMP : NEUTRAL
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE)
    prev = inp
    expect(s.players[0].grounded, `step ${i + 1}`).toBe(true)
    expect(s.players[0].status).toBe('jumpsquat')
  }
  s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
  expect(s.players[0].grounded).toBe(false)
  expect(s.players[0].status).toBe('jump')
  expect(s.players[0].vy).toBe(-TESTER.stats.jumpVel + TESTER.stats.gravity)
  expect(s.players[0].jumpsLeft).toBe(TESTER.stats.maxJumps - 1)
})

test('an aerial pressed on the first airborne frame is active 3 frames later than from the air', () => {
  expect(measureOosFrame(OOS, 'nair')).toBe(11)
  expect(measureOosFrame(OOS, 'bair')).toBe(12)
  expect(measureOosFrame(OOS, 'dspecial')).toBe(6)
})

test('usmash from shield is active on its own frame', () => {
  expect(measureOosFrame(OOS, 'usmash')).toBe(11)
})

test('jumpsquat interrupted by a hit never jumps', () => {
  let s = grounded()
  s = step(s, [JUMP, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
  expect(s.players[0].status).toBe('jumpsquat')
  const p = s.players[0]
  p.status = 'hitstun'; p.statusFrame = 0; p.hitstun = 20; p.vx = 0; p.vy = 0
  for (let i = 0; i < 6; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
  expect(s.players[0].grounded).toBe(true)
  expect(s.players[0].vy).toBe(0)
})

test('air and ledge jumps stay instant', () => {
  const g = createGame(['tester', 'tester'], 3, 1)
  const p = g.players[0]
  p.x = 0; p.y = f(-100); p.grounded = false; p.status = 'fall'; p.jumpsLeft = 1; p.vy = 0
  const s = step(g, [JUMP, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
  expect(s.players[0].vy).toBe(-TESTER.stats.doubleJumpVel + TESTER.stats.gravity)
  expect(s.players[0].status).toBe('jump')
})
