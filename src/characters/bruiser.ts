import { toFixed } from '../sim/fixed'
import type { CharacterDef, HitboxDef } from './types'

// Hitbox builder in pixels (converted to fixed-point): box centre (x, y) relative to the
// attacker's centre facing right, size w x h, knockback in px/frame, active frames inclusive.
function hb(x: number, y: number, w: number, h: number, damage: number, baseKb: number, kbGrowth: number,
  angle: number, hitstun: number, activeFrom: number, activeTo: number, group = 0): HitboxDef {
  const f = toFixed
  return { x: f(x), y: f(y), w: f(w), h: f(h), damage, baseKb: f(baseKb), kbGrowth: f(kbGrowth), angle, hitstun, activeFrom, activeTo, group }
}

// Original mid-weight archetype. Numbers are benchmarked against typical mid-weight frame data
// (full hop ~40 frames, run ~2 px/frame), not copied from any specific character.
// Full hop: 20 frames up, apex = 20*3680 - 184*210 = 34960 (~137 px, ~2.85 heights), ~40 frames airborne.
export const BRUISER: CharacterDef = {
  id: 'bruiser',
  name: 'Bruiser',
  color: '#d9643a',
  stats: {
    runSpeed: 512, // 2.0 px/f
    airSpeed: 320, // 1.25 px/f
    airAccel: 24, // ~13 frames to full drift
    groundAccel: 64, // 8 frames to full run
    friction: 48, // ~11 frames to stop from full run
    gravity: 184, // ~0.72 px/f^2
    fallSpeed: 3072, // 12 px/f
    jumpVel: 3680, // 14.375 px/f
    doubleJumpVel: 3328, // 13 px/f, a bit lower than the ground jump
    maxJumps: 2,
    weight: 100,
    width: 8192, // 32 px
    height: 12288, // 48 px
    shieldMax: 12800, // 50 shield HP: a full shield absorbs 50% worth of hits
    dodgeFrames: 26, // spot dodge, ~0.43 s
    dodgeInvuln: 15, // invulnerable for the first 15 frames, then 11 vulnerable recovery frames
    ledgeRange: 6144, // 24 px
  },
  // Move frame data is original and benchmark-informed (typical mid-weight frame data as a
  // reference for startup, damage and knockback magnitudes), not a port of any real moveset.
  // All values are tunable. Bruiser is 32x48 px, so its centre is 16 px from either side
  // and 24 px from the feet. startup = frames before the first active frame (frames 0-based).
  moves: {
    // Quick straight punch: the fastest option, low damage and knockback.
    jab: { startup: 3, active: 2, endlag: 12, hitboxes: [hb(26, -6, 22, 16, 3, 1.5, 1, 30, 8, 3, 4)] },
    // Forward hook: mid-range poke.
    ftilt: { startup: 7, active: 3, endlag: 20, hitboxes: [hb(30, -2, 32, 18, 9, 3, 5, 35, 14, 7, 9)] },
    // Rising uppercut sweeping from the front to overhead; launches upward.
    utilt: {
      startup: 6, active: 6, endlag: 18, hitboxes: [
        hb(18, -24, 28, 24, 8, 3, 4, 85, 13, 6, 8),
        hb(0, -34, 36, 20, 7, 3, 4, 90, 13, 9, 11),
      ],
    },
    // Low sweep at the feet; low launch angle.
    dtilt: { startup: 5, active: 3, endlag: 14, hitboxes: [hb(28, 18, 34, 12, 7, 2.5, 3, 20, 12, 5, 7)] },
    // Body spin around the whole fighter: strong early hit, weaker lingering hit.
    nair: {
      startup: 6, active: 12, endlag: 14, landingLag: 7, movable: true, hitboxes: [
        hb(0, 0, 52, 52, 10, 3, 4, 40, 14, 6, 9),
        hb(0, 0, 52, 52, 6, 2, 2.5, 40, 10, 10, 17),
      ],
    },
    // Overhead forward haymaker in the air.
    fair: { startup: 12, active: 4, endlag: 22, landingLag: 14, movable: true, hitboxes: [hb(26, -4, 30, 30, 13, 4, 7, 40, 18, 12, 15)] },
    // Forward smash: slow wind-up, the strongest hit in the kit, long recovery.
    smash: { startup: 14, active: 3, endlag: 34, hitboxes: [hb(34, -2, 40, 26, 18, 6, 10, 38, 24, 14, 16)] },
    // Shoulder charge: committal mid-speed burst.
    special: { startup: 12, active: 6, endlag: 28, hitboxes: [hb(22, 0, 28, 40, 12, 4.5, 6, 32, 18, 12, 17)] },
  },
}
