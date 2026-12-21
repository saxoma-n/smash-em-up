import * as THREE from 'three'
import type { CharacterDef, HitboxDef } from '../../characters/types'
import { toPx } from '../../sim/fixed'
import { ITEM_SIZE } from '../../sim/items'
import type { GameState, PlayerState } from '../../sim/types'
import { toWorld } from '../coords'
import { charDefOf } from '../defs'
import type { FxLedger } from './ledger'
import { Batch, hash, Particles, softDisc } from './pool'
import type { View3DWithEvents } from './sparks'

// Marco's effects, in world units relative to the body centre (y up) with facing applied:
// - vortex: the vacuum's suction, x/y/w/h = the pull box (the nozzle is its near end).
// - rotor: the rigatoni rotor blur, x/y = the rotor hit's centre, w = its width; power 1 on the apex launcher.
// - shockwave: a belly-flop / slam impact on the floor, x = the hit's centre, y = the floor under his
//   feet, w/h = the hit's size; power 1 on the frame it lands.
// - sheen: Carb Armor while an armor window is open with armor left, w/h = his body; alpha = pool left.
// - dizzy: stunned with the armor pool broken (0), x/y = above his head.
export interface MarcoEffect {
  kind: 'vortex' | 'rotor' | 'shockwave' | 'sheen' | 'dizzy'
  x: number; y: number; w: number; h: number; alpha: number; power?: number
}

const SLAMS = new Set(['usmash', 'dsmash', 'dtilt'])
const live = (h: HitboxDef, f: number) => h.activeFrom <= f && f <= h.activeTo
const box = (p: PlayerState, h: HitboxDef) => ({ x: p.facing * toPx(h.x) + 0, y: -toPx(h.y) + 0, w: toPx(h.w), h: toPx(h.h) })

// Pure: what Marco shows this frame.
export function marcoEffects(p: PlayerState, def: CharacterDef): MarcoEffect[] {
  if (p.status === 'dead' || p.respawn > 0) return []
  const out: MarcoEffect[] = []
  const H = toPx(def.stats.height), W = toPx(def.stats.width), pool = def.stats.armor
  if (pool && p.armorHp === 0 && p.hitstun > 0) out.push({ kind: 'dizzy', x: 0, y: H / 2 + 12, w: W, h: 0, alpha: 1 })
  if (p.status !== 'attack' || p.moveId === null) return out
  const m = def.moves[p.moveId]
  if (!m) return out
  const f = p.statusFrame
  if (m.armor && pool && p.armorHp > 0 && m.armor.from <= f && f <= m.armor.to) out.push({ kind: 'sheen', x: 0, y: 0, w: W, h: H, alpha: Math.max(0.35, p.armorHp / pool.max) })
  if (p.moveId === 'nspecial') for (const h of m.hitboxes) if (h.pull && live(h, f)) out.push({ kind: 'vortex', ...box(p, h), alpha: 1 })
  if (p.moveId === 'uspecial') {
    const [rotor, apex] = m.hitboxes
    if (f >= rotor.activeFrom && f <= Math.max(rotor.activeTo, apex?.activeTo ?? 0)) out.push({ kind: 'rotor', ...box(p, rotor), alpha: 1, power: apex && live(apex, f) ? 1 : 0 })
  }
  if (SLAMS.has(p.moveId)) {
    for (const h of m.hitboxes) if (h.y > 0 && live(h, f)) out.push({ kind: 'shockwave', ...box(p, h), y: -H / 2, alpha: 1, power: f === h.activeFrom ? 1 : 0 })
  }
  return out
}

// Pure: a buried fighter's mound (any character), x/y = the feet relative to the body centre.
export function buriedEffect(p: PlayerState, def: CharacterDef): { x: number; y: number; w: number; h: number } | null {
  if (p.status !== 'buried' || p.respawn > 0) return null
  return { x: 0, y: -toPx(def.stats.height) / 2, w: toPx(def.stats.width), h: toPx(def.stats.height) }
}

