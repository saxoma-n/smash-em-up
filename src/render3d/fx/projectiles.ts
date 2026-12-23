import * as THREE from 'three'
import type { CharacterDef } from '../../characters/types'
import { toPx } from '../../sim/fixed'
import { ITEM_TABLET } from '../../sim/items'
import { projectileDefOf, projectileStats } from '../../sim/projectiles'
import type { GameState } from '../../sim/types'
import { toWorld } from '../coords'
import { charDefOf } from '../defs'
import type { View3D } from '../view'
import type { FxLedger } from './ledger'
import { makeHatMesh } from './marco'
import { makeCodeBall } from './moves'
import { codeLines, hash, Particles, softDisc } from './pool'
import { makeTabletMesh } from './prem'

// Ekansh's other shots by their move: packets as glowing data cubes, the forward-air spark as cursor arrows.
const CUBES = new Set(['sspecial', 'sspecialSmash'])
export type Look = 'codeBall' | 'cube' | 'arrow' | 'orb' | 'token' | 'paragraph' | 'dataOrb' | 'trap' | 'beam' | 'icon' | 'pillar' | 'tablet' | 'meatball' | 'hat'
const PREM_LOOKS: Look[] = ['token', 'paragraph', 'dataOrb', 'trap', 'beam', 'icon', 'pillar'] // by projectiles[] index
const MARCO_LOOKS: Look[] = ['meatball', 'hat']

// Pure: how a shot of `def` with this kind is drawn.
export function projectileLook(def: CharacterDef, kind: number): Look {
  if (kind === ITEM_TABLET) return 'tablet'
  if (def.id === 'prem') return PREM_LOOKS[kind] ?? 'orb'
  if (def.id === 'marco') return MARCO_LOOKS[kind] ?? 'orb'
  const pd = projectileDefOf(def, kind)
  if (pd.full && def.moves.nspecial?.chargeSpecial) return 'codeBall'
  if (def.id === 'ekansh' && CUBES.has(pd.move)) return 'cube'
  if (def.id === 'ekansh' && pd.move === 'fair') return 'arrow'
  return 'orb'
}

interface Slot { g: THREE.Group; looks: Partial<Record<Look, THREE.Object3D>>; ball?: ReturnType<typeof makeCodeBall>; owned: { dispose(): void }[]; hex: THREE.Mesh }

const scrolling = (rgb: [number, number, number], rx: number, ry: number) => {
  const t = codeLines(64, rgb)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(rx, ry)
  return t
}

