import type { CharacterDef, ProjectileDef } from '../characters/types'
import { FP } from './fixed'
import type { Stage } from './stage'
import type { GameState, Projectile } from './types'

// Projectiles: spawned by moves with a `spawn`, flown in array order, hit via combat.ts
// (resolveHits), and removed on expiry, on leaving the blast zone, on hitting anything, or when
// their owner is KO'd (checkKOs). They ignore platforms.

export const MAX_PROJECTILES = 8 // per game; a spawn at the cap is skipped

export function projectileDef(_state: GameState, pr: Projectile, defs: Record<string, CharacterDef>): ProjectileDef {
  return defs[pr.charId].projectiles![pr.kind]
}

// Fires each attacking player's move spawn on its spawn frame, players in index order.
export function spawnProjectiles(state: GameState, defs: Record<string, CharacterDef>): void {
  for (const p of state.players) {
    if (p.status !== 'attack' || p.moveId === null || p.respawn > 0) continue
    const def = defs[p.charId]
    const sp = def.moves[p.moveId]?.spawn
    if (!sp || p.statusFrame !== sp.frame || state.projectiles.length >= MAX_PROJECTILES) continue
    const pd = def.projectiles![sp.kind]
    state.projectiles.push({
      owner: p.id, charId: p.charId, kind: sp.kind,
      x: p.x + p.facing * sp.x + 0, // + 0 normalises -0 (JSON round trip)
      y: p.y - (def.stats.height >> 1) + sp.y,
      vx: p.facing * pd.vx + 0, vy: pd.vy, facing: p.facing, life: pd.life, dmgScale: FP, reflected: 0,
    })
  }
}

// Moves every projectile one frame and drops the expired and the ones whose centre left the blast zone.
export function stepProjectiles(state: GameState, defs: Record<string, CharacterDef>, stage: Stage): void {
  const b = stage.blast
  for (const pr of state.projectiles) {
    pr.vy += projectileDef(state, pr, defs).gravity
    pr.x += pr.vx
    pr.y += pr.vy
    pr.life--
  }
  state.projectiles = state.projectiles.filter(pr => pr.life > 0 && pr.x >= b.left && pr.x <= b.right && pr.y >= b.top && pr.y <= b.bottom)
}
