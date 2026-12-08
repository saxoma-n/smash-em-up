import { expect, test } from 'vitest'
import { FP } from '../src/sim/fixed'
import { cosFP, sinFP } from '../src/sim/trig'

test('trig table', () => { expect(sinFP(0)).toBe(0); expect(sinFP(90)).toBe(FP); expect(cosFP(0)).toBe(FP); expect(cosFP(180)).toBe(-FP); expect(sinFP(-90)).toBe(-FP); expect(sinFP(450)).toBe(FP) })
