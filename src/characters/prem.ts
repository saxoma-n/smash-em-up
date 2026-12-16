import { toFixed } from '../sim/fixed'
import { hb } from './build'
import type { CharacterDef } from './types'

const f = toFixed

// Prem, "Claude Warrior" (docs/fighterdesigns.md #1): a mid-weight stylus swordsman with long,
// disjointed reach and text-stream projectiles. Numbers are first estimates, tunable by feel.
// 30x48 px: centre 15 px from either side, 24 px above the feet.
// shortcut: the Token Budget bars, the charge levels of Prompt Generation and Context Drain's heal
// need per-player sim state; the moves below are their uncharged / no-heal versions until it exists.
export const PREM: CharacterDef = {
  id: 'prem',
  name: 'Prem',
  color: '#c96a3f',
  stats: {
    runSpeed: 544, // 2.125 px/f
    airSpeed: 320,
    airAccel: 26,
    groundAccel: 68, // 8 frames to full run
    friction: 50,
    gravity: 180,
    fallSpeed: 2944, // 11.5 px/f
    jumpVel: 3616,
    doubleJumpVel: 3328,
    maxJumps: 2,
    weight: 96,
    width: f(30),
    height: f(48),
    shieldMax: 12800,
    dodgeFrames: 26,
    dodgeInvuln: 15,
    ledgeRange: 6144,
  },
  moves: {
    // Quick stylus jab.
    jab: { startup: 3, active: 2, endlag: 11, hitboxes: [hb(26, -6, 24, 12, 3, 1.5, 1, 35, 8, 3, 4)] },
    // Forward Tilt: crisp horizontal stylus slash, long reach for spacing.
    ftilt: { startup: 7, active: 3, endlag: 19, hitboxes: [hb(36, -4, 44, 12, 9, 3, 5, 35, 14, 7, 9)] },
    // Up Tilt: overhead crescent arc, front to back.
    utilt: {
      startup: 6, active: 6, endlag: 17, hitboxes: [
        hb(18, -28, 26, 22, 7, 3, 4.5, 85, 12, 6, 8),
        hb(-14, -30, 26, 22, 6, 3, 4.5, 100, 12, 9, 11),
      ],
    },
    // Down Tilt: low crouch-poke that trips (low angle, small knockback for follow-ups).
    dtilt: { startup: 5, active: 2, endlag: 13, hitboxes: [hb(30, 18, 34, 10, 5, 2.5, 2, 20, 12, 5, 6)] },
    // Dash attack: running stylus thrust.
    dashattack: {
      startup: 7, active: 6, endlag: 20,
      motion: [{ frame: 0, vx: f(2.5) }, { frame: 13 }],
      hitboxes: [hb(28, -2, 34, 16, 9, 3.5, 4.5, 40, 14, 7, 12)],
    },
    // Forward Smash: two-handed downward cleave of the cursor blade.
    fsmash: { startup: 17, chargeFrame: 5, active: 3, endlag: 34, hitboxes: [hb(38, -6, 46, 34, 17, 6.5, 9.5, 38, 23, 17, 19)] },
    // Up Smash: stylus thrust straight up with a vertical crackle.
    usmash: { startup: 12, chargeFrame: 4, active: 5, endlag: 30, hitboxes: [hb(8, -40, 22, 48, 15, 5.5, 9, 88, 21, 12, 16)] },
    // Down Smash: low slash in front, then a static sweep behind.
    dsmash: {
      startup: 9, chargeFrame: 3, active: 9, endlag: 28, hitboxes: [
        hb(32, 18, 36, 12, 12, 5, 8, 30, 19, 9, 11),
        hb(-32, 18, 36, 12, 14, 5.5, 8.5, 150, 20, 15, 17),
      ],
    },
    // Neutral Air: stylus spun in a wide circle, front and back.
    nair: {
      startup: 6, active: 10, endlag: 14, landingLag: 9, movable: true, hitboxes: [
        hb(22, 0, 30, 30, 8, 3, 4.5, 40, 13, 6, 10),
        hb(-22, 0, 30, 30, 7, 3, 4.5, 140, 13, 11, 15),
      ],
    },
    // Forward Air: clean vertical arc in front, a wall against recoveries.
    fair: { startup: 8, active: 4, endlag: 18, landingLag: 10, movable: true, hitboxes: [hb(28, -4, 30, 40, 11, 3.5, 6, 45, 16, 8, 11)] },
    // Back Air: sharp backward thrust with an electric burst, the strongest aerial (180 - 38).
    bair: { startup: 9, active: 3, endlag: 19, landingLag: 11, movable: true, hitboxes: [hb(-32, -2, 34, 16, 14, 4.5, 7, 142, 19, 9, 11)] },
    // Up Air: overhead arc juggle.
    uair: { startup: 6, active: 5, endlag: 15, landingLag: 8, movable: true, hitboxes: [hb(0, -32, 46, 22, 9, 3.5, 5.5, 85, 14, 6, 10)] },
    // Down Air: stylus plunge below the feet, spikes early, weak late.
    dair: {
      startup: 10, active: 8, endlag: 20, landingLag: 14, movable: true, hitboxes: [
        hb(0, 32, 14, 30, 13, 3, 5, 270, 18, 10, 12),
        hb(0, 32, 14, 30, 8, 3, 4, 70, 13, 13, 17),
      ],
    },
    // Neutral Special (Prompt Generation): fires the fast single-word spark (projectiles[0]).
    nspecial: { startup: 10, active: 1, endlag: 20, hitboxes: [], spawn: { frame: 10, kind: 0, x: f(20), y: f(-6) } },
    // Side Special (Syntax Error): lobs the red warning icon in a low arc (projectiles[1]).
    sspecial: { startup: 14, active: 1, endlag: 26, hitboxes: [], spawn: { frame: 14, kind: 1, x: f(16), y: f(-10) } },
    // Up Special (Cloud Upload): two downward code pulses push him up; the first spikes below.
    uspecial: {
      startup: 5, active: 14, endlag: 24, movable: true,
      motion: [{ frame: 4, vy: f(-7.5) }, { frame: 11, vy: f(-8.5) }, { frame: 19 }],
      hitboxes: [
        hb(0, 34, 24, 26, 7, 3, 3, 270, 13, 5, 7, 0),
        hb(0, 34, 26, 28, 6, 3.5, 5, 80, 13, 12, 14, 1),
      ],
    },
    // Down Special (Context Drain): short reach-and-siphon; for now a close hit with long hitstun.
    dspecial: { startup: 8, active: 4, endlag: 24, hitboxes: [hb(22, -2, 22, 26, 8, 2, 3, 60, 24, 8, 11)] },
  },
  projectiles: [
    // Single-word spark: fast, straight, light.
    { move: 'nspecial', w: f(12), h: f(8), vx: f(7), vy: 0, gravity: 0, life: 45, damage: 50, baseKb: f(2), kbGrowth: f(2.5), angle: 25, hitstun: 10 },
    // Syntax Error icon: low lob that falls under gravity, pops upward on hit.
    { move: 'sspecial', w: f(18), h: f(18), vx: f(3.5), vy: f(-3), gravity: f(0.18), life: 70, damage: 90, baseKb: f(3), kbGrowth: f(4), angle: 80, hitstun: 18 },
  ],
}
