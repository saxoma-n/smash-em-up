import { expect, test } from 'vitest'
import { CHARACTERS, validateCharacters } from '../src/characters'
import { MOVE_IDS } from '../src/characters/types'

const M = CHARACTERS.marco

test('marco is registered, passes validation, and has every move id plus his follow-up moves', () => {
  expect(M.id).toBe('marco')
  expect(M.name).toBe('Marco')
  expect(() => validateCharacters(CHARACTERS)).not.toThrow()
  for (const id of MOVE_IDS) expect(M.moves[id], id).toBeDefined()
  expect(Object.keys(M.moves).sort()).toEqual([...MOVE_IDS, 'jab2', 'jab3', 'nspecialSpit', 'dspecialCounter'].sort())
  for (const id of ['fsmash', 'usmash', 'dsmash']) expect(M.moves[id].chargeFrame, id).toBeDefined()
})

test('validation rejects a malformed armor window', () => {
  for (const armor of [{ from: -1, to: 3 }, { from: 5, to: 2 }, { from: 1.5, to: 3 }]) {
    const bad = { bad: { ...M, id: 'bad', moves: { ...M.moves, ftilt: { ...M.moves.ftilt, armor } } } }
    expect(() => validateCharacters(bad), JSON.stringify(armor)).toThrow(/armor/)
  }
})
