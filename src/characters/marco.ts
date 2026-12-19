import { toFixed } from '../sim/fixed'
import { hb } from './build'
import type { CharacterDef } from './types'

const f = toFixed

// Marco Smith, "Pasta Powerhouse" (docs/fighterdesigns.md): a heavy, slow, big archetype. Heavier and
// bigger than the old bruiser test fixture (tests/fixtures/tester.ts), short jumps, fast fall, and Carb Armor (MoveDef.armor windows on the stats.armor pool) on the big moves.
// 44x56 px, so the centre is 22 px from either side and 28 px above the feet. All numbers are first
// estimates, tunable by feel; none are copied from any real character.
// Where the sim cannot do what the design says, the move approximates it (noted on the move).
export const MARCO: CharacterDef = {
  id: 'marco',
  name: 'Marco',
  color: '#d9483b',
  stats: {
    runSpeed: 448, // 1.75 px/f, slower than the old bruiser test fixture (tests/fixtures/tester.ts)
    airSpeed: 256, // 1 px/f
    airAccel: 18,
    groundAccel: 48, // ceil(448/48) = 10 frames to full run: a keyboard ftilt window
    friction: 56,
    gravity: 230, // heavy: falls hard
    fallSpeed: 3584, // 14 px/f, fast fall
    jumpVel: 3500, // full hop apex ~104 px (tester fixture ~143)
    doubleJumpVel: 3100,
    maxJumps: 2,
    weight: 125,
    width: f(44),
    height: f(56),
    shieldMax: 15360, // 60 shield HP: a big body, a big shield
    dodgeFrames: 30,
    dodgeInvuln: 14,
    ledgeRange: 6144,
    armor: { max: 360, regenDelay: 90, regenRate: 1, breakStun: 120 }, // Carb Armor pool: 36.0%, regenerates when not hit
  },
  moves: {
    // Open-palm slap: slow for a jab, small and weak.
    jab: { startup: 5, active: 2, endlag: 16, hitboxes: [hb(30, -4, 30, 22, 4, 1.8, 1.5, 35, 9, 5, 6)] },
    // Forward Tilt: massive heavy backhand slap with surprising launch power.
    ftilt: { startup: 11, active: 3, endlag: 24, hitboxes: [hb(36, -4, 40, 26, 13, 4, 8, 35, 16, 11, 13)] },
    // Up Tilt: huge overhead clap above his head; heavy knockback on jumping foes.
    utilt: { startup: 9, active: 5, endlag: 22, hitboxes: [hb(0, -40, 50, 30, 11, 3.5, 8, 88, 15, 9, 13)] },
    // Down Tilt: drops low and slaps the floor in front of him. Approximation: no burying (nothing
    // plants a grounded foe), so it is a low launch with little knockback and long hitstun.
    dtilt: { startup: 8, active: 3, endlag: 20, hitboxes: [hb(34, 18, 38, 14, 8, 1.5, 2, 20, 20, 8, 10)] },
    // Belly bump (dash attack, not in the design): shoulders forward, strong early hit, weak late.
    dashattack: {
      startup: 8, active: 8, endlag: 24,
      motion: [{ frame: 0, vx: f(2.75) }, { frame: 16 }],
      hitboxes: [
        hb(20, 2, 40, 40, 9, 3.5, 5, 45, 14, 8, 11),
        hb(20, 2, 40, 40, 6, 2.5, 3, 40, 11, 12, 15),
      ],
    },
    // Forward Smash: colossal two-fisted overhead boxing haymaker; slow, launches at high speed.
    // (The ground shake is not modelled.)
    fsmash: { startup: 22, chargeFrame: 8, active: 3, endlag: 40, hitboxes: [hb(36, -10, 44, 40, 21, 7, 11.5, 38, 26, 22, 24)] },
    // Up Smash: small leap, head slammed straight up with full body armor (frames 0..17), then he
    // crashes down on his belly (usmashLand) to hit grounded foes.
    usmash: {
      startup: 12, chargeFrame: 4, active: 6, endlag: 24, armor: { from: 0, to: 17 }, onLand: 'usmashLand',
      motion: [{ frame: 6, vy: f(-5) }, { frame: 10 }],
      hitboxes: [hb(0, -38, 40, 28, 17, 5.5, 10, 88, 22, 12, 17)],
    },
    // Belly crash of usmash on landing. Never selected directly.
    usmashLand: { startup: 1, active: 4, endlag: 16, hitboxes: [hb(0, 14, 64, 30, 12, 4, 6.5, 80, 18, 1, 4)] },
    // Down Smash: jumps and belly-flops with stomach armor on startup (frames 0..13); the landing
    // (dsmashLand) sends shockwaves out on both sides.
    dsmash: {
      startup: 14, chargeFrame: 5, active: 14, endlag: 10, armor: { from: 0, to: 13 }, onLand: 'dsmashLand',
      motion: [{ frame: 6, vy: f(-6) }, { frame: 9, vy: 0, gravityScale: 128 }, { frame: 14, vy: f(10) }],
      hitboxes: [hb(0, 14, 48, 36, 14, 4, 7, 80, 20, 14, 27)],
    },
    // Shockwaves of dsmash on both sides (front forward, back backward = 180 - 30). Never selected directly.
    dsmashLand: {
      startup: 1, active: 4, endlag: 22, hitboxes: [
        hb(40, 18, 40, 16, 14, 5.5, 9.5, 30, 20, 1, 4),
        hb(-40, 18, 40, 16, 14, 5.5, 9.5, 150, 20, 1, 4),
      ],
    },
    // Neutral Air: puffs out the whole doughy torso: huge, long-lasting belly hitbox, brief armor (3..10).
    nair: {
      startup: 6, active: 16, endlag: 14, landingLag: 10, movable: true, armor: { from: 3, to: 10 }, hitboxes: [
        hb(0, 0, 64, 64, 11, 3.5, 5, 40, 15, 6, 10),
        hb(0, 0, 64, 64, 7, 2.5, 3, 40, 11, 11, 21),
      ],
    },
    // Forward Air: heavy delayed two-footed dropkick; hits like a truck.
    fair: { startup: 18, active: 4, endlag: 24, landingLag: 16, movable: true, hitboxes: [hb(28, 12, 34, 26, 16, 5, 9, 40, 22, 18, 21)] },
    // Back Air: massive backward haymaker over the shoulder (launches backward, 180 - 35).
    bair: { startup: 12, active: 4, endlag: 24, landingLag: 14, movable: true, hitboxes: [hb(-34, -6, 40, 30, 16, 5, 9.5, 145, 20, 12, 15)] },
    // Up Air: headbutt straight up; kills early near the top blast zone.
    uair: { startup: 9, active: 4, endlag: 18, landingLag: 10, movable: true, hitboxes: [hb(0, -36, 38, 28, 13, 4, 10, 90, 17, 9, 12)] },
    // Down Air: both boots stomp straight down: a meteor spike on anyone beneath.
    dair: { startup: 14, active: 8, endlag: 22, landingLag: 18, movable: true, hitboxes: [hb(0, 26, 36, 30, 14, 4, 5, 270, 20, 14, 21)] },
    // Neutral Special, Meatball Launcher: fires a heavy slow meatball (projectiles[0]). Approximation
    // of the held vacuum: a short pull phase is always part of the move (no hold input), three weak
    // hits that drag foes in front of him (angle 180 = toward Marco), then the meatball is spat
    // point blank. It cannot suck in the meatball itself or spit foes at high speed.
    nspecial: {
      startup: 4, active: 14, endlag: 24, spawn: { frame: 20, kind: 0, x: f(24), y: f(-4) }, hitboxes: [
        hb(46, -2, 60, 40, 1, 1.5, 0, 180, 10, 4, 7, 1),
        hb(46, -2, 60, 40, 1, 1.5, 0, 180, 10, 9, 12, 2),
        hb(46, -2, 60, 40, 1, 1.5, 0, 180, 10, 14, 17, 3),
      ],
    },
    // Side Special, Chef's Hat Toss: throws the hat (projectiles[1]) with armor while winding up
    // (0..15). Approximation: the hat does not return and cannot be picked back up; it flies a short
    // way and expires.
    sspecial: { startup: 16, active: 1, endlag: 22, armor: { from: 0, to: 15 }, hitboxes: [], spawn: { frame: 16, kind: 1, x: f(22), y: f(-12) } },
    // Up Special, Rigatoni Propeller: twin-noodle rotor pack, flies steadily upward; four light
    // multi-hit rotor hits above him and a launcher at the end. The recovery. Once per airtime.
    uspecial: {
      startup: 6, active: 32, endlag: 24, movable: true,
      motion: [{ frame: 5, vy: f(-3.2) }, { frame: 35 }],
      hitboxes: [
        hb(0, -28, 48, 44, 2, 1.5, 0, 80, 8, 6, 12, 0),
        hb(0, -28, 48, 44, 2, 1.5, 0, 80, 8, 13, 19, 1),
        hb(0, -28, 48, 44, 2, 1.5, 0, 80, 8, 20, 26, 2),
        hb(0, -28, 48, 44, 2, 1.5, 0, 80, 8, 27, 31, 3),
        hb(0, -30, 52, 48, 5, 4, 6, 80, 15, 32, 37, 4),
      ],
    },
    // Down Special, Marinara Counter: puffs out the belly to absorb a hit (armor 2..27) and splashes
    // sauce around him. Approximation: not a true counter. The splash always comes out at the end
    // (hitting whoever is near, either side, launching along his facing), it is not triggered by
    // the absorbed hit and does not scale with it.
    dspecial: {
      startup: 24, active: 4, endlag: 26, armor: { from: 2, to: 27 },
      hitboxes: [hb(0, 0, 76, 60, 13, 6, 8, 40, 22, 24, 27)],
    },
  },
  projectiles: [
    // Meatball: heavy and slow, nearly straight.
    { move: 'nspecial', w: f(24), h: f(24), vx: f(2.2), vy: 0, gravity: f(0.04), life: 100, damage: 120, baseKb: f(4), kbGrowth: f(6), angle: 35, hitstun: 18 },
    // Chef's hat: quick and short-lived.
    { move: 'sspecial', w: f(28), h: f(20), vx: f(5.5), vy: 0, gravity: 0, life: 26, damage: 110, baseKb: f(4), kbGrowth: f(6), angle: 35, hitstun: 16 },
  ],
}
