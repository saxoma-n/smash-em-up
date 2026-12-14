import { expect, test } from 'vitest'
import { createRng, nextInt, nextU32 } from '../src/sim/rng'

test('rng same seed same sequence', () => { const a = createRng(7), b = createRng(7); for (let i = 0; i < 100; i++) expect(nextU32(a)).toBe(nextU32(b)) })
test('nextInt in range', () => { const r = createRng(1); for (let i = 0; i < 1000; i++) { const n = nextInt(r, 6); expect(n >= 0 && n < 6).toBe(true) } })
