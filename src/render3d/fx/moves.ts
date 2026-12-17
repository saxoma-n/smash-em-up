import * as THREE from 'three'
import type { CharacterDef, HitboxDef } from '../../characters/types'
import { toPx } from '../../sim/fixed'
import { projectileStats } from '../../sim/projectiles'
import type { GameState, PlayerState, Projectile } from '../../sim/types'
import { toWorld } from '../coords'
import { charDefOf } from '../defs'
import type { View3D } from '../view'
import type { FxLedger } from './ledger'
import { Batch, codeLines, hash, hexEdges, Particles, softDisc } from './pool'

// Move effects from the owner's sketches, in world units relative to the body centre (y up) with
// facing applied:
// - vent: x/y = the laptop end of the vent (the hitbox's near end), w = length along dir, h = thickness;
//   power 1 on the final (surge) hit, 0 on the ticks.
// - arcBurst / arcPop: x/y = the burst's box centre, w/h its size.
// - chargeBall: x/y = the shot's spawn point, w = the ball's diameter, power 0..256.
// - reflector: x/y/w/h = the reflect box.
export interface MoveEffect {
  kind: 'vent' | 'arcBurst' | 'arcPop' | 'chargeBall' | 'reflector'
  x: number; y: number; w: number; h: number; power?: number; alpha: number; dir: 'side' | 'up'
}

const ARCS = new Set(['ekansh:usmash']) // moves drawn as a sweep of bursts along an arc
const FREE = ['idle', 'run', 'jump', 'fall']
const isVent = (h: HitboxDef) => Math.max(h.w, h.h) >= 4 * Math.min(h.w, h.h)

// Pure: the move effects p shows this frame (ported from the Canvas renderer's moveFx/chargeBall).
export function moveEffects(p: PlayerState, def: CharacterDef): MoveEffect[] {
  if (p.status === 'dead' || p.respawn > 0) return [] // KO'd: everything vanishes with the fighter
  const out: MoveEffect[] = []
  const fx = (v: number) => p.facing * toPx(v) + 0
  const ball = chargeBallEffect(p, def)
  if (ball) out.push(ball)
  if (p.status !== 'attack' || p.moveId === null) return out
  const m = def.moves[p.moveId]
  if (!m) return out
  const f = p.statusFrame
  if (m.reflect && m.reflect.from <= f && f <= m.reflect.to) {
    const r = m.reflect
    out.push({ kind: 'reflector', x: fx(r.x), y: -toPx(r.y), w: toPx(r.w), h: toPx(r.h), alpha: 1, dir: 'side' })
  }
  if (ARCS.has(`${def.id}:${p.moveId}`)) {
    const bursts = [...m.hitboxes].sort((a, b) => a.activeFrom - b.activeFrom)
    bursts.forEach((h, i) => {
      if (f < h.activeFrom || f > h.activeTo + 10) return
      const alpha = f <= h.activeTo ? 1 : Math.max(0.15, 0.8 - (f - h.activeTo) * 0.08)
      out.push({ kind: i === bursts.length - 1 ? 'arcPop' : 'arcBurst', x: fx(h.x), y: -toPx(h.y), w: toPx(h.w), h: toPx(h.h), alpha, dir: i === bursts.length - 1 ? 'up' : 'side' })
    })
    return out
  }
  // A vent shows across its whole span (its ticks are single frames), strongest on hit frames.
  const vents = m.hitboxes.filter(isVent)
  if (vents.length === 0) return out
  const first = Math.min(...vents.map(h => h.activeFrom)), lastFrom = Math.max(...vents.map(h => h.activeFrom))
  if (f < first || f > Math.max(...vents.map(h => h.activeTo))) return out
  const live = vents.filter(h => h.activeFrom <= f && f <= h.activeTo)
  const shown = live.length > 0 ? live : [vents.filter(h => h.activeFrom <= f).sort((a, b) => b.activeFrom - a.activeFrom)[0]]
  for (const h of shown) {
    const up = h.h > h.w
    const near = up ? Math.abs(h.y) - h.h / 2 : Math.abs(h.x) - h.w / 2 // the end nearest the body
    const sign = up ? -Math.sign(h.y) : Math.sign(h.x)
    const surge = h.activeFrom === lastFrom ? 1 : 0
    out.push({
      kind: 'vent', dir: up ? 'up' : 'side', alpha: live.length > 0 ? 1 : 0.55, power: surge,
      x: up ? fx(h.x) : p.facing * sign * toPx(near) + 0, y: up ? sign * toPx(near) : -toPx(h.y),
      w: toPx(up ? h.h : h.w), h: toPx(up ? h.w : h.h),
    })
  }
  return out
}

