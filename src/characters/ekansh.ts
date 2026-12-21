import { toFixed } from '../sim/fixed'
import { advStun, dhb, docMove } from './build'
import { BTN } from '../sim/types'
import type { CharacterDef } from './types'

const f = toFixed
const BLAST = 0, PACKET = 1, PAYLOAD = 2, FAIR = 3 // projectiles[] indices

// Ekansh, "Coder Supreme": a slow, floaty remote hacker with a glowing laptop. Built to
// docs/design/ekansh.md (grabs and throws not yet implemented); tests/ekansh-frames.test.ts checks
// every doc number. Frames are written in doc numbers through docMove/dhb (build.ts); shield stun
// comes from the doc's shield advantage (advStun; aerials: advantage + landing lag).
// 34x56 px: centre 17 px from either side, 28 px above the feet.
export const EKANSH: CharacterDef = {
  id: 'ekansh',
  name: 'Ekansh',
  color: '#7a5cff',
  stats: {
    runSpeed: 870, // 3.4 px/f: sluggish, second slowest after Marco
    airSpeed: 512, // 2.0 px/f
    airAccel: 64, // full drift in 8 frames
    groundAccel: 218, // full run in 4 frames
    friction: 96,
    gravity: 168, // floaty
    fallSpeed: 2688, // 10.5 px/f
    jumpVel: 3456,
    doubleJumpVel: 3200,
    maxJumps: 2,
    weight: 94,
    width: f(34),
    height: f(56),
    shieldMax: 12800,
    dodgeFrames: 27,
    dodgeInvuln: 15,
    ledgeRange: 6144,
  },
  moves: {
    // Jab, Syntax Sequence: laptop edge forward, back across, then a strike and a static burst.
    // The doc gives no cancel window; ATTACK on statusFrame 6..18 chains to the next jab.
    jab: { ...docMove(25, 5, 6), chain: { next: 'jab2', from: 6, to: 18 }, hitboxes: [dhb(22, -8, 26, 22, 1.7, 1.5, 0.5, 80, 8, 5, 6)] },
    jab2: { ...docMove(25, 4, 6), chain: { next: 'jab3', from: 6, to: 18 }, hitboxes: [dhb(22, -8, 28, 22, 1.8, 1.5, 0.5, 80, 8, 4, 6)] },
    jab3: {
      ...docMove(37, 6, 13), hitboxes: [
        dhb(22, -8, 28, 22, 1.0, 1.5, 0, 70, 6, 6, 8, 0),
        dhb(30, -8, 40, 30, 4.5, 4, 5, 40, 14, 12, 13, 1),
      ],
    },
    // Forward Tilt: compressed binary pulse, ~2.5 character lengths, decays over its window. One hit
    // (all windows group 0): whichever window touches first applies.
    ftilt: {
      ...docMove(33, 7, 12), hitboxes: [
        dhb(47, -8, 86, 18, 13.0, 4.5, 7, 35, 16, 7, 8, 0, { shieldstun: advStun(-14, 33, 7) }),
        dhb(47, -8, 86, 18, 10.5, 4.5, 7, 35, 16, 9, 10, 0, { shieldstun: advStun(-14, 33, 9) }),
        dhb(47, -8, 86, 18, 8.0, 4.5, 7, 35, 16, 11, 12, 0, { shieldstun: advStun(-14, 33, 11) }),
      ],
    },
    // Up Tilt: laptop swung up from the chest to overhead; far / close sweetspots (one hit).
    utilt: {
      ...docMove(37, 5, 9), hitboxes: [
        dhb(24, -26, 34, 40, 10.0, 4, 6.5, 88, 15, 5, 7, 0, { shieldstun: advStun(-22, 37, 5) }),
        dhb(-4, -38, 30, 34, 9.0, 4, 6.5, 88, 15, 5, 7, 0, { shieldstun: advStun(-22, 37, 5) }),
        dhb(22, -40, 34, 28, 8.0, 4, 6.5, 88, 15, 8, 9, 0, { shieldstun: advStun(-22, 37, 8) }),
        dhb(-4, -38, 30, 34, 9.0, 4, 6.5, 88, 15, 8, 9, 0, { shieldstun: advStun(-22, 37, 8) }),
      ],
    },
    // Down Tilt: low blast of superheated air along the floor, reaches ledge hangers, launches up.
    dtilt: { ...docMove(40, 8, 10), hitboxes: [dhb(42, 28, 60, 16, 14.0, 4, 6.5, 80, 16, 8, 10, 0, { shieldstun: advStun(-19, 40, 8) })] },
    // Dash Attack: explosive lunge, biggest on its clean frames.
    dashattack: {
      ...docMove(45, 10, 14),
      motion: [{ frame: 0, vx: f(2.5) }, { frame: 14 }],
      hitboxes: [
        dhb(30, -4, 48, 32, 11.0, 4, 6, 45, 15, 10, 11, 0, { shieldstun: advStun(-20, 45, 10) }),
        dhb(26, -4, 36, 24, 11.0, 4, 6, 45, 15, 12, 14, 0, { shieldstun: advStun(-20, 45, 12) }),
      ],
    },
    // Forward Smash, Firewall Stream: a chest-high beam ~3.5-4 character lengths long. Six pulling
    // ticks (1.8% each) hold the target in until the 7.5% surge; short or crouched bodies pass under.
    fsmash: {
      ...docMove(77, 17, 40), chargeFrame: 8, hitboxes: [
        dhb(76, -12, 124, 14, 1.8, 0, 0, 0, 8, 17, 17, 0, { pull: true, shieldstun: advStun(-31, 77, 17) }),
        dhb(76, -12, 124, 14, 1.8, 0, 0, 0, 8, 21, 21, 1, { pull: true, shieldstun: advStun(-31, 77, 21) }),
        dhb(76, -12, 124, 14, 1.8, 0, 0, 0, 8, 25, 25, 2, { pull: true, shieldstun: advStun(-31, 77, 25) }),
        dhb(76, -12, 124, 14, 1.8, 0, 0, 0, 8, 29, 29, 3, { pull: true, shieldstun: advStun(-31, 77, 29) }),
        dhb(76, -12, 124, 14, 1.8, 0, 0, 0, 8, 33, 33, 4, { pull: true, shieldstun: advStun(-31, 77, 33) }),
        dhb(76, -12, 124, 14, 1.8, 0, 0, 0, 8, 37, 37, 5, { pull: true, shieldstun: advStun(-31, 77, 37) }),
        dhb(78, -14, 128, 20, 12.0, 8, 8.5, 30, 22, 40, 40, 6, { shieldstun: advStun(-31, 77, 40) }),
      ],
    },
    // Up Smash, Data Column: five bursts on an even arc over his head (radius 48 px around a point 20 px
    // above his centre, at 15/52/90/128/165 degrees): from in front of his chest, over the top (the
    // third reaches the platform above), down behind him. The ticks pull the target along the arc; the
    // last burst pops it straight up from the back end of the arc.
    usmash: {
      ...docMove(47, 11, 28), chargeFrame: 6, hitboxes: [
        dhb(46, -32, 48, 48, 3.0, 0, 0, 0, 14, 11, 12, 0, { pull: true, shieldstun: advStun(-22, 47, 11), hitlag: 7 }),
        dhb(30, -58, 44, 44, 2.5, 0, 0, 0, 14, 15, 16, 1, { pull: true, shieldstun: advStun(-22, 47, 15), hitlag: 7 }),
        dhb(0, -68, 44, 44, 2.5, 0, 0, 0, 14, 19, 20, 2, { pull: true, shieldstun: advStun(-22, 47, 19), hitlag: 7 }),
        dhb(-30, -58, 44, 44, 2.5, 0, 0, 0, 14, 23, 24, 3, { pull: true, shieldstun: advStun(-22, 47, 23), hitlag: 7 }),
        dhb(-46, -32, 48, 48, 7.0, 9, 8, 90, 22, 27, 28, 4, { shieldstun: advStun(-22, 47, 27) }),
      ],
    },
    // Down Smash, Dual-Boot Surge: a low burst in front, then a stronger blast behind (no link).
    dsmash: {
      ...docMove(52, 9, 25), chargeFrame: 4, hitboxes: [
        dhb(30, 18, 42, 20, 11.5, 5, 7.5, 30, 18, 9, 9, 0, { shieldstun: advStun(-35, 52, 9) }),
        dhb(-36, 14, 54, 28, 14.0, 6, 9, 155, 20, 23, 25, 1, { shieldstun: advStun(-19, 52, 23) }),
      ],
    },
    // Aerials: shield stun = advantage + landing lag (hit the shield, then land).
    // Neutral Air: the glowing laptop waved in a full circle: front, overhead, behind, under (one hit).
    nair: {
      ...docMove(41, 8, 21), landingLag: 11, movable: true, hitboxes: [
        dhb(24, -4, 30, 44, 10.0, 4, 5.5, 50, 15, 8, 10, 0, { shieldstun: -7 + 11 }),
        dhb(0, -40, 46, 26, 10.0, 4, 5.5, 50, 15, 11, 12, 0, { shieldstun: -7 + 11 }),
        dhb(-24, -4, 30, 44, 10.0, 4, 5.5, 50, 15, 13, 16, 0, { shieldstun: -7 + 11 }),
        dhb(0, 34, 46, 26, 10.0, 4, 5.5, 50, 15, 17, 21, 0, { shieldstun: -7 + 11 }),
      ],
    },
    // Forward Air: a burst of cursor sparks (projectiles[FAIR]) that nudges him back.
    fair: {
      ...docMove(43, 12, 12), landingLag: 12, movable: true, hitboxes: [],
      spawn: { frame: 11, kind: FAIR, x: f(26), y: f(-6) },
      motion: [{ frame: 11, vx: f(-1.5) }, { frame: 18 }],
    },
    // Back Air: a wide surge of corrupted data behind him at head height.
    bair: {
      ...docMove(47, 9, 11), landingLag: 11, movable: true, hitboxes: [
        dhb(-30, -10, 42, 28, 13.0, 5, 8, 145, 18, 9, 10, 0, { shieldstun: -6 + 11 }),
        dhb(-30, -10, 42, 28, 11.0, 4, 6.5, 145, 16, 11, 11, 0, { shieldstun: -6 + 11 }),
      ],
    },
    // Up Air: the forward smash beam turned upward: a tall narrow column of binary sparks straight up,
    // five pulling ticks then a launching pulse (13.0% total).
    uair: {
      ...docMove(59, 17, 34), landingLag: 13, movable: true, hitboxes: [
        ...[17, 20, 23, 26, 29].map((fr, g) => dhb(0, -86, 18, 116, 1.8, 0, 0, 0, 7, fr, fr, g, { pull: true, shieldstun: -11 + 13 })),
        dhb(0, -88, 26, 120, 4.0, 5, 7, 88, 18, 34, 34, 5, { shieldstun: -11 + 13 }),
      ],
    },
    // Down Air: a pulse straight down; the tip spikes on its first frames, then a diagonal launcher.
    dair: {
      ...docMove(54, 20, 25), landingLag: 17, movable: true, hitboxes: [
        dhb(0, 48, 26, 16, 15.0, 4, 6, 270, 20, 20, 21, 0, { shieldstun: -12 + 17 }),
        dhb(0, 28, 30, 18, 10.0, 3, 5, 300, 16, 20, 21, 0, { shieldstun: -12 + 17 }),
        dhb(0, 40, 52, 24, 12.0, 4.5, 7, 40, 18, 22, 25, 0, { shieldstun: -12 + 17 }),
        dhb(0, 24, 30, 16, 8.0, 3, 5, 50, 14, 22, 25, 0, { shieldstun: -12 + 17 }),
      ],
    },
    // Neutral Special, Compile Blast: 12 frames to start compiling, then the charge builds (132 frames
    // to full) and is kept; SPECIAL fires it (3 frames), SHIELD stores it (4 frames).
    nspecial: { startup: 12, active: 1, endlag: 1, hitboxes: [], chargeSpecial: { enter: 12, max: 132, fireMove: 'nspecialFire', cancelFrames: 4 } },
    nspecialFire: { ...docMove(39, 3, 3), hitboxes: [], spawn: { frame: 2, kind: BLAST, x: f(24), y: f(-6) } },
    // Side Special, Packet Missile: tilt = a slow packet that tracks height; smash = a fast straight payload.
    sspecial: { ...docMove(46, 27, 27), hitboxes: [], spawn: { frame: 26, kind: PACKET, x: f(24), y: f(-6) } },
    sspecialSmash: { ...docMove(49, 23, 23), hitboxes: [], spawn: { frame: 22, kind: PAYLOAD, x: f(24), y: f(-6) } },
    // Up Special, Overclock Thruster: 14 frames of startup, then a stick-steered jet (straight up to
    // nearly flat), then helpless. Speed and duration are not in the doc (spec builder call).
    uspecial: {
      startup: 14, active: 30, endlag: 6, movable: true, hitboxes: [],
      thrust: { from: 14, to: 43, speed: f(4.5), minAngle: 10, turnRate: 6 },
      freefall: true, landingLag: 14, freefallLandingLag: 18,
    },
    // Down Special, Firewall Reflector: a low-set-knockback pulse on frame 3, then a reflecting barrier
    // from frame 4 held while SPECIAL is held (38 frames minimum, 15 frames of endlag on release).
    dspecial: {
      startup: 2, active: 21, endlag: 15, hold: { frame: 22, button: BTN.SPECIAL }, airStall: { frames: 12 },
      hitboxes: [dhb(22, -4, 28, 44, 2.0, 3, 0, 30, 10, 3, 3, 0, { shieldstun: advStun(-32, 38, 3) })],
      reflect: { from: 3, to: 22, x: f(16), y: f(-6), w: f(28), h: f(60), damageMul: 384, speedMul: 486 },
    },
  },
  // life = doc active frames + 1: stepProjectiles counts life down before hits are checked.
  projectiles: [
    // BLAST: Compile Blast, a 4.0% ping uncharged up to a 26.0% beam from above his head to his knees.
    {
      move: 'nspecialFire', w: f(12), h: f(12), vx: f(3), vy: 0, gravity: 0, life: 61, damage: 40, baseKb: f(2), kbGrowth: f(1.5), angle: 25, hitstun: 8,
      full: { w: f(40), h: f(46), vx: f(7), damage: 260, baseKb: f(7), kbGrowth: f(9) },
    },
    // PACKET: homing packet, slow enough to walk behind, follows the target's height.
    { move: 'sspecial', w: f(14), h: f(12), vx: f(1.5), vy: 0, gravity: 0, life: 96, damage: 75, baseKb: f(3.5), kbGrowth: f(4), angle: 45, hitstun: 14, homing: { accel: 16, maxVy: 384 }, shieldstun: advStun(-10, 46, 27) },
    // PAYLOAD: overclocked payload, a fast straight rocket and a ledge killer.
    { move: 'sspecialSmash', w: f(22), h: f(12), vx: f(7), vy: 0, gravity: 0, life: 72, damage: 145, baseKb: f(5), kbGrowth: f(8.5), angle: 30, hitstun: 18, shieldstun: advStun(-12, 49, 23) },
    // Forward Air spark: mid-range, 8.0% for its first 5 frames, then 6.0%.
    { move: 'fair', w: f(22), h: f(16), vx: f(6), vy: 0, gravity: 0, life: 10, damage: 80, baseKb: f(3), kbGrowth: f(5), angle: 40, hitstun: 14, decay: { after: 5, damage: 60 }, shieldstun: -1 + 12 },
  ],
}
