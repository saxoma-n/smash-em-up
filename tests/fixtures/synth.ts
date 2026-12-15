import { CHARACTERS } from '../../src/characters'
import type { CharacterDef, MoveDef } from '../../src/characters/types'
import { SHOOTER } from './shooter'
import { TESTER } from './tester'

export { SHOOTER, TESTER }

// A synthetic test character: TESTER's stats with the given moves (and any other overrides).
export function synthChar(id: string, moves: Record<string, MoveDef>, extra: Partial<CharacterDef> = {}): CharacterDef {
  return { ...TESTER, id, name: id, moves, projectiles: undefined, ...extra }
}

// The game roster plus the given characters, keyed by id (pass as step/createGame defs).
export function defsWith(...chars: CharacterDef[]): Record<string, CharacterDef> {
  const out: Record<string, CharacterDef> = { ...CHARACTERS }
  for (const c of chars) out[c.id] = c
  return out
}
