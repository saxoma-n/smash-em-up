import * as THREE from 'three'
import { toPx } from '../../sim/fixed'
import { projectileStats } from '../../sim/projectiles'
import type { GameState } from '../../sim/types'
import { toWorld } from '../coords'
import { charDefOf } from '../defs'
import type { View3D } from '../view'
import type { FxLedger } from './ledger'
import { makeCodeBall } from './moves'
import { hash, Particles } from './pool'

// Ekansh's other shots by their move: packets as glowing data cubes, the forward-air spark as cursor arrows.
const CUBES = new Set(['sspecial', 'sspecialSmash'])

interface Slot { g: THREE.Group; ball: ReturnType<typeof makeCodeBall>; cube: THREE.Mesh; arrows: THREE.Group; orb: THREE.Mesh; hex: THREE.Mesh }

// Projectiles in flight, one pooled slot per array index (MAX_PROJECTILES): the Compile Blast as the
// code ball at its projectileStats size, packets as data cubes trailing bits, the forward-air spark
// as cursor-arrow shards, other characters' shots as a glowing sphere in their colour. A reflected
// shot wears a spinning hex glint.
export function createProjectiles(r: { fx: THREE.Group }, ledger: FxLedger): View3D & { fadeAfter(frame: number): void } {
  const slots: Slot[] = []
  const cubeGeo = new THREE.BoxGeometry(1, 1, 1), arrowGeo = new THREE.ConeGeometry(0.35, 1, 3), orbGeo = new THREE.SphereGeometry(0.5, 24, 16)
  const hexGeo = new THREE.TorusGeometry(0.75, 0.05, 4, 6)
  const cubeMat = new THREE.MeshStandardMaterial({ color: '#0b1a24', emissive: '#4df3ff', emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.4 })
  const arrowMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#c9b8ff', emissiveIntensity: 1.4, roughness: 0.3 })
  const hexMat = new THREE.MeshBasicMaterial({ color: '#66f0ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  const bits = new Particles(new THREE.BoxGeometry(1, 1, 1), 200)
  r.fx.add(bits.batch.mesh)
  const orbMats = new Map<string, THREE.MeshStandardMaterial>()
  const orbMat = (c: string) => orbMats.get(c) ?? orbMats.set(c, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2, roughness: 0.4 })).get(c)!
  const slot = (i: number): Slot => {
    if (slots[i]) return slots[i]
    const ball = makeCodeBall(), cube = new THREE.Mesh(cubeGeo, cubeMat), arrows = new THREE.Group(), orb = new THREE.Mesh(orbGeo), hex = new THREE.Mesh(hexGeo, hexMat)
    for (let k = 0; k < 3; k++) {
      const a = new THREE.Mesh(arrowGeo, arrowMat)
      a.rotation.z = -Math.PI / 2 // cone tip along +x
      a.position.set(-k * 0.45, (k - 1) * 0.42, (k - 1) * 0.2)
      a.scale.setScalar(1 - k * 0.15)
      arrows.add(a)
    }
    const g = new THREE.Group()
    g.add(ball.group, cube, arrows, orb, hex)
    r.fx.add(g)
    return (slots[i] = { g, ball, cube, arrows, orb, hex })
  }
  let lastT = -1
  return {
    update(s: GameState, t: number) {
      const dt = lastT < 0 ? 1 : Math.min(4, (t - lastT) * 60)
      lastT = t
      s.projectiles.forEach((pr, i) => {
        const def = charDefOf(pr.charId), pd = def.projectiles![pr.kind]
        const st = projectileStats(pd, pr)
        const w = toWorld(pr.x, pr.y), sw = toPx(st.w), sh = toPx(st.h)
        const sl = slot(i)
        sl.g.visible = true
        sl.g.position.set(w.x, w.y, 0)
        const isBall = !!pd.full && !!def.moves.nspecial?.chargeSpecial
        const isCube = !isBall && def.id === 'ekansh' && CUBES.has(pd.move)
        const isArrow = !isBall && def.id === 'ekansh' && pd.move === 'fair'
        sl.ball.group.visible = isBall
        sl.cube.visible = isCube
        sl.arrows.visible = isArrow
        sl.orb.visible = !isBall && !isCube && !isArrow
        sl.hex.visible = pr.reflected > 0
        const dir = pr.vx < 0 ? -1 : 1
        if (isBall) sl.ball.set(sw, pr.power, 1, t)
        if (isCube) {
          sl.cube.scale.set(sw * 0.8, sh * 0.8, sh * 0.8)
          sl.cube.rotation.set(t * 3, t * 2, 0)
          if (ledger.once(s.frame, `bits:${i}`)) {
            for (let k = 0; k < 2; k++) bits.spawn({ x: w.x - dir * sw * 0.5, y: w.y + (hash(s.frame + k) - 0.5) * sh, z: (hash(k * 5 + s.frame) - 0.5) * 10, vx: -toPx(pr.vx) * 0.2, life: 18, size: 2.2, c0: '#ffffff', c1: '#4df3ff', frame: s.frame })
          }
        }
        if (isArrow) { sl.arrows.scale.set(dir * sw * 0.55, sh * 0.6, sh * 0.6) }
        if (sl.orb.visible) { sl.orb.material = orbMat(def.color); sl.orb.scale.setScalar(sw) }
        if (pr.reflected > 0) { sl.hex.scale.setScalar(Math.max(sw, sh)); sl.hex.rotation.set(0, t * 4, t * 2) }
      })
      for (let i = s.projectiles.length; i < slots.length; i++) slots[i].g.visible = false
      bits.update(dt)
    },
    fadeAfter(frame) { bits.fadeAfter(frame) },
    dispose() {
      for (const sl of slots) { r.fx.remove(sl.g); sl.ball.dispose() }
      for (const x of [cubeGeo, arrowGeo, orbGeo, hexGeo, cubeMat, arrowMat, hexMat, ...orbMats.values()]) x.dispose()
      r.fx.remove(bits.batch.mesh); bits.dispose()
    },
  }
}
