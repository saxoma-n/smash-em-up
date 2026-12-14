// Deterministic PRNG: mulberry32 on a 32-bit state stored in `s`.
export type Rng = { s: number }

export function createRng(seed: number): Rng {
  return { s: seed >>> 0 }
}

export function nextU32(r: Rng): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0
  let t = r.s
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return (t ^ (t >>> 14)) >>> 0
}

// Integer in [0, max).
export function nextInt(r: Rng, max: number): number {
  return nextU32(r) % max
}
