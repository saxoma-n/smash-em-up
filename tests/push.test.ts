import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { toFixed } from '../src/sim/fixed'
import { PUSH_MAX, pushApart } from '../src/sim/physics'
import { MAIN_STAGE } from '../src/sim/stage'
import { cloneState } from '../src/sim/state'
import { BTN, NEUTRAL, type FrameInput } from '../src/sim/types'
import { onGround, runFrames } from './helpers/duel'

const f = toFixed
const st = CHARACTERS.tester.stats
const W = st.width // 32 px
const RIGHT: FrameInput = { buttons: BTN.RIGHT, sx: 127, sy: 0 }
const gap = (s: { players: { x: number }[] }) => Math.abs(s.players[1].x - s.players[0].x)

test('push is 3 px a frame at most', () => expect(PUSH_MAX).toBe(768))

test('overlapping fighters separate', () => {
  const g = onGround(CHARACTERS, ['tester', 'tester'], [0, 10])
  const ss = runFrames(g, CHARACTERS, 20)
  expect(gap(ss[19])).toBeGreaterThanOrEqual(W)
  expect(gap(ss[0]) - f(10)).toBeLessThanOrEqual(2 * PUSH_MAX) // gradual, not a snap
})

test('running into a standing fighter pushes it at reduced speed', () => {
  const g = onGround(CHARACTERS, ['tester', 'tester'], [0, 40])
  const ss = runFrames(g, CHARACTERS, 40, i => (i === 0 ? RIGHT : NEUTRAL))
  const last = ss[39].players
  expect(last[1].x).toBeGreaterThan(f(40)) // pushed along
  expect(last[0].x).toBeLessThan(40 * st.runSpeed) // slowed down
  for (const s of ss) expect(gap(s)).toBeGreaterThanOrEqual(W - st.runSpeed) // never passes through
  expect(last[0].x).toBeLessThan(last[1].x)
})

test('push never shoves off a ledge', () => {
  const g = onGround(CHARACTERS, ['tester', 'tester'], [250, 299])
  const ss = runFrames(g, CHARACTERS, 60, i => (i === 0 ? RIGHT : NEUTRAL))
  for (const s of ss) {
    expect(s.players[1].grounded).toBe(true)
    expect(s.players[1].x).toBeLessThanOrEqual(MAIN_STAGE.platforms[0].x2)
    expect(s.players[0].x).toBeLessThan(s.players[1].x)
  }
})

test('no push in hitstun', () => {
  const g = onGround(CHARACTERS, ['tester', 'tester'], [0, 10])
  Object.assign(g.players[1], { status: 'hitstun', hitstun: 30 })
  const before = g.players.map(p => p.x)
  pushApart(g, CHARACTERS, MAIN_STAGE, [])
  expect(g.players.map(p => p.x)).toEqual(before)
})

test('same result whatever the player order', () => {
  const g = onGround(CHARACTERS, ['tester', 'tester', 'tester'], [0, 10, 20])
  const h = cloneState(g)
  h.players.reverse()
  pushApart(g, CHARACTERS, MAIN_STAGE, [])
  pushApart(h, CHARACTERS, MAIN_STAGE, [])
  for (const p of g.players) expect(h.players.find(q => q.id === p.id)!.x).toBe(p.x)
})
