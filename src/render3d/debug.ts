import * as THREE from 'three'
import { toPx } from '../sim/fixed'
import { activeHitboxes } from '../sim/moves'
import { projectileDefOf, projectileStats } from '../sim/projectiles'
import type { GameState } from '../sim/types'
import { toWorld } from './coords'
import { charDefOf } from './defs'
import type { View3D } from './view'

type Kind = 'hurtbox' | 'hitbox' | 'reflect' | 'projectile'
const COLORS: Record<Kind, string> = { hurtbox: '#3dff7a', hitbox: '#ff3c3c', reflect: '#4df3ff', projectile: '#ff3c3c' }

// F3 overlay: outlines on the gameplay plane, drawn on top (no depth test), in the same geometry
// as sim/combat.ts: hurtbox around the body centre, hitbox centre = body centre + (facing * x, y).
export function createDebug(r: { fx: THREE.Group }): View3D & { enabled: boolean } {
  const edges = new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1))
  const mats = Object.fromEntries(Object.entries(COLORS).map(([k, c]) => [k, new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true })])) as Record<Kind, THREE.LineBasicMaterial>
  const pool: THREE.LineSegments[] = []
  let used = 0
  const box = (kind: Kind, cx: number, cy: number, w: number, h: number) => {
    let l = pool[used]
    if (!l) { l = new THREE.LineSegments(edges, mats[kind]); l.renderOrder = 999; pool.push(l); r.fx.add(l) }
    used++
    const p = toWorld(cx, cy)
    l.material = mats[kind]
    l.userData.kind = kind
    l.position.set(p.x, p.y, 0)
    l.scale.set(Math.max(0.01, toPx(w)), Math.max(0.01, toPx(h)), 1)
    l.visible = true
  }
  const view = {
    enabled: false,
    update(s: GameState) {
      used = 0
      if (view.enabled) {
        for (const p of s.players) {
          if (p.status === 'dead' || p.respawn > 0) continue
          const def = charDefOf(p.charId)
          const cy = p.y - (def.stats.height >> 1)
          box('hurtbox', p.x, cy, def.stats.width, def.stats.height)
          for (const hb of activeHitboxes(p, def)) box('hitbox', p.x + p.facing * hb.x, cy + hb.y, hb.w, hb.h)
          const rf = p.status === 'attack' && p.moveId ? def.moves[p.moveId]?.reflect : undefined
          if (rf && rf.from <= p.statusFrame && p.statusFrame <= rf.to) box('reflect', p.x + p.facing * rf.x, cy + rf.y, rf.w, rf.h)
        }
        for (const pr of s.projectiles) {
          const st = projectileStats(projectileDefOf(charDefOf(pr.charId), pr.kind), pr)
          box('projectile', pr.x, pr.y, st.w, st.h)
        }
      }
      for (let i = used; i < pool.length; i++) pool[i].visible = false
    },
    dispose() { for (const l of pool) r.fx.remove(l); edges.dispose(); for (const m of Object.values(mats)) m.dispose() },
  }
  return view
}
