import { describe, expect, it } from 'vitest'
import { PREM_DOC } from './fixtures/prem-doc'
import { MARCO_DOC } from './fixtures/marco-doc'

describe.each([['prem', PREM_DOC], ['marco', MARCO_DOC]] as const)('%s doc table', (_n, doc) => {
  it.each(Object.entries(doc))('%s is well formed', (_id, m) => {
    expect(m.total).toBeGreaterThan(0)
    for (const h of m.hits) {
      expect(h.from).toBeGreaterThanOrEqual(1)
      expect(h.to).toBeGreaterThanOrEqual(h.from)
      expect(h.to).toBeLessThanOrEqual(m.total)
      expect(h.damage).toBeGreaterThanOrEqual(1)
      expect(h.damage).toBeLessThanOrEqual(400)
    }
  })
})
