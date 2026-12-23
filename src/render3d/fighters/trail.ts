import * as THREE from 'three'

const HALF_WIDTH = 3.5

// An additive ribbon through the last maxPoints positions (world units), widest at the newest point and
// fading to black (invisible under additive blending) at the oldest. push(..., false) clears it (move over,
// KO'd or respawning), so a new trail never joins the old one.
export function createTrail(maxPoints = 8): { push(x: number, y: number, z: number, alive: boolean): void; mesh: THREE.Mesh } {
  const pts: THREE.Vector3[] = []
  const pos = new Float32Array(maxPoints * 2 * 3), col = new Float32Array(maxPoints * 2 * 3)
  const index: number[] = []
  for (let i = 0; i < maxPoints - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setIndex(index)
  geo.setDrawRange(0, 0)
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.visible = false
  return {
    mesh,
    push(x, y, z, alive) {
      if (!alive) { pts.length = 0; geo.setDrawRange(0, 0); mesh.visible = false; return }
      const last = pts[pts.length - 1]
      if (last && last.distanceToSquared(new THREE.Vector3(x, y, z)) < 0.01) return // frozen (hitlag): keep the ribbon
      pts.push(new THREE.Vector3(x, y, z))
      if (pts.length > maxPoints) pts.shift()
      const n = pts.length
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1
        const k = (i + 1) / n // 0 oldest .. 1 newest
        const w = HALF_WIDTH * k
        const nx = (-dy / len) * w, ny = (dx / len) * w
        pos.set([pts[i].x + nx, pts[i].y + ny, pts[i].z, pts[i].x - nx, pts[i].y - ny, pts[i].z], i * 6)
        col.set([k, k, k, k * k, k * k, k * k], i * 6)
      }
      geo.attributes.position.needsUpdate = true
      geo.attributes.color.needsUpdate = true
      geo.setDrawRange(0, Math.max(0, n - 1) * 6)
      mesh.visible = n > 1
    },
  }
}
