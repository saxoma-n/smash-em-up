import * as THREE from 'three'
import type { CharacterDef, HitboxDef } from '../../characters/types'
import { toPx } from '../../sim/fixed'
import { ITEM_SIZE, TABLET_LIFE } from '../../sim/items'
import type { GameState, PlayerState } from '../../sim/types'
import { toWorld } from '../coords'
import { charDefOf } from '../defs'
import { premEnergized } from '../fighters/prem3d'
import type { FxLedger } from './ledger'
import { Batch, codeLines, hash, Particles, softDisc } from './pool'
import type { View3DWithEvents } from './sparks'

// Prem's effects, in world units relative to the body centre (y up) with facing applied:
// - slash: an energized stylus hit, x/y/w/h = the hit's box (the bolts follow it, never outline it).
// - pulse: an up special code pulse, x/y/w/h = its box; power 1 on the frame a pulse fires.
// - promptBox: the drain's dark prompt box over the lock window.
// - drain: tendrils to the held foe, tx/ty = the foe's body centre.
// - fizzle: "Context Limit Reached" sputter at the stylus, alpha 1 -> 0 over its first FIZZLE frames.
// - promptCharge: the Prompt Generation charge at the hand; power = stage (0 Token .. 3 Full Output), w = charge 0..1.
// - stream: the rapid jab's twin text streams over its hit box; power 1 on the release pulse's frame.
export interface PremEffect {
  kind: 'slash' | 'pulse' | 'promptBox' | 'drain' | 'fizzle' | 'promptCharge' | 'stream'
  x: number; y: number; w: number; h: number; alpha: number; power?: number; tx?: number; ty?: number
}

const FIZZLE = 45, SLASH_FADE = 4, PULSE_SHOW = 4, STREAM_FADE = 6
const FREE = ['idle', 'run', 'jump', 'fall']
const live = (h: HitboxDef, f: number) => h.activeFrom <= f && f <= h.activeTo
const box = (p: PlayerState, h: HitboxDef) => ({ x: p.facing * toPx(h.x) + 0, y: -toPx(h.y) + 0, w: toPx(h.w), h: toPx(h.h) })
const centreY = (p: PlayerState) => -toPx(p.y) + toPx(charDefOf(p.charId).stats.height) / 2

