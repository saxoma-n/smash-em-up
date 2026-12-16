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
const nair: MoveDef = { startup: 3, active: 20, endlag: 20, landingLag: 6, movable: true, hitboxes: [hb(0, 0, 30, 30, 5, 2, 2, 45, 10, 3, 22)] }
// Rises for 10 frames, then 5 frames of endlag, then freefall.
const uspecial: MoveDef = {
  startup: 2, active: 10, endlag: 5, movable: true, freefall: true, freefallLandingLag: 18, landingLag: 14,
  motion: [{ frame: 2, vy: f(-3), gravityScale: 0 }, { frame: 12 }], hitboxes: [],
}
const FF = synthChar('ff', { nair, uspecial })
const DEFS = defsWith(FF)

function at(x: number, y: number): GameState {
  const g = createGame(['ff', 'ff'], 3, 1, { defs: DEFS })
  const p = g.players[0]
  p.x = x; p.y = y; p.grounded = false; p.onPlatform = -1; p.status = 'fall'; p.vy = 0; p.jumpsLeft = 1
  const q = g.players[1]
  q.x = f(250); q.y = 0; q.grounded = true; q.onPlatform = 0; q.status = 'idle'
  return g
}

// Steps P1 with inp on the first frame and hold afterwards; returns all post-step states.
function run(g: GameState, n: number, first: FrameInput, hold: FrameInput = NEUTRAL): GameState[] {
  const out: GameState[] = []
  let s = g, prev: FrameInput = NEUTRAL
  for (let i = 0; i < n; i++) {
    const inp = i === 0 ? first : hold
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE, DEFS)
    prev = inp
    out.push(s)
  }
  return out
}

const landedAt = (ss: GameState[]) => ss.findIndex(s => s.players[0].grounded)

test('aerial landing lag is a landing status for exactly landingLag frames', () => {
  const ss = run(at(0, f(-12)), 40, { buttons: BTN.ATTACK, sx: 0, sy: 0 })
  const k = landedAt(ss)
  expect(k).toBeGreaterThan(0)
  expect(ss[k].players[0].status).toBe('landing')
  expect(ss[k].players[0].lag).toBe(6)
  expect(ss[k].players[0].moveId).toBe(null)
  expect(ss[k + 5].players[0].status).toBe('landing')
  expect(ss[k + 6].players[0].status).toBe('idle')
})

test('a freefall move that ends airborne enters freefall', () => {
  const ss = run(at(0, f(-200)), 20, { buttons: BTN.SPECIAL | BTN.UP, sx: 0, sy: 0 })
  expect(ss[16].players[0].status).toBe('attack')
  expect(ss[17].players[0].status).toBe('freefall')
  expect(ss[17].players[0].lag).toBe(18)
})

test('freefall cannot jump, attack or dodge', () => {
  const s0 = run(at(0, f(-300)), 18, { buttons: BTN.SPECIAL | BTN.UP, sx: 0, sy: 0 })[17]
  for (const b of [BTN.JUMP, BTN.ATTACK, BTN.SPECIAL, BTN.SHIELD | BTN.LEFT]) {
    const s = step(s0, [{ buttons: b, sx: 0, sy: 0 }, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
    expect(s.players[0].status).toBe('freefall')
    expect(s.players[0].jumpsLeft).toBe(s0.players[0].jumpsLeft)
  }
})

test('freefall drifts with the stick', () => {
  const s0 = run(at(0, f(-300)), 18, { buttons: BTN.SPECIAL | BTN.UP, sx: 0, sy: 0 })[17]
  const s = step(s0, [{ buttons: BTN.RIGHT, sx: 0, sy: 0 }, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
  expect(s.players[0].vx).toBeGreaterThan(s0.players[0].vx)
})

test('freefall lands into its freefallLandingLag', () => {
  const ss = run(at(0, f(-40)), 120, { buttons: BTN.SPECIAL | BTN.UP, sx: 0, sy: 0 })
  const k = landedAt(ss)
  expect(ss[k - 1].players[0].status).toBe('freefall')
  expect(ss[k].players[0].status).toBe('landing')
  expect(ss[k + 17].players[0].status).toBe('landing')
  expect(ss[k + 18].players[0].status).toBe('idle')
})

test('landing during the freefall move itself uses its landingLag', () => {
  const g = at(0, f(-1))
  g.players[0].vy = f(4)
  // Start uspecial on a frame it cannot rise yet (startup 2) and is already crossing the floor.
  const ss = run(g, 30, { buttons: BTN.SPECIAL | BTN.UP, sx: 0, sy: 0 })
  const k = landedAt(ss)
  expect(ss[k].players[0].status).toBe('landing')
  expect(ss[k].players[0].lag).toBe(14)
})

test('freefall can grab a ledge and leaves freefall', () => {
  const plat = MAIN_STAGE.platforms[0]
  const s0 = run(at(plat.x2 + f(40), f(-140)), 18, { buttons: BTN.SPECIAL | BTN.UP, sx: 0, sy: 0 })[17]
  expect(s0.players[0].status).toBe('freefall')
  const ss = run(s0, 80, { buttons: BTN.LEFT, sx: 0, sy: 0 }, { buttons: BTN.LEFT, sx: 0, sy: 0 })
  expect(ss.some(s => s.players[0].status === 'ledge')).toBe(true)
})
