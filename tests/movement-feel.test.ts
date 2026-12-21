import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { fmul, toFixed } from '../src/sim/fixed'
import { applyJumpsquat, applyMovement, FAST_FALL, JUMPSQUAT } from '../src/sim/physics'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { BTN, NEUTRAL, type FrameInput, type PlayerState } from '../src/sim/types'
import { onGround, runFrames } from './helpers/duel'

const def = CHARACTERS.tester
const st = def.stats
const f = toFixed
const JUMP: FrameInput = { buttons: BTN.JUMP, sx: 0, sy: 0 }
const DOWN: FrameInput = { buttons: BTN.DOWN, sx: 0, sy: 127 }
const LEFT: FrameInput = { buttons: BTN.LEFT, sx: -127, sy: 0 }

function player(grounded: boolean): PlayerState {
  const p = createGame(['tester', 'tester'], 3, 1).players[0]
  p.x = 0; p.vx = 0; p.vy = 0
  if (grounded) { p.y = 0; p.grounded = true; p.onPlatform = 0; p.jumpsLeft = st.maxJumps; p.status = 'idle' }
  else { p.y = f(-300); p.grounded = false; p.onPlatform = -1; p.status = 'fall' }
  return p
}
const move = (p: PlayerState, input: FrameInput, prev: FrameInput = input) => applyMovement(p, input, prev, def, MAIN_STAGE)

// Height (px) of a ground jump whose button is held for `held` frames from the press.
function hopHeight(held: number): number {
  const p = player(true)
  move(p, JUMP, NEUTRAL)
  let prev = JUMP, top = 0
  for (let i = 1; i < 120; i++) {
    const input = i < held ? JUMP : NEUTRAL
    applyJumpsquat(p, def, input)
    move(p, input, prev)
    prev = input
    top = Math.min(top, p.y)
    if (p.grounded && i > JUMPSQUAT + 1) break
  }
  return -top / 256
}

test('a tapped jump is a short hop', () => {
  const full = hopHeight(30), tap = hopHeight(1)
  expect(full).toBeGreaterThan(0)
  expect(tap).toBeGreaterThan(0)
  expect(tap).toBeLessThan(full * 0.6)
})

test('fast-fall reaches 1.6x fall speed', () => {
  const p = player(false)
  move(p, DOWN, NEUTRAL)
  expect(FAST_FALL).toBe(410)
  expect(p.vy).toBe(fmul(st.fallSpeed, FAST_FALL))
})

test('fast-fall waits for the apex', () => {
  const p = player(false)
  p.vy = -1000
  move(p, DOWN, NEUTRAL)
  expect(p.vy).toBe(-1000 + st.gravity)
})

test('releasing down restores the normal cap', () => {
  const p = player(false)
  move(p, DOWN, NEUTRAL)
  move(p, NEUTRAL, DOWN)
  expect(p.vy).toBe(st.fallSpeed)
})

test('turnaround is faster than accelerating from a standstill', () => {
  const p = player(true)
  p.vx = st.runSpeed; p.status = 'run'
  let n = 0
  while (p.vx !== -st.runSpeed && n < 200) { move(p, LEFT); n++ }
  expect(n).toBeLessThan(Math.ceil((2 * st.runSpeed) / st.groundAccel))
})

// ---- Cast speeds (rules.md "Movement & Knockback": the main stage in under 3 s) ----
function crossFrames(id: string): number {
  const g = onGround(CHARACTERS, [id, 'tester'], [-290, 0])
  g.players[1].respawn = 999 // out of the way
  const ss = runFrames(g, CHARACTERS, 400, i => (i === 0 ? { buttons: BTN.RIGHT, sx: 127, sy: 0 } : NEUTRAL))
  return ss.findIndex(s => s.players[0].x >= f(290))
}

test('every fighter crosses the main stage in under 3 s', () => {
  for (const id of ['ekansh', 'marco', 'prem']) {
    const n = crossFrames(id)
    expect(n, id).toBeGreaterThan(0)
    expect(n, id).toBeLessThan(180)
  }
})

test('Ekansh stays slower than Prem', () => {
  expect(crossFrames('ekansh')).toBeGreaterThan(crossFrames('prem'))
})
