import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { toFixed } from '../src/sim/fixed'
import { applyMovement } from '../src/sim/physics'
import { BATTLEFIELD } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { BTN, NEUTRAL, type FrameInput, type PlayerState } from '../src/sim/types'

const def = CHARACTERS.bruiser
const st = def.stats
const inp = (buttons = 0, sx = 0, sy = 0): FrameInput => ({ buttons, sx, sy })

function airborne(x = 0, y = toFixed(-50)): PlayerState {
  const p = createGame(['bruiser', 'bruiser'], 3, 1).players[0]
  p.x = x; p.y = y
  return p
}
function grounded(platformId = 0, x = 0): PlayerState {
  const plat = BATTLEFIELD.platforms[platformId]
  const p = airborne(x, plat.y)
  p.grounded = true; p.onPlatform = platformId; p.jumpsLeft = st.maxJumps; p.status = 'idle'
  return p
}
// Runs n frames with the same input; prev is the previous frame's input.
function run(p: PlayerState, input: FrameInput, n: number, prev: FrameInput = input) {
  for (let i = 0; i < n; i++) { applyMovement(p, input, i === 0 ? prev : input, def, BATTLEFIELD); }
}
function press(p: PlayerState, buttons: number) { applyMovement(p, inp(buttons), NEUTRAL, def, BATTLEFIELD) }

test('bruiser is registered with sane integer stats', () => {
  expect(def.id).toBe('bruiser')
  for (const v of Object.values(st)) expect(Number.isInteger(v)).toBe(true)
  expect(st.maxJumps).toBe(2)
})

test('gravity accelerates but caps at fallSpeed', () => {
  const p = airborne(toFixed(-600), toFixed(-500)) // off-stage, nothing to land on
  run(p, NEUTRAL, 1)
  expect(p.vy).toBe(st.gravity)
  run(p, NEUTRAL, 199)
  expect(p.vy).toBe(st.fallSpeed)
  expect(p.grounded).toBe(false)
})

test('grounded player stays on main platform', () => {
  const p = grounded(0)
  run(p, NEUTRAL, 60)
  expect(p.y).toBe(0); expect(p.vy).toBe(0); expect(p.grounded).toBe(true); expect(p.onPlatform).toBe(0)
})

test('spawned airborne player lands on the platform below it and gains its jumps', () => {
  const p = createGame(['bruiser', 'bruiser'], 3, 1).players[0] // spawn x -180 px is above soft platform 1
  expect(p.jumpsLeft).toBe(0)
  run(p, NEUTRAL, 120)
  expect(p.grounded).toBe(true); expect(p.onPlatform).toBe(1); expect(p.y).toBe(BATTLEFIELD.platforms[1].y)
  expect(p.jumpsLeft).toBe(st.maxJumps); expect(p.status).toBe('idle')
})

test('run accelerates to runSpeed and no further', () => {
  const p = grounded(0, toFixed(-250))
  run(p, inp(BTN.RIGHT), 1)
  expect(p.vx).toBeGreaterThan(0); expect(p.vx).toBeLessThan(st.runSpeed)
  run(p, inp(BTN.RIGHT), 60)
  expect(p.vx).toBe(st.runSpeed); expect(p.facing).toBe(1); expect(p.status).toBe('run')
  const p2 = grounded(0, toFixed(250))
  run(p2, inp(0, -127), 60)
  expect(p2.vx).toBe(-st.runSpeed); expect(p2.facing).toBe(-1)
})

test('releasing stick decelerates to exactly 0 (no drift)', () => {
  const p = grounded(0, toFixed(-250))
  run(p, inp(BTN.RIGHT), 30)
  run(p, NEUTRAL, 60)
  expect(p.vx).toBe(0)
  const x = p.x
  run(p, NEUTRAL, 10)
  expect(p.x).toBe(x); expect(p.status).toBe('idle')
})

test('jump then double jump then no third jump', () => {
  const p = grounded(0)
  expect(p.jumpsLeft).toBe(st.maxJumps)
  press(p, BTN.JUMP)
  expect(p.grounded).toBe(false); expect(p.vy).toBeLessThan(0); expect(p.jumpsLeft).toBe(st.maxJumps - 1); expect(p.status).toBe('jump')
  run(p, NEUTRAL, 5)
  press(p, BTN.JUMP)
  expect(p.jumpsLeft).toBe(0); expect(p.vy).toBe(-st.doubleJumpVel + st.gravity)
  run(p, NEUTRAL, 5)
  const vyBefore = p.vy
  press(p, BTN.JUMP)
  expect(p.jumpsLeft).toBe(0); expect(p.vy).toBe(vyBefore + st.gravity)
  run(p, NEUTRAL, 200)
  expect(p.grounded).toBe(true); expect(p.jumpsLeft).toBe(st.maxJumps)
})

test('a full hop lasts about 40 frames and peaks near 3 character heights', () => {
  const p = grounded(0)
  press(p, BTN.JUMP)
  let frames = 1; let apex = p.y
  while (!p.grounded && frames < 200) { run(p, NEUTRAL, 1); frames++; apex = Math.min(apex, p.y) }
  expect(frames).toBeGreaterThanOrEqual(36); expect(frames).toBeLessThanOrEqual(44)
  expect(-apex).toBeGreaterThan(st.height * 2.5); expect(-apex).toBeLessThan(st.height * 3.5)
})

