import { expect, test } from 'vitest'
import { toPx } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'

// ---- follow camera ----
import { focusView, lerpView, viewCamera } from '../src/render/draw'
import { createGame } from '../src/sim/state'

const inView = (c: { scale: number; offX: number; offY: number }, x: number, y: number, w: number, h: number) => {
  const sx = x * c.scale + c.offX, sy = y * c.scale + c.offY
  return sx >= 0 && sx <= w && sy >= 0 && sy <= h
}

test('follow camera: frames the stage much closer than the whole blast zone', () => {
  const s = createGame(['shooter', 'tester'], 1, 1, { training: true })
  const c = viewCamera(focusView(MAIN_STAGE, s), 1280, 720)
  const b = MAIN_STAGE.blast
  const fitAll = Math.min(1280 / toPx(b.right - b.left), 720 / toPx(b.bottom - b.top))
  expect(c.scale).toBeGreaterThan(2 * fitAll)
  const main = MAIN_STAGE.platforms[0]
  for (const x of [toPx(main.x1), toPx(main.x2)]) expect(inView(c, x, toPx(main.y), 1280, 720)).toBe(true)
  for (const p of s.players) expect(inView(c, toPx(p.x), toPx(p.y), 1280, 720)).toBe(true)
})

test('follow camera: zooms out to keep a launched fighter in view, never past the blast zone', () => {
  const s = createGame(['shooter', 'tester'], 1, 1, { training: true })
  const near = focusView(MAIN_STAGE, s)
  s.players[1].x = MAIN_STAGE.blast.right - 256 * 20
  s.players[1].y = MAIN_STAGE.blast.top + 256 * 60
  const far = focusView(MAIN_STAGE, s)
  expect(far.w).toBeGreaterThan(near.w)
  const c = viewCamera(far, 1280, 720)
  expect(inView(c, toPx(s.players[1].x), toPx(s.players[1].y), 1280, 720)).toBe(true)
  const b = MAIN_STAGE.blast
  expect(far.cx - far.w / 2).toBeGreaterThanOrEqual(toPx(b.left))
  expect(far.cx + far.w / 2).toBeLessThanOrEqual(toPx(b.right))
  expect(far.cy - far.h / 2).toBeGreaterThanOrEqual(toPx(b.top))
  expect(far.cy + far.h / 2).toBeLessThanOrEqual(toPx(b.bottom))
})

test('follow camera ignores players waiting to respawn or out of the match', () => {
  const s = createGame(['shooter', 'tester'], 1, 1, { training: true })
  s.players[1].respawn = 30
  const base = focusView(MAIN_STAGE, s)
  s.players[1].x = MAIN_STAGE.blast.right - 256 * 20 // wherever it is parked, it does not move the camera
  expect(focusView(MAIN_STAGE, s)).toEqual(base)
  s.players[1].respawn = 0; s.players[1].status = 'dead'
  expect(focusView(MAIN_STAGE, s)).toEqual(base)
})

test('lerpView eases part of the way toward the target', () => {
  const a = { cx: 0, cy: 0, w: 100, h: 100 }, b = { cx: 100, cy: -50, w: 300, h: 200 }
  expect(lerpView(a, b, 0.25)).toEqual({ cx: 25, cy: -12.5, w: 150, h: 125 })
  expect(lerpView(a, b, 1)).toEqual(b)
})