// Marco's chef's hat on its own (flying or lying on the floor): about 1 unit wide, base at y = 0.
export function makeHatMesh(): { group: THREE.Group; dispose(): void } {
  const mat = new THREE.MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.95 })
  const band = new THREE.CylinderGeometry(0.42, 0.4, 0.36, 16, 1, true), puff = new THREE.SphereGeometry(0.26, 12, 10), top = new THREE.SphereGeometry(0.44, 16, 12)
  mat.side = THREE.DoubleSide
  const group = new THREE.Group()
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number) => { const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); group.add(m); return m }
  add(band, 0, 0.18, 0)
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(puff, 0.28 * Math.cos(a), 0.5, 0.28 * Math.sin(a)) }
  add(top, 0, 0.62, 0).scale.set(1, 0.75, 1)
  return { group, dispose() { band.dispose(); puff.dispose(); top.dispose(); mat.dispose() } }
}

// Carb Armor: a golden fresnel shell with a sweeping highlight band.
function sheenMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uA: { value: 1 }, uColor: { value: new THREE.Color('#ffc94a') } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vY = position.y; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uT; uniform float uA; varying vec3 vN; varying vec3 vV; varying float vY;
      void main() { float f = 0.12 + pow(1.0 - abs(dot(vN, vV)), 3.0) * 0.25; float band = smoothstep(0.14, 0.0, abs(fract(vY * 0.5 - uT * 0.9) - 0.5));
        gl_FragColor = vec4(uColor * (f * 1.3 + band * 0.7), (f * 0.85 + band * 0.4) * uA); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })
}

const SAUCE = '#c8201a', SAUCE_DARK = '#6e0d09', GOLD = '#ffc94a', DUST = '#b89a78', PASTA = '#e8b860', AIR = '#dff6ff'

