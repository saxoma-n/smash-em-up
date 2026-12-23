import * as THREE from 'three'

// Procedural PBR textures: DataTextures from seeded integer noise (no canvas, so they build
// headless and rebuild with a lost WebGL context). Same size -> same bytes.

export interface PbrMaps { map: THREE.DataTexture; normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture }

// Integer hash -> [0, 1).
function hash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2246822519)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// Tileable value noise with `cells` cells across the texture.
function noise(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells, y = v * cells
  const xi = Math.floor(x), yi = Math.floor(y)
  const fx = x - xi, fy = y - yi
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const g = (a: number, b: number) => hash(((a % cells) + cells) % cells, ((b % cells) + cells) % cells, seed)
  const top = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * sx
  const bot = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * sx
  return top + (bot - top) * sy
}

function fbm(u: number, v: number, cells: number, seed: number, octaves = 4): number {
  let sum = 0, amp = 0.5, norm = 0
  for (let o = 0; o < octaves; o++) { sum += noise(u, v, cells << o, seed + o) * amp; norm += amp; amp *= 0.5 }
  return sum / norm
}

function tex(size: number, data: Uint8Array, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

// Builds albedo, a normal map from a height field and a roughness map. height/rough in [0,1];
// color returns sRGB bytes.
function pbr(size: number, height: (u: number, v: number) => number, color: (u: number, v: number, h: number) => [number, number, number], rough: (u: number, v: number, h: number) => number, bump: number): PbrMaps {
  const hs = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) hs[y * size + x] = height(x / size, y / size)
  const map = new Uint8Array(size * size * 4), nrm = new Uint8Array(size * size * 4), rgh = new Uint8Array(size * size * 4)
  const at = (x: number, y: number) => hs[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, u = x / size, v = y / size, h = hs[y * size + x]
    const [r, g, b] = color(u, v, h)
    map.set([r, g, b, 255], i)
    const dx = (at(x + 1, y) - at(x - 1, y)) * bump, dy = (at(x, y + 1) - at(x, y - 1)) * bump
    const len = Math.hypot(dx, dy, 1)
    nrm.set([Math.round((-dx / len * 0.5 + 0.5) * 255), Math.round((dy / len * 0.5 + 0.5) * 255), Math.round((1 / len * 0.5 + 0.5) * 255), 255], i)
    const ro = Math.round(Math.min(1, Math.max(0, rough(u, v, h))) * 255)
    rgh.set([ro, ro, ro, 255], i) // roughness is read from G
  }
  return { map: tex(size, map, true), normalMap: tex(size, nrm, false), roughnessMap: tex(size, rgh, false) }
}

const mix = (a: number, b: number, k: number) => Math.round(a + (b - a) * k)

// Fine horizontal streaks with sparse scratches.
export function brushedMetal(size: number): PbrMaps {
  const streak = (u: number, v: number) => noise(u * 0.02, v, size / 2, 11) * 0.7 + noise(u, v, size / 4, 12) * 0.3
  return pbr(size, streak,
    (_u, _v, h) => [mix(150, 200, h), mix(155, 205, h), mix(165, 215, h)],
    (u, v, h) => 0.28 + h * 0.18 + (hash(Math.floor(u * size), Math.floor(v * size), 13) > 0.995 ? 0.3 : 0),
    3)
}

// Weathered slab stone: blotchy grain with cracks along cell borders, warm grey.
export function stone(size: number): PbrMaps {
  const height = (u: number, v: number) => {
    const n = fbm(u, v, 4, 21)
    const crack = Math.abs(noise(u, v, 6, 22) - 0.5) < 0.025 ? 0.35 : 0
    return Math.max(0, n - crack)
  }
  return pbr(size, height,
    (_u, _v, h) => [mix(78, 140, h), mix(74, 132, h), mix(76, 128, h)],
    (_u, _v, h) => 0.95 - h * 0.25,
    6)
}

// Over-under weave of two thread directions.
export function wovenFabric(size: number): PbrMaps {
  const threads = 16
  const height = (u: number, v: number) => {
    const cu = Math.floor(u * threads), cv = Math.floor(v * threads)
    const overU = (cu + cv) % 2 === 0
    const along = overU ? (v * threads) % 1 : (u * threads) % 1
    return (overU ? 0.6 : 0.4) * Math.sin(along * Math.PI) + noise(u, v, size / 2, 31) * 0.15
  }
  return pbr(size, height,
    (_u, _v, h) => [mix(170, 235, h), mix(170, 235, h), mix(170, 235, h)],
    () => 0.85,
    4)
}

// Pebbled grain with scuffs (lighter, smoother patches).
export function scuffedLeather(size: number): PbrMaps {
  const height = (u: number, v: number) => noise(u, v, size / 4, 41) * 0.7 + fbm(u, v, 4, 42) * 0.3
  return pbr(size, height,
    (u, v, h) => { const s = fbm(u, v, 3, 43) > 0.62 ? 30 : 0; return [mix(150, 200, h) + s, mix(150, 200, h) + s, mix(150, 200, h) + s] },
    (u, v) => (fbm(u, v, 3, 43) > 0.62 ? 0.45 : 0.7),
    5)
}

// Emissive scrolling binary code: columns of glyph-ish blocks. t only moves the offset.
export function binaryScreen(size: number, t: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  const cell = 4
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell)
    const lit = hash(cx, cy, 51) > 0.45 && x % cell !== 0 && y % cell !== 0
    const one = hash(cx, cy, 52) > 0.5 && x % cell === 2 // a "1" is a thin bar, a "0" a block
    const on = lit && (one || hash(cx, cy, 52) <= 0.5)
    const k = on ? 0.4 + hash(cx, 0, 53) * 0.6 : 0
    data.set([Math.round(40 * k), Math.round(255 * k), Math.round(120 * k), 255], (y * size + x) * 4)
  }
  const tx = tex(size, data, true)
  tx.magFilter = THREE.NearestFilter
  tx.offset.y = (t * 0.15) % 1
  return tx
}
