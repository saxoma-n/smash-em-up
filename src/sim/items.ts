import type { CharacterDef, ProjectileDef } from '../characters/types'
import { FP, toFixed } from './fixed'
import type { Stage } from './stage'
import { BTN, type FrameInput, type GameState, type Item, type PlayerState, type Status } from './types'

// Items: the tablet a drained Token Budget drops, and Marco's dropped hat.
//
// - A tablet drops at its owner's feet on the frame the owner's tokenCooldown starts, and lies there
//   TABLET_LIFE frames. Any fighter overlapping it picks it up with a new ATTACK press (instead of
//   attacking); the next ATTACK throws it as a TABLET_PROJECTILE (Projectile.kind ITEM_TABLET).
// - A hat appears where a flying hat was when its owner was hit (or where it expired). Only its owner
//   takes it back, by touch. It never expires.
// - Held items ride at the holder's feet. An unshielded hit drops a held item (combat.ts); a KO removes
//   it (koItems). Loose items fall under ITEM_GRAVITY onto platform tops and leave at the blast zone.

const f = toFixed
export const ITEM_TABLET = -1 // Projectile.kind of a thrown tablet (stats: TABLET_PROJECTILE)
export const TABLET_PROJECTILE: ProjectileDef = { move: 'tablet', w: f(20), h: f(26), vx: f(9), vy: 0, gravity: 0, life: 60, damage: 180, baseKb: f(6), kbGrowth: f(9), angle: 35, hitstun: 22 }
export const TABLET_LIFE = 600
export const ITEM_GRAVITY = 128 // 0.5 px/frame^2
export const ITEM_FALL = f(8) // max fall speed
export const ITEM_SIZE: Record<Item['kind'], { w: number; h: number }> = { tablet: { w: f(20), h: f(26) }, hat: { w: f(28), h: f(20) } }

const ACTIONABLE: readonly Status[] = ['idle', 'run', 'jump', 'fall']
const inPlay = (p: PlayerState) => p.status !== 'dead' && p.respawn <= 0

function touches(it: Item, p: PlayerState, defs: Record<string, CharacterDef>): boolean {
  const st = defs[p.charId].stats
  const sz = ITEM_SIZE[it.kind]
  return 2 * Math.abs(it.x - p.x) < sz.w + st.width && 2 * Math.abs((it.y - (sz.h >> 1)) - (p.y - (st.height >> 1))) < sz.h + st.height
}

// Removes the items `drop` selects and re-derives every PlayerState.item from heldBy.
export function removeItems(s: GameState, drop: (it: Item) => boolean): void {
  s.items = s.items.filter(it => !drop(it))
  for (const p of s.players) p.item = s.items.findIndex(it => it.heldBy === p.id)
}

// A held item falls free where its holder stands.
export function dropItem(s: GameState, p: PlayerState): void {
  if (p.item < 0) return
  const it = s.items[p.item]
  it.heldBy = -1; it.x = p.x; it.y = p.y; it.vx = 0; it.vy = 0
  p.item = -1
}

// KO: the held item is removed, and the hat comes back (its item, if any, is removed).
export function koItems(s: GameState, p: PlayerState): void {
  removeItems(s, it => it.heldBy === p.id || (it.kind === 'hat' && it.owner === p.id))
  p.hatOff = 0
}

// Step, per player before move selection: a new ATTACK press by an actionable player throws the held
// item, or picks up the first loose tablet it overlaps. True if the press was used (no attack starts).
export function itemAction(s: GameState, p: PlayerState, input: FrameInput, prev: FrameInput, defs: Record<string, CharacterDef>): boolean {
  if ((input.buttons & BTN.ATTACK) === 0 || (prev.buttons & BTN.ATTACK) !== 0) return false
  if (!ACTIONABLE.includes(p.status) || p.hitstun > 0 || p.shieldstun > 0) return false
  const cy = p.y - (defs[p.charId].stats.height >> 1)
  if (p.item >= 0) {
    removeItems(s, it => it.heldBy === p.id)
    s.projectiles.push({
      owner: p.id, charId: p.charId, kind: ITEM_TABLET, x: p.x, y: cy,
      vx: p.facing * TABLET_PROJECTILE.vx + 0, vy: 0, facing: p.facing, life: TABLET_PROJECTILE.life, dmgScale: FP, reflected: 0, power: 0, age: 0, hits: [],
    })
    s.events.push({ kind: 'throw', x: p.x, y: cy, attacker: p.id, target: -1, damage: 0, angle: 0 })
    return true
  }
  const i = s.items.findIndex(it => it.kind === 'tablet' && it.heldBy === -1 && touches(it, p, defs))
  if (i < 0) return false
  s.items[i].heldBy = p.id
  p.item = i
  s.events.push({ kind: 'pickup', x: p.x, y: cy, attacker: p.id, target: p.id, damage: 0, angle: 0 })
  return true
}

// Step, after movement and locks: carry, fall and land, expire, hats back by touch, new tablets,
// and hatOff kept consistent with what exists (a hat lost off-stage, or cleared by a reset, comes back).
// emptied: ids of players whose Token Budget hit 0 this frame (each drops its tablet).
export function updateItems(s: GameState, defs: Record<string, CharacterDef>, stage: Stage, emptied: readonly number[] = []): void {
  for (const it of s.items) {
    if (it.heldBy >= 0) {
      const h = s.players[it.heldBy]
      it.x = h.x; it.y = h.y; it.vx = 0; it.vy = 0
      continue
    }
    if (it.kind === 'tablet') it.life--
    it.vy = Math.min(it.vy + ITEM_GRAVITY, ITEM_FALL)
    const prevY = it.y
    it.x += it.vx
    it.y += it.vy
    let top: number | null = null
    for (const pl of stage.platforms) {
      if (it.x < pl.x1 || it.x > pl.x2 || prevY > pl.y || it.y < pl.y) continue
      if (top === null || pl.y < top) top = pl.y
    }
    if (top !== null) { it.y = top; it.vy = 0; it.vx = 0 }
  }
  const b = stage.blast
  removeItems(s, it => (it.kind === 'tablet' && it.heldBy === -1 && it.life <= 0) || it.x < b.left || it.x > b.right || it.y < b.top || it.y > b.bottom)
  removeItems(s, it => {
    if (it.kind !== 'hat') return false
    const o = s.players[it.owner]
    if (!inPlay(o) || !touches(it, o, defs)) return false
    o.hatOff = 0
    return true
  })
  for (const p of s.players) {
    if (p.status !== 'dead' && emptied.includes(p.id)) {
      s.items.push({ kind: 'tablet', owner: p.id, x: p.x, y: p.y, vx: 0, vy: 0, life: TABLET_LIFE, heldBy: -1 })
    }
    if (p.hatOff === 2 && !s.items.some(it => it.kind === 'hat' && it.owner === p.id)) p.hatOff = 0
    if (p.hatOff === 1 && !s.projectiles.some(pr => pr.owner === p.id && defs[pr.charId].projectiles?.[pr.kind]?.boomerang)) p.hatOff = 0
  }
}
