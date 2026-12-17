import * as THREE from 'three'

// Shared effect plumbing: procedural DataTextures, an instanced batch with per-instance alpha, and a
// pooled particle list drawn through one batch. All effects are pooled: no per-frame allocation of
// meshes or materials.

const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
export { hash }

function dataTex(size: number, px: (x: number, y: number) => [number, number, number, number]): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = px(x, y), i = (y * size + x) * 4
    for (let c = 0; c < 4; c++) d[i + c] = Math.round(Math.max(0, Math.min(1, v[c])) * 255)
  }
  const t = new THREE.DataTexture(d, size, size)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

// A soft round blob (white, alpha falls off smoothly to 0 at the rim): puffs, smoke, glows.
export const softDisc = (size = 64) => dataTex(size, (x, y) => {
  const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2)
  const a = Math.max(0, 1 - r) ** 1.6
  return [1, 1, 1, a]
})

// Lines of green "code" on black: dashes of glyph blocks of random length per row. Repeats in both axes.
export const codeLines = (size = 64) => dataTex(size, (x, y) => {
  const row = Math.floor(y / 4), inRow = y % 4 < 2
  const indent = Math.floor(hash(row) * 4) * 4, len = 12 + Math.floor(hash(row + 50) * 40)
  const glyph = x >= indent && x < indent + len && hash(row * 64 + Math.floor(x / 3)) > 0.2 && x % 3 !== 2
  return glyph && inRow ? [0.25, 1, 0.45, 1] : [0, 0, 0, 1]
})

// Hexagon cell edges (white, alpha on the edges only), for reflector barriers.
export const hexEdges = (size = 64) => dataTex(size, (x, y) => {
  const s = 8, u = x / s, v = y / s / 0.866
  // Distance to the nearest hex centre on a staggered grid, compared against the hex's inner radius.
  let best = 9
  for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++) for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) {
    const cx = i + (j % 2 ? 0.5 : 0), dx = Math.abs(u - cx), dy = Math.abs(v - j) * 0.866
    best = Math.min(best, Math.max(dx, dx * 0.5 + dy * 0.866))
  }
  const a = best > 0.42 ? 1 : best > 0.36 ? 0.35 : 0.06
  return [1, 1, 1, a]
})

// Jagged crack lines (white on transparent) for the shield: a few random walks from random seeds.
export const cracks = (size = 128) => {
  const a = new Float32Array(size * size)
  for (let k = 0; k < 9; k++) {
    let x = hash(k) * size, y = hash(k + 9) * size, ang = hash(k + 19) * Math.PI * 2
    for (let st = 0; st < 70; st++) {
      ang += (hash(k * 100 + st) - 0.5) * 1.1
      x += Math.cos(ang); y += Math.sin(ang)
      const xi = ((Math.floor(x) % size) + size) % size, yi = ((Math.floor(y) % size) + size) % size
      a[yi * size + xi] = 1
      a[yi * size + ((xi + 1) % size)] = Math.max(a[yi * size + ((xi + 1) % size)], 0.5)
    }
  }
  return dataTex(size, (x, y) => [1, 1, 1, a[y * size + x]])
}

const tmp = new THREE.Object3D()
const col = new THREE.Color()

