import { expect, test } from 'vitest'
import { computeCamera, drawGame } from '../src/render/draw'
import { drawHud } from '../src/render/hud'
import { MAIN_STAGE } from '../src/sim/stage'
import { cloneState, createGame, checksum } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput } from '../src/sim/types'

// A recording stand-in for CanvasRenderingContext2D: any method call is recorded, any property is settable.
function fakeCtx(width = 1280, height = 720) {
  const calls: string[] = []
  const target: Record<string, unknown> = { canvas: { width, height } }
  const ctx = new Proxy(target, {
    get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => { calls.push(`${k}(${a.join(',')})`) }),
    set: (t, k: string, v) => { t[k] = v; if (k === 'font') calls.push(`font=${v}`); return true },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, calls }
}

test('renderer draws players, platforms, HUD and debug boxes without touching state', () => {
  let s = createGame(['bruiser', 'bruiser', 'bruiser'], 3, 7)
  const atk: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: 0 }
  let prev: FrameInput = NEUTRAL
  for (let i = 0; i < 90; i++) {
    const inp = i % 20 === 0 ? atk : NEUTRAL
    s = step(s, [inp, NEUTRAL, NEUTRAL], [prev, NEUTRAL, NEUTRAL])
    prev = inp
  }
  const before = checksum(s)
  const snapshot = JSON.stringify(s)
  for (const debug of [false, true]) {
    const { ctx, calls } = fakeCtx()
    drawGame(ctx, s, MAIN_STAGE, debug)
    drawHud(ctx, s)
    expect(calls.filter(c => c.startsWith('fillRect')).length).toBeGreaterThan(8)
    expect(calls.some(c => c.startsWith('fillText(P1'))).toBe(true)
    expect(calls).toContain('fillRect(-300,0,600,60)') // solid slab drawn with the stage's depth
  }
  expect(checksum(s)).toBe(before)
  expect(JSON.stringify(s)).toBe(snapshot)
})

test('HUD banner: winner, draw', () => {
  const base = cloneState(createGame(['bruiser', 'bruiser'], 3, 1))
  for (const [winner, text] of [[1, 'Player 2 wins!'], [-1, 'Draw!']] as const) {
    const { ctx, calls } = fakeCtx()
    drawHud(ctx, { ...base, over: true, winner })
    expect(calls.some(c => c.includes(text))).toBe(true)
  }
  const { ctx, calls } = fakeCtx()
  drawHud(ctx, base)
  expect(calls.some(c => c.includes('wins') || c.includes('Draw'))).toBe(false)
})

test('world-space labels are sized in screen pixels (font divided by the camera scale)', () => {
  const s = createGame(['bruiser', 'bruiser'], 3, 1)
  const { ctx, calls } = fakeCtx(1280, 720)
  const scale = computeCamera(MAIN_STAGE, 1280, 720).scale
  expect(scale).toBeLessThan(1) // so an unscaled 16px label would render smaller than 16px
  drawGame(ctx, s, MAIN_STAGE, true)
  expect(calls).toContain(`font=bold ${16 / scale}px sans-serif`)
  expect(calls).toContain(`font=${11 / scale}px monospace`)
})
