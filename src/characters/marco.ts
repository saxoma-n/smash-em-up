import { toFixed } from '../sim/fixed'
import { advStun, dhb, docMove } from './build'
import { BTN } from '../sim/types'
import type { CharacterDef } from './types'

const f = toFixed
const MEATBALL = 0, HAT = 1 // projectiles[] indices

// Marco Smith, "Pasta Powerhouse": a heavy, slow brawler with Carb Armor (MoveDef.armor windows on the
// stats.armor pool). Built to docs/design/marco.md (grabs and throws not implemented; no angled
// forward smash / forward tilt); tests/marco-frames.test.ts checks every doc number. Frames are doc
// numbers through docMove/dhb (build.ts); shield stun comes from the doc's shield advantage (advStun;
// aerials: advantage + landing lag). Armor windows are statusFrames (doc frame - 1).
// 44x56 px: centre 22 px from either side, 28 px above the feet. One character length = 36 px.
export const MARCO: CharacterDef = {
  id: 'marco',
  name: 'Marco',
  color: '#d9483b',
  stats: {
    runSpeed: 845, // 3.3 px/f: the slowest runner
    airSpeed: 461, // 1.8 px/f
    airAccel: 58,
    groundAccel: 205,
    friction: 112,
    gravity: 230, // heavy: falls hard
    fallSpeed: 3584,
    jumpVel: 3500,
    doubleJumpVel: 3100,
    maxJumps: 2,
    weight: 125,
    width: f(44),
    height: f(56),
    shieldMax: 15360,
    dodgeFrames: 30,
    dodgeInvuln: 14,
    ledgeRange: 6144,
    armor: { max: 360, regenDelay: 90, regenRate: 1, breakStun: 120 }, // Carb Armor: 36.0%, regenerates when not hit
  },
  moves: {
    // Jab, Dough Combo: backhand, second swipe, heavy straight punch that launches horizontally.
    // The doc gives no cancel window; ATTACK on statusFrame 5..15 chains to the next jab.
    jab: { ...docMove(21, 4, 5), chain: { next: 'jab2', from: 5, to: 15 }, hitboxes: [dhb(32, -6, 28, 22, 3.0, 1.5, 0.5, 80, 8, 4, 5)] },
    jab2: { ...docMove(25, 4, 5), chain: { next: 'jab3', from: 5, to: 18 }, hitboxes: [dhb(32, -6, 28, 22, 2.5, 1.5, 0.5, 80, 8, 4, 5)] },
    jab3: { ...docMove(39, 5, 7), hitboxes: [dhb(38, -6, 36, 24, 7.0, 5, 6, 25, 16, 5, 7)] },
    // Forward Tilt: heavy backhand slap, ~2 character lengths; outer fist / near arm (one hit). Armor 5-15.
    ftilt: {
      ...docMove(39, 12, 15), armor: { from: 4, to: 14 }, hitboxes: [
        dhb(58, -6, 28, 24, 13.0, 5, 8, 35, 18, 12, 15, 0, { shieldstun: advStun(-20, 39, 12) }),
        dhb(30, -6, 28, 22, 11.5, 4.5, 7.5, 35, 16, 12, 15, 0, { shieldstun: advStun(-20, 39, 12) }),
      ],
    },
    // Up Tilt: overhead clap; clean scoop low in front of the torso, then late above the head.
    utilt: {
      ...docMove(36, 6, 12), hitboxes: [
        dhb(28, 6, 40, 36, 12.5, 4, 7, 88, 16, 6, 7, 0, { shieldstun: advStun(-22, 36, 6) }),
        dhb(0, -46, 64, 32, 8.5, 6, 9, 90, 18, 8, 12, 0, { shieldstun: advStun(-22, 36, 8) }),
      ],
    },
    // Down Tilt: slams the floor in front. The outer impact (13-14) buries grounded foes long enough for
    // a guaranteed up tilt; the inner hitbox launches (one hit).
    dtilt: {
      ...docMove(37, 13, 15), hitboxes: [
        dhb(58, 22, 32, 14, 11.5, 3, 5, 80, 16, 13, 14, 0, { bury: 42, shieldstun: advStun(-19, 37, 13) }),
        dhb(30, 22, 28, 14, 11.5, 3, 5.5, 75, 16, 13, 15, 0, { shieldstun: advStun(-19, 37, 13) }),
      ],
    },
    // Dash Attack: full-body flying belly flop; clean 7-13, late 14-21. Armor 7-18.
    dashattack: {
      ...docMove(59, 7, 21), armor: { from: 6, to: 17 },
      motion: [{ frame: 0, vx: f(3) }, { frame: 21 }],
      hitboxes: [
        dhb(28, 0, 48, 44, 15.0, 6.5, 8.5, 40, 20, 7, 13, 0, { shieldstun: advStun(-24, 59, 7) }),
        dhb(28, 2, 44, 40, 11.0, 4.5, 6, 40, 16, 14, 21, 0, { shieldstun: advStun(-24, 59, 14) }),
      ],
    },
    // Forward Smash: two-fisted haymaker, ~2.5 character lengths, strictly in front; fist / arm (one hit).
    fsmash: {
      ...docMove(61, 19, 21), chargeFrame: 8, hitboxes: [
        dhb(74, -8, 32, 28, 19.0, 7, 11.5, 35, 26, 19, 21, 0, { shieldstun: advStun(-22, 61, 19) }),
        dhb(40, -8, 36, 24, 16.5, 6.5, 10, 35, 24, 19, 21, 0, { shieldstun: advStun(-22, 61, 19) }),
      ],
    },
    // Up Smash: a small hop and a headbutt straight up (6-9, out of shield on frame 6), then the belly
    // flop lands with a wide ground hitbox in front and slightly behind (10-13). One hit.
    usmash: {
      ...docMove(66, 6, 13), chargeFrame: 3,
      motion: [{ frame: 4, vy: -f(2.5) }, { frame: 6 }],
      hitboxes: [
        dhb(0, -40, 40, 30, 18.0, 6, 10.5, 90, 24, 6, 9, 0, { shieldstun: advStun(-33, 66, 6) }),
        dhb(10, 18, 100, 26, 14.0, 5, 8, 80, 20, 10, 13, 0, { shieldstun: advStun(-33, 66, 10) }),
      ],
    },
    // Down Smash: hops clear of low attacks (armor 6-23), slams down on frame 22 (belly), and two low
    // shockwaves run ~2 character lengths out on each side (23-26). One hit.
    dsmash: {
      ...docMove(63, 22, 26), chargeFrame: 4, armor: { from: 5, to: 22 },
      motion: [{ frame: 5, vy: -f(3) }, { frame: 10, vy: 0, gravityScale: 0 }, { frame: 17, vy: f(5) }, { frame: 21 }],
      hitboxes: [
        dhb(0, 10, 60, 40, 18.0, 6, 9, 80, 22, 22, 23, 0, { shieldstun: advStun(-25, 63, 22) }),
        dhb(58, 22, 72, 14, 12.0, 5, 8, 30, 18, 23, 26, 0, { shieldstun: advStun(-25, 63, 23) }),
        dhb(-58, 22, 72, 14, 12.0, 5, 8, 150, 18, 23, 26, 0, { shieldstun: advStun(-25, 63, 23) }),
      ],
    },
    // Aerials: shield stun = advantage + landing lag.
    // Neutral Air: the whole torso puffed out, a 360-degree body hitbox. Armor 7-25.
    nair: {
      ...docMove(43, 7, 30), landingLag: 9, movable: true, armor: { from: 6, to: 24 }, hitboxes: [
        dhb(0, 0, 72, 72, 12.0, 4, 6, 45, 16, 7, 12, 0, { shieldstun: -5 + 9 }),
        dhb(0, 0, 64, 64, 8.0, 3, 4.5, 50, 14, 13, 30, 0, { shieldstun: -5 + 9 }),
      ],
    },
    // Forward Air: two-footed dropkick strictly in front; boot tips / legs clean, then late.
    fair: {
      ...docMove(45, 11, 16), landingLag: 13, movable: true, hitboxes: [
        dhb(42, 18, 22, 20, 15.5, 6, 10, 35, 22, 11, 12, 0, { shieldstun: -8 + 13 }),
        dhb(22, 16, 22, 22, 13.0, 5.5, 9, 35, 20, 11, 12, 0, { shieldstun: -8 + 13 }),
        dhb(32, 16, 40, 22, 9.0, 3.5, 5, 40, 14, 13, 16, 0, { shieldstun: -8 + 13 }),
      ],
    },
    // Back Air: haymaker behind; the clean fist meteors, the upper arm and late hit launch back.
    bair: {
      ...docMove(55, 18, 21), landingLag: 14, movable: true, hitboxes: [
        dhb(-46, -4, 24, 24, 14.5, 4, 6.5, 260, 22, 18, 19, 0, { shieldstun: -9 + 14 }),
        dhb(-24, -8, 24, 22, 12.0, 5, 8, 150, 18, 18, 19, 0, { shieldstun: -9 + 14 }),
        dhb(-36, -6, 40, 26, 10.0, 4, 6, 150, 16, 20, 21, 0, { shieldstun: -9 + 14 }),
      ],
    },
    // Up Air: headbutt overhead and slightly upper-front; kills early off the top.
    uair: {
      ...docMove(75, 7, 16), landingLag: 22, movable: true, hitboxes: [
        dhb(6, -44, 40, 32, 14.0, 5, 9.5, 85, 20, 7, 10, 0, { shieldstun: -12 + 22 }),
        dhb(6, -44, 36, 28, 9.5, 4, 6, 85, 16, 11, 16, 0, { shieldstun: -12 + 22 }),
      ],
    },
    // Down Air: boots stomp down; the lower boot spikes, the upper leg and frame 16 launch diagonally.
    dair: {
      ...docMove(51, 14, 16), landingLag: 14, movable: true, hitboxes: [
        dhb(0, 40, 26, 18, 14.0, 4, 6, 270, 22, 14, 15, 0, { shieldstun: -9 + 14 }),
        dhb(0, 22, 34, 18, 11.0, 4, 6, 45, 16, 14, 15, 0, { shieldstun: -9 + 14 }),
        dhb(0, 32, 34, 26, 9.0, 3.5, 5, 45, 14, 16, 16, 0, { shieldstun: -9 + 14 }),
      ],
    },
    // Neutral Special, Meatball Launcher: the meatball fires on frame 30. Holding SPECIAL keeps the
    // pasta maker going into the vacuum (from frame 45): a pull strictly in front of the nozzle and a
    // lock that catches a foe (spat out by nspecialSpit) or captures a projectile, his own meatball
    // included, and re-fires it by stick. Releasing SPECIAL (or a tap) ends in nspecialSpit, 61 frames
    // in all on a tap.
    // shortcut: the vacuum is a hold loop on nspecial's own frames 44..60 (nspecialVacuum is not its own
    // move; there is no "held SPECIAL continues into another move"), capped at the doc's 120 frames by loop.max.
    nspecial: {
      ...docMove(61, 30, 30),
      spawn: { frame: 29, kind: MEATBALL, x: f(30), y: f(-4) },
      loop: { button: BTN.SPECIAL, from: 43, to: 60, release: 'nspecialSpit', max: 76 }, // releases by frame 120 (doc: up to 120 frames)
      hitboxes: [dhb(60, -4, 100, 44, 0, 0, 0, 0, 8, 45, 61, 0, { pull: true, rehit: 4 })],
      lock: { from: 44, to: 60, x: f(50), y: f(-4), w: f(60), h: f(44), onCatch: 'nspecialSpit', captureProjectiles: true },
    },
    // The spit: a caught foe is launched (16.0%) forward, up with up held, back with back held. Also the
    // vacuum's (and a tapped shot's) last 17 frames.
    nspecialSpit: {
      startup: 8, active: 1, endlag: 8, hitboxes: [],
      release: { frame: 8, damage: 160, baseKb: f(6.5), kbGrowth: f(8.5), angle: 30, hitstun: 24, dirByStick: true },
    },
    // Side Special, Chef's Hat Toss: armor 9-25, the hat (projectiles[HAT]) flies out on frame 26 and
    // boomerangs back. Unavailable while the hat is off his head.
    sspecial: { ...docMove(64, 26, 26), armor: { from: 8, to: 24 }, needsHat: true, hitboxes: [], spawn: { frame: 25, kind: HAT, x: f(24), y: f(-14) } },
    // Up Special, Rigatoni Propeller: rises steadily (drift allowed) from frame 8 with armor through the
    // ascent; the rotor above his head hits every 7 frames (pulling the target along), and the 4.0%
    // launcher fires at the apex (frame 167, the doc gives no frame). Then helpless; landing lag 18.
    uspecial: {
      ...docMove(167, 8, 167), movable: true, armor: { from: 7, to: 165 },
      motion: [{ frame: 7, vy: -f(1.1) }, { frame: 166 }],
      freefall: true, landingLag: 18, freefallLandingLag: 18,
      hitboxes: [
        dhb(0, -42, 50, 26, 2.0, 0, 0, 0, 10, 8, 167, 0, { pull: true, rehit: 7 }),
        dhb(0, -44, 56, 30, 4.0, 5.5, 6, 88, 20, 167, 167, 1),
      ],
    },
    // Down Special, Marinara Counter: frames 5-26 counter a melee hit from the front (1.5x, min 12.0%)
    // with a belly bump, and reflect projectiles in front (1.4x damage, 1.5x speed). 59 frames on a whiff.
    dspecial: {
      ...docMove(59, 5, 26), hitboxes: [],
      counter: { from: 4, to: 25, mul: 384, min: 120, baseKb: f(6), kbGrowth: f(7), angle: 40, hitstun: 22, freeze: 20, move: 'dspecialCounter' },
      reflect: { from: 4, to: 25, x: f(20), y: f(2), w: f(28), h: f(52), damageMul: 358, speedMul: 384 },
    },
    // The belly bump after a successful counter (the counter itself deals the hit).
    dspecialCounter: { startup: 6, active: 4, endlag: 20, hitboxes: [] },
  },
  // life = doc active frames + 1: stepProjectiles counts life down before hits are checked.
  projectiles: [
    // MEATBALL: heavy and slow, sinks gently and bounces along the floor near the end; ~95 active frames.
    { move: 'nspecial', w: f(20), h: f(20), vx: f(3), vy: 0, gravity: 2, life: 96, damage: 130, baseKb: f(5), kbGrowth: f(6.5), angle: 40, hitstun: 18, floor: 'bounce', shieldstun: advStun(-24, 61, 30) },
    // HAT: out ~400 px (two-thirds of the stage), 11.0%; back toward Marco at 9.0% angled up; 6-frame catch.
    {
      move: 'sspecial', w: f(30), h: f(14), vx: f(8), vy: 0, gravity: 0, life: 140, damage: 110, baseKb: f(4.5), kbGrowth: f(6), angle: 35, hitstun: 18, shieldstun: advStun(-17, 64, 26),
      boomerang: { outFrames: 40, accel: 128, returnHit: { damage: 90, baseKb: f(3), kbGrowth: f(3.5), angle: 70, hitstun: 22 }, catchLag: 6 },
    },
  ],
}
