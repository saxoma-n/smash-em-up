import * as THREE from 'three'
import { expect, test } from 'vitest'
import { withRim } from '../src/render3d/rim'
import { nearestPlatformBelow, shadowLook } from '../src/render3d/shadow'
import { createStage3D } from '../src/render3d/stage3d'
import { binaryScreen, brushedMetal, scuffedLeather, stone, wovenFabric } from '../src/render3d/textures'
import { toFixed, toPx } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'

const f = toFixed

test('textures are deterministic and sized', () => {
  for (const make of [brushedMetal, stone, wovenFabric, scuffedLeather]) {
    const a = make(32), b = make(32)
    for (const k of ['map', 'normalMap', 'roughnessMap'] as const) {
      expect(a[k]).toBeInstanceOf(THREE.DataTexture)
      expect(a[k].image.width).toBe(32)
      expect(a[k].image.height).toBe(32)
      expect((a[k].image.data as Uint8Array).length).toBe(32 * 32 * 4)
      expect(Array.from(a[k].image.data as Uint8Array)).toEqual(Array.from(b[k].image.data as Uint8Array))
    }
  }
  const s1 = binaryScreen(32, 0), s2 = binaryScreen(32, 3)
  expect(Array.from(s1.image.data as Uint8Array)).toEqual(Array.from(s2.image.data as Uint8Array))
  expect(s1.offset.y).not.toBe(s2.offset.y) // scrolls by offset, not by regenerating
})

test('nearestPlatformBelow picks the highest top below the feet, ignoring platforms the x is outside', () => {
  // Above the left soft platform (top -100) and the main stage (top 0): the soft one wins.
  expect(nearestPlatformBelow(MAIN_STAGE, f(-150), f(-150))).toEqual({ id: 1, top: f(-100) })
  // Standing exactly on it counts as below.
  expect(nearestPlatformBelow(MAIN_STAGE, f(-150), f(-100))).toEqual({ id: 1, top: f(-100) })
  // Under the soft platform: only the main stage is below.
  expect(nearestPlatformBelow(MAIN_STAGE, f(-150), f(-50))).toEqual({ id: 0, top: 0 })
  // Centre, above the top platform.
  expect(nearestPlatformBelow(MAIN_STAGE, 0, f(-300))).toEqual({ id: 3, top: f(-190) })
  // Off stage: nothing.
  expect(nearestPlatformBelow(MAIN_STAGE, f(-500), f(-50))).toBeNull()
  expect(nearestPlatformBelow(MAIN_STAGE, 0, f(10))).toBeNull()
})

test('shadow opacity falls off with height', () => {
  expect(shadowLook(0).opacity).toBeCloseTo(0.55)
  expect(shadowLook(220).opacity).toBe(0)
  expect(shadowLook(400).opacity).toBe(0)
  let prev = shadowLook(0)
  for (let h = 20; h <= 220; h += 20) {
    const cur = shadowLook(h)
    expect(cur.opacity).toBeLessThan(prev.opacity)
    expect(cur.scale).toBeLessThan(prev.scale)
    expect(cur.scale).toBeGreaterThan(0)
    prev = cur
  }
})

test('createStage3D builds one mesh group per platform at the platform\'s world position and depth', () => {
  const r = { world: new THREE.Group(), scene: new THREE.Scene(), stage: MAIN_STAGE }
  const v = createStage3D(r, MAIN_STAGE)
  const groups = r.world.children
  expect(groups).toHaveLength(MAIN_STAGE.platforms.length)
  MAIN_STAGE.platforms.forEach((pl, i) => {
    const g = groups[i]
    expect(g).toBeInstanceOf(THREE.Group)
    expect(g.position.x).toBeCloseTo((toPx(pl.x1) + toPx(pl.x2)) / 2)
    expect(g.position.y).toBeCloseTo(-toPx(pl.y))
    expect(g.position.z).toBe(0)
    const slab = g.getObjectByName('slab') as THREE.Mesh
    const box = new THREE.Box3().setFromObject(slab)
    expect(box.max.y - box.min.y).toBeCloseTo(pl.depth > 0 ? toPx(pl.depth) : 6)
    expect(box.max.z - box.min.z).toBeCloseTo(pl.depth > 0 ? 120 : 60)
    expect(box.max.x - box.min.x).toBeCloseTo(toPx(pl.x2 - pl.x1))
    expect(slab.receiveShadow).toBe(true)
  })
  v.dispose()
  expect(r.world.children).toHaveLength(0)
})

test('withRim keeps the material type and sets a cache key', () => {
  const m = new THREE.MeshPhysicalMaterial({ color: 'red' })
  const out = withRim(m, '#88ccff')
  expect(out).toBe(m)
  expect(out).toBeInstanceOf(THREE.MeshPhysicalMaterial)
  expect(out.customProgramCacheKey()).toBe('rim')
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms
  out.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer)
  expect(shader.fragmentShader).toContain('rimColor')
  expect(shader.uniforms.rimPower.value).toBe(2.5)
})