// Draws Marco's effects, the counter's marinara, the armor break, dropped hats and every buried fighter's mound.
export function createMarcoFx(r: { fx: THREE.Group }, ledger: FxLedger): View3DWithEvents {
  const flatRing = () => new THREE.TorusGeometry(0.5, 0.05, 6, 32).rotateX(Math.PI / 2)
  const glows = new Batch(new THREE.PlaneGeometry(1, 1), 40, { map: softDisc(64) })
  const vortexRings = new Batch(new THREE.TorusGeometry(0.5, 0.04, 6, 32).rotateY(Math.PI * 0.38), 40)
  const discs = new Batch(new THREE.CircleGeometry(0.5, 32).rotateX(-Math.PI / 2), 8, { additive: false })
  const flat = new Batch(flatRing(), 16)
  const stars = new Batch(new THREE.OctahedronGeometry(0.5), 24)
  const streaks = new Particles(new THREE.BoxGeometry(1, 1, 1), 200)
  const rings = new Particles(flatRing(), 24)
  const upRings = new Particles(new THREE.TorusGeometry(0.5, 0.05, 6, 32), 12)
  const dust = new Particles(new THREE.PlaneGeometry(1, 1), 120, { map: softDisc(64), additive: false })
  const chunks = new Particles(new THREE.BoxGeometry(1, 1, 1), 120, { additive: false })
  const drops = new Particles(new THREE.SphereGeometry(0.5, 8, 6), 120, { additive: false })
  const shards = new Particles(new THREE.OctahedronGeometry(0.5), 80)
  const flashes = new Particles(new THREE.PlaneGeometry(1, 1), 16, { map: softDisc(64) })
  const parts = [streaks, rings, upRings, dust, chunks, drops, shards, flashes]
  const batches = [glows, vortexRings, discs, flat, stars]
  r.fx.add(...batches.map(b => b.mesh), ...parts.map(x => x.batch.mesh))
  const sheens: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = []
  const sheenGeo = new THREE.SphereGeometry(1, 24, 16)
  const hats: ReturnType<typeof makeHatMesh>[] = []
  const moundGeo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)
  const moundMat = new THREE.MeshStandardMaterial({ color: '#5b4030', roughness: 0.95 })
  const mounds: THREE.Mesh[] = []
  const wasBuried = new Set<number>()
  let lastT = -1

  return {
    events(evs, s) {
      for (const e of evs) {
        const w = toWorld(e.x, e.y), frame = s.frame
        if (e.kind === 'counter') {
          // A heavy splash of marinara: droplets, splats and a red flash.
          flashes.spawn({ x: w.x, y: w.y, z: 22, size: 30, grow: 0.8, life: 10, c0: '#ffffff', c1: SAUCE, frame })
          for (let i = 0; i < 28; i++) {
            const a = hash(i * 3 + frame) * Math.PI, v = 2 + hash(i * 7 + frame) * 4
            drops.spawn({ x: w.x, y: w.y, z: 14 + (hash(i) - 0.5) * 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: 0.3, drag: 0.97, life: 28, size: 2 + hash(i * 5) * 3, c0: SAUCE, c1: SAUCE_DARK, frame })
          }
          for (let i = 0; i < 6; i++) dust.spawn({ x: w.x + (hash(i + frame) - 0.5) * 20, y: w.y + (hash(i * 9) - 0.5) * 16, z: 16, size: 10 + hash(i) * 8, grow: 0.8, life: 20, c0: SAUCE, c1: SAUCE_DARK, alpha: 0.85, frame })
        } else if (e.kind === 'armorBreak') {
          // The Carb Armor shatters: golden shards, crumbs, a ring and a flash.
          flashes.spawn({ x: w.x, y: w.y, z: 22, size: 46, grow: 0.6, life: 12, c0: '#ffffff', c1: GOLD, frame })
          upRings.spawn({ x: w.x, y: w.y, z: 20, size: 30, grow: 2.5, life: 16, c0: '#fff3c8', c1: GOLD, frame })
          for (let i = 0; i < 20; i++) {
            const a = (i / 20) * Math.PI * 2, v = 3 + hash(i + frame) * 3
            shards.spawn({ x: w.x, y: w.y, z: 18, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.88, life: 18, size: 4, stretch: 0.5, c0: '#fff3c8', c1: GOLD, frame })
            chunks.spawn({ x: w.x, y: w.y, z: 14, vx: Math.cos(a) * v * 0.6, vy: Math.sin(a) * v * 0.6 + 2, gravity: 0.25, life: 30, size: 2.5, spin: 0.3, c0: '#d9a556', c1: '#8a5a24', frame })
          }
        }
      }
    },
    update(s: GameState, t: number) {
      const dt = lastT < 0 ? 1 : Math.min(4, (t - lastT) * 60)
      lastT = t
      for (const b of batches) b.begin()
      let sheenN = 0
      s.players.forEach((p, idx) => {
        const def = charDefOf(p.charId)
        const H = toPx(def.stats.height), ox = toPx(p.x), oy = -toPx(p.y) + H / 2
        // Buried (any fighter): a dirt mound over the legs, and a dust ring as it goes in.
        const bur = buriedEffect(p, def)
        if (!mounds[idx]) { mounds[idx] = new THREE.Mesh(moundGeo, moundMat); r.fx.add(mounds[idx]) }
        mounds[idx].visible = !!bur
        if (bur) {
          mounds[idx].position.set(ox, oy + bur.y - 2, 0)
          mounds[idx].scale.set(bur.w * 0.85, bur.h * 0.42, bur.w * 0.7)
          if (!wasBuried.has(p.id)) {
            rings.spawn({ x: ox, y: oy + bur.y + 1, size: bur.w, grow: 3, life: 18, c0: '#fff0d8', c1: DUST, frame: s.frame })
            for (let i = 0; i < 10; i++) {
              const sd = i % 2 ? 1 : -1
              dust.spawn({ x: ox + sd * bur.w * 0.4, y: oy + bur.y + 3, z: (hash(i) - 0.5) * 20, vx: sd * (1 + hash(i * 3) * 2), vy: 0.4, drag: 0.93, life: 26, size: 10, grow: 1.6, c0: '#cdb391', c1: DUST, alpha: 0.7, frame: s.frame })
              chunks.spawn({ x: ox, y: oy + bur.y + 2, z: 8, vx: (hash(i * 5) - 0.5) * 5, vy: 2 + hash(i * 7) * 3, gravity: 0.3, life: 22, size: 2.2, spin: 0.3, c0: '#6b4a34', c1: '#4a3020', frame: s.frame })
            }
          }
          wasBuried.add(p.id)
        } else wasBuried.delete(p.id)
        if (p.charId !== 'marco') return
        if (p.respawn > 0 || p.status === 'dead') for (const x of [streaks, rings, dust, chunks]) x.dropOwner(p.id)
        for (const e of marcoEffects(p, def)) {
          const x = ox + e.x, y = oy + e.y
          if (e.kind === 'vortex') {
            // Air rings and streaks rushing from the far end of the suction into the nozzle.
            const dir = Math.sign(e.x) || p.facing, far = x + dir * e.w / 2, near = x - dir * e.w / 2
            for (let i = 0; i < 6; i++) {
              const q = (t * 1.8 + i / 6) % 1
              vortexRings.add(far + (near - far) * q, y, 0, e.h * (1 - 0.65 * q), e.h * (1 - 0.65 * q), e.h * (1 - 0.65 * q), 0, AIR, 0.45 * Math.sin(q * Math.PI))
            }
            glows.add(near, y, 4, 22, 22, 1, 0, AIR, 0.4)
            if (ledger.once(s.frame, `vortex:${p.id}`)) {
              for (let i = 0; i < 4; i++) {
                const sy = (hash(i + s.frame) - 0.5) * e.h, sz = (hash(i * 3 + s.frame) - 0.5) * e.h, life = 14
                streaks.spawn({ x: far - dir * hash(i * 7 + s.frame) * 10, y: y + sy, z: sz, vx: (near - far) / life, vy: -sy / life, vz: -sz / life, life, size: 2.5, stretch: 0.5, c0: '#ffffff', c1: AIR, alpha: 0.8, frame: s.frame, owner: p.id })
              }
            }
          } else if (e.kind === 'rotor') {
            // A translucent pasta disc with a bright rim, flinging tangential streaks.
            const d = e.w * 0.75
            discs.add(x, y, 0, d, 1, d, 0, PASTA, 0.35)
            flat.add(x, y, 0, d, d, d, 0, '#fff1c8', 0.55)
            if (ledger.once(s.frame, `rotor:${p.id}`) && s.frame % 2 === 0) {
              const a = t * 30 + hash(s.frame) * 6
              streaks.spawn({ x: x + Math.cos(a) * d / 2, y, z: Math.sin(a) * d / 2, vx: -Math.sin(a) * 2.5, vz: Math.cos(a) * 2.5, life: 8, size: 2, stretch: 0.8, c0: '#ffffff', c1: PASTA, frame: s.frame, owner: p.id })
            }
            if (e.power === 1 && ledger.once(s.frame, `rotorPop:${p.id}`)) upRings.spawn({ x, y, z: 4, size: d, grow: 2, life: 14, c0: '#ffffff', c1: PASTA, frame: s.frame })
          } else if (e.kind === 'shockwave') {
            if (e.power === 1 && ledger.once(s.frame, `wave:${p.id}:${e.x}`)) {
              rings.spawn({ x, y: y + 1, size: e.w * 0.5, grow: 2.2, life: 16, c0: '#fff0d8', c1: DUST, frame: s.frame, owner: p.id })
              const both = Math.abs(e.x) < 12
              for (let i = 0; i < 10; i++) {
                const sd = both ? (i % 2 ? 1 : -1) : Math.sign(e.x)
                dust.spawn({ x: x - sd * e.w * 0.35, y: y + 3, z: (hash(i * 3) - 0.5) * 24, vx: sd * (e.w / 22) * (0.6 + hash(i + s.frame) * 0.8), vy: 0.3, drag: 0.95, life: 24, size: e.h * 0.9 + 4, grow: 1.4, c0: '#d8c3a5', c1: DUST, alpha: 0.75, frame: s.frame, owner: p.id })
              }
              for (let i = 0; i < 6; i++) chunks.spawn({ x: x + (hash(i * 9) - 0.5) * e.w * 0.6, y: y + 1, z: (hash(i) - 0.5) * 16, vx: (hash(i * 5) - 0.5) * 3, vy: 2 + hash(i * 7 + s.frame) * 3, gravity: 0.3, life: 22, size: 2.4, spin: 0.3, c0: '#7a6a5a', c1: '#4a3f35', frame: s.frame, owner: p.id })
            }
          } else if (e.kind === 'sheen') {
            if (!sheens[sheenN]) { const mat = sheenMaterial(); sheens[sheenN] = { mesh: new THREE.Mesh(sheenGeo, mat), mat }; r.fx.add(sheens[sheenN].mesh) }
            const sh = sheens[sheenN++]
            sh.mesh.visible = true
            sh.mesh.position.set(x, y, 0)
            sh.mesh.scale.set(e.w * 0.52, e.h * 0.5, e.w * 0.45)
            sh.mat.uniforms.uT.value = t
            sh.mat.uniforms.uA.value = e.alpha
          } else if (e.kind === 'dizzy') {
            for (let i = 0; i < 3; i++) {
              const a = t * 5 + (i * Math.PI * 2) / 3
              const sx = x + Math.cos(a) * e.w * 0.5, sy = y + Math.sin(a * 2) * 2, sz = Math.sin(a) * 14
              stars.add(sx, sy, sz, 8, 8, 8, t * 6 + i, '#ffe14d', 1)
              glows.add(sx, sy, sz - 1, 16, 16, 1, 0, '#ffe14d', 0.5)
            }
            flat.add(x, y - 1, 0, e.w * 0.9, e.w * 0.9, e.w * 0.9, 0, '#fff3a0', 0.35)
          }
        }
      })
      for (let i = sheenN; i < sheens.length; i++) sheens[i].mesh.visible = false
      // Dropped hats lie tipped on their side where they fell.
      let hn = 0
      for (const it of s.items) {
        if (it.kind !== 'hat') continue
        if (!hats[hn]) { hats[hn] = makeHatMesh(); r.fx.add(hats[hn].group) }
        const g = hats[hn++].group, w = toWorld(it.x, it.y)
        g.visible = true
        g.position.set(w.x, w.y + toPx(ITEM_SIZE.hat.h) * 0.3, 0)
        g.scale.setScalar(toPx(ITEM_SIZE.hat.w))
        g.rotation.set(0.3, 0.5, 1.2)
      }
      for (let i = hn; i < hats.length; i++) hats[i].group.visible = false
      for (const b of batches) b.end()
      for (const x of parts) x.update(dt)
    },
    dispose() {
      for (const b of batches) { r.fx.remove(b.mesh); b.dispose() }
      for (const x of parts) { r.fx.remove(x.batch.mesh); x.dispose() }
      for (const sh of sheens) { r.fx.remove(sh.mesh); sh.mat.dispose() }
      for (const h of hats) { r.fx.remove(h.group); h.dispose() }
      for (const m of mounds) if (m) r.fx.remove(m)
      sheenGeo.dispose(); moundGeo.dispose(); moundMat.dispose()
      for (const m of [glows.mesh, dust.batch.mesh, flashes.batch.mesh]) (m.material as THREE.MeshBasicMaterial).map?.dispose()
    },
  }
}
