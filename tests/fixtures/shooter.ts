import { toFixed } from '../../src/sim/fixed'
import { hb } from '../../src/characters/build'
import type { CharacterDef } from '../../src/characters/types'

const f = toFixed

// Original light-to-mid agile archetype: floatier and quicker in the air than bruiser, lighter,
// with fast ground pokes and strong but slow smashes. All numbers are first estimates, tunable
// by feel against benchmark frame data; none are copied from any real character.
// 30x44 px, so the centre is 15 px from either side and 22 px above the feet.
export const SHOOTER: CharacterDef = {
  id: 'shooter',
  name: 'Shooter',
  color: '#5fbf5a',
  stats: {
    runSpeed: 576, // 2.25 px/f
    airSpeed: 352, // 1.375 px/f, better drift than bruiser
    airAccel: 30, // ~12 frames to full drift
    groundAccel: 80, // ceil(576/80) = 8 frames to full run: a keyboard ftilt window
    friction: 52,
    gravity: 176, // a touch floatier than bruiser
    fallSpeed: 2816, // 11 px/f
    jumpVel: 3584, // full hop apex ~136 px
    doubleJumpVel: 3456, // strong second jump
    maxJumps: 2,
    weight: 88,
    width: f(30),
    height: f(44),
    shieldMax: 12800,
    dodgeFrames: 26,
    dodgeInvuln: 15,
    ledgeRange: 6144,
  },
  moves: {
    // Snout snap: quick, short, weak.
    jab: { startup: 2, active: 2, endlag: 10, hitboxes: [hb(24, -8, 20, 14, 2, 1.5, 0.75, 30, 7, 2, 3)] },
    // Low tail flick: long, low poke.
    ftilt: { startup: 6, active: 3, endlag: 18, hitboxes: [hb(30, 10, 36, 14, 8, 3, 4.5, 30, 13, 6, 8)] },
    // Head-butt arc from the front to overhead.
    utilt: {
      startup: 5, active: 5, endlag: 16, hitboxes: [
        hb(12, -26, 26, 22, 7, 3, 4, 80, 12, 5, 7),
        hb(-4, -32, 30, 20, 6, 3, 4, 95, 12, 8, 9),
      ],
    },
    // Low claw swipe at the feet.
    dtilt: { startup: 4, active: 3, endlag: 12, hitboxes: [hb(26, 16, 30, 10, 6, 2.5, 3, 25, 11, 4, 6)] },
    // Belly-slide lunge: slides forward fast, strong early, weak late.
    dashattack: {
      startup: 6, active: 8, endlag: 20,
      motion: [{ frame: 0, vx: f(3) }, { frame: 14 }],
      hitboxes: [
        hb(18, 12, 34, 20, 9, 3.5, 5, 45, 15, 6, 9),
        hb(18, 12, 34, 20, 6, 2.5, 3, 40, 11, 10, 13),
      ],
    },
    // Lunging two-claw rake: the strongest forward hit, slow and punishable.
    fsmash: { startup: 15, chargeFrame: 4, active: 3, endlag: 32, hitboxes: [hb(32, -4, 40, 24, 16, 6, 9.5, 36, 22, 15, 17)] },
    // Frill flare above the head.
    usmash: { startup: 11, chargeFrame: 3, active: 4, endlag: 30, hitboxes: [hb(0, -34, 44, 26, 15, 5.5, 9, 90, 21, 11, 14)] },
    // Tail sweep around both sides: front launches forward, back launches backward (180 - 30).
    dsmash: {
      startup: 8, chargeFrame: 3, active: 3, endlag: 30, hitboxes: [
        hb(28, 16, 32, 14, 13, 5, 8.5, 30, 20, 8, 10),
        hb(-28, 16, 32, 14, 13, 5, 8.5, 150, 20, 8, 10),
      ],
    },
    // Spinning roll: the spin slows the fall, three light linking hits (kbGrowth 0) and a launcher.
    nair: {
      startup: 5, active: 15, endlag: 12, landingLag: 8, movable: true,
      motion: [{ frame: 5, vy: f(1) }, { frame: 20 }],
      hitboxes: [
        hb(0, 0, 50, 50, 2, 1.5, 0, 90, 8, 5, 8, 0),
        hb(0, 0, 50, 50, 2, 1.5, 0, 90, 8, 9, 12, 1),
        hb(0, 0, 50, 50, 2, 1.5, 0, 90, 8, 13, 16, 2),
        hb(0, 0, 52, 52, 5, 3.5, 5, 40, 14, 17, 19, 3),
      ],
    },
    // Forward chomp.
    fair: { startup: 9, active: 3, endlag: 18, landingLag: 10, movable: true, hitboxes: [hb(24, -2, 28, 26, 11, 3.5, 6, 40, 16, 9, 11)] },
    // Backward tail lash: launches backward (180 - 35).
    bair: { startup: 7, active: 4, endlag: 16, landingLag: 9, movable: true, hitboxes: [hb(-26, 4, 32, 18, 12, 4, 6.5, 145, 17, 7, 10)] },
    // Upward flip-kick.
    uair: { startup: 6, active: 4, endlag: 14, landingLag: 7, movable: true, hitboxes: [hb(0, -30, 40, 24, 9, 3.5, 5.5, 85, 14, 6, 9)] },
    // Stomp: slow, spikes straight down.
    dair: { startup: 8, active: 8, endlag: 18, landingLag: 14, movable: true, hitboxes: [hb(0, 22, 32, 30, 12, 3, 5, 270, 18, 8, 15)] },
    // Spits an arcing glob (projectiles[0]).
    nspecial: { startup: 12, active: 1, endlag: 22, hitboxes: [], spawn: { frame: 12, kind: 0, x: f(18), y: f(-4) } },
    // Scrambling charge: holds a forward speed, half gravity (cannot stall or gain height).
    sspecial: {
      startup: 8, active: 14, endlag: 18,
      motion: [{ frame: 0, vx: f(0.5) }, { frame: 8, vx: f(4.5), gravityScale: 128 }, { frame: 22 }],
      hitboxes: [hb(18, 0, 30, 36, 10, 4, 6, 35, 16, 8, 21)],
    },
    // Spring leap: the recovery. Once per airtime (sim/moves.ts).
    uspecial: {
      startup: 4, active: 10, endlag: 22, movable: true,
      motion: [{ frame: 3, vy: f(-9) }, { frame: 14 }],
      hitboxes: [hb(0, -20, 34, 44, 8, 4, 6, 80, 15, 4, 13)],
    },
    // Ground pound: hop, stall, then dive faster than fallSpeed until landing (-> dspecialLand).
    dspecial: {
      startup: 14, active: 40, endlag: 6, onLand: 'dspecialLand',
      motion: [{ frame: 0, vy: f(-3) }, { frame: 4, vy: 0, gravityScale: 0 }, { frame: 14, vy: f(13) }],
      hitboxes: [hb(0, 18, 16, 24, 9, 3, 4, 280, 14, 14, 53)],
    },
    // Landing shockwave of dspecial, at the feet on both sides. Never selected directly.
    dspecialLand: {
      startup: 1, active: 4, endlag: 14, hitboxes: [
        hb(26, 18, 28, 12, 6, 3, 4, 45, 12, 1, 4),
        hb(-26, 18, 28, 12, 6, 3, 4, 135, 12, 1, 4),
      ],
    },
  },
  projectiles: [
    // Arcing glob: ~4.5 px/f forward, tossed up, falls back under light gravity.
    { move: 'nspecial', w: f(14), h: f(14), vx: f(4.5), vy: f(-2.5), gravity: f(0.12), life: 80, damage: 70, baseKb: f(2.5), kbGrowth: f(3), angle: 40, hitstun: 12 },
  ],
}
