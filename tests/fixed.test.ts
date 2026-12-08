import { expect, test } from 'vitest'
import { fdiv, fmul, toFixed, toPx } from '../src/sim/fixed'

test('fixed round trip', () => { expect(toPx(toFixed(10))).toBe(10) })
test('fmul truncates toward zero', () => { expect(fmul(toFixed(1.5), toFixed(2))).toBe(toFixed(3)); expect(fmul(-3, 128)).toBe(-2) })
test('fdiv inverts fmul', () => { expect(fdiv(toFixed(3), toFixed(2))).toBe(toFixed(1.5)) })
