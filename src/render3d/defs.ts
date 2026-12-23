import { CHARACTERS, type CharacterDef } from '../characters'

// Character data for a charId (the renderer works on the shipped roster plus any test registration).
export function charDefOf(id: string): CharacterDef {
  const d = CHARACTERS[id]
  if (!d) throw new Error(`render3d: unknown character ${id}`)
  return d
}
