import type { CharacterDef, MoveDef } from '../characters/types'
import { hitlagFor, knockback, launch, worldAngle } from './combat'
import { FP, fmul } from './fixed'
import { dropItem } from './items'
import { startMove } from './moves'
import { horizontal, STICK_DOWN } from './physics'
import { dropHat, projectileDef, projectileStats } from './projectiles'
import { cosFP, sinFP } from './trig'
import { BTN, NEUTRAL, type FrameInput, type GameState, type PlayerState } from './types'

// Locks (MoveDef.lock / drain / release): Prem's drain and Marco's vacuum.
//
// A holder (holding = victim id) is a player in a move that some MoveDef.lock names as onCatch; the
// victim (heldBy = holder id) has status 'held': step skips its defense, moves and movement, and
// updateLocks pins its body centre to the lock box centre. Every frame, before anything else here,
// a link whose holder is no longer in such a move (hit, KO'd, move ended or changed) or whose victim
// is out of play is dropped with no launch (freeLock), so a victim can never stay held.

const inPlay = (p: PlayerState) => p.status !== 'dead' && p.respawn <= 0
const overlaps = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) =>
  2 * Math.abs(ax - bx) < aw + bw && 2 * Math.abs(ay - by) < ah + bh
const isUp = (i: FrameInput) => (i.buttons & BTN.UP) !== 0 || i.sy <= -STICK_DOWN

// The lock whose onCatch is `moveId` (the move a holder is in).
function lockFor(def: CharacterDef, moveId: string): MoveDef['lock'] {
  for (const m of Object.values(def.moves)) if (m.lock?.onCatch === moveId) return m.lock
  return undefined
}

// Release / capture angle: forward 30, stick up 85, stick back 150 (facing-relative).
function stickDir(input: FrameInput, facing: 1 | -1): number {
  return isUp(input) ? 85 : horizontal(input) === -facing ? 150 : 30
}

// A captured projectile is re-fired along the stick: straight forward 0, up 90, back 180 (the doc:
// "straight forward by default").
function projectileDir(input: FrameInput, facing: 1 | -1): number {
  return isUp(input) ? 90 : horizontal(input) === -facing ? 180 : 0
}

const OWN_CAPTURE_AGE = 30 // the holder's own projectile is capturable only once it is this old, so a held
// vacuum never re-catches the meatball the same move just fired

// Unlinks p from whoever it holds and whoever holds it. A freed victim falls from where it is, unlaunched.
export function freeLock(s: GameState, p: PlayerState): void {
  const letGo = (v: PlayerState) => {
    v.heldBy = -1
    if (v.status === 'held') { v.status = 'fall'; v.statusFrame = 0; v.grounded = false; v.onPlatform = -1 }
  }
  if (p.holding >= 0) { letGo(s.players[p.holding]); p.holding = -1 }
  if (p.heldBy >= 0) { s.players[p.heldBy].holding = -1; letGo(p) }
}

function place(v: PlayerState, h: PlayerState, lock: NonNullable<MoveDef['lock']>, defs: Record<string, CharacterDef>): void {
  v.x = h.x + h.facing * lock.x + 0
  v.y = h.y - (defs[h.charId].stats.height >> 1) + lock.y + (defs[v.charId].stats.height >> 1)
  if (h.grounded && v.y > h.y) v.y = h.y // never below a grounded holder's feet (inside the floor)
  v.vx = 0
  v.vy = 0
}

