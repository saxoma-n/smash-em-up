import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import type { Renderer3D } from './renderer'
import type { View3D } from './view'

const FOG = '#2a2f55'
const BLUR_RADIUS = 1.6 // texels at half resolution, per pass

// Seeded [0,1) for stable layouts.
const rnd = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }

// Vertical gradient DataTexture: stops are [v, sRGB hex]; v = 0 bottom, 1 top. a = alpha per stop.
function gradient(stops: [number, string, number?][], h = 128): THREE.DataTexture {
  const data = new Uint8Array(h * 4)
  const c = new THREE.Color(), c2 = new THREE.Color()
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1)
    let i = 0
    while (i < stops.length - 2 && v > stops[i + 1][0]) i++
    const [v0, h0, a0 = 1] = stops[i], [v1, h1, a1 = 1] = stops[i + 1]
    const k = Math.min(1, Math.max(0, (v - v0) / (v1 - v0)))
    c.set(h0).lerp(c2.set(h1), k) // lerped in linear, stored as sRGB bytes
    c.convertLinearToSRGB()
    data.set([c.r * 255, c.g * 255, c.b * 255, (a0 + (a1 - a0) * k) * 255].map(Math.round), y * 4)
  }
  const t = new THREE.DataTexture(data, 1, h, THREE.RGBAFormat)
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

// A ridge line extruded with real depth (not a flat cutout).
function hillGeo(seed: number, halfW: number, baseY: number, amp: number): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(-halfW, baseY)
  const n = 48
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const y = amp * (0.55 * Math.sin(u * 7 + seed) + 0.3 * Math.sin(u * 17 + seed * 2.3) + 0.15 * (rnd(i, seed) - 0.5) + 0.4)
    shape.lineTo(-halfW + u * 2 * halfW, y)
  }
  shape.lineTo(halfW, baseY)
  return new THREE.ExtrudeGeometry(shape, { depth: 80, bevelEnabled: false, curveSegments: 1 })
}

// Floating rock island: a jittered faceted boulder over a hanging cone.
function islandGeo(seed: number, size: number): THREE.BufferGeometry {
  const top = new THREE.IcosahedronGeometry(size, 1).toNonIndexed()
  top.scale(1.6, 0.55, 1.1)
  const p = top.attributes.position
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (rnd(Math.round(p.getX(i)) + Math.round(p.getY(i)) * 7 + Math.round(p.getZ(i)) * 13, seed) - 0.5) * 0.25
    p.setXYZ(i, p.getX(i) * k, Math.min(p.getY(i), size * 0.25) * k, p.getZ(i) * k)
  }
  const cone = new THREE.ConeGeometry(size * 1.1, size * 1.6, 7).toNonIndexed()
  cone.rotateX(Math.PI).translate(0, -size * 0.95, 0)
  const merged = new THREE.BufferGeometry()
  const pos = new Float32Array([...(top.attributes.position.array as Float32Array), ...(cone.attributes.position.array as Float32Array)])
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  merged.computeVertexNormals()
  top.dispose(); cone.dispose()
  return merged
}

