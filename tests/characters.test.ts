import { expect, test } from 'vitest'
import { CHARACTERS, validateCharacters } from '../src/characters'

test('registry passes load-time validation', () => {
  expect(() => validateCharacters(CHARACTERS)).not.toThrow()
})

test('validation rejects a character with weight <= 0', () => {
  const b = CHARACTERS.bruiser
  for (const weight of [0, -5]) {
    expect(() => validateCharacters({ bad: { ...b, id: 'bad', stats: { ...b.stats, weight } } })).toThrow(/weight/)
  }
})
