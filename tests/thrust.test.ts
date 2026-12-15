import { expect, test } from 'vitest'
import type { CharacterDef } from '../src/characters/types'
import { fmul, toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { cosFP, sinFP, stickAngle } from '../src/sim/trig'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { defsWith, synthChar, TESTER } from './fixtures/synth'

const f = toFixed
const SPEED = f(4.5)
const T: CharacterDef = synthChar('thr', {
  uspecial: { startup: 14, active: 30, endlag: 10, movable: true, hitboxes: [], thrust: { from: 14, to: 43, speed: SPEED, minAngle: 10, turnRate: 6 } },
})
const DEFS = defsWith(T)
const UPB: FrameInput = { buttons: BTN.SPECIAL | BTN.UP, sx: 0, sy: 0 }

function air(): GameState {
  const g = createGame(['thr', 'tester'], 3, 1, { defs: DEFS, training: true })
  const p = g.players[0]
  p.x = 0; p.y = f(-300); p.grounded = false; p.onPlatform = -1; p.status = 'fall'; p.vy = 0; p.facing = 1
  g.players[1].x = f(250); g.players[1].y = 0; g.players[1].grounded = true; g.players[1].onPlatform = 0; g.players[1].status = 'idle'
  return g
}
function run(n: number, script: (i: number) => FrameInput, g = air()): GameState[] {
  const out: GameState[] = []
  let s = g, prev: FrameInput = NEUTRAL
  for (let i = 0; i < n; i++) {
    const inp = script(i)
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE, DEFS)
    prev = inp
    out.push(s)
  }
  return out
}

test('stickAngle', () => {
  expect(stickAngle(0, 0, 10)).toBe(90)
  expect(stickAngle(127, 0, 10)).toBe(10)
  expect(stickAngle(-127, 0, 10)).toBe(10)
  expect(Math.abs(stickAngle(90, -90, 10) - 45)).toBeLessThanOrEqual(1)
  expect(stickAngle(0, 127, 10)).toBe(10)
  expect(stickAngle(0, -127, 10)).toBe(90)
})

test('thrust flies up with a neutral stick at speed', () => {
  const ss = run(20, i => (i === 0 ? UPB : NEUTRAL))
  const p = ss[14].players[0]
  expect(p.thrustAngle).toBe(90)
  expect(p.vx).toBe(0)
  expect(p.vy).toBe(-SPEED)
})

test('the angle turns toward the stick at most turnRate per frame', () => {
  const ss = run(40, i => (i === 0 ? UPB : i > 14 ? { buttons: BTN.RIGHT, sx: 0, sy: 0 } : NEUTRAL))
  expect(ss[15].players[0].thrustAngle).toBe(84)
  expect(ss[16].players[0].thrustAngle).toBe(78)
  expect(ss[30].players[0].thrustAngle).toBe(10)
  const p = ss[30].players[0]
  expect(p.vx).toBe(fmul(SPEED, cosFP(10)))
  expect(p.vy).toBe(-fmul(SPEED, sinFP(10)))
})

test('holding back at the start flips facing', () => {
  const ss = run(16, i => (i === 0 ? UPB : i >= 14 ? { buttons: BTN.LEFT, sx: 0, sy: 0 } : NEUTRAL))
  expect(ss[14].players[0].facing).toBe(-1)
  expect(ss[14].players[0].thrustAngle).toBe(10)
  expect(ss[14].players[0].vx).toBeLessThan(0)
})

test('gravity returns after the thrust frames', () => {
  const ss = run(46, i => (i === 0 ? UPB : NEUTRAL))
  expect(ss[43].players[0].vy).toBe(-SPEED)
  expect(ss[44].players[0].vy).toBe(-SPEED + TESTER.stats.gravity)
})
