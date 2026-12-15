import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import { shieldstunFor } from '../src/sim/combat'
import { toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, type FrameInput, type GameState } from '../src/sim/types'
import { measureShieldAdvantage } from './helpers/advantage'
import { defsWith, synthChar } from './fixtures/synth'

const f = toFixed
const box = (from: number, s: number, group = 0) => ({ ...hb(20, 0, 30, 30, 3, 2, 2, 45, 10, from, from, group), shieldstun: s })
const ONE = synthChar('one', { jab: { startup: 9, active: 1, endlag: 30, hitboxes: [box(9, 8)] } })
const MULTI = synthChar('multi', { jab: { startup: 9, active: 5, endlag: 26, hitboxes: [box(9, 8, 0), box(11, 8, 1), box(13, 8, 2)] } })

test('default shield stun', () => {
  expect(shieldstunFor({ damage: 100, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 0 })).toBe(10)
  expect(shieldstunFor({ damage: 0, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 0 })).toBe(2)
  expect(shieldstunFor({ damage: 100, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 0, shieldstun: 4 })).toBe(4)
})

test('advantage = shieldstun - (T - h)', () => {
  // T = 40, hit on doc frame 10: 8 - 30.
  expect(measureShieldAdvantage(ONE, 'jab')).toBe(-22)
})

test('the same holds for a multi-hit move, measured from its last hit', () => {
  // T = 40, last hit on doc frame 14: 8 - 26.
  expect(measureShieldAdvantage(MULTI, 'jab')).toBe(-18)
})

function shielder(): GameState {
  const g = createGame(['tester', 'tester'], 3, 1)
  const p = g.players[0]
  p.x = 0; p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'shield'; p.shieldstun = 5
  return g
}

test('a shield stunned player cannot drop shield, dodge or attack', () => {
  const inputs: FrameInput[] = [
    { buttons: 0, sx: 0, sy: 0 },
    { buttons: BTN.SHIELD | BTN.LEFT, sx: 0, sy: 0 },
    { buttons: BTN.ATTACK, sx: 0, sy: 0 },
    { buttons: BTN.JUMP, sx: 0, sy: 0 },
  ]
  for (const inp of inputs) {
    const s = step(shielder(), [inp, { buttons: 0, sx: 0, sy: 0 }], [{ buttons: BTN.SHIELD, sx: 0, sy: 0 }, { buttons: 0, sx: 0, sy: 0 }], MAIN_STAGE)
    expect(s.players[0].status).toBe('shield')
    expect(s.players[0].grounded).toBe(true)
  }
})

test('a shield broken while in shield stun ends in hitstun with shieldstun 0', () => {
  const BIG = synthChar('big', { jab: { startup: 1, active: 1, endlag: 5, hitboxes: [box(1, 20)] } })
  const defs = defsWith(BIG)
  let s = createGame(['big', 'tester'], 3, 1, { defs })
  s.players.forEach((p, i) => { p.x = i === 0 ? 0 : f(26); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = i === 0 ? 'idle' : 'shield'; p.facing = i === 0 ? 1 : -1 })
  s.players[1].shieldstun = 3
  s.players[1].shield = 100 // less than one hit costs
  const ATK: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: 0 }, SH: FrameInput = { buttons: BTN.SHIELD, sx: 0, sy: 0 }
  s = step(s, [ATK, SH], [{ buttons: 0, sx: 0, sy: 0 }, SH], MAIN_STAGE, defs)
  s = step(s, [ATK, SH], [ATK, SH], MAIN_STAGE, defs)
  expect(s.events.some(e => e.kind === 'shield')).toBe(true)
  expect(s.players[1].status).toBe('hitstun')
  expect(s.players[1].shieldstun).toBe(0)
})
