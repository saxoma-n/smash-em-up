import * as THREE from 'three'
import { toPx } from '../../sim/fixed'
import type { Stage } from '../../sim/stage'
import { hash, Particles, softDisc } from './pool'
import type { View3DWithEvents } from './sparks'

export const SLOT_COLORS = ['#ff5a5a', '#4aa3ff', '#ffd84a', '#5de08a'] // P1..P4, as the HUD
const LEN = 1600 // pillar length: longer than the blast zone is tall, so it crosses the whole screen

// Blast-zone KO: a pillar of light in the player's colour from the crossing point toward the stage
// centre (a wide soft beam with a white core), a particle burst, and a camera shake.
export function createKoPillar(r: { fx: THREE.Group; shake(amount: number): void }, stage: Stage): View3DWithEvents {
  const disc = softDisc(64)
  const beams = new Particles(new THREE.PlaneGeometry(1, 1), 16, { map: disc })
  const burst = new Particles(new THREE.OctahedronGeometry(0.5), 200)
  r.fx.add(beams.batch.mesh, burst.batch.mesh)
  const b = { l: toPx(stage.blast.left), r: toPx(stage.blast.right), t: -toPx(stage.blast.top), bo: -toPx(stage.blast.bottom) }
  let lastT = -1
  return {
    events(evs, s) {
      for (const e of evs) {
        if (e.kind !== 'ko') continue
        const color = SLOT_COLORS[e.target % SLOT_COLORS.length], frame = s.frame
        // The crossing point, pulled just inside the zone so it is on screen; the beam aims at the stage.
        const x = Math.max(b.l + 20, Math.min(b.r - 20, toPx(e.x))), y = Math.min(b.t - 20, Math.max(b.bo + 20, -toPx(e.y)))
        const ang = Math.atan2(100 - y, -x), ux = Math.cos(ang), uy = Math.sin(ang)
        beams.spawn({ x: x + (ux * LEN) / 2, y: y + (uy * LEN) / 2, z: -10, size: LEN, thick: 150, rot: ang, life: 46, c0: color, c1: color, alpha: 1, frame })
        beams.spawn({ x: x + (ux * LEN) / 2, y: y + (uy * LEN) / 2, z: -8, size: LEN, thick: 46, rot: ang, life: 34, c0: '#ffffff', c1: color, alpha: 1, frame })
        for (let i = 0; i < 40; i++) {
          const a = ang + (hash(i + frame) - 0.5) * 2.4, v = 6 + hash(i * 3 + frame) * 14
          burst.spawn({ x, y, z: (hash(i * 7) - 0.5) * 40, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.9, life: 30, size: 5 + hash(i) * 7, stretch: 0.15, c0: '#ffffff', c1: color, frame })
        }
        r.shake(14) // decays over ~12 frames (Renderer3D)
      }
    },
    update(_s, t) {
      const dt = lastT < 0 ? 1 : Math.min(4, (t - lastT) * 60)
      lastT = t
      beams.update(dt); burst.update(dt)
    },
    fadeAfter(frame) { beams.fadeAfter(frame); burst.fadeAfter(frame) },
    dispose() { for (const x of [beams, burst]) { r.fx.remove(x.batch.mesh); x.dispose() } disc.dispose() },
  }
}
