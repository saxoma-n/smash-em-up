// Fixed-point helpers. 256 units = 1 pixel. Sim code must use integers only.
export const FP = 256

export function toFixed(px: number): number {
  return Math.round(px * FP)
}

export function toPx(f: number): number {
  return f / FP
}

// Product rounded down (arithmetic-shift semantics): fmul(-3, 128) === -2.
// Uses floor of an exact double division rather than `>> 8` so that products
// above 2^31 do not wrap.
export function fmul(a: number, b: number): number {
  return Math.floor((a * b) / FP) + 0 // + 0 normalises -0 to 0 (JSON round trip)
}

export function fdiv(a: number, b: number): number {
  return Math.floor((a * FP) / b) + 0
}