// Pure: what Prem shows this frame.
export function premEffects(p: PlayerState, def: CharacterDef, s: GameState): PremEffect[] {
  if (p.status === 'dead' || p.respawn > 0) return []
  const out: PremEffect[] = []
  // Running dry: its only sim marker is the tablet dropped on that frame, so its age times the fizzle.
  const tablet = p.tokenCooldown > 0 ? s.items.find(it => it.kind === 'tablet' && it.owner === p.id) : undefined
  const since = tablet ? TABLET_LIFE - tablet.life : FIZZLE
  if (since < FIZZLE) out.push({ kind: 'fizzle', x: p.facing * 16, y: 2, w: 0, h: 0, alpha: 1 - since / FIZZLE })
  const cs = def.moves.nspecial?.chargeSpecial
  if (cs?.stages) {
    const charging = p.status === 'attack' && p.moveId === 'nspecial' && p.statusFrame >= cs.enter
    const stored = !charging && p.storedCharge > 0 && FREE.includes(p.status)
    const sp = def.moves[cs.fireMove].spawn!
    if (charging || stored) {
      const stage = cs.stages.reduce((k, st, i) => (p.storedCharge >= st.from ? i : k), 0)
      out.push({ kind: 'promptCharge', x: p.facing * toPx(sp.x) + 0, y: -toPx(sp.y) + 0, w: p.storedCharge / cs.max, h: 0, power: stage, alpha: stored ? 0.6 : 1 })
    }
  }
  if (p.status !== 'attack' || p.moveId === null) return out
  const m = def.moves[p.moveId]
  if (!m) return out
  const f = p.statusFrame
  if (p.moveId === 'uspecial') {
    // Each pulse shot bursts beneath his feet on its fire frame, then glows there for PULSE_SHOW frames.
    const sp = (m.spawns ?? []).find(x => f >= x.frame && f < x.frame + PULSE_SHOW)
    if (sp) {
      const pd = def.projectiles![sp.kind]
      out.push({ kind: 'pulse', x: p.facing * toPx(sp.x) + 0, y: -toPx(sp.y) + 0, w: toPx(pd.w), h: toPx(pd.h), alpha: 1, power: f === sp.frame ? 1 : 0 })
    }
  } else if (p.moveId === 'jabRapid' || p.moveId === 'jabRapidEnd') {
    // Rapid jab: twin text streams over its hit box while it loops; the release pulse bursts, then fades.
    const h = m.hitboxes[0], since = f - h.activeFrom
    if (p.moveId === 'jabRapid') out.push({ kind: 'stream', ...box(p, h), alpha: 1, power: 0 })
    else if (since >= 0 && since < STREAM_FADE) out.push({ kind: 'stream', ...box(p, h), alpha: 1 - since / STREAM_FADE, power: since === 0 ? 1 : 0 })
  } else if (m.energy && m.hitboxes.length > 0 && premEnergized(p)) {
    // The live hits, or else the one that ended last, fading over SLASH_FADE frames.
    const on = m.hitboxes.filter(h => live(h, f))
    const last = on.length > 0 ? [] : m.hitboxes.filter(h => h.activeTo < f && f <= h.activeTo + SLASH_FADE).sort((a, b) => b.activeTo - a.activeTo).slice(0, 1)
    for (const h of on) out.push({ kind: 'slash', ...box(p, h), alpha: 1 })
    for (const h of last) out.push({ kind: 'slash', ...box(p, h), alpha: 1 - (f - h.activeTo) / (SLASH_FADE + 1) })
  }
  const L = m.lock
  if (L && f >= L.from - 4 && f <= L.to + 6) {
    const alpha = f < L.from ? (f - L.from + 5) / 5 : f <= L.to ? 1 : 1 - (f - L.to) / 7
    out.push({ kind: 'promptBox', x: p.facing * toPx(L.x) + 0, y: -toPx(L.y) + 0, w: toPx(L.w), h: toPx(L.h), alpha })
  }
  if (m.drain && p.holding >= 0) {
    const v = s.players[p.holding]
    out.push({ kind: 'drain', x: p.facing * 10, y: 0, w: 0, h: 0, alpha: 1, tx: toPx(v.x - p.x) + 0, ty: centreY(v) - centreY(p) + 0 })
  }
  return out
}

// The prompt tablet as a pickup or a thrown item: a dark slab with a glowing text screen, 1 x 1 units
// (scale it to ITEM_SIZE), centred.
export function makeTabletMesh(): { group: THREE.Group; screen: THREE.MeshStandardMaterial; dispose(): void } {
  const tex = codeLines(64, [1, 0.72, 0.45])
  const slabGeo = new THREE.BoxGeometry(1, 1, 0.14), screenGeo = new THREE.PlaneGeometry(0.82, 0.84)
  const slab = new THREE.MeshStandardMaterial({ color: '#1c2129', roughness: 0.25, metalness: 0.6 })
  const screen = new THREE.MeshStandardMaterial({ color: '#05070a', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.6, roughness: 0.1 })
  const group = new THREE.Group()
  const sc = new THREE.Mesh(screenGeo, screen)
  sc.position.z = 0.075
  group.add(new THREE.Mesh(slabGeo, slab), sc)
  return { group, screen, dispose() { slabGeo.dispose(); screenGeo.dispose(); slab.dispose(); screen.dispose(); tex.dispose() } }
}

const BLUE = '#2fb4ff', BLUE_HI = '#e8fbff', CODE = '#3dff7a', CODE_HI = '#d8ffe4', VIOLET = '#b46bff', EMBER = '#ff6a3a'
const TEXT = '#ffb27a', TEXT_HI = '#fff1e2' // prompt text, as on his tablet's screen
const STAGE_COLORS = ['#ffffff', '#ffd9a8', '#ff9a5a', '#7fd8ff']
const pt = new THREE.Vector2()

