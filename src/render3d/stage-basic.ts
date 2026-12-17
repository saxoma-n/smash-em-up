import * as THREE from 'three'
import { toPx } from '../sim/fixed'
import type { Renderer3D } from './renderer'
import type { View3D } from './view'

// shortcut: placeholder grey stage and plain lights so the 3D switch is usable; Task 3 (stage3d.ts) replaces it.
export function createBasicStage(r: Pick<Renderer3D, 'world' | 'scene' | 'stage'>): View3D {
  const mat = new THREE.MeshStandardMaterial({ color: '#8a8f9c', roughness: 0.7 })
  const meshes: THREE.Mesh[] = []
  for (const pl of r.stage.platforms) {
    const w = toPx(pl.x2 - pl.x1), h = pl.depth > 0 ? toPx(pl.depth) : 6
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, pl.depth > 0 ? 120 : 60), mat)
    m.position.set(toPx(pl.x1) + w / 2, -toPx(pl.y) - h / 2, 0)
    m.receiveShadow = true
    meshes.push(m)
    r.world.add(m)
  }
  const sun = new THREE.DirectionalLight('#ffffff', 2)
  sun.position.set(-300, 500, 400)
  const amb = new THREE.AmbientLight('#8090c0', 0.8)
  r.scene.add(sun, amb)
  return { update() {}, dispose() { for (const m of meshes) r.world.remove(m); r.scene.remove(sun, amb) } }
}