test('holding jump does not re-trigger (edge only)', () => {
  const p = grounded(0)
  press(p, BTN.JUMP)
  run(p, inp(BTN.JUMP), 10)
  expect(p.jumpsLeft).toBe(st.maxJumps - 1)
  run(p, inp(BTN.JUMP), 200)
  expect(p.grounded).toBe(true) // holding jump while landing does not jump again
  expect(p.jumpsLeft).toBe(st.maxJumps)
})

test('soft platform: rising through it does not land, falling onto it lands', () => {
  const soft = BATTLEFIELD.platforms[1]
  const midX = (soft.x1 + soft.x2) / 2
  const p = airborne(midX, soft.y + toFixed(20)) // just below the soft platform
  p.vy = -st.jumpVel
  let passedAbove = false
  for (let i = 0; i < 200 && !p.grounded; i++) {
    run(p, NEUTRAL, 1)
    if (p.y < soft.y) passedAbove = true
    if (!passedAbove) expect(p.grounded).toBe(false)
  }
  expect(passedAbove).toBe(true)
  expect(p.grounded).toBe(true); expect(p.onPlatform).toBe(soft.id); expect(p.y).toBe(soft.y)
})

test('DOWN on soft platform drops through, on solid does not', () => {
  const p = grounded(1, (BATTLEFIELD.platforms[1].x1 + BATTLEFIELD.platforms[1].x2) / 2)
  press(p, BTN.DOWN)
  expect(p.grounded).toBe(false); expect(p.onPlatform).toBe(-1)
  run(p, inp(BTN.DOWN), 5)
  expect(p.grounded).toBe(false); expect(p.y).toBeGreaterThan(BATTLEFIELD.platforms[1].y)
  expect(p.jumpsLeft).toBe(st.maxJumps - 1)
  run(p, NEUTRAL, 120)
  expect(p.onPlatform).toBe(0)

  const q = grounded(0)
  press(q, BTN.DOWN); run(q, inp(BTN.DOWN), 30); run(q, inp(0, 0, 127), 30)
  expect(q.grounded).toBe(true); expect(q.y).toBe(0); expect(q.onPlatform).toBe(0)
})

test('walking off a platform edge makes the player airborne with only the air jump', () => {
  const plat = BATTLEFIELD.platforms[2]
  const p = grounded(2, plat.x2 - toFixed(4))
  for (let i = 0; i < 30 && p.grounded; i++) run(p, inp(BTN.RIGHT), 1)
  expect(p.grounded).toBe(false); expect(p.onPlatform).toBe(-1); expect(p.status).toBe('fall'); expect(p.jumpsLeft).toBe(st.maxJumps - 1)
})

test('LEFT+RIGHT together behaves as neutral', () => {
  const p = grounded(0); const q = grounded(0)
  run(p, inp(BTN.LEFT | BTN.RIGHT), 30); run(q, NEUTRAL, 30)
  expect(p).toEqual(q)
  const a = grounded(0, toFixed(-100)); run(a, inp(BTN.RIGHT), 20); run(a, inp(BTN.LEFT | BTN.RIGHT), 60)
  expect(a.vx).toBe(0)
})

test('stick at 0 and no buttons gives vx converging to 0, no NaN', () => {
  for (const p of [grounded(0), airborne(toFixed(-600), toFixed(-600))]) {
    p.vx = toFixed(7) + 3
    run(p, inp(0, 0, 0), 150)
    expect(p.vx).toBe(0)
    for (const v of [p.x, p.y, p.vx, p.vy]) { expect(Number.isFinite(v)).toBe(true); expect(Number.isInteger(v)).toBe(true) }
  }
})

test('no horizontal control during hitstun', () => {
  const p = airborne(toFixed(-600), toFixed(-600))
  p.vx = -toFixed(3); p.hitstun = 20
  run(p, inp(BTN.RIGHT, 127), 10)
  expect(p.vx).toBe(-toFixed(3))
  const g = grounded(0); g.hitstun = 20
  run(g, inp(BTN.RIGHT), 10)
  expect(g.vx).toBe(0)
  press(g, BTN.JUMP)
  expect(g.grounded).toBe(true) // no jumping out of hitstun either
})

test('movement is deterministic and integer-only', () => {
  const mk = () => { const p = grounded(0); const seq = [BTN.RIGHT, BTN.RIGHT | BTN.JUMP, BTN.LEFT, BTN.JUMP, 0, BTN.DOWN]; for (let i = 0; i < 300; i++) applyMovement(p, inp(seq[i % 6], (i * 37) % 255 - 127), inp(seq[(i + 5) % 6]), def, BATTLEFIELD); return p }
  const a = mk(); const b = mk()
  expect(a).toEqual(b)
  for (const v of [a.x, a.y, a.vx, a.vy]) expect(Number.isInteger(v)).toBe(true)
})