// Draws Prem's effects for every Prem on the stage, the tablet items, and the drain-tick wisps.
export function createPremFx(r: { fx: THREE.Group }, ledger: FxLedger): View3DWithEvents {
  const bolts = new Batch(new THREE.BoxGeometry(1, 1, 1), 900) // additive bars: bolts, glyphs, tendril cores
  const dark = new Batch(new THREE.BoxGeometry(1, 1, 1), 160, { additive: false }) // prompt box panel, tendril bodies
  const glows = new Batch(new THREE.PlaneGeometry(1, 1), 60, { map: softDisc(64) })
  const sparks = new Particles(new THREE.OctahedronGeometry(0.5), 200)
  const bits = new Particles(new THREE.BoxGeometry(1, 1, 1), 240)
  const wisps = new Particles(new THREE.PlaneGeometry(1, 1), 80, { map: softDisc(64) })
  const smoke = new Particles(new THREE.PlaneGeometry(1, 1), 80, { map: softDisc(64), additive: false })
  const rings = new Particles(new THREE.TorusGeometry(0.5, 0.05, 6, 32).rotateX(Math.PI / 2), 24) // flat on the floor
  r.fx.add(bolts.mesh, dark.mesh, glows.mesh, sparks.batch.mesh, bits.batch.mesh, wisps.batch.mesh, smoke.batch.mesh, rings.batch.mesh)
  const tablets: ReturnType<typeof makeTabletMesh>[] = []
  let lastT = -1

  // One jagged strand along curve(u), u 0..1; the jitter changes 30 times a second (flicker).
  const strand = (curve: (u: number, o: THREE.Vector2) => void, n: number, jitter: number, seed: number, width: number, color: string, alpha: number, z: number, into = bolts) => {
    let px = 0, py = 0
    for (let i = 0; i <= n; i++) {
      curve(i / n, pt)
      const j = i === 0 || i === n ? 0 : jitter
      const x = pt.x + (hash(seed + i * 7.3) - 0.5) * 2 * j, y = pt.y + (hash(seed + i * 3.1 + 50) - 0.5) * 2 * j
      if (i > 0) into.add((x + px) / 2, (y + py) / 2, z, Math.hypot(x - px, y - py) + width * 0.5, width, width, Math.atan2(y - py, x - px), color, alpha)
      px = x; py = y
    }
  }

  // The electric slash over a hit: a column of bolts for tall hits, a floor surge for flat ones, else an
  // arc around the body through the hit.
  const slash = (id: number, frame: number, ox: number, oy: number, e: PremEffect, t: number) => {
    const cx = ox + e.x, cy = oy + e.y, seed = Math.floor(t * 30) * 13 + id * 101
    let curve: (u: number, o: THREE.Vector2) => void
    if (e.h >= 2.5 * e.w) curve = (u, o) => { o.set(cx + Math.sin(u * Math.PI) * e.w * 0.2, cy - e.h / 2 + u * e.h) }
    else if (e.w >= 2.5 * e.h) curve = (u, o) => { o.set(cx - e.w / 2 + u * e.w, cy - e.h * 0.2 + Math.sin(u * 9 + t * 20) * e.h * 0.25) }
    else {
      const R = Math.max(12, Math.hypot(e.x, e.y)), a0 = Math.atan2(e.y, e.x), span = Math.max(0.7, Math.min(2.4, Math.max(e.w, e.h) / R))
      curve = (u, o) => { const a = a0 + span * (0.5 - u); o.set(ox + Math.cos(a) * R, oy + Math.sin(a) * R) }
    }
    const n = Math.max(6, Math.round(Math.max(e.w, e.h) / 7))
    strand(curve, n, 1.2, seed, 2.4, BLUE_HI, e.alpha, 6)
    strand(curve, n, 4.5, seed + 1, 1.2, BLUE, e.alpha, 4)
    strand(curve, n, 5.5, seed + 2, 0.9, BLUE, 0.7 * e.alpha, 8)
    for (const u of [0.2, 0.5, 0.8]) { curve(u, pt); glows.add(pt.x, pt.y, 2, Math.min(e.w, e.h) * 1.4 + 8, Math.min(e.w, e.h) * 1.4 + 8, 1, 0, BLUE, 0.35 * e.alpha) }
    if (e.alpha === 1 && ledger.once(frame, `slash:${id}:${e.x}:${e.y}`)) {
      for (let i = 0; i < 4; i++) {
        curve(hash(frame + i * 5), pt)
        const a = hash(i * 9 + frame) * Math.PI * 2
        sparks.spawn({ x: pt.x, y: pt.y, z: 6, vx: Math.cos(a) * 2.5, vy: Math.sin(a) * 2.5, drag: 0.85, life: 10, size: 2.6, stretch: 0.6, c0: BLUE_HI, c1: BLUE, frame, owner: id })
      }
    }
  }

  return {
    events(evs, s) {
      for (const e of evs) {
        if (e.kind !== 'drain') continue
        // A drain tick: wisps of context fly from the foe back into Prem.
        const a = s.players[e.attacker], from = toWorld(e.x, e.y)
        const to = { x: toPx(a.x), y: centreY(a) }
        for (let i = 0; i < 7; i++) {
          const life = 12 + i
          wisps.spawn({ x: from.x + (hash(i + s.frame) - 0.5) * 10, y: from.y + (hash(i * 3 + s.frame) - 0.5) * 12, z: 6, vx: (to.x - from.x) / life, vy: (to.y - from.y) / life, life, size: 7, grow: -0.5, c0: '#f0d8ff', c1: VIOLET, alpha: 0.9, frame: s.frame, owner: a.id })
        }
      }
    },
    update(s: GameState, t: number) {
      const dt = lastT < 0 ? 1 : Math.min(4, (t - lastT) * 60)
      lastT = t
      bolts.begin(); dark.begin(); glows.begin()
      for (const p of s.players) {
        if (p.charId !== 'prem') continue
        if (p.respawn > 0 || p.status === 'dead') { for (const x of [sparks, bits, wisps, smoke, rings]) x.dropOwner(p.id) }
        const def = charDefOf(p.charId)
        const ox = toPx(p.x), oy = centreY(p)
        for (const e of premEffects(p, def, s)) {
          const x = ox + e.x, y = oy + e.y
          if (e.kind === 'slash') slash(p.id, s.frame, ox, oy, e, t)
          else if (e.kind === 'pulse') {
            const top = y + e.h / 2 // his feet
            if (e.power === 1 && ledger.once(s.frame, `pulse:${p.id}`)) {
              rings.spawn({ x, y: top, size: e.w, grow: 2.5, life: 16, c0: CODE_HI, c1: CODE, frame: s.frame, owner: p.id })
              for (let i = 0; i < 16; i++) {
                bits.spawn({ x: x + (hash(i + s.frame) - 0.5) * e.w, y: top - hash(i * 7) * 6, z: (hash(i * 5 + s.frame) - 0.5) * 16, vx: (hash(i * 3) - 0.5) * 2, vy: -3 - hash(i * 11 + s.frame) * 4, drag: 0.94, life: 20, size: 2 + hash(i) * 2.5, c0: CODE_HI, c1: CODE, frame: s.frame, owner: p.id })
              }
            }
            glows.add(x, y, -2, e.w * 1.3, e.h * 1.6, 1, 0, CODE, 0.45)
            for (let i = 0; i < 8; i++) {
              const yy = top - ((t * 180 + i * e.h / 8 + hash(i) * 6) % e.h)
              bolts.add(x + (hash(i * 13) - 0.5) * e.w * 0.8, yy, (hash(i * 7) - 0.5) * 10, 3 + hash(i * 3) * 7, 2, 2, 0, hash(i + Math.floor(t * 20)) > 0.8 ? CODE_HI : CODE, 0.9)
            }
          } else if (e.kind === 'stream') {
            // Two strands of prompt glyphs pouring out along the hit box, twisting around each other.
            const dir = Math.sign(e.x) || 1, x0 = x - (dir * e.w) / 2
            glows.add(x, y, -2, e.w * 1.2, e.h * 1.5, 1, 0, TEXT, 0.3 * e.alpha)
            for (let k = 0; k < 2; k++) {
              for (let i = 0; i < 9; i++) {
                const u = (i / 9 + t * 2.5) % 1
                const yy = y + Math.sin(u * Math.PI * 3 + k * Math.PI + t * 18) * e.h * 0.35
                bolts.add(x0 + dir * u * e.w, yy, 5 + k, 2 + hash(i * 7 + k) * 3, 1.5, 1, 0, hash(i + k * 9 + Math.floor(t * 20)) > 0.75 ? TEXT_HI : TEXT, e.alpha * (1 - 0.5 * u))
              }
            }
            if (e.power === 1 && ledger.once(s.frame, `stream:${p.id}`)) {
              // The release pulse: glyphs blown out ahead.
              for (let i = 0; i < 14; i++) {
                bits.spawn({ x: x0 + dir * e.w, y: y + (hash(i + s.frame) - 0.5) * e.h, z: (hash(i * 5) - 0.5) * 12, vx: dir * (2 + hash(i * 3 + s.frame) * 4), vy: (hash(i * 11) - 0.5) * 2, drag: 0.9, life: 16, size: 2 + hash(i) * 2, c0: TEXT_HI, c1: TEXT, frame: s.frame, owner: p.id })
              }
            }
          } else if (e.kind === 'promptBox') {
            const k = Math.min(1, 0.3 + e.alpha), w = e.w * k, h = e.h * k
            glows.add(x, y, -2, w * 1.6, h * 2, 1, 0, VIOLET, 0.35 * e.alpha)
            dark.add(x, y, 4, w, h, 4, 0, '#15111d', 0.9 * e.alpha)
            for (let row = 0; row < 3; row++) {
              const len = w * (0.3 + 0.45 * hash(row + 3)), ry = y + h * 0.28 - row * h * 0.26
              bolts.add(x - w * 0.4 + len / 2, ry, 6.5, len, 1.6, 1, 0, row === 0 ? '#f2e6ff' : VIOLET, e.alpha)
            }
            if (Math.floor(t * 4) % 2 === 0) bolts.add(x + w * 0.36, y - h * 0.24, 6.5, 1.6, h * 0.3, 1, 0, '#ffffff', e.alpha) // blinking cursor
          } else if (e.kind === 'drain') {
            const ax = x, ay = y, bx = ox + e.tx!, by = oy + e.ty!
            const len = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / len, ny = (bx - ax) / len
            for (let k = 0; k < 3; k++) {
              const curve = (u: number, o: THREE.Vector2) => {
                const wv = Math.sin(u * Math.PI * 2.5 + t * 8 + k * 2.1) * 7 * Math.sin(u * Math.PI)
                o.set(ax + (bx - ax) * u + nx * wv, ay + (by - ay) * u + ny * wv + (k - 1) * 3 * Math.sin(u * Math.PI))
              }
              strand(curve, 14, 0.4, k * 7, 3.2, '#1a0f26', 0.85, 3, dark)
              strand(curve, 14, 0.4, k * 7, 1, VIOLET, 0.9, 5)
            }
            glows.add(bx, by, 2, 30, 30, 1, 0, VIOLET, 0.35 + 0.15 * Math.sin(t * 12))
          } else if (e.kind === 'fizzle') {
            // Sputtering red sparks and grey smoke at the stylus; a burst of error bits when it starts.
            if (ledger.once(s.frame, `fizzle:${p.id}`)) {
              for (let i = 0; i < (e.alpha === 1 ? 12 : 2); i++) {
                const a = hash(i * 5 + s.frame) * Math.PI * 2, v = 1 + hash(i + s.frame * 3) * 2.5
                sparks.spawn({ x, y, z: 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 1, gravity: 0.18, drag: 0.92, life: 14, size: 2.2, stretch: 0.5, c0: '#ffd2a0', c1: EMBER, frame: s.frame, owner: p.id })
              }
              if (s.frame % 3 === 0) smoke.spawn({ x, y, z: 4, vx: (hash(s.frame) - 0.5) * 0.4, vy: 0.7, life: 34, size: 6, grow: 2, c0: '#6b6570', c1: '#3c3940', alpha: 0.55 * e.alpha, frame: s.frame, owner: p.id })
            }
            glows.add(x, y, 9, 14, 14, 1, 0, EMBER, (0.3 + 0.4 * hash(Math.floor(t * 30))) * e.alpha)
          } else if (e.kind === 'promptCharge') {
            // Glyphs orbit the hand, more and wider as the charge builds; the stage sets their colour.
            const st = e.power ?? 0, c = STAGE_COLORS[st], n = 6 + Math.round(18 * e.w), rad = 8 + 14 * e.w
            glows.add(x, y, 4, 14 + 30 * e.w, 14 + 30 * e.w, 1, 0, c, (0.4 + 0.3 * e.w) * e.alpha)
            for (let i = 0; i < n; i++) {
              const a = (i / n) * Math.PI * 2 + t * (3 + st)
              bolts.add(x + Math.cos(a) * rad, y + Math.sin(a) * rad * 0.45, Math.sin(a) * rad, 3.6, 2.2, 2, 0, hash(i + Math.floor(t * 15)) > 0.85 ? '#ffffff' : c, e.alpha)
            }
            if (st === 3) glows.add(x, y, 6, 10, 10, 1, 0, '#ffffff', 0.7 * e.alpha)
          }
        }
      }
      // Tablets: on the floor (blinking before they vanish), or in the holder's hand.
      let tn = 0
      for (const it of s.items) {
        if (it.kind !== 'tablet') continue
        if (!tablets[tn]) { tablets[tn] = makeTabletMesh(); r.fx.add(tablets[tn].group) }
        const tb = tablets[tn++], g = tb.group, sz = ITEM_SIZE.tablet
        g.scale.set(toPx(sz.w), toPx(sz.h), toPx(sz.w))
        if (it.heldBy >= 0) {
          const h = s.players[it.heldBy]
          g.position.set(toPx(h.x) + h.facing * 12, centreY(h), 10)
          g.rotation.set(0, h.facing * 0.5, h.facing * -0.3)
          g.visible = true
        } else {
          const w = toWorld(it.x, it.y)
          g.position.set(w.x, w.y + toPx(sz.h) / 2, 0)
          g.rotation.set(0, 0.4, 0.12)
          g.visible = it.life > 120 || Math.floor(it.life / 6) % 2 === 0
        }
        tb.screen.emissiveIntensity = 1.2 + 0.5 * Math.sin(t * 6)
      }
      for (let i = tn; i < tablets.length; i++) tablets[i].group.visible = false
      bolts.end(); dark.end(); glows.end()
      for (const x of [sparks, bits, wisps, smoke, rings]) x.update(dt)
    },
    dispose() {
      for (const b of [bolts, dark, glows]) { r.fx.remove(b.mesh); b.dispose() }
      for (const x of [sparks, bits, wisps, smoke, rings]) { r.fx.remove(x.batch.mesh); x.dispose() }
      for (const tb of tablets) { r.fx.remove(tb.group); tb.dispose() }
      for (const m of [glows.mesh, wisps.batch.mesh, smoke.batch.mesh]) (m.material as THREE.MeshBasicMaterial).map?.dispose()
    },
  }
}
