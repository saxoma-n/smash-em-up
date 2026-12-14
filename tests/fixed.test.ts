import { expect, test } from 'vitest'
import { fdiv, fmul, toFixed, toPx } from '../src/sim/fixed'

test('fixed round trip', () => { expect(toPx(toFixed(10))).toBe(10) })
test('fmul rounds down (floor)', () => { expect(fmul(toFixed(1.5), toFixed(2))).toBe(toFixed(3)); expect(fmul(-3, 128)).toBe(-2) })
test('fdiv inverts fmul', () => { expect(fdiv(toFixed(3), toFixed(2))).toBe(toFixed(1.5)) })
test('fmul and fdiv never return -0', () => { expect(Object.is(fmul(0, -5), 0)).toBe(true); expect(Object.is(fdiv(0, -5), 0)).toBe(true) })