// Projectiles in flight, one pooled slot per array index (MAX_PROJECTILES), each look built the first
// time its slot needs it: Ekansh's code ball / data cubes / cursor arrows; Prem's word spark, line of
// text, data orb, cross trap, full-stage text beam, red warning icon and glitching red code pillar;
// Marco's saucy meatball and spinning hat; the thrown tablet; others as a glowing sphere in their
// colour. A reflected shot wears a spinning hex glint.
export function createProjectiles(r: { fx: THREE.Group }, ledger: FxLedger): View3D {
  const slots: Slot[] = []
  const cubeGeo = new THREE.BoxGeometry(1, 1, 1), arrowGeo = new THREE.ConeGeometry(0.35, 1, 3), orbGeo = new THREE.SphereGeometry(0.5, 24, 16)
  const hexGeo = new THREE.TorusGeometry(0.75, 0.05, 4, 6), planeGeo = new THREE.PlaneGeometry(1, 1), ringGeo = new THREE.TorusGeometry(0.62, 0.035, 6, 32)
  const iconGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.28, 3).rotateX(-Math.PI / 2) // a triangle facing the camera, point up
  const meatGeo = new THREE.IcosahedronGeometry(0.5, 2), capGeo = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), discGeo = new THREE.CircleGeometry(0.5, 32).rotateX(-Math.PI / 2)
  const textTex = scrolling([1, 1, 1], 1, 1), beamTex = scrolling([1, 1, 1], 12, 1), pillarTex = scrolling([1, 1, 1], 1, 3), glowTex = softDisc(64)
  const add = (c: string, o: Partial<THREE.MeshBasicMaterialParameters> = {}) => new THREE.MeshBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, ...o })
  const M = {
    cube: new THREE.MeshStandardMaterial({ color: '#0b1a24', emissive: '#4df3ff', emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.4 }),
    arrow: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#c9b8ff', emissiveIntensity: 1.4, roughness: 0.3 }),
    hex: add('#66f0ff'),
    glyph: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffd9a8', emissiveIntensity: 2.2, roughness: 0.4 }),
    orbCore: new THREE.MeshStandardMaterial({ color: '#2a1408', emissive: '#ff9a4a', emissiveIntensity: 1.8, roughness: 0.2, transparent: true, opacity: 0.92 }),
    orbRing: add('#ffcf9a'),
    trap: add('#ff9a5a', { map: textTex, side: THREE.DoubleSide }),
    trapPanel: new THREE.MeshBasicMaterial({ color: '#1a0f0a', transparent: true, opacity: 0.6, depthWrite: false }),
    beamCore: add('#fff3e0'), beamText: add('#ffb27a', { map: beamTex }),
    icon: new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1a1a', emissiveIntensity: 1.4, roughness: 0.35 }),
    iconMark: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    pillar: add('#ff3030', { map: pillarTex }), pillarCore: add('#ff6060', { opacity: 0.35 }),
    meat: new THREE.MeshStandardMaterial({ color: '#6b3a22', roughness: 0.85 }), sauce: new THREE.MeshStandardMaterial({ color: '#b3201a', roughness: 0.3 }),
    blur: add('#ffffff', { opacity: 0.22, side: THREE.DoubleSide }),
  }
  const glowMats = new Map<string, THREE.MeshBasicMaterial>()
  const glow = (c: string, sx: number, sy: number, z = -2) => {
    const m = new THREE.Mesh(planeGeo, glowMats.get(c) ?? glowMats.set(c, add(c, { map: glowTex, opacity: 0.5 })).get(c)!)
    m.scale.set(sx, sy, 1); m.position.z = z
    return m
  }
  const orbMats = new Map<string, THREE.MeshStandardMaterial>()
  const orbMat = (c: string) => orbMats.get(c) ?? orbMats.set(c, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2, roughness: 0.4 })).get(c)!
  const bits = new Particles(new THREE.BoxGeometry(1, 1, 1), 300)
  const drips = new Particles(new THREE.SphereGeometry(0.5, 8, 6), 80, { additive: false })
  r.fx.add(bits.batch.mesh, drips.batch.mesh)

  // Every look is built at unit size (1 = the shot's box) and scaled per frame.
  const build = (sl: Slot, look: Look): THREE.Object3D => {
    const g = new THREE.Group(), mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m }
    switch (look) {
      case 'codeBall': { sl.ball = makeCodeBall(); return sl.ball.group }
      case 'cube': return new THREE.Mesh(cubeGeo, M.cube)
      case 'arrow':
        for (let k = 0; k < 3; k++) {
          const a = mesh(arrowGeo, M.arrow, -k * 0.45, (k - 1) * 0.42, (k - 1) * 0.2)
          a.rotation.z = -Math.PI / 2 // cone tip along +x
          a.scale.setScalar(1 - k * 0.15)
        }
        return g
      case 'orb': return new THREE.Mesh(orbGeo)
      case 'token': // one word: three glyph blocks
        for (let k = 0; k < 3; k++) mesh(cubeGeo, M.glyph, (k - 1) * 0.34, 0, 0).scale.set(0.26, 0.7 - k * 0.12, 0.5)
        g.add(glow('#ffd9a8', 2.4, 2.4))
        return g
      case 'paragraph': // two lines of words
        for (let row = 0; row < 2; row++) for (let k = 0, x = -0.5; x < 0.48; k++) {
          const len = 0.08 + hash(row * 17 + k) * 0.16
          mesh(cubeGeo, M.glyph, x + len / 2, row ? -0.28 : 0.28, 0).scale.set(len, 0.32, 0.4)
          x += len + 0.035
        }
        g.add(glow('#ffb27a', 1.5, 3.5))
        return g
      case 'dataOrb':
        mesh(orbGeo, M.orbCore)
        mesh(ringGeo, M.orbRing).rotation.x = 1.2
        mesh(ringGeo, M.orbRing).rotation.y = 1.2
        g.add(glow('#ff9a4a', 2.6, 2.6))
        return g
      case 'trap': // a cross of prompt panels with scrolling text
        mesh(cubeGeo, M.trapPanel).scale.set(1, 0.34, 0.2)
        mesh(cubeGeo, M.trapPanel).scale.set(0.34, 1, 0.2)
        mesh(cubeGeo, M.trap, 0, 0, 0.02).scale.set(1, 0.34, 0.24)
        mesh(cubeGeo, M.trap, 0, 0, 0.02).scale.set(0.34, 1, 0.24)
        g.add(glow('#ff9a5a', 1.8, 1.8))
        return g
      case 'beam': // a white-hot core inside a slab of streaming text, with a wide glow
        mesh(cubeGeo, M.beamCore).scale.set(1, 0.3, 0.3)
        mesh(cubeGeo, M.beamText).scale.set(1, 1, 0.8)
        g.add(glow('#ff9a4a', 1.06, 4))
        return g
      case 'icon': // a red warning triangle with a white '!'
        mesh(iconGeo, M.icon)
        mesh(cubeGeo, M.iconMark, 0, 0.02, 0.16).scale.set(0.1, 0.3, 0.05)
        mesh(cubeGeo, M.iconMark, 0, -0.22, 0.16).scale.set(0.1, 0.1, 0.05)
        g.add(glow('#ff2a2a', 2.6, 2.6))
        return g
      case 'pillar': // red code streaming up, an inner core and glitch slices
        mesh(cubeGeo, M.pillar).scale.set(1, 1, 0.6)
        mesh(cubeGeo, M.pillarCore).scale.set(0.45, 1, 0.3)
        for (let k = 0; k < 4; k++) mesh(cubeGeo, M.pillar).scale.set(1.2, 0.05, 0.7)
        g.add(glow('#ff2020', 2.6, 1.2))
        return g
      case 'tablet': { const tb = makeTabletMesh(); sl.owned.push(tb); return tb.group }
      case 'meatball': {
        const ball = mesh(meatGeo, M.meat)
        ball.name = 'ball'
        mesh(capGeo, M.sauce, 0, 0.08, 0.04).scale.set(1, 0.75, 1)
        return g
      }
      case 'hat': {
        const h = makeHatMesh(); sl.owned.push(h)
        h.group.position.y = -0.35
        g.add(h.group)
        mesh(discGeo, M.blur, 0, -0.1, 0).scale.setScalar(1.5)
        return g
      }
    }
  }
  const slot = (i: number): Slot => {
    if (slots[i]) return slots[i]
    const g = new THREE.Group(), hex = new THREE.Mesh(hexGeo, M.hex)
    g.add(hex)
    r.fx.add(g)
    return (slots[i] = { g, looks: {}, owned: [], hex })
  }
  let lastT = -1
  return {
    update(s: GameState, t: number) {
      const dt = lastT < 0 ? 1 : Math.min(4, (t - lastT) * 60)
      lastT = t
      const glitch = Math.floor(t * 20)
      s.projectiles.forEach((pr, i) => {
        const def = charDefOf(pr.charId), pd = projectileDefOf(def, pr.kind)
        const st = projectileStats(pd, pr)
        const w = toWorld(pr.x, pr.y), sw = toPx(st.w), sh = toPx(st.h)
        const sl = slot(i), look = projectileLook(def, pr.kind)
        sl.g.visible = true
        sl.g.position.set(w.x, w.y, 0)
        for (const k in sl.looks) sl.looks[k as Look]!.visible = k === look
        const o = sl.looks[look] ?? (sl.looks[look] = build(sl, look))
        if (!o.parent) sl.g.add(o)
        o.visible = true
        o.position.set(0, 0, 0); o.rotation.set(0, 0, 0)
        sl.hex.visible = pr.reflected > 0
        const dir = pr.vx < 0 ? -1 : pr.vx > 0 ? 1 : pr.facing
        const trail = (n: number, c0: string, c1: string, size: number) => {
          if (!ledger.once(s.frame, `trail:${i}`)) return
          for (let k = 0; k < n; k++) bits.spawn({ x: w.x - dir * sw * 0.5, y: w.y + (hash(s.frame + k) - 0.5) * sh, z: (hash(k * 5 + s.frame) - 0.5) * 10, vx: -toPx(pr.vx) * 0.2, life: 16, size, c0, c1, frame: s.frame })
        }
        switch (look) {
          case 'codeBall': sl.ball!.set(sw, pr.power, 1, t); break
          case 'cube':
            o.scale.set(sw * 0.8, sh * 0.8, sh * 0.8)
            o.rotation.set(t * 3, t * 2, 0)
            trail(2, '#ffffff', '#4df3ff', 2.2)
            break
          case 'arrow': o.scale.set(dir * sw * 0.55, sh * 0.6, sh * 0.6); break
          case 'orb': (o as THREE.Mesh).material = orbMat(pd.color ?? def.color); o.scale.setScalar(sw); break
          case 'token': o.scale.set(dir * sw * 1.3, sh * 1.3, sh); trail(2, '#ffffff', '#ffb27a', 1.8); break
          case 'paragraph': o.scale.set(dir * sw, sh * 1.4, sh); trail(3, '#ffe6cc', '#ff9a5a', 1.8); break
          case 'dataOrb':
            o.scale.setScalar(sw)
            o.children[1].rotation.z = t * 3; o.children[2].rotation.z = -t * 2.4
            trail(1, '#ffe6cc', '#ff9a4a', 2)
            break
          case 'trap':
            o.scale.set(sw * (1 + 0.05 * Math.sin(t * 20)), sh * (1 + 0.05 * Math.sin(t * 20)), sw * 0.5)
            textTex.offset.set(t * 0.4, -t * 0.6)
            break
          case 'beam': {
            // Full length from the hand; flickers in thickness, text streams outward.
            const k = 1 + 0.12 * Math.sin(t * 50) + (hash(glitch) > 0.85 ? 0.2 : 0)
            o.scale.set(sw, sh * k, sh)
            beamTex.offset.x = -dir * t * 3
            break
          }
          case 'icon':
            o.scale.setScalar(sw * 1.35)
            o.rotation.z = Math.sin(t * 12) * 0.18
            trail(1, '#ffb0b0', '#ff2020', 2.2)
            break
          case 'pillar': {
            o.scale.set(sw, sh, sw)
            pillarTex.offset.y = -t * 1.2
            o.position.x = hash(glitch * 7 + i) > 0.85 ? (hash(glitch) - 0.5) * 8 : 0 // glitch jump
            for (let k = 0; k < 4; k++) {
              const sliceM = o.children[2 + k]
              sliceM.visible = hash(glitch * 3 + k) > 0.45
              sliceM.position.set((hash(glitch + k * 11) - 0.5) * 0.6, hash(glitch * 5 + k) - 0.5, 0)
            }
            if (ledger.once(s.frame, `trail:${i}`)) bits.spawn({ x: w.x + (hash(s.frame) - 0.5) * sw, y: w.y - sh / 2, z: (hash(s.frame * 3) - 0.5) * 14, vy: 3 + hash(s.frame * 7) * 3, life: 30, size: 2 + hash(s.frame * 9) * 2, c0: '#ffd0d0', c1: '#ff2020', frame: s.frame })
            break
          }
          case 'tablet': o.scale.set(sw, sh, sw); o.rotation.set(0.4, 0, -dir * t * 18); trail(2, '#ffe6cc', '#ffb27a', 2); break
          case 'meatball':
            o.scale.setScalar(sw)
            o.getObjectByName('ball')!.rotation.z = -w.x / (sw / 2) // rolls with its travel
            if (s.frame % 5 === 0 && ledger.once(s.frame, `drip:${i}`)) drips.spawn({ x: w.x + (hash(s.frame) - 0.5) * sw * 0.6, y: w.y - sw * 0.3, z: 4, vx: toPx(pr.vx) * 0.3, gravity: 0.22, life: 24, size: 2.6, c0: '#c8201a', c1: '#7a0e0a', frame: s.frame })
            break
          case 'hat': o.scale.setScalar(sw * 1.1); o.rotation.set(0.35, t * 25, 0); break
        }
        if (pr.reflected > 0) { sl.hex.scale.setScalar(Math.max(sw, sh)); sl.hex.rotation.set(0, t * 4, t * 2) }
      })
      for (let i = s.projectiles.length; i < slots.length; i++) slots[i].g.visible = false
      bits.update(dt); drips.update(dt)
    },
    dispose() {
      for (const sl of slots) { r.fx.remove(sl.g); sl.ball?.dispose(); for (const x of sl.owned) x.dispose() }
      for (const x of [cubeGeo, arrowGeo, orbGeo, hexGeo, planeGeo, ringGeo, iconGeo, meatGeo, capGeo, discGeo, textTex, beamTex, pillarTex, glowTex, ...Object.values(M), ...orbMats.values(), ...glowMats.values()]) x.dispose()
      r.fx.remove(bits.batch.mesh); bits.dispose(); r.fx.remove(drips.batch.mesh); drips.dispose()
    },
  }
}
