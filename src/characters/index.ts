import { EKANSH } from './ekansh'
import { PREM } from './prem'
import { MARCO } from './marco'
import { spawnsOf, type CharacterDef } from './types'

export type { CharStats, CharacterDef, HitboxDef, HitStats, MotionKey, MoveDef, ProjectileDef } from './types'

// Throws on defs the sim cannot run: knockback divides by weight, so it must be positive;
// hitbox groups feed hitKey, so they must be non-negative integers; a spawn must name a real projectile;
// motion frames must be strictly ascending (motionAt scans in order); armor must be a non-empty integer window; onLand must name a real move;
// every move a new field names (energy fallback, loop release, heldNext, charge stages, lock onCatch, counter move) must exist;
// rehit must be a positive integer (it divides frames); onContact must index projectiles; finalHit must fire inside the life.
export function validateCharacters(chars: Record<string, CharacterDef>): void {
  for (const [key, c] of Object.entries(chars)) {
    if (!(c.stats.weight > 0)) throw new Error(`character ${key}: stats.weight must be > 0, got ${c.stats.weight}`)
    for (const [moveId, m] of Object.entries(c.moves)) {
      for (const hb of m.hitboxes) {
        if (!(Number.isInteger(hb.group) && hb.group >= 0)) throw new Error(`character ${key}: move ${moveId} hitbox group must be a non-negative integer, got ${hb.group}`)
        if (hb.rehit !== undefined && !(Number.isInteger(hb.rehit) && hb.rehit > 0)) throw new Error(`character ${key}: move ${moveId} hitbox rehit must be a positive integer, got ${hb.rehit}`)
      }
      const named: [string, string | undefined][] = [
        ['energy.fallback', m.energy?.fallback], ['loop.release', m.loop?.release], ['chain.heldNext', m.chain?.heldNext],
        ['lock.onCatch', m.lock?.onCatch], ['counter.move', m.counter?.move],
        ...(m.chargeSpecial?.stages ?? []).map(st => ['chargeSpecial.stages fireMove', st.fireMove] as [string, string]),
      ]
      for (const [field, id] of named) if (id !== undefined && !c.moves[id]) throw new Error(`character ${key}: move ${moveId} ${field} names missing move ${id}`)
      for (const sp of spawnsOf(m)) {
        if (!(Number.isInteger(sp.kind) && sp.kind >= 0 && sp.kind < (c.projectiles?.length ?? 0))) {
          throw new Error(`character ${key}: move ${moveId} spawn.kind ${sp.kind} does not index projectiles`)
        }
      }
      m.motion?.forEach((k, i) => {
        if (!(Number.isInteger(k.frame) && k.frame >= 0)) throw new Error(`character ${key}: move ${moveId} motion frame must be a non-negative integer, got ${k.frame}`)
        if (i > 0 && !(k.frame > m.motion![i - 1].frame)) throw new Error(`character ${key}: move ${moveId} motion frames must be strictly ascending`)
      })
      if (m.chargeFrame !== undefined && !(Number.isInteger(m.chargeFrame) && m.chargeFrame >= 0 && m.chargeFrame < m.startup)) {
        throw new Error(`character ${key}: move ${moveId} chargeFrame must be an integer in 0..startup-1, got ${m.chargeFrame}`)
      }
      if (m.armor && !(Number.isInteger(m.armor.from) && Number.isInteger(m.armor.to) && m.armor.from >= 0 && m.armor.from <= m.armor.to)) {
        throw new Error(`character ${key}: move ${moveId} armor must be integer frames with 0 <= from <= to, got ${m.armor.from}..${m.armor.to}`)
      }
      if (m.chargeSpecial) {
        const fire = c.moves[m.chargeSpecial.fireMove]
        if (!fire?.spawn) throw new Error(`character ${key}: move ${moveId} chargeSpecial.fireMove must name a move with a spawn`)
        if (!(m.chargeSpecial.enter < m.startup + m.active + m.endlag)) throw new Error(`character ${key}: move ${moveId} chargeSpecial.enter must be inside the move`)
      }
      if (m.loop && !(m.loop.from <= m.loop.to)) throw new Error(`character ${key}: move ${moveId} loop needs from <= to`)
      if (m.chain && !c.moves[m.chain.next]) throw new Error(`character ${key}: move ${moveId} chain.next names missing move ${m.chain.next}`)
      if (m.freefallLandingLag !== undefined && !m.freefall) throw new Error(`character ${key}: move ${moveId} freefallLandingLag needs freefall`)
      if (m.onLand !== undefined && !c.moves[m.onLand]) throw new Error(`character ${key}: move ${moveId} onLand names missing move ${m.onLand}`)
    }
    c.projectiles?.forEach((pd, i) => {
      if (pd.rehit !== undefined && !(Number.isInteger(pd.rehit) && pd.rehit > 0)) throw new Error(`character ${key}: projectile ${i} rehit must be a positive integer, got ${pd.rehit}`)
      if (pd.onContact && !(Number.isInteger(pd.onContact.spawn) && pd.onContact.spawn >= 0 && pd.onContact.spawn < c.projectiles!.length)) throw new Error(`character ${key}: projectile ${i} onContact.spawn does not index projectiles`)
      if (pd.finalHit && !(pd.finalHit.at >= 1 && pd.finalHit.at < pd.life)) throw new Error(`character ${key}: projectile ${i} finalHit.at must be in 1..life-1`)
    })
  }
}

export const CHARACTERS: Record<string, CharacterDef> = {
  prem: PREM,
  ekansh: EKANSH,
  marco: MARCO,
}
validateCharacters(CHARACTERS) // load-time check
