import { BRUISER } from './bruiser'
import type { CharacterDef } from './types'

export type { CharStats, CharacterDef, HitboxDef, MoveDef } from './types'

// Throws on defs the sim cannot run: knockback divides by weight, so it must be positive;
// hitbox groups feed hitKey, so they must be non-negative integers.
export function validateCharacters(chars: Record<string, CharacterDef>): void {
  for (const [key, c] of Object.entries(chars)) {
    if (!(c.stats.weight > 0)) throw new Error(`character ${key}: stats.weight must be > 0, got ${c.stats.weight}`)
    for (const [moveId, m] of Object.entries(c.moves)) {
      for (const hb of m.hitboxes) {
        if (!(Number.isInteger(hb.group) && hb.group >= 0)) throw new Error(`character ${key}: move ${moveId} hitbox group must be a non-negative integer, got ${hb.group}`)
      }
    }
  }
}

export const CHARACTERS: Record<string, CharacterDef> = {
  bruiser: BRUISER,
}
validateCharacters(CHARACTERS) // load-time check
