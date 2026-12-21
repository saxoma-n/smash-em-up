import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { hb } from '../src/characters/build'
import type { HitStats } from '../src/characters/types'
import { DI_MAX, diAngle, launch, resolveHits } from '../src/sim/combat'
import { startMove } from '../src/sim/moves'
import { fmul, toFixed } from '../src/sim/fixed'
import { applyMovement, BOUNCE_KEEP, KB_DECAY, LAUNCH_MUL } from '../src/sim/physics'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { cosFP, sinFP } from '../src/sim/trig'
import { BTN, NEUTRAL, type FrameInput, type PlayerState } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'
import { onGround } from './helpers/duel'

const def = CHARACTERS.tester
const st = def.stats
const f = toFixed
const hit = (angle: number): HitStats => ({ damage: 0, baseKb: 0, kbGrowth: 0, angle, hitstun: 30 })

function high(): PlayerState {
  const p = createGame(['tester', 'tester'], 3, 1).players[0]
  p.x = 0; p.y = f(-300); p.grounded = false; p.onPlatform = -1; p.status = 'fall'
  return p
}
const frame = (p: PlayerState) => applyMovement(p, NEUTRAL, NEUTRAL, def, MAIN_STAGE)

test('launch speed is 1.5x the knockback', () => {
  const p = high()
  launch(p, hit(0), 4096, 1)
  expect(LAUNCH_MUL).toBe(384)
  expect(p.vx).toBe(6144)
  expect(p.vy).toBe(0)
})

test('hitstun velocity decays every airborne frame', () => {
  const p = high()
  launch(p, hit(30), 4096, 1)
  const vx0 = p.vx
  expect(vx0).toBe(fmul(6144, cosFP(30)))
  let last = vx0
  for (let i = 0; i < 10; i++) {
    frame(p)
    expect(p.vx).toBeLessThan(last)
    last = p.vx
  }
  expect(p.vx).toBeGreaterThan(0)
})

test('hitstun halves gravity', () => {
  const p = high()
  launch(p, hit(90), 2560, 1)
  expect(p.vy).toBe(-fmul(3840, sinFP(90)))
  frame(p)
  expect(p.vy).toBe(-3840 + KB_DECAY + fmul(st.gravity, 128))
})

function falling(vy: number): PlayerState {
  const p = high()
  p.y = f(-5); p.vy = vy; p.vx = 0; p.status = 'hitstun'; p.hitstun = 20
  return p
}

test('fast hitstun landing bounces', () => {
  const p = falling(3072)
  const v1 = Math.min(3072 + fmul(st.gravity, 128), st.fallSpeed) // falling speed is not decayed
  frame(p)
  expect(p.grounded).toBe(false)
  expect(p.y).toBe(0)
  expect(p.vy).toBe(-fmul(v1, BOUNCE_KEEP))
})

test('a falling launch is not slowed by decay', () => {
  const p = falling(512)
  p.y = f(-300)
  frame(p)
  expect(p.vy).toBe(512 + fmul(st.gravity, 128))
})

test('slow hitstun landing does not bounce', () => {
  const p = falling(1024)
  p.y = f(-2)
  frame(p)
  expect(p.grounded).toBe(true)
})

// ---- Directional influence ----
const UP = { buttons: BTN.UP, sx: 0, sy: -127 }
const RIGHT = { buttons: BTN.RIGHT, sx: 127, sy: 0 }

test('DI up raises a sideways launch by 15 degrees', () => {
  expect(diAngle(hit(0), 1, UP).angle).toBe(DI_MAX)
  expect(DI_MAX).toBe(15)
  // Facing left the launch goes left (world 180); holding up still lifts it: facing-relative 15.
  expect(diAngle(hit(0), -1, UP).angle).toBe(15)
})

test('DI along the launch changes nothing', () => {
  expect(diAngle(hit(0), 1, RIGHT).angle).toBe(0)
  expect(diAngle(hit(30), 1, NEUTRAL).angle).toBe(30)
})

test('resolveHits applies the target stick; no inputs, no DI', () => {
  const D = defsWith(synthChar('di', { jab: { startup: 0, active: 1, endlag: 5, hitboxes: [hb(20, 0, 40, 60, 5, 3, 0, 0, 10, 0, 0)] } }))
  const run = (inputs?: FrameInput[]) => {
    const g = onGround(D, ['di', 'tester'], [0, 26])
    startMove(g.players[0], 'jab', NEUTRAL, D.di)
    resolveHits(g, D, inputs)
    return g.players[1]
  }
  expect(run().vy).toBe(0)
  const t = run([NEUTRAL, UP])
  expect(t.vy).toBeLessThan(0)
  expect(t.vy).toBe(-fmul(fmul(f(3), LAUNCH_MUL), sinFP(15)))
})