// One InstancedMesh refilled every rendered frame: begin(), add() per instance, end().
// Each instance has a colour and an alpha (an extra instanced attribute patched into the shader).
export class Batch {
  mesh: THREE.InstancedMesh
  private alpha: THREE.InstancedBufferAttribute
  private n = 0
  constructor(geo: THREE.BufferGeometry, max: number, opts: { map?: THREE.Texture; additive?: boolean } = {}) {
    const mat = new THREE.MeshBasicMaterial({
      map: opts.map ?? null, transparent: true, depthWrite: false,
      blending: opts.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending, toneMapped: false,
    })
    mat.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute float aAlpha;\nvarying float vAlpha;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;')
      sh.fragmentShader = 'varying float vAlpha;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= vAlpha;')
    }
    mat.customProgramCacheKey = () => 'fx-alpha'
    this.mesh = new THREE.InstancedMesh(geo, mat, max)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.setColorAt(0, col.set(0xffffff))
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(max), 1)
    this.alpha.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('aAlpha', this.alpha)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
  }
  begin(): void { this.n = 0 }
  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, rotZ: number, color: THREE.ColorRepresentation, alpha: number, rotX = 0): void {
    if (this.n >= this.mesh.instanceMatrix.count || alpha <= 0.004) return
    tmp.position.set(x, y, z)
    tmp.rotation.set(rotX, 0, rotZ)
    tmp.scale.set(sx, sy, sz)
    tmp.updateMatrix()
    this.mesh.setMatrixAt(this.n, tmp.matrix)
    this.mesh.setColorAt(this.n, col.set(color))
    this.alpha.setX(this.n, alpha)
    this.n++
  }
  end(): void {
    this.mesh.count = this.n
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    this.alpha.needsUpdate = true
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose() }
}

// A particle: position and velocity in world units (per 60 Hz frame), age/life in frames. Size grows
// by `grow` over its life; colour runs c0 -> c1 -> (fades out). stretch > 0 lengthens it along its
// velocity (streaks). frame = the sim frame that spawned it (rollback fade); owner = the player it belongs to.
export interface Particle {
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  age: number; life: number; size: number; grow: number; drag: number; gravity: number
  c0: string; c1: string; alpha: number; rot: number; spin: number; stretch: number
  frame: number; owner: number
  thick?: number // set: a bar `size` long and `thick` thick at rot (lightning)
}

const c0 = new THREE.Color(), c1 = new THREE.Color()
export class Particles {
  batch: Batch
  list: Particle[] = []
  constructor(geo: THREE.BufferGeometry, private max: number, opts: { map?: THREE.Texture; additive?: boolean } = {}) {
    this.batch = new Batch(geo, max, opts)
  }
  spawn(p: Partial<Particle> & Pick<Particle, 'x' | 'y'>): void {
    if (this.list.length >= this.max) this.list.shift() // drop the oldest
    this.list.push({ z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 20, size: 4, grow: 0, drag: 1, gravity: 0, c0: '#ffffff', c1: '#ffffff', alpha: 1, rot: 0, spin: 0, stretch: 0, frame: 0, owner: -1, ...p })
  }
  // Rollback: what frames after `frame` spawned fades out within 6 frames.
  fadeAfter(frame: number): void { for (const p of this.list) if (p.frame > frame) p.life = Math.min(p.life, p.age + 6) }
  dropOwner(id: number): void { this.list = this.list.filter(p => p.owner !== id) }
  update(dt: number): void {
    this.list = this.list.filter(p => (p.age += dt) < p.life)
    this.batch.begin()
    for (const p of this.list) {
      const d = p.drag ** dt
      p.vx *= d; p.vy = p.vy * d - p.gravity * dt; p.vz *= d
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      p.rot += p.spin * dt
      const k = p.age / p.life, s = p.size * (1 + p.grow * k)
      c0.set(p.c0).lerp(c1.set(p.c1), Math.min(1, k * 1.5))
      const a = p.alpha * (1 - k)
      if (p.stretch > 0) {
        const sp = Math.hypot(p.vx, p.vy)
        this.batch.add(p.x, p.y, p.z, s * (1 + sp * p.stretch), s * 0.35, s * 0.35, Math.atan2(p.vy, p.vx), c0, a)
      } else if (p.thick) this.batch.add(p.x, p.y, p.z, s, p.thick, p.thick, p.rot, c0, a)
      else this.batch.add(p.x, p.y, p.z, s, s, s, p.rot, c0, a)
    }
    this.batch.end()
  }
  dispose(): void { this.batch.dispose() }
}