const blurMat = new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv) * 0.2270270;
      c += (texture2D(tDiffuse, vUv + dir * 1.3846154) + texture2D(tDiffuse, vUv - dir * 1.3846154)) * 0.3162162;
      c += (texture2D(tDiffuse, vUv + dir * 3.2307692) + texture2D(tDiffuse, vUv - dir * 3.2307692)) * 0.0702703;
      gl_FragColor = c;
    }`,
  depthTest: false, depthWrite: false,
})

// Dusk sky, layered hills, floating rock islands, haze and cloud wisps in their own scene, seen
// through the main camera (so it parallaxes), rendered at half resolution, blurred twice (H, V)
// and set as the main scene's background. Add it before other views so it draws first.
export function createBackdrop(r: Pick<Renderer3D, 'scene' | 'camera' | 'renderer'>): View3D {
  const bg = new THREE.Scene()
  const sky = gradient([[0, '#3a2a55'], [0.38, '#e0875a'], [0.5, '#b0607a'], [0.7, '#3b3a72'], [1, '#141838']])
  bg.background = sky
  bg.fog = new THREE.Fog(FOG, 1600, 4200)
  const sun = new THREE.DirectionalLight('#ff9a5c', 1.6)
  sun.position.set(-400, 260, -1800)
  const front = new THREE.DirectionalLight('#ffb08a', 0.9) // dusk glow on the camera-facing sides
  front.position.set(-600, 300, 900)
  bg.add(sun, front, new THREE.HemisphereLight('#c8a0ff', '#1a1030', 1.1))

  const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = []
  const add = <T extends THREE.Object3D>(o: T) => { bg.add(o); return o }
  // Hills: near to far, darker and taller further back.
  const hillLayers: [number, string, number, number][] = [[-700, '#3b2f52', -160, 180], [-1000, '#2e2a50', -60, 260], [-1400, '#26264a', 40, 360]]
  hillLayers.forEach(([z, color, y, amp], i) => {
    const g = hillGeo(i * 3.1 + 1, 4200, -2400, amp)
    const m = new THREE.MeshStandardMaterial({ color, roughness: 1 })
    geos.push(g); mats.push(m)
    add(new THREE.Mesh(g, m)).position.set(0, y, z)
  })
  // Floating islands between the hill layers.
  const rockMat = new THREE.MeshStandardMaterial({ color: '#6d5e6a', roughness: 0.95, flatShading: true })
  mats.push(rockMat)
  const islands = [[-950, 280, -800, 60], [760, 420, -950, 80], [1650, 160, -1250, 110], [-1800, 520, -1350, 120], [150, 640, -1300, 50]].map(([x, y, z, s], i) => {
    const g = islandGeo(i + 1, s)
    geos.push(g)
    const m = add(new THREE.Mesh(g, rockMat))
    m.position.set(x, y, z)
    m.rotation.y = rnd(i, 9) * Math.PI
    return { m, y }
  })
  // Haze planes: warm-violet glow fading upward, between layers.
  const hazeTex = gradient([[0, '#c07a8a', 0.9], [0.5, '#9a6a90', 0.35], [1, '#7a6aa0', 0]], 64)
  for (const [z, y] of [[-850, -200], [-1200, -50]]) {
    const m = new THREE.MeshBasicMaterial({ map: hazeTex, transparent: true, depthWrite: false, opacity: 0.55, fog: false })
    mats.push(m)
    const g = new THREE.PlaneGeometry(9000, 1400)
    geos.push(g)
    add(new THREE.Mesh(g, m)).position.set(0, y, z)
  }
  // Cloud wisps: soft flattened ellipsoids drifting sideways.
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffd0c0', emissive: '#40284a', roughness: 1, transparent: true, opacity: 0.35, depthWrite: false })
  const cloudGeo = new THREE.SphereGeometry(1, 16, 8)
  mats.push(cloudMat); geos.push(cloudGeo)
  const clouds = Array.from({ length: 7 }, (_, i) => {
    const m = add(new THREE.Mesh(cloudGeo, cloudMat))
    const s = 120 + rnd(i, 3) * 160
    m.scale.set(s * 2.6, s * 0.22, s * 0.6)
    m.position.set(0, 500 + rnd(i, 4) * 500, -650 - rnd(i, 5) * 700)
    return { m, x0: (rnd(i, 6) - 0.5) * 6000, speed: 8 + rnd(i, 7) * 14 }
  })

  const opts = { type: THREE.HalfFloatType, depthBuffer: true }
  const rtA = new THREE.WebGLRenderTarget(1, 1, opts), rtB = new THREE.WebGLRenderTarget(1, 1, { ...opts, depthBuffer: false })
  const quad = new FullScreenQuad(blurMat)
  const size = new THREE.Vector2()
  const blur = (from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, dx: number, dy: number) => {
    blurMat.uniforms.tDiffuse.value = from.texture
    blurMat.uniforms.dir.value.set(dx, dy)
    r.renderer.setRenderTarget(to)
    quad.render(r.renderer)
  }
  return {
    update(_s, t) {
      for (const { m, y } of islands) m.position.y = y + Math.sin(t * 0.4 + m.position.x) * 12
      for (const c of clouds) c.m.position.x = ((c.x0 + t * c.speed + 3000) % 6000) - 3000
      r.renderer.getDrawingBufferSize(size)
      const w = Math.max(1, Math.round(size.x / 2)), h = Math.max(1, Math.round(size.y / 2))
      rtA.setSize(w, h); rtB.setSize(w, h)
      const prev = r.renderer.getRenderTarget()
      r.renderer.setRenderTarget(rtA)
      r.renderer.render(bg, r.camera)
      blur(rtA, rtB, BLUR_RADIUS / w, 0)
      blur(rtB, rtA, 0, BLUR_RADIUS / h)
      r.renderer.setRenderTarget(prev)
      r.scene.background = rtA.texture
    },
    dispose() {
      if (r.scene.background === rtA.texture) r.scene.background = null
      for (const g of geos) g.dispose()
      for (const m of mats) m.dispose()
      sky.dispose(); hazeTex.dispose(); rtA.dispose(); rtB.dispose(); quad.dispose()
    },
  }
}
