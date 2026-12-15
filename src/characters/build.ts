import { toFixed } from '../sim/fixed'
import type { HitboxDef } from './types'

// Hitbox builder in pixels (converted to fixed-point), damage in percent (stored as tenths): box centre (x, y) relative to the
// attacker's centre facing right, size w x h, knockback in px/frame, active frames inclusive.
export function hb(x: number, y: number, w: number, h: number, damage: number, baseKb: number, kbGrowth: number,
  angle: number, hitstun: number, activeFrom: number, activeTo: number, group = 0): HitboxDef {
  const f = toFixed
  return { x: f(x), y: f(y), w: f(w), h: f(h), damage: Math.round(damage * 10), baseKb: f(baseKb), kbGrowth: f(kbGrowth), angle, hitstun, activeFrom, activeTo, group }
}
