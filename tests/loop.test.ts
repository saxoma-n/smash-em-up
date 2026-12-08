import { expect, test } from 'vitest'
import { FixedLoop } from '../src/app/loop'

const STEP = 1000 / 60

function make() {
  let ticks = 0
  let renders = 0
  const loop = new FixedLoop(() => { ticks++ }, () => { renders++ })
  return { loop, ticks: () => ticks, renders: () => renders }
}

test('FixedLoop runs exactly 60 ticks for 1000 ms of elapsed time', () => {
  const t = make()
  t.loop.frame(5000) // first call only establishes the clock
  expect(t.ticks()).toBe(0)
  for (let i = 1; i <= 60; i++) t.loop.frame(5000 + i * STEP)
  expect(t.ticks()).toBe(60)
  expect(t.renders()).toBe(61) // render once per frame() call
})

test('FixedLoop runs 60 ticks for 1000 ms at a 144 Hz and a 30 Hz display', () => {
  for (const hz of [144, 30]) {
    const t = make()
    t.loop.frame(0)
    const n = Math.round(hz)
    for (let i = 1; i <= n; i++) t.loop.frame((i * 1000) / hz)
    expect(t.ticks()).toBe(60)
  }
})

test('FixedLoop caps at 5 ticks after a 10 s stall and does not spiral afterwards', () => {
  const t = make()
  t.loop.frame(0)
  t.loop.frame(10_000)
  expect(t.ticks()).toBe(5)
  expect(t.renders()).toBe(2)
  // The backlog was discarded: normal frames afterwards tick once each, not 5 at a time.
  const before = t.ticks()
  for (let i = 1; i <= 10; i++) t.loop.frame(10_000 + i * STEP)
  expect(t.ticks() - before).toBe(10)
})

test('FixedLoop never ticks more than 5 times in one frame() call', () => {
  const t = make()
  t.loop.frame(0)
  let prev = 0
  let now = 0
  for (const dt of [100, 80, 1000, 17, 17, 400, 16.7]) {
    now += dt
    t.loop.frame(now)
    expect(t.ticks() - prev).toBeLessThanOrEqual(5)
    prev = t.ticks()
  }
})

test('FixedLoop ignores a clock that goes backwards', () => {
  const t = make()
  t.loop.frame(1000)
  t.loop.frame(900)
  expect(t.ticks()).toBe(0)
  t.loop.frame(1000 + STEP) // time resumes from the latest clock seen
  expect(t.ticks()).toBe(1)
})
