import { spawnsOf, type CharacterDef, type HitStats, type ProjectileDef } from '../characters/types'
import { fmul, FP } from './fixed'
import type { Stage } from './stage'
import { ITEM_TABLET, TABLET_PROJECTILE } from './items'
import type { GameState, PlayerState, Projectile } from './types'

// Projectiles: spawned by moves with a `spawn`, flown in array order, hit via combat.ts
// (resolveHits), and removed on expiry, on leaving the blast zone, on hitting anything (unless
// pierce or boomerang), or when their owner is KO'd (checkKOs). Only those with a `floor` meet
// platform tops. A boomerang is the owner's hat: hatOff = 1 while it flies (spawnProjectiles), 0
// when caught, 2 when it becomes a 'hat' item (owner hit, or its life ran out).

export const MAX_PROJECTILES = 8 // per game; a spawn at the cap is skipped

export function projectileDef(_state: GameState, pr: Projectile, defs: Record<string, CharacterDef>): ProjectileDef {
  return projectileDefOf(defs[pr.charId], pr.kind)
}
// The def behind a projectile kind: the character's projectiles[kind], or the thrown tablet.
export function projectileDefOf(def: CharacterDef, kind: number): ProjectileDef {
  return kind === ITEM_TABLET ? TABLET_PROJECTILE : def.projectiles![kind]
}

export const BOUNCE = 141 // FP: a floor bounce keeps 0.55 of vy

const returning = (pd: ProjectileDef, pr: Projectile) => pd.boomerang !== undefined && pr.age > pd.boomerang.outFrames

const lerp = (a: number, b: number, t: number) => a + Math.floor(((b - a) * t) / FP)

export interface ProjectileStats extends HitStats { w: number; h: number }

// What a projectile instance hits with and how big it is: base -> full by power, then decay by age
// (or a returning boomerang's returnHit), then the reflect damage multiplier.
export function projectileStats(pd: ProjectileDef, pr: Projectile): ProjectileStats {
  const t = pr.power
  const full = pd.full
  const back = returning(pd, pr) ? pd.boomerang!.returnHit : undefined
  if (back) return { w: pd.w, h: pd.h, ...back, damage: pr.dmgScale !== FP ? fmul(back.damage, pr.dmgScale) : back.damage }
  let damage = full ? lerp(pd.damage, full.damage, t) : pd.damage
  if (pd.decay && pr.age > pd.decay.after) damage = pd.decay.damage
  if (pr.dmgScale !== FP) damage = fmul(damage, pr.dmgScale)
  return {
    w: full ? lerp(pd.w, full.w, t) : pd.w,
    h: full ? lerp(pd.h, full.h, t) : pd.h,
    damage,
    baseKb: full ? lerp(pd.baseKb, full.baseKb, t) : pd.baseKb,
    kbGrowth: full ? lerp(pd.kbGrowth, full.kbGrowth, t) : pd.kbGrowth,
    angle: pd.angle, hitstun: pd.hitstun, shieldstun: pd.shieldstun,
  }
}

// Fires each attacking player's move spawn on its spawn frame, players in index order. frozen[i]:
// player i was frozen in hitlag this frame, so its statusFrame did not advance and it must not fire again.
export function spawnProjectiles(state: GameState, defs: Record<string, CharacterDef>, frozen: readonly boolean[] = []): void {
  for (const p of state.players) {
    if (p.status !== 'attack' || p.moveId === null || p.respawn > 0 || frozen[p.id]) continue
    const def = defs[p.charId]
    const m = def.moves[p.moveId]
    const sp = m && spawnsOf(m).find(s => s.frame === p.statusFrame)
    if (!sp || state.projectiles.length >= MAX_PROJECTILES) continue
    const pd = def.projectiles![sp.kind]
    // A stored-charge fire move spends the charge: power = storedCharge / max.
    const cs = def.moves.nspecial?.chargeSpecial
    let power = 0
    if (cs && (cs.fireMove === p.moveId || cs.stages?.some(st => st.fireMove === p.moveId))) { power = Math.floor((p.storedCharge * FP) / cs.max); p.storedCharge = 0 }
    if (pd.boomerang) p.hatOff = 1
    const vx = pd.full ? lerp(pd.vx, pd.full.vx, power) : pd.vx
    state.projectiles.push({
      owner: p.id, charId: p.charId, kind: sp.kind,
      x: p.x + p.facing * sp.x + 0, // + 0 normalises -0 (JSON round trip)
      y: p.y - (def.stats.height >> 1) + sp.y,
      vx: p.facing * vx + 0, vy: pd.vy, facing: p.facing, life: pd.life, dmgScale: FP, reflected: 0, power, age: 0, hits: [],
    })
  }
}

// A new projectiles[kind] of pr's character where pr is, same owner and facing (onContact).
export function spawnChild(pr: Projectile, kind: number, defs: Record<string, CharacterDef>, y = pr.y): Projectile {
  const cd = defs[pr.charId].projectiles![kind]
  return { owner: pr.owner, charId: pr.charId, kind, x: pr.x, y, vx: pr.facing * cd.vx + 0, vy: cd.vy, facing: pr.facing, life: cd.life, dmgScale: FP, reflected: 0, power: 0, age: 0, hits: [] }
}

// A flying hat becomes a 'hat' item where it is; its owner's hatOff becomes 2.
export function dropHat(state: GameState, pr: Projectile): void {
  state.projectiles = state.projectiles.filter(q => q !== pr)
  state.items.push({ kind: 'hat', owner: pr.owner, x: pr.x, y: pr.y, vx: 0, vy: 0, life: 0, heldBy: -1 })
  state.players[pr.owner].hatOff = 2
}

