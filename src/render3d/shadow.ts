import * as THREE from 'three'
import { toPx } from '../sim/fixed'
import type { Stage } from '../sim/stage'
import type { GameState } from '../sim/types'
import { charDefOf } from './defs'
import type { View3D } from './view'

const FADE_PX = 220

// The platform whose top is the nearest one at or below the feet (sim fixed-point, y down) and
// whose x span contains x; null over a pit.
export function nearestPlatformBelow(stage: Stage, x: number, y: number): { id: number; top: number } | null {
  let best: { id: number; top: number } | null = null
  for (const pl of stage.platforms) {
    if (x < pl.x1 || x > pl.x2 || pl.y < y) continue
    if (!best || pl.y < best.top) best = { id: pl.id, top: pl.y }
  }
  return best
}

// Contact-shadow look for a height (px) above the platform: fades out by FADE_PX, shrinks to half.
export function shadowLook(heightPx: number): { opacity: number; scale: number } {
  const k = Math.min(1, Math.max(0, heightPx / FADE_PX))
  return { opacity: 0.55 * (1 - k), scale: 1 - 0.5 * k }
}

// Soft radial falloff in alpha (black), 1 at the centre to 0 at the rim.
function blobTexture(size = 64): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2
    const a = Math.min(1, Math.max(0, 1 - d) * 1.8) ** 1.5 // solid core, soft rim
    data.set([0, 0, 0, Math.round(a * 255)], (y * size + x) * 4)
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

// A soft dark disc under each fighter on the nearest platform top, shrinking and fading with height.
export function createContactShadows(r: { world: THREE.Group }, stage: Stage): View3D {
  const map = blobTexture()
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const discs: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = []
  return {
    update(s: GameState) {
      s.players.forEach((p, i) => {
        if (!discs[i]) {
          discs[i] = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
          discs[i].renderOrder = 1
          r.world.add(discs[i])
        }
        const d = discs[i]
        const pl = p.status === 'dead' || p.respawn > 0 ? null : nearestPlatformBelow(stage, p.x, p.y)
        const look = pl ? shadowLook(toPx(pl.top) - toPx(p.y)) : null
        d.visible = !!look && look.opacity > 0
        if (!look || !pl) return
        const w = toPx(charDefOf(p.charId).stats.width) * 2 * look.scale
        d.scale.set(w, 1, w) // round, so it shows in front of the body at this low camera pitch
        d.position.set(toPx(p.x), -toPx(pl.top) + 0.5, 0)
        d.material.opacity = look.opacity
      })
    },
    dispose() {
      for (const d of discs) { r.world.remove(d); d.material.dispose() }
      geo.dispose(); map.dispose()
    },
  }
}
