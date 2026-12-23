import type * as THREE from 'three'
import { charDefOf } from './defs'
import { toPx } from '../sim/fixed'
import type { Stage } from '../sim/stage'
import type { GameState } from '../sim/types'

const PAD = 90 // world px kept around every fighter
const EDGE_NEAR = 150 // a blast edge this close to a fighter comes into frame
const MIN_DIST = 420 // closest zoom: a close-quarters fight fills about a quarter of the height
const MARGIN = 1.08 // slack for the camera's downward pitch
export const PITCH_DEG = 4

export interface CameraTarget { x: number; y: number; dist: number; rect: { x1: number; x2: number; y1: number; y2: number } }

// What the follow camera frames (sim px, y down in rect): every fighter in play, padded (so it zooms in
// on close fights; the main platform when nobody is in play), plus any blast edge within EDGE_NEAR of a
// fighter, clamped to the blast zone. x/y is the
// world-space aim point (y up) and dist the camera distance that fits the rect in the vertical FOV.
export function cameraTarget(stage: Stage, s: GameState, fovDeg: number, aspect: number): CameraTarget {
  let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity
  const add = (ax: number, ay: number, bx: number, by: number) => {
    x1 = Math.min(x1, ax); y1 = Math.min(y1, ay); x2 = Math.max(x2, bx); y2 = Math.max(y2, by)
  }
  const b = { l: toPx(stage.blast.left), r: toPx(stage.blast.right), t: toPx(stage.blast.top), bo: toPx(stage.blast.bottom) }
  for (const p of s.players) {
    if (p.status === 'dead' || p.respawn > 0) continue
    const st = charDefOf(p.charId).stats
    const px = toPx(p.x), py = toPx(p.y), hw = toPx(st.width) / 2, h = toPx(st.height)
    add(px - hw, py - h, px + hw, py)
    if (px - b.l < EDGE_NEAR) add(b.l, py, b.l, py)
    if (b.r - px < EDGE_NEAR) add(b.r, py, b.r, py)
    if (py - h - b.t < EDGE_NEAR) add(px, b.t, px, b.t)
    if (b.bo - py < EDGE_NEAR) add(px, b.bo, px, b.bo)
  }
  if (!Number.isFinite(x1)) { // nobody in play: the main platform
    const pl = stage.platforms[0]
    if (pl) add(toPx(pl.x1), toPx(pl.y) - 100, toPx(pl.x2), toPx(pl.y))
    else { x1 = -100; x2 = 100; y1 = -100; y2 = 0 }
  }
  x1 = Math.max(x1 - PAD, b.l); x2 = Math.min(x2 + PAD, b.r)
  y1 = Math.max(y1 - PAD, b.t); y2 = Math.min(y2 + PAD, b.bo)
  const w = x2 - x1, h = y2 - y1
  const half = (fovDeg * Math.PI) / 360, tan = Math.tan(half)
  // Keep the whole visible area (not just the rect) inside the blast zone. Per unit of distance, the view
  // reaches kUp above the aim point, kDown below it and kw to each side (at the bottom edge, where the
  // pitched view is widest). The distance is capped so the view fits the zone (when two fighters sit at
  // opposite blast edges the zone wins over framing both), then the aim point shifts so each edge stays in.
  const a = (PITCH_DEG * Math.PI) / 180
  const kUp = Math.sin(a) + Math.cos(a) * Math.tan(half - a)
  const kDown = Math.cos(a) * Math.tan(half + a) - Math.sin(a)
  const kw = (Math.cos(a) / Math.cos(half + a)) * tan * aspect
  const fitDist = Math.min((b.r - b.l) / (2 * kw), (b.bo - b.t) / (kUp + kDown))
  const dist = Math.min(fitDist, Math.max(MIN_DIST, (Math.max(h, w / aspect) * MARGIN) / (2 * tan)))
  const up = dist * kUp, down = dist * kDown, hw = dist * kw
  const fit = (c: number, lo: number, hi: number, nLo: number, nHi: number) =>
    hi - lo < nLo + nHi ? (lo + hi + nLo - nHi) / 2 : Math.min(Math.max(c, lo + nLo), hi - nHi)
  const cx = fit((x1 + x2) / 2, b.l, b.r, hw, hw)
  const cy = fit((y1 + y2) / 2, b.t, b.bo, up, down) // sim y down: up is toward b.t
  return { x: cx, y: -cy, dist, rect: { x1, x2, y1, y2 } }
}

const PAN_RATE = 8 // per second: exponential approach, the same at any frame rate
const ZOOM_OUT_RATE = 6 // zoom out fast (a launch must stay in frame)
const ZOOM_IN_RATE = 2 // zoom in slowly (no breathing on every hop)

// Eases a camera target toward another over dt seconds.
export function easeCamera(cur: CameraTarget, to: CameraTarget, dt: number): CameraTarget {
  const k = 1 - Math.exp(-PAN_RATE * dt)
  const kz = 1 - Math.exp(-(to.dist > cur.dist ? ZOOM_OUT_RATE : ZOOM_IN_RATE) * dt)
  const l = (a: number, b: number, t: number) => a + (b - a) * t
  return { x: l(cur.x, to.x, k), y: l(cur.y, to.y, k), dist: l(cur.dist, to.dist, kz), rect: to.rect }
}

// Puts the camera on +z at the target distance, pitched down PITCH_DEG, aimed at the target.
export function placeCamera(c: THREE.PerspectiveCamera, t: CameraTarget, shake = { x: 0, y: 0 }): void {
  const a = (PITCH_DEG * Math.PI) / 180
  c.position.set(t.x + shake.x, t.y + t.dist * Math.sin(a) + shake.y, t.dist * Math.cos(a))
  c.lookAt(t.x + shake.x, t.y + shake.y, 0)
}
