import * as THREE from 'three'
import { expect, test } from 'vitest'
import { cameraTarget, easeCamera, placeCamera } from '../src/render3d/camera'
import { toWorld } from '../src/render3d/coords'
import { resizeView } from '../src/render3d/view'
import { toFixed, toPx } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'

const FOV = 28
const f = toFixed

function cam(s: ReturnType<typeof createGame>, aspect = 16 / 9) {
  const t = cameraTarget(MAIN_STAGE, s, FOV, aspect)
  const c = new THREE.PerspectiveCamera(FOV, aspect, 1, 5000)
  placeCamera(c, t)
  c.updateMatrixWorld()
  return { t, c }
}
const inside = (c: THREE.PerspectiveCamera, x: number, y: number) => {
  const w = toWorld(x, y)
  const v = new THREE.Vector3(w.x, w.y, 0).project(c)
  return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1
}

test('toWorld flips y', () => {
  expect(toWorld(f(10), f(20))).toEqual({ x: 10, y: -20 })
})

test('cameraTarget frames every fighter', () => {
  const s = createGame(['ekansh', 'prem', 'marco', 'tester'], 3, 1)
  s.players[3].x = f(-400); s.players[3].y = f(-300)
  const { c } = cam(s)
  for (const p of s.players) {
    expect(inside(c, p.x, p.y)).toBe(true)
    expect(inside(c, p.x, p.y - f(56))).toBe(true)
  }
})

test('cameraTarget includes the near blast edge', () => {
  const s = createGame(['ekansh', 'tester'], 3, 1)
  s.players[1].x = MAIN_STAGE.blast.right - f(100); s.players[1].y = f(-100)
  const { c } = cam(s)
  // The edge sits at the side of the frame: within 6% of it (the pitched view is widest at the bottom
  // edge, which is the one kept inside the blast zone).
  const w = toWorld(MAIN_STAGE.blast.right - f(1), f(-100))
  const v = new THREE.Vector3(w.x, w.y, 0).project(c)
  expect(Math.abs(v.x)).toBeLessThanOrEqual(1.06)
  expect(Math.abs(v.y)).toBeLessThanOrEqual(1)
})

test('cameraTarget never frames past the blast zone', () => {
  const s = createGame(['ekansh', 'tester'], 3, 1)
  s.players[1].x = MAIN_STAGE.blast.right - f(20); s.players[1].y = MAIN_STAGE.blast.top + f(20)
  const { t } = cam(s)
  const b = MAIN_STAGE.blast
  expect(t.rect.x1).toBeGreaterThanOrEqual(toPx(b.left))
  expect(t.rect.x2).toBeLessThanOrEqual(toPx(b.right))
  expect(t.rect.y1).toBeGreaterThanOrEqual(toPx(b.top))
  expect(t.rect.y2).toBeLessThanOrEqual(toPx(b.bottom))
})

test('cameraTarget is finite when all fighters share a point', () => {
  const s = createGame(['ekansh', 'tester'], 3, 1)
  const stage = { ...MAIN_STAGE, platforms: [] }
  for (const p of s.players) { p.x = 0; p.y = 0 }
  const t = cameraTarget(stage, s, FOV, 16 / 9)
  expect(Number.isFinite(t.dist)).toBe(true)
  expect(t.dist).toBeGreaterThanOrEqual(260)
})

test('resizeView caps the pixel ratio at 1.5 and keeps the aspect', () => {
  expect(resizeView(1280, 720, 3)).toEqual({ w: 1280, h: 720, ratio: 1.5 })
  expect(resizeView(1280, 720, 1)).toEqual({ w: 1280, h: 720, ratio: 1 })
  expect(resizeView(0, 0, 2).w).toBeGreaterThanOrEqual(1)
})

test('cameraTarget ignores players waiting to respawn or out of the match', () => {
  const s = createGame(['ekansh', 'tester'], 1, 1, { training: true })
  s.players[1].respawn = 30
  const base = cameraTarget(MAIN_STAGE, s, FOV, 16 / 9)
  s.players[1].x = MAIN_STAGE.blast.right - f(20)
  expect(cameraTarget(MAIN_STAGE, s, FOV, 16 / 9)).toEqual(base)
  s.players[1].respawn = 0; s.players[1].status = 'dead'
  expect(cameraTarget(MAIN_STAGE, s, FOV, 16 / 9)).toEqual(base)
})

// Where the camera's view rectangle meets the gameplay plane: the four NDC corners unprojected and
// intersected with z = 0, in sim px (y down).
function visibleRect(c: THREE.PerspectiveCamera) {
  const xs: number[] = [], ys: number[] = []
  for (const [nx, ny] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const v = new THREE.Vector3(nx, ny, 0.5).unproject(c).sub(c.position).normalize()
    const k = -c.position.z / v.z
    xs.push(c.position.x + v.x * k); ys.push(-(c.position.y + v.y * k))
  }
  return { x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) }
}

test('the visible area never extends past the blast zone', () => {
  const b = MAIN_STAGE.blast
  for (const [x, y] of [[880, -100], [880, -680], [-880, 580], [0, -680]]) {
    const s = createGame(['ekansh', 'tester'], 3, 1)
    s.players[1].x = f(x); s.players[1].y = f(y)
    const { c } = cam(s)
    const v = visibleRect(c)
    expect(v.x1, `${x},${y} left`).toBeGreaterThanOrEqual(toPx(b.left) - 1)
    expect(v.x2, `${x},${y} right`).toBeLessThanOrEqual(toPx(b.right) + 1)
    expect(v.y1, `${x},${y} top`).toBeGreaterThanOrEqual(toPx(b.top) - 1)
    expect(v.y2, `${x},${y} bottom`).toBeLessThanOrEqual(toPx(b.bottom) + 1)
  }
})

// ---- Zoom and easing ----
function pair(gap: number) {
  const s = createGame(['ekansh', 'marco'], 3, 1, { training: true })
  s.players.forEach((p, i) => { p.x = f(i === 0 ? -gap / 2 : gap / 2); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle' })
  return cameraTarget(MAIN_STAGE, s, FOV, 16 / 9)
}

test('close fighters zoom in, but not past MIN_DIST', () => {
  const close = pair(30), far = pair(450)
  expect(close.dist).toBeLessThan(far.dist * 0.8)
  expect(close.dist).toBeGreaterThanOrEqual(420)
})

test('easing is frame-rate independent', () => {
  const a = pair(30), b = pair(450)
  const two = easeCamera(easeCamera(a, b, 1 / 60), b, 1 / 60), one = easeCamera(a, b, 1 / 30)
  expect(two.x).toBeCloseTo(one.x, 6)
  expect(two.dist).toBeCloseTo(one.dist, 6)
})

test('the camera zooms out faster than it zooms in', () => {
  const a = pair(30), b = pair(450)
  const out = (easeCamera(a, b, 0.1).dist - a.dist) / (b.dist - a.dist)
  const inn = (easeCamera(b, a, 0.1).dist - b.dist) / (a.dist - b.dist)
  expect(out).toBeGreaterThan(2 * inn)
})
