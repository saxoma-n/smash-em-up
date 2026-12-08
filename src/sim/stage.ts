import { toFixed } from './fixed'

// depth: a solid platform is a slab from y down to y + depth (fixed-point); 0 for soft platforms.
export interface Platform { id: number; x1: number; x2: number; y: number; solid: boolean; depth: number }
export interface Stage {
  platforms: Platform[]
  blast: { left: number; right: number; top: number; bottom: number }
  spawns: { x: number; y: number }[]
}

// Fixed-point coordinates, origin at the centre of the main platform's top surface, y grows downward.
const f = toFixed

export const MAIN_STAGE: Stage = {
  platforms: [
    { id: 0, x1: f(-300), x2: f(300), y: f(0), solid: true, depth: f(60) },
    { id: 1, x1: f(-220), x2: f(-100), y: f(-100), solid: false, depth: 0 },
    { id: 2, x1: f(100), x2: f(220), y: f(-100), solid: false, depth: 0 },
    { id: 3, x1: f(-60), x2: f(60), y: f(-190), solid: false, depth: 0 },
  ],
  blast: { left: f(-900), right: f(900), top: f(-700), bottom: f(600) },
  spawns: [
    // Outer pair first, so a 2-player match starts mirrored.
    { x: f(-180), y: f(-260) },
    { x: f(180), y: f(-260) },
    { x: f(-60), y: f(-260) },
    { x: f(60), y: f(-260) },
  ],
}
