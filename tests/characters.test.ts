import { expect, test, vi } from 'vitest'
import { CHARACTERS, validateCharacters } from '../src/characters'

test('registry passes load-time validation', () => {
  expect(() => validateCharacters(CHARACTERS)).not.toThrow()
})

test('validation rejects a character with weight <= 0', () => {
  const b = CHARACTERS.tester
  for (const weight of [0, -5]) {
    expect(() => validateCharacters({ bad: { ...b, id: 'bad', stats: { ...b.stats, weight } } })).toThrow(/weight/)
  }
})

test('validation rejects a hitbox group that is negative or non-integer', () => {
  const b = CHARACTERS.tester
  for (const group of [-1, 1.5]) {
    const jab = { ...b.moves.jab, hitboxes: [{ ...b.moves.jab.hitboxes[0], group }] }
    const bad = { bad: { ...b, id: 'bad', moves: { ...b.moves, jab } } }
    expect(() => validateCharacters(bad)).toThrow(/group/)
  }
})

test('the game roster is ekansh, prem and marco', async () => {
  vi.resetModules()
  const fresh = await import('../src/characters/index')
  expect(Object.keys(fresh.CHARACTERS).sort()).toEqual(['ekansh', 'marco', 'prem'])
})
