import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { CharacterDef } from '../../characters'
import { toPx } from '../../sim/fixed'
import type { GameState } from '../../sim/types'
import { toWorld } from '../coords'
import type { View3D } from '../view'

const DEPTH = 24

// Temporary fighters (no model yet): a rounded box the size of the hurtbox in the character's
// colour, a cone nose for facing, squashed on the first frames of hitstun. skip(charId) leaves a
// character to its own model view.
export function createBoxFighters(r: { world: THREE.Group }, defs: Record<string, CharacterDef>, skip: (charId: string) => boolean = () => false): View3D {
  const nodes: (THREE.Group | null)[] = []
  const charOf: string[] = []
  const build = (def: CharacterDef) => {
    const w = toPx(def.stats.width), h = toPx(def.stats.height)
    const g = new THREE.Group()
    const mat = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.45, metalness: 0.05 })
    const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, DEPTH, 4, Math.min(w, h) * 0.18), mat)
    body.castShadow = true
    const nose = new THREE.Mesh(new THREE.ConeGeometry(4, 9, 12), new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.3 }))
    nose.rotation.z = -Math.PI / 2
    nose.position.set(w / 2 + 3, h * 0.2, 0)
    g.add(body, nose)
    return g
  }
  return {
    update(s: GameState) {
      s.players.forEach((p, i) => {
        if (skip(p.charId)) { // a modelled character: drop any box left from a previous pick in this slot
          if (nodes[i]) { r.world.remove(nodes[i]!); nodes[i] = null; charOf[i] = '' }
          return
        }
        if (charOf[i] !== p.charId) {
          if (nodes[i]) r.world.remove(nodes[i]!)
          nodes[i] = build(defs[p.charId])
          charOf[i] = p.charId
          r.world.add(nodes[i]!)
        }
        const g = nodes[i]!
        const def = defs[p.charId]
        const w = toWorld(p.x, p.y)
        const squash = p.status === 'hitstun' && p.statusFrame < 6 ? 0.85 : 1
        g.position.set(w.x, w.y + (toPx(def.stats.height) / 2) * squash, 0)
        g.scale.set(p.facing * (2 - squash), squash, 1)
        g.visible = p.status !== 'dead' && p.respawn === 0
      })
    },
    dispose() { for (const n of nodes) if (n) r.world.remove(n) },
  }
}