// The boomerang p owns, if one is flying.
export function hatOf(state: GameState, p: PlayerState, defs: Record<string, CharacterDef>): Projectile | undefined {
  return state.projectiles.find(pr => pr.owner === p.id && projectileDef(state, pr, defs).boomerang)
}

const clampAbs = (v: number, max: number) => Math.max(-max, Math.min(max, v))

// Highest platform top a box bottom crossed going down from `from` to `to` at x, or null.
function floorCrossed(stage: Stage, x: number, from: number, to: number): number | null {
  let top: number | null = null
  for (const pl of stage.platforms) {
    if (x < pl.x1 || x > pl.x2 || from > pl.y || to < pl.y) continue
    if (top === null || pl.y < top) top = pl.y
  }
  return top
}

// Homing: vy moves toward the nearest in-play opponent's body-centre y (|dx| + |dy|, ties to the
// lowest id) by at most accel per frame, within +-maxVy. No target: vy is unchanged.
function steer(state: GameState, pr: Projectile, h: { accel: number; maxVy: number }, defs: Record<string, CharacterDef>): void {
  let ty = 0, best = -1
  for (const p of state.players) {
    if (p.id === pr.owner || p.status === 'dead' || p.respawn > 0) continue
    const cy = p.y - (defs[p.charId].stats.height >> 1)
    const d = Math.abs(p.x - pr.x) + Math.abs(cy - pr.y)
    if (best === -1 || d < best) { best = d; ty = cy }
  }
  if (best === -1) return
  const want = Math.max(-h.maxVy, Math.min(h.maxVy, ty - pr.y))
  pr.vy = pr.vy < want ? Math.min(pr.vy + h.accel, want) : Math.max(pr.vy - h.accel, want)
}

// Moves every projectile one frame and drops the expired and the ones whose centre left the blast zone.
// Also: boomerangs home back after outFrames (vx and vy each move accel a frame toward the owner's
// body centre, capped at |vx| of the def) and are caught by touching their owner (hatOff 0, catchLag
// frames of landing lag if the owner was free to act); one that runs out of life drops as a hat item.
// sustain keeps life while the owner holds its move on the hold frame. floor: a box bottom crossing a
// platform top going down bounces (vy x BOUNCE / 256) or bursts (onContact child standing on the top).
export function stepProjectiles(state: GameState, defs: Record<string, CharacterDef>, stage: Stage): void {
  const b = stage.blast
  const gone = new Set<Projectile>()
  const born: Projectile[] = []
  for (const pr of state.projectiles) {
    const pd = projectileDef(state, pr, defs)
    const owner = state.players[pr.owner]
    const odef = defs[owner.charId]
    const ocy = owner.y - (odef.stats.height >> 1)
    if (pd.homing) steer(state, pr, pd.homing, defs)
    const bm = pd.boomerang
    if (bm && pr.age >= bm.outFrames) {
      const max = Math.abs(pd.vx)
      pr.vx = clampAbs(pr.vx + Math.sign(owner.x - pr.x) * bm.accel, max) + 0
      pr.vy = clampAbs(pr.vy + Math.sign(ocy - pr.y) * bm.accel, max) + 0
      if (pr.vx !== 0) pr.facing = pr.vx > 0 ? 1 : -1
    }
    pr.vy += pd.gravity
    const half = projectileStats(pd, pr).h >> 1
    const bottom = pr.y + half
    pr.x += pr.vx
    pr.y += pr.vy
    const hold = owner.status === 'attack' && owner.moveId !== null ? odef.moves[owner.moveId]?.hold : undefined
    // Sustained only on frames the owner actually holds the move (holdFrames counts those).
    // Only a move that fires this projectile sustains it (not a reflector who now owns it and holds another move).
    if (!(pd.sustain && hold && owner.charId === pr.charId && odef.moves[owner.moveId!]?.spawn?.kind === pr.kind && owner.statusFrame === hold.frame && owner.holdFrames > 0)) pr.life--
    pr.age++
    if (pd.floor && pr.vy >= 0) {
      const top = floorCrossed(stage, pr.x, bottom, pr.y + half)
      if (top !== null && pd.floor === 'bounce') { pr.y = top - half; pr.vy = -fmul(pr.vy, BOUNCE) + 0 }
      else if (top !== null) {
        gone.add(pr)
        if (pd.onContact) born.push(spawnChild(pr, pd.onContact.spawn, defs, top - (defs[pr.charId].projectiles![pd.onContact.spawn].h >> 1)))
      }
    }
    if (bm && returning(pd, pr) && !gone.has(pr) && owner.status !== 'dead' && owner.respawn <= 0
      && 2 * Math.abs(pr.x - owner.x) < pd.w + odef.stats.width && 2 * Math.abs(pr.y - ocy) < pd.h + odef.stats.height) {
      gone.add(pr)
      owner.hatOff = 0
      if (['idle', 'run', 'jump', 'fall'].includes(owner.status)) { owner.status = 'landing'; owner.statusFrame = 0; owner.lag = bm.catchLag }
    }
  }
  const expired = state.projectiles.filter(pr => !gone.has(pr) && pr.life <= 0 && projectileDef(state, pr, defs).boomerang)
  state.projectiles = state.projectiles.filter(pr => !gone.has(pr) && pr.life > 0 && pr.x >= b.left && pr.x <= b.right && pr.y >= b.top && pr.y <= b.bottom).concat(born)
  for (const pr of expired) { state.projectiles.push(pr); dropHat(state, pr) }
}
