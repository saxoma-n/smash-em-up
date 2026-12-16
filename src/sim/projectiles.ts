import type { CharacterDef, HitStats, ProjectileDef } from '../characters/types'
import { fmul, FP } from './fixed'
import type { Stage } from './stage'
import type { GameState, Projectile } from './types'

// Projectiles: spawned by moves with a `spawn`, flown in array order, hit via combat.ts
// (resolveHits), and removed on expiry, on leaving the blast zone, on hitting anything, or when
// their owner is KO'd (checkKOs). They ignore platforms.

export const MAX_PROJECTILES = 8 // per game; a spawn at the cap is skipped

export function projectileDef(_state: GameState, pr: Projectile, defs: Record<string, CharacterDef>): ProjectileDef {
  return defs[pr.charId].projectiles![pr.kind]
}

const lerp = (a: number, b: number, t: number) => a + Math.floor(((b - a) * t) / FP)

export interface ProjectileStats extends HitStats { w: number; h: number }

// What a projectile instance hits with and how big it is: base -> full by power, then decay by age,
// then the reflect damage multiplier.
export function projectileStats(pd: ProjectileDef, pr: Projectile): ProjectileStats {
  const t = pr.power
  const full = pd.full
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
    const sp = def.moves[p.moveId]?.spawn
    if (!sp || p.statusFrame !== sp.frame || state.projectiles.length >= MAX_PROJECTILES) continue
    const pd = def.projectiles![sp.kind]
    // A stored-charge fire move spends the charge: power = storedCharge / max.
    const cs = def.moves.nspecial?.chargeSpecial
    let power = 0
    if (cs && cs.fireMove === p.moveId) { power = Math.floor((p.storedCharge * FP) / cs.max); p.storedCharge = 0 }
    const vx = pd.full ? lerp(pd.vx, pd.full.vx, power) : pd.vx
    state.projectiles.push({
      owner: p.id, charId: p.charId, kind: sp.kind,
      x: p.x + p.facing * sp.x + 0, // + 0 normalises -0 (JSON round trip)
      y: p.y - (def.stats.height >> 1) + sp.y,
      vx: p.facing * vx + 0, vy: pd.vy, facing: p.facing, life: pd.life, dmgScale: FP, reflected: 0, power, age: 0,
    })
  }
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
export function stepProjectiles(state: GameState, defs: Record<string, CharacterDef>, stage: Stage): void {
  const b = stage.blast
  for (const pr of state.projectiles) {
    const pd = projectileDef(state, pr, defs)
    if (pd.homing) steer(state, pr, pd.homing, defs)
    pr.vy += pd.gravity
    pr.x += pr.vx
    pr.y += pr.vy
    pr.life--
    pr.age++
  }
  state.projectiles = state.projectiles.filter(pr => pr.life > 0 && pr.x >= b.left && pr.x <= b.right && pr.y >= b.top && pr.y <= b.bottom)
}
