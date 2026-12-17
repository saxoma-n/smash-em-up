import type * as THREE from 'three'
import { charDefOf } from './defs'
import { toPx } from '../sim/fixed'
import type { Stage } from '../sim/stage'
import type { GameState } from '../sim/types'

const PAD = 70 // world px kept around the stage and every fighter
const EDGE_NEAR = 150 // a blast edge this close to a fighter comes into frame
const MIN_DIST = 260
const MARGIN = 1.08 // slack for the camera's downward pitch
export const PITCH_DEG = 4

export interface CameraTarget { x: number; y: number; dist: number; rect: { x1: number; x2: number; y1: number; y2: number } }

// What the follow camera frames (sim px, y down in rect): every platform and every fighter in play,
// padded, plus any blast edge within EDGE_NEAR of a fighter, clamped to the blast zone. x/y is the
// world-space aim point (y up) and dist the camera distance that fits the rect in the vertical FOV.
export function cameraTarget(stage: Stage, s: GameState, fovDeg: number, aspect: number): CameraTarget {
  let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity
  const add = (ax: number, ay: number, bx: number, by: number) => {
    x1 = Math.min(x1, ax); y1 = Math.min(y1, ay); x2 = Math.max(x2, bx); y2 = Math.max(y2, by)
  }
  for (const pl of stage.platforms) add(toPx(pl.x1), toPx(pl.y), toPx(pl.x2), toPx(pl.y + pl.depth))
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
  if (!Number.isFinite(x1)) { x1 = -100; x2 = 100; y1 = -100; y2 = 0 } // nothing to frame
  x1 = Math.max(x1 - PAD, b.l); x2 = Math.min(x2 + PAD, b.r)
  y1 = Math.max(y1 - PAD, b.t); y2 = Math.min(y2 + PAD, b.bo)
  const w = x2 - x1, h = y2 - y1
  const tan = Math.tan((fovDeg * Math.PI) / 360)
  const dist = Math.max(MIN_DIST, (Math.max(h, w / aspect) * MARGIN) / (2 * tan))
  return { x: (x1 + x2) / 2, y: -(y1 + y2) / 2, dist, rect: { x1, x2, y1, y2 } }
}

// Eases a camera target a fraction k of the way toward another (per rendered frame).
export function easeCamera(cur: CameraTarget, to: CameraTarget, k: number): CameraTarget {
  const l = (a: number, b: number) => a + (b - a) * k
  return { x: l(cur.x, to.x), y: l(cur.y, to.y), dist: l(cur.dist, to.dist), rect: to.rect }
}

// Puts the camera on +z at the target distance, pitched down PITCH_DEG, aimed at the target.
export function placeCamera(c: THREE.PerspectiveCamera, t: CameraTarget, shake = { x: 0, y: 0 }): void {
  const a = (PITCH_DEG * Math.PI) / 180
  c.position.set(t.x + shake.x, t.y + t.dist * Math.sin(a) + shake.y, t.dist * Math.cos(a))
  c.lookAt(t.x + shake.x, t.y + shake.y, 0)
}
