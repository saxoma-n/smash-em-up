import { BRUISER } from './bruiser'
import type { CharacterDef } from './types'

export type { CharStats, CharacterDef, MoveDef } from './types'

export const CHARACTERS: Record<string, CharacterDef> = {
  bruiser: BRUISER,
}
