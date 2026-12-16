import { toFixed } from '../sim/fixed'
import type { HitboxDef } from './types'

// Hitbox builder in pixels (converted to fixed-point), damage in percent (stored as tenths): box centre (x, y) relative to the
// attacker's centre facing right, size w x h, knockback in px/frame, active frames inclusive.
export function hb(x: number, y: number, w: number, h: number, damage: number, baseKb: number, kbGrowth: number,
  angle: number, hitstun: number, activeFrom: number, activeTo: number, group = 0): HitboxDef {
  const f = toFixed
  return { x: f(x), y: f(y), w: f(w), h: f(h), damage: Math.round(damage * 10), baseKb: f(baseKb), kbGrowth: f(kbGrowth), angle, hitstun, activeFrom, activeTo, group }
}

// Doc-number builders (docs/design/*.md count frames from 1; statusFrame counts from 0).
// docMove: a move of `total` frames whose active frames are doc frames first..last.
export function docMove(total: number, first: number, last: number): { startup: number; active: number; endlag: number } {
  return { startup: first - 1, active: last - first + 1, endlag: total - last }
}

// hb() with doc frames docFrom..docTo, and extra fields (shieldstun, pull) spread last.
export function dhb(x: number, y: number, w: number, h: number, damage: number, baseKb: number, kbGrowth: number,
  angle: number, hitstun: number, docFrom: number, docTo: number, group = 0, extra: Partial<HitboxDef> = {}): HitboxDef {
  return { ...hb(x, y, w, h, damage, baseKb, kbGrowth, angle, hitstun, docFrom - 1, docTo - 1, group), ...extra }
}

// Shield stun that gives shield advantage `adv` for a hit on doc frame h of a `total`-frame move
// (advantage = shieldstun - (total - h), sim/combat.ts).
export function advStun(adv: number, total: number, h: number): number {
  return adv + total - h
}