// The Compile Blast ball (MoveDef.chargeSpecial): held out while charging and on the fire move until
// the shot leaves, sized like the shot it becomes; a stored charge shows a dimmer 0.6x ball while free.
function chargeBallEffect(p: PlayerState, def: CharacterDef): MoveEffect | null {
  const cs = def.moves.nspecial?.chargeSpecial
  const fire = cs && def.moves[cs.fireMove]
  if (!cs || !fire?.spawn) return null
  const holding = p.status === 'attack' && ((p.moveId === 'nspecial' && p.statusFrame >= cs.enter) || (p.moveId === cs.fireMove && p.statusFrame < fire.spawn.frame))
  const stored = !holding && p.storedCharge > 0 && FREE.includes(p.status)
  if (!holding && !stored) return null
  const power = Math.floor((p.storedCharge * 256) / cs.max)
  const { w } = projectileStats(def.projectiles![fire.spawn.kind], { power, age: 0, dmgScale: 256 } as Projectile)
  const k = stored ? 0.6 : 1
  return { kind: 'chargeBall', x: p.facing * toPx(fire.spawn.x) + 0, y: -toPx(fire.spawn.y), w: toPx(w) * k, h: toPx(w) * k, power, alpha: stored ? 0.6 : 1, dir: 'side' }
}

// The code ball: a black glossy sphere with scrolling green code lines (emissive only on the glyphs)
// and a faint green halo; glyph brightness rises with power. Shared with the fired projectile.
export function makeCodeBall(): { group: THREE.Group; set(diameter: number, power: number, alpha: number, t: number): void; dispose(): void } {
  const tex = codeLines(64)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3, 2)
  const mat = new THREE.MeshStandardMaterial({ color: '#050806', roughness: 0.25, metalness: 0.3, emissive: '#3dff7a', emissiveMap: tex, transparent: true })
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 20), mat)
  const haloMat = new THREE.MeshBasicMaterial({ color: '#2bff6a', map: softDisc(64), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), haloMat)
  halo.position.z = -0.6
  const group = new THREE.Group()
  group.add(halo, sphere)
  return {
    group,
    set(d, power, alpha, t) {
      const k = power / 256
      sphere.scale.setScalar(d)
      halo.scale.setScalar(d * 2.1)
      tex.offset.set(t * 0.05, -t * (0.25 + 0.5 * k)) // scrolls faster with power
      sphere.rotation.y = t * 0.6
      mat.emissiveIntensity = (0.6 + 2.4 * k) * alpha
      mat.opacity = Math.min(1, 0.4 + alpha)
      haloMat.opacity = (0.15 + 0.35 * k) * alpha
    },
    dispose() { sphere.geometry.dispose(); mat.dispose(); tex.dispose(); halo.geometry.dispose(); haloMat.map?.dispose(); haloMat.dispose() },
  }
}

const HOT = '#fff6e0', ORANGE = '#ff7a1a', EMBER = '#ffb347', CODE = '#3dff7a', CODE_HI = '#d8ffe4'

