import * as THREE from 'three'
import { toPx } from '../../sim/fixed'
import type { GameState } from '../../sim/types'
import { toWorld } from '../coords'
import { charDefOf } from '../defs'
import type { View3D } from '../view'
import { SLOT_COLORS } from './ko'
import { cracks } from './pool'

// Pure: shield sphere scale (0.5..1.0 of full size) and crack opacity from the shield's HP.
export function shieldLook(shield: number, shieldMax: number): { scale: number; crack: number } {
  const k = Math.max(0, Math.min(1, shield / shieldMax))
  return { scale: 0.5 + 0.5 * k, crack: 1 - k }
}

// Shields: a translucent, reflective sphere in the player's colour around the body centre that
// shrinks with shield HP, with a procedural crack shell that shows as it weakens.
export function createShield(r: { fx: THREE.Group }): View3D {
  const crackTex = cracks(128)
  const geo = new THREE.SphereGeometry(1, 40, 24)
  const nodes: { g: THREE.Group; mat: THREE.MeshPhysicalMaterial; crackMat: THREE.MeshBasicMaterial }[] = []
  const node = (i: number) => {
    if (nodes[i]) return nodes[i]
    const color = SLOT_COLORS[i % SLOT_COLORS.length]
    const mat = new THREE.MeshPhysicalMaterial({
      color, transmission: 0.6, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 0.4, roughness: 0.12, thickness: 6,
      emissive: color, emissiveIntensity: 0.25, transparent: true, opacity: 0.75, depthWrite: false,
    })
    const crackMat = new THREE.MeshBasicMaterial({ color: '#ffffff', map: crackTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
    const g = new THREE.Group()
    const crack = new THREE.Mesh(geo, crackMat)
    crack.scale.setScalar(1.01)
    g.add(new THREE.Mesh(geo, mat), crack)
    r.fx.add(g)
    return (nodes[i] = { g, mat, crackMat })
  }
  return {
    update(s: GameState, t: number) {
      s.players.forEach((p, i) => {
        const on = p.status === 'shield' && p.respawn === 0
        if (!on) { if (nodes[i]) nodes[i].g.visible = false; return }
        const n = node(i), def = charDefOf(p.charId)
        const w = toWorld(p.x, p.y), h = toPx(def.stats.height)
        const look = shieldLook(p.shield, def.stats.shieldMax)
        n.g.visible = true
        n.g.position.set(w.x, w.y + h / 2, 0)
        n.g.scale.setScalar((Math.max(h, toPx(def.stats.width)) / 2 + 6) * look.scale)
        n.g.rotation.y = t * 0.4
        n.crackMat.opacity = look.crack
        n.mat.emissiveIntensity = p.shieldstun > 0 ? 0.8 : 0.25 // flashes while stunned by a hit
      })
    },
    dispose() {
      for (const n of nodes) if (n) { r.fx.remove(n.g); n.mat.dispose(); n.crackMat.dispose() }
      geo.dispose(); crackTex.dispose()
    },
  }
}
