import * as THREE from 'three'
import type { CharacterDef } from '../../characters/types'
import { toPx } from '../../sim/fixed'
import type { Stage } from '../../sim/stage'
import type { GameState, PlayerState } from '../../sim/types'
import { toWorld } from '../coords'
import { charDefOf } from '../defs'
import type { FxLedger } from './ledger'
import { hash, Particles, softDisc } from './pool'
import type { View3DWithEvents } from './sparks'

// Pure: will this launch cross the blast zone? A ballistic run of p's velocity under its gravity
// (capped at fallSpeed, as physics.ts does) over its remaining hitstun; true if the feet leave the zone.
export function predictKO(p: PlayerState, def: CharacterDef, stage: Stage): boolean {
  if (p.status !== 'hitstun' || p.hitstun <= 0) return false
  const b = stage.blast
  let x = p.x, y = p.y, vy = p.vy
  for (let i = 0; i < p.hitstun; i++) {
    vy = Math.min(vy + def.stats.gravity, def.stats.fallSpeed)
    x += p.vx; y += vy
    if (x < b.left || x > b.right || y < b.top || y > b.bottom) return true
  }
  return false
}

const FAST = 6 // px per frame

// Launch trails: smoke puffs behind a fighter flying in hitstun faster than FAST px/frame, switching
// to red and black lightning streaks while predictKO says the launch will KO.
export function createLaunch(r: { fx: THREE.Group }, stage: Stage, ledger: FxLedger): View3DWithEvents {
  const disc = softDisc(64)
  const smoke = new Particles(new THREE.PlaneGeometry(1, 1), 160, { map: disc, additive: false })
  const bolts = new Particles(new THREE.BoxGeometry(1, 1, 1), 160)
  const dark = new Particles(new THREE.BoxGeometry(1, 1, 1), 120, { additive: false })
  r.fx.add(smoke.batch.mesh, dark.batch.mesh, bolts.batch.mesh)
  bolts.batch.mesh.renderOrder = 1 // red cores over the black sheaths
  let lastT = -1
  return {
    events() {},
    update(s: GameState, t: number) {
      const dt = lastT < 0 ? 1 : Math.min(4, (t - lastT) * 60)
      lastT = t
      for (const p of s.players) {
        if (p.respawn > 0 || p.status === 'dead') { smoke.dropOwner(p.id); bolts.dropOwner(p.id); dark.dropOwner(p.id); continue }
        const vx = toPx(p.vx), vy = -toPx(p.vy), sp = Math.hypot(vx, vy)
        if (p.status !== 'hitstun' || sp < FAST || !ledger.once(s.frame, `trail:${p.id}`)) continue
        const def = charDefOf(p.charId)
        const w = toWorld(p.x, p.y), cx = w.x, cy = w.y + toPx(def.stats.height) / 2
        const ux = vx / sp, uy = vy / sp, frame = s.frame
        if (predictKO(p, def, stage)) {
          // A jagged bolt segment trailing behind: red core, black sheath.
          for (let i = 0; i < 3; i++) {
            const back = sp * (0.5 + i), jx = (hash(frame * 3 + i) - 0.5) * 14, jy = (hash(frame * 5 + i) - 0.5) * 14
            const x = cx - ux * back - uy * jx, y = cy - uy * back + ux * jy
            const len = 10 + hash(frame + i) * 14, ang = Math.atan2(uy, ux) + (hash(frame * 7 + i) - 0.5) * 1.6
            bolts.spawn({ x, y, z: 2, size: len, thick: 5, rot: ang, life: 16, c0: '#ffffff', c1: '#ff2a1a', frame, owner: p.id })
            dark.spawn({ x, y, z: -2, size: len * 1.1, thick: 8, rot: ang, life: 16, c0: '#120406', c1: '#000000', alpha: 0.85, frame, owner: p.id })
          }
        } else {
          for (let i = 0; i < 2; i++) {
            smoke.spawn({
              x: cx - ux * sp * (0.6 + i * 0.8) + (hash(frame + i) - 0.5) * 6, y: cy - uy * sp * (0.6 + i * 0.8) + (hash(frame * 3 + i) - 0.5) * 6,
              z: (hash(frame * 7 + i) - 0.5) * 30, vx: -ux * 0.4, vy: 0.3, drag: 0.95, life: 34, size: 16 + sp, grow: 1.6,
              c0: '#f4f1ec', c1: '#8a8794', alpha: 0.6, rot: hash(frame + i) * 6, spin: 0.02, frame, owner: p.id,
            })
          }
        }
      }
      smoke.update(dt); bolts.update(dt); dark.update(dt)
    },
    fadeAfter(frame) { smoke.fadeAfter(frame); bolts.fadeAfter(frame); dark.fadeAfter(frame) },
    dispose() { for (const x of [smoke, bolts, dark]) { r.fx.remove(x.batch.mesh); x.dispose() } disc.dispose() },
  }
}