// Step, after every player's movement: keep, drain, release, then new catches (players in index order).
// frozen[i]: player i was in hitlag this frame (its statusFrame did not move, so it neither ticks nor catches).
export function updateLocks(s: GameState, inputs: readonly FrameInput[], frozen: readonly boolean[], defs: Record<string, CharacterDef>): void {
  for (const h of s.players) {
    if (h.holding < 0) continue
    const v = s.players[h.holding]
    const def = defs[h.charId]
    const m = h.status === 'attack' && h.moveId !== null ? def.moves[h.moveId] : undefined
    const lock = m && inPlay(h) ? lockFor(def, h.moveId!) : undefined
    if (!m || !lock || v.heldBy !== h.id || !inPlay(v)) { freeLock(s, h); continue }
    place(v, h, lock, defs)
    if (frozen[h.id]) continue
    const d = m.drain
    if (d && h.statusFrame > 0 && h.statusFrame % d.every === 0 && h.statusFrame / d.every <= d.count) {
      let amt = d.min + Math.floor(((d.max - d.min) * Math.min(Math.max(h.percent, 0), 1500)) / 1500)
      if (v.facing === h.facing) amt = Math.floor((amt * d.behindMul) / FP) // caught from behind
      v.percent += amt
      h.percent = Math.max(0, h.percent - amt)
      s.events.push({ kind: 'drain', x: v.x, y: v.y - (defs[v.charId].stats.height >> 1), attacker: h.id, target: v.id, damage: amt, angle: 0 })
      s.lastHit = { attacker: h.id, target: v.id, move: h.moveId!, damage: amt }
    }
    const r = m.release
    if (r && h.statusFrame === r.frame) {
      const hb = { ...r, angle: r.dirByStick ? stickDir(inputs[h.id], h.facing) : r.angle }
      freeLock(s, h)
      dropItem(s, v)
      const kb = knockback(v.percent, defs[v.charId].stats.weight, hb)
      v.percent += hb.damage
      launch(v, hb, kb, h.facing)
      const hl = hitlagFor(hb.damage)
      h.hitlag = Math.max(h.hitlag, hl)
      v.hitlag = Math.max(v.hitlag, hl)
      s.events.push({ kind: 'hit', x: v.x, y: v.y - (defs[v.charId].stats.height >> 1), attacker: h.id, target: v.id, damage: hb.damage, angle: worldAngle(hb.angle, h.facing) })
      s.lastHit = { attacker: h.id, target: v.id, move: h.moveId!, damage: hb.damage }
    }
  }
  for (const h of s.players) {
    if (!inPlay(h) || frozen[h.id] || h.status !== 'attack' || h.moveId === null || h.holding >= 0 || h.heldBy >= 0) continue
    const def = defs[h.charId]
    const lock = def.moves[h.moveId]?.lock
    if (!lock || h.statusFrame < lock.from || h.statusFrame > lock.to) continue
    const bx = h.x + h.facing * lock.x
    const by = h.y - (def.stats.height >> 1) + lock.y
    if (lock.captureProjectiles) {
      const r = def.moves[lock.onCatch]?.release
      for (const pr of s.projectiles) {
        if (pr.owner === h.id && (pr.reflected > 0 || pr.age <= OWN_CAPTURE_AGE)) continue // own projectiles (Marco's meatball): once, and not the one just fired
        const pdef = projectileDef(s, pr, defs)
        const ps = projectileStats(pdef, pr)
        if (!overlaps(bx, by, lock.w, lock.h, pr.x, pr.y, ps.w, ps.h)) continue
        if (pdef.boomerang) { dropHat(s, pr); continue } // a hat sucked off course is knocked to the floor
        const angle = r?.dirByStick ? projectileDir(inputs[h.id], h.facing) : 0
        const speed = Math.max(Math.abs(pr.vx), Math.abs(pr.vy))
        s.events.push({ kind: 'reflect', x: pr.x, y: pr.y, attacker: h.id, target: pr.owner, damage: 0, angle: 0 })
        pr.owner = h.id
        pr.facing = h.facing
        pr.vx = h.facing * fmul(speed, cosFP(angle)) + 0
        pr.vy = -fmul(speed, sinFP(angle)) + 0
        pr.dmgScale = fmul(pr.dmgScale, 384)
        pr.reflected++
        pr.hits = []
      }
    }
    const v = s.players.find(q => {
      if (q === h || !inPlay(q) || q.invuln > 0 || q.heldBy >= 0 || q.holding >= 0) return false
      const qs = defs[q.charId].stats
      return overlaps(bx, by, lock.w, lock.h, q.x, q.y - (qs.height >> 1), qs.width, qs.height)
    })
    if (!v) continue
    h.holding = v.id
    v.heldBy = h.id
    v.status = 'held'
    v.statusFrame = 0
    v.moveId = null
    v.hitIds = []
    v.hitstun = 0
    v.shieldstun = 0
    v.lag = 0
    v.buried = 0
    v.stallLeft = 0
    v.grounded = false
    v.onPlatform = -1
    startMove(h, lock.onCatch, NEUTRAL, def)
    place(v, h, lock, defs)
  }
}
