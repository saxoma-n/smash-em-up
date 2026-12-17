import * as THREE from 'three'
import { toPx } from '../sim/fixed'
import type { Stage } from '../sim/stage'
import { brushedMetal, stone } from './textures'
import type { View3D } from './view'

const MAIN_Z = 120, SOFT_Z = 60, SOFT_H = 6, TEX_PX = 128

// Box UVs scaled to world size (one texture tile per TEX_PX units) so faces don't stretch.
function boxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]] // +x -x +y -y +z -z
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = dims[Math.floor(i / 4)]
    uv.setXY(i, (uv.getX(i) * a) / TEX_PX, (uv.getY(i) * b) / TEX_PX)
  }
  return g
}

// Rough tapered rock hanging under the main slab (it floats): a jittered low-poly cone.
function rockGeo(w: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(w / 2 - 10, 24, 150, 10, 4).toNonIndexed()
  const p = g.attributes.position
  const jitter = (x: number, y: number, z: number) => Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453 % 1
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    if (y > 74) continue // the top rim stays flush with the slab
    const k = 1 + jitter(Math.round(x), Math.round(y), Math.round(z)) * 0.12
    p.setXYZ(i, x * k, y, z * k)
  }
  g.scale(1, 1, MAIN_Z / w)
  g.computeVertexNormals()
  return g
}

// The arena: a stone slab with a brushed-metal trim band and glowing lamp strips on the main
// platform, and thin metal-trimmed stone plates for the soft platforms. One group per platform,
// positioned at the platform's top centre.
export function createStage3D(r: { world: THREE.Group }, stage: Stage): View3D {
  const st = stone(256), mt = brushedMetal(256)
  const stoneMat = new THREE.MeshStandardMaterial({ ...st, color: '#d8cfc4', roughness: 1, metalness: 0 })
  stoneMat.normalScale.set(1.4, 1.4)
  const rockMat = new THREE.MeshStandardMaterial({ ...st, color: '#8f857c', roughness: 1, flatShading: true })
  const metalMat = new THREE.MeshStandardMaterial({ ...mt, color: '#b9c2cf', roughness: 1, metalness: 0.9 })
  metalMat.normalScale.set(0.3, 0.3) // full-strength streaks sparkle under the environment map
  const lampMat = new THREE.MeshStandardMaterial({ color: '#103038', emissive: '#5fe3ff', emissiveIntensity: 3.2, roughness: 0.3 })
  const groups: THREE.Group[] = []
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number, name = '') => {
    const m = new THREE.Mesh(geo, mat)
    m.position.y = y
    m.name = name
    m.castShadow = m.receiveShadow = true
    return m
  }
  for (const pl of stage.platforms) {
    const w = toPx(pl.x2 - pl.x1)
    const g = new THREE.Group()
    g.position.set(toPx(pl.x1) + w / 2, -toPx(pl.y), 0)
    if (pl.depth > 0) {
      const d = toPx(pl.depth)
      g.add(mesh(boxGeo(w, d, MAIN_Z), stoneMat, -d / 2, 'slab'))
      g.add(mesh(boxGeo(w + 8, 12, MAIN_Z + 8), metalMat, -9)) // trim band just under the lip, top stays stone
      g.add(mesh(boxGeo(w + 4, 6, MAIN_Z + 4), metalMat, -d + 3)) // base band
      g.add(mesh(rockGeo(w), rockMat, -d - 75))
      for (let i = 0; i < 5; i++) { // lamp strips on the front face
        const lamp = new THREE.Mesh(boxGeo(w / 9, 3, 2), lampMat)
        lamp.position.set((i - 2) * (w / 5), -d * 0.55, MAIN_Z / 2 + 1)
        g.add(lamp)
      }
    } else {
      g.add(mesh(boxGeo(w, SOFT_H, SOFT_Z), stoneMat, -SOFT_H / 2, 'slab'))
      g.add(mesh(boxGeo(w + 4, 3, SOFT_Z + 4), metalMat, -SOFT_H + 1.5))
      const edge = new THREE.Mesh(boxGeo(w * 0.7, 1, 1), lampMat)
      edge.position.set(0, -SOFT_H + 1.5, SOFT_Z / 2 + 2.5)
      g.add(edge)
    }
    groups.push(g)
    r.world.add(g)
  }
  return {
    update() {},
    dispose() {
      for (const g of groups) {
        r.world.remove(g)
        g.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
      }
      for (const m of [stoneMat, rockMat, metalMat, lampMat]) m.dispose()
      for (const t of [...Object.values(st), ...Object.values(mt)]) t.dispose()
    },
  }
}