// Draws moveEffects for every fighter: hot-air vent puffs, glitching code bursts along the up-smash
// arc with a ribbon, the rising code column, the code ball, the hex reflector.
export function createMoveFx(r: { fx: THREE.Group }, ledger: FxLedger): View3D & { fadeAfter(frame: number): void } {
  const puffs = new Particles(new THREE.PlaneGeometry(1, 1), 260, { map: softDisc(64) })
  const embers = new Particles(new THREE.OctahedronGeometry(0.5), 120)
  const glyphs = new Batch(new THREE.BoxGeometry(1, 1, 1), 500)
  const glows = new Batch(new THREE.PlaneGeometry(1, 1), 24, { map: softDisc(64) })
  const rising = new Particles(new THREE.BoxGeometry(1, 1, 1), 160)
  const hexTex = hexEdges(64)
  hexTex.wrapS = hexTex.wrapT = THREE.RepeatWrapping
  r.fx.add(puffs.batch.mesh, embers.batch.mesh, glows.mesh, glyphs.mesh, rising.batch.mesh)
  const balls: ReturnType<typeof makeCodeBall>[] = []
  const shields: THREE.Mesh[] = []
  let lastT = -1
  const ribbon = new THREE.CatmullRomCurve3([])

  // One puff train along a vent: soft billboards from the laptop to the far end, white-hot -> orange.
  // cvx/cvy: the fighter's velocity, carried by the puffs so a falling vent stays on the laptop.
  const train = (owner: number, frame: number, ox: number, oy: number, cvx: number, cvy: number, e: MoveEffect, strength: number) => {
    const surge = e.power === 1 ? 2 : 1
    const n = Math.round((strength >= 1 ? 9 : 3) * surge)
    const ax = e.dir === 'up' ? 0 : Math.sign(e.x) || 1, ay = e.dir === 'up' ? 1 : 0
    const life = 16
    for (let i = 0; i < n; i++) {
      // Puffs start spread along the first 70% of the reach, the farther ones older (orange, wider).
      const q = (i + hash(frame * 31 + i * 7 + owner)) / n, along = e.w * 0.7 * q
      const speed = ((e.w * 0.6) / life) * (0.75 + 0.4 * hash(i + frame))
      const side = (hash(i * 3 + frame * 5) - 0.5) * e.h * 0.6
      puffs.spawn({
        x: ox + e.x + ax * along - ay * side, y: oy + e.y + ay * along + ax * side, z: (hash(i + 11 * frame) - 0.5) * 16,
        vx: ax * speed + cvx, vy: ay * speed + cvy, drag: 0.99, life, age: q * life * 0.55, size: e.h * 1.3 * (surge > 1 ? 1.5 : 1), grow: 2.2,
        c0: q < 0.35 ? HOT : '#ffb867', c1: ORANGE, alpha: strength * 0.5, frame, owner, rot: hash(i) * 6, spin: 0.05,
      })
    }
    for (let i = 0; i < (strength >= 1 ? 3 * surge : 0); i++) {
      const sp = (e.w / life) * (0.6 + hash(i * 9 + frame))
      embers.spawn({
        x: ox + e.x, y: oy + e.y, vx: ax * sp + ay * (hash(i + frame) - 0.5) * 3, vy: ay * sp + ax * (hash(i + frame) - 0.5) * 3,
        drag: 0.95, life: 18, size: 2.2, c0: '#ffffff', c1: EMBER, frame, owner, stretch: 0.25,
      })
    }
  }

  return {
    update(s: GameState, t: number) {
      const dt = lastT < 0 ? 1 : Math.min(4, (t - lastT) * 60)
      lastT = t
      glyphs.begin(); glows.begin()
      let ballN = 0, hexN = 0
      for (const p of s.players) {
        const def = charDefOf(p.charId)
        const effects = moveEffects(p, def)
        if (p.respawn > 0 || p.status === 'dead') { puffs.dropOwner(p.id); embers.dropOwner(p.id); rising.dropOwner(p.id) }
        const w = toWorld(p.x, p.y), ox = w.x, oy = w.y + toPx(def.stats.height) / 2
        const arc: THREE.Vector3[] = []
        for (const e of effects) {
          const x = ox + e.x, y = oy + e.y
          if (e.kind === 'vent') {
            // A new sim frame of the span puffs once: a full train on hit frames, a wisp between them.
            if (ledger.once(s.frame, `vent:${p.id}`)) train(p.id, s.frame, ox, oy, toPx(p.vx), -toPx(p.vy), e, e.alpha)
          } else if (e.kind === 'arcBurst' || e.kind === 'arcPop') {
            arc.push(new THREE.Vector3(x, y, 0))
            // A cluster of code glyph cubes that glitch (jump) every few frames, shrinking as they fade.
            const tick = Math.floor(t * 20)
            glows.add(x, y, -4, e.w * 1.6, e.h * 1.6, 1, 0, CODE, 0.45 * e.alpha)
            for (let i = 0; i < 22; i++) {
              const g = hash(i * 13 + tick * (hash(i) > 0.7 ? 1 : 0) + p.id)
              const gx = (hash(i * 5 + 1) - 0.5) * e.w * 0.9 + (g - 0.5) * 6, gy = (hash(i * 7 + 2) - 0.5) * e.h * 0.9
              const sz = (3 + hash(i * 11) * 5) * (0.5 + 0.5 * e.alpha)
              glyphs.add(x + gx, y + gy, (hash(i * 17) - 0.5) * 20, sz, sz * 0.7, sz * 0.5, 0, hash(i + tick) > 0.8 ? CODE_HI : CODE, e.alpha)
            }
            if (e.kind === 'arcPop') {
              // The pop: a column of code rising straight up from the back end of the arc.
              if (e.alpha === 1 && ledger.once(s.frame, `pop:${p.id}`)) {
                for (let i = 0; i < 24; i++) {
                  rising.spawn({
                    x: x + (hash(i * 3 + s.frame) - 0.5) * e.w * 0.6, y: y - e.h * 0.3 + hash(i) * e.h * 0.5, z: (hash(i * 7) - 0.5) * 18,
                    vy: 4 + hash(i * 5 + s.frame) * 5, drag: 0.97, life: 26, size: 2.5 + hash(i) * 3, c0: CODE_HI, c1: CODE, frame: s.frame, owner: p.id,
                  })
                }
              }
              const top = e.h * (1.5 + (1 - e.alpha) * 2.5)
              for (let i = 0; i < 10; i++) {
                const yy = y + (i / 10) * top
                glyphs.add(x + (hash(i + Math.floor(t * 15)) - 0.5) * e.w * 0.3, yy, 0, e.w * 0.35 * (1 - i / 14), 3, 3, 0, CODE, e.alpha * (1 - i / 12))
              }
            }
          } else if (e.kind === 'chargeBall') {
            if (!balls[ballN]) { balls[ballN] = makeCodeBall(); r.fx.add(balls[ballN].group) }
            const b = balls[ballN++]
            b.group.visible = true
            b.group.position.set(x, y, 8)
            b.set(e.w, e.power ?? 0, e.alpha, t)
          } else if (e.kind === 'reflector') {
            if (!shields[hexN]) {
              const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#66f0ff', map: hexTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }))
              shields[hexN] = m; r.fx.add(m)
            }
            const m = shields[hexN++]
            m.visible = true
            m.position.set(x, y, 0)
            m.scale.set(e.w * 0.6, e.h, 50)
            const mat = m.material as THREE.MeshBasicMaterial
            mat.opacity = 0.55 + 0.3 * Math.sin(t * 18)
            hexTex.offset.y = t * 0.15
          }
        }
        // The ribbon: a thin arc of code linking the bursts fired so far, front to back.
        if (arc.length >= 2) {
          ribbon.points = arc
          const n = arc.length * 8
          for (let i = 0; i < n; i++) {
            const a = ribbon.getPoint(i / n), b = ribbon.getPoint((i + 1) / n)
            glyphs.add((a.x + b.x) / 2, (a.y + b.y) / 2, 0, a.distanceTo(b) * 1.1, 1.6, 1.6, Math.atan2(b.y - a.y, b.x - a.x), CODE, 0.5)
          }
        }
      }
      for (let i = ballN; i < balls.length; i++) balls[i].group.visible = false
      for (let i = hexN; i < shields.length; i++) shields[i].visible = false
      glyphs.end(); glows.end()
      puffs.update(dt); embers.update(dt); rising.update(dt)
    },
    fadeAfter(frame) { puffs.fadeAfter(frame); embers.fadeAfter(frame); rising.fadeAfter(frame) },
    dispose() {
      for (const x of [puffs, embers, rising]) { r.fx.remove(x.batch.mesh); x.dispose() }
      r.fx.remove(glyphs.mesh); glyphs.dispose(); r.fx.remove(glows.mesh); glows.dispose()
      for (const b of balls) { r.fx.remove(b.group); b.dispose() }
      for (const m of shields) { r.fx.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose() }
      hexTex.dispose(); (puffs.batch.mesh.material as THREE.MeshBasicMaterial).map?.dispose()
    },
  }
}
