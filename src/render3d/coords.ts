import { toPx } from '../sim/fixed'

// Sim fixed-point (y down) -> world units (1 unit = 1 sim px, y up). The gameplay plane is z = 0.
export function toWorld(x: number, y: number): { x: number; y: number } {
  return { x: toPx(x), y: -toPx(y) + 0 }
}
