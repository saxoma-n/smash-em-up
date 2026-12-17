import * as THREE from 'three'
import type { GameState, SimEvent } from '../../sim/types'
import { toWorld } from '../coords'
import { hash, Particles, softDisc } from './pool'

// Pure: a hit spark's look. Size grows with damage (tenths of a percent); shield and reflect sparks
// are cool-coloured and half size.
export function sparkSpec(e: SimEvent): { size: number; streaks: number; color: string } {
  const size = 8 + e.damage * 0.12
  const streaks = 3 + Math.min(6, Math.floor(e.damage / 25))
  if (e.kind === 'shield') return { size: size / 2, streaks, color: '#7fe0ff' }
  if (e.kind === 'reflect') return { size: 9, streaks: 4, color: '#66f0ff' }
  if (e.kind === 'chargeFull') return { size: 10, streaks: 0, color: '#3dff7a' }
  return { size, streaks, color: '#ffd23f' }
}

// Layered impact sparks at the collision point: star shards (stretched octahedra with depth), an
// expanding shockwave ring, directional streaks along the launch angle and a core flash. Additive.
export function createSparks(r: { fx: THREE.Group }): View3DWithEvents {
  const shards = new Particles(new THREE.OctahedronGeometry(0.5), 200)
  const rings = new Particles(new THREE.TorusGeometry(0.5, 0.04, 6, 32), 24)
  const flashes = new Particles(new THREE.PlaneGeometry(1, 1), 24, { map: softDisc(64) })
  r.fx.add(shards.batch.mesh, rings.batch.mesh, flashes.batch.mesh)
  let lastT = -1
  return {
    events(evs, s) {
      for (const e of evs) {
        if (e.kind === 'ko') continue
        const sp = sparkSpec(e)
        const w = toWorld(e.x, e.y), frame = s.frame, Z = 20 // in front of the fighters' bodies
        const a = (e.angle * Math.PI) / 180
        flashes.spawn({ x: w.x, y: w.y, z: Z + 2, size: sp.size * 2.2, grow: 0.6, life: 9, c0: '#ffffff', c1: sp.color, frame })
        rings.spawn({ x: w.x, y: w.y, z: Z, size: sp.size * 0.8, grow: 3.5, life: 14, c0: '#ffffff', c1: sp.color, frame })
        const n = 8 + sp.streaks
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2 + hash(frame + i) * 0.4, v = sp.size * (0.18 + 0.12 * hash(i * 3 + frame))
          shards.spawn({ x: w.x, y: w.y, z: Z + (hash(i * 7) - 0.5) * 10, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, drag: 0.82, life: 12, size: sp.size * 0.45, stretch: 0.5, c0: sp.color, c1: sp.color, frame })
        }
        // Streaks along the launch direction (pulls and shield hits have angle 0: they spray both ways).
        for (let i = 0; i < sp.streaks; i++) {
          const ang = a + (hash(i * 5 + frame) - 0.5) * 0.5 + (e.kind !== 'hit' && i % 2 ? Math.PI : 0), v = sp.size * (0.5 + 0.3 * hash(i + frame * 2))
          shards.spawn({ x: w.x, y: w.y, z: Z, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, drag: 0.86, life: 12, size: sp.size * 0.22, stretch: 1.2, c0: '#ffffff', c1: sp.color, frame })
        }
      }
    },
    update(_s, t) {
      const dt = lastT < 0 ? 1 : Math.min(4, (t - lastT) * 60)
      lastT = t
      shards.update(dt); rings.update(dt); flashes.update(dt)
    },
    fadeAfter(frame) { shards.fadeAfter(frame); rings.fadeAfter(frame); flashes.fadeAfter(frame) },
    dispose() { for (const x of [shards, rings, flashes]) { r.fx.remove(x.batch.mesh); x.dispose() } },
  }
}

// An effect view fed by the FxLedger (index.ts): events() gets each new event once; fadeAfter() is
// called on a rollback with the frame the state rewound to.
export interface View3DWithEvents {
  events(evs: SimEvent[], s: GameState): void
  update(s: GameState, t: number): void
  fadeAfter(frame: number): void
  dispose(): void
}
