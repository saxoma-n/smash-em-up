import { expect, test } from 'vitest'
import { computeCamera } from '../src/render/draw'
import { toPx } from '../src/sim/fixed'
import { BATTLEFIELD } from '../src/sim/stage'

test('camera fits the blast zone inside the canvas and centres it', () => {
  for (const [w, h] of [[1280, 720], [600, 900], [3000, 400]]) {
    const c = computeCamera(BATTLEFIELD, w, h)
    const b = BATTLEFIELD.blast
    const left = toPx(b.left) * c.scale + c.offX
    const right = toPx(b.right) * c.scale + c.offX
    const top = toPx(b.top) * c.scale + c.offY
    const bottom = toPx(b.bottom) * c.scale + c.offY
    expect(left).toBeGreaterThanOrEqual(0)
    expect(right).toBeLessThanOrEqual(w)
    expect(top).toBeGreaterThanOrEqual(0)
    expect(bottom).toBeLessThanOrEqual(h)
    expect(left + right).toBeCloseTo(w, 6)
    expect(top + bottom).toBeCloseTo(h, 6)
  }
})
