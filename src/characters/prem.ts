import { fmul, toFixed } from '../sim/fixed'
import { BTN } from '../sim/types'
import { advStun, dhb, docMove } from './build'
import type { CharacterDef, MoveDef, Spawn } from './types'

const f = toFixed
const TOKEN = 0, PARAGRAPH = 1, ORB = 2, TRAP = 3, BEAM = 4, ICON = 5, PILLAR = 6, PULSE1 = 7, PULSE2 = 8 // projectiles[] indices

// Energized aerial: costs 15 tokens and turns into its plastic version in token cooldown.
const energized = (fallback: string, m: MoveDef): MoveDef => ({ ...m, energy: { cost: 15, fallback } })
// A stage of Prompt Generation: fires projectiles[kind] from the outstretched hand on doc frame 10.
const fire = (total: number, kind: number, cost: number): MoveDef =>
  ({ ...docMove(total, 10, 10), hitboxes: [], energy: { cost }, spawn: { frame: 9, kind, x: f(20), y: f(-6) } })

// Prem, "Claude Warrior": a mid-weight stylus swordsman on a Token Budget. Built to docs/design/prem.md
// (grabs and throws not implemented); tests/prem-frames.test.ts checks every doc number. Frames are doc
// numbers through docMove/dhb (build.ts); shield stun comes from the doc's shield advantage (advStun;
// aerials: advantage + landing lag). Knockback numbers are not in the doc: first estimates.
// Token Budget (owner decisions 2026-12-19): 100 tokens; energized smash 25, energized aerial 15, jab 3
// 10, side/up/down special 20, neutral special by stage 10/15/25/40. The budget refills to full every 660
// frames on a rolling timer, spent or not (owner, 2026-12-21); at 0 tokens he is in cooldown (plastic
// smashes and aerials, specials locked) until that next refresh.
// Designed at 30x48 px (centre 15 px from either side, 24 px above the feet; one character length = 36 px)
// and built x1.328 tall (see tall() below): 30x63.75 px, one character length = 47.8 px.
const DESIGN: CharacterDef = {
  id: 'prem',
  name: 'Prem',
  color: '#c96a3f',
  stats: {
    runSpeed: 1075, // 4.2 px/f
    airSpeed: 614, // 2.4 px/f
    airAccel: 77,
    groundAccel: 269, // full run in 4 frames
    friction: 100,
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
    tokens: { max: 100, refresh: 660 }, // the context window refreshes every 11 s, spent or not
  },
  moves: {
    // Jab, Prompt Chain: ATTACK on statusFrame 6..16 chains to the next jab; ATTACK held through 16 starts the stream.
    jab: { ...docMove(24, 4, 6), chain: { next: 'jab2', from: 6, to: 16, heldNext: 'jabRapid' }, hitboxes: [dhb(22, -6, 24, 14, 2.0, 1.5, 1, 35, 8, 4, 6)] },
    jab2: { ...docMove(26, 4, 6), chain: { next: 'jab3', from: 6, to: 16, heldNext: 'jabRapid' }, hitboxes: [dhb(24, -6, 26, 14, 2.5, 1.5, 1, 35, 8, 4, 6)] },
    // Jab 3, Execute: a point-blank error burst. Costs 10 tokens, free in cooldown (self fallback).
    jab3: { ...docMove(37, 6, 8), energy: { cost: 10, fallback: 'jab3' }, hitboxes: [dhb(28, -6, 32, 24, 6.0, 5, 7, 40, 16, 6, 8)] },
    // Rapid Jab, Stream: a hit on doc frame 5, then every 3 frames while ATTACK is held (loop 2..4); release pulses.
    jabRapid: { ...docMove(5, 5, 5), loop: { button: BTN.ATTACK, from: 2, to: 4, release: 'jabRapidEnd' }, hitboxes: [dhb(28, -6, 30, 20, 1.0, 0.6, 0, 20, 6, 5, 5)] },
    jabRapidEnd: { ...docMove(30, 6, 6), hitboxes: [dhb(30, -6, 34, 24, 4.0, 4.5, 5.5, 40, 14, 6, 6)] },
    // Forward Tilt: crisp chest-high slash, about 1.5 character lengths.
    ftilt: { ...docMove(34, 9, 11), hitboxes: [dhb(30, -8, 48, 14, 7.5, 3, 5, 35, 14, 9, 11, 0, { shieldstun: advStun(-15, 34, 9) })] },
    // Up Tilt: tight crescent: in front of the chest, high overhead, behind the head (one hit).
    utilt: {
      ...docMove(34, 7, 13), hitboxes: [
        dhb(22, -10, 24, 24, 6.0, 3, 5, 85, 13, 7, 8, 0, { shieldstun: advStun(-18, 34, 7) }),
        dhb(4, -40, 34, 22, 6.0, 3, 5, 88, 13, 9, 11, 0, { shieldstun: advStun(-18, 34, 9) }),
        dhb(-16, -30, 24, 22, 6.0, 3, 5, 95, 13, 12, 13, 0, { shieldstun: advStun(-18, 34, 12) }),
      ],
    },
    // Down Tilt: quick low crouch-poke along the ground; low knockback for links.
    dtilt: { ...docMove(24, 7, 8), hitboxes: [dhb(28, 18, 36, 10, 6.0, 2.5, 2, 20, 12, 7, 8, 0, { shieldstun: advStun(-12, 24, 7) })] },
    // Dash Attack: a straight lunging thrust, clean then late.
    dashattack: {
      ...docMove(41, 8, 13),
      motion: [{ frame: 0, vx: f(2.5) }, { frame: 13 }],
      hitboxes: [
        dhb(28, -4, 36, 18, 10.0, 4, 6, 40, 14, 8, 10, 0, { shieldstun: advStun(-20, 41, 8) }),
        dhb(26, -4, 30, 14, 6.5, 3, 4.5, 40, 12, 11, 13, 0, { shieldstun: advStun(-20, 41, 11) }),
      ],
    },
    // Smashes: 25 tokens for the energized cursor blade; in cooldown the plastic stylus version.
    // Forward Smash: a wide disjointed electric slash to 2.5 character lengths, torso height; late frame 18.
    fsmash: {
      ...docMove(53, 16, 18), chargeFrame: 8, energy: { cost: 25, fallback: 'fsmashPlastic' }, hitboxes: [
        dhb(50, -6, 80, 30, 16.0, 6.5, 9.5, 38, 23, 16, 17, 0, { shieldstun: advStun(-18, 53, 16) }),
        dhb(50, -6, 80, 30, 10.0, 5, 7, 38, 18, 18, 18, 0, { shieldstun: advStun(-18, 53, 18) }),
      ],
    },
    fsmashPlastic: {
      ...docMove(53, 16, 18), chargeFrame: 8, hitboxes: [
        dhb(30, -6, 40, 16, 9.5, 5, 6.5, 38, 18, 16, 17, 0, { shieldstun: advStun(-18, 53, 16) }),
        dhb(30, -6, 40, 16, 9.5, 5, 6.5, 38, 18, 18, 18, 0, { shieldstun: advStun(-18, 53, 18) }),
      ],
    },
    // Up Smash: a narrow column from the scoop beside the chest up past the soft platforms (100 px up).
    usmash: {
      ...docMove(54, 12, 17), chargeFrame: 6, energy: { cost: 25, fallback: 'usmashPlastic' }, hitboxes: [
        dhb(8, -51, 28, 90, 15.0, 5.5, 9, 88, 21, 12, 14, 0, { shieldstun: advStun(-24, 54, 12) }),
        dhb(8, -51, 28, 90, 10.0, 4.5, 7, 88, 17, 15, 17, 0, { shieldstun: advStun(-24, 54, 15) }),
      ],
    },
    usmashPlastic: {
      ...docMove(54, 12, 17), chargeFrame: 6, hitboxes: [
        dhb(8, -36, 26, 60, 10.0, 4.5, 7, 88, 17, 12, 14, 0, { shieldstun: advStun(-24, 54, 12) }),
        dhb(8, -36, 26, 60, 10.0, 4.5, 7, 88, 17, 15, 17, 0, { shieldstun: advStun(-24, 54, 15) }),
      ],
    },
    // Down Smash: the stylus strikes the floor in front; energized, two low static surges run out front and back (one hit).
    dsmash: {
      ...docMove(56, 16, 23), chargeFrame: 8, energy: { cost: 25, fallback: 'dsmashPlastic' }, hitboxes: [
        dhb(32, 14, 40, 16, 15.0, 5.5, 8.5, 30, 20, 16, 18, 0, { shieldstun: advStun(-21, 56, 16) }),
        dhb(60, 19, 64, 10, 11.0, 5, 7.5, 30, 18, 18, 23, 0, { shieldstun: advStun(-21, 56, 18) }),
        dhb(-60, 19, 64, 10, 11.0, 5, 7.5, 150, 18, 18, 23, 0, { shieldstun: advStun(-21, 56, 18) }),
      ],
    },
    dsmashPlastic: {
      ...docMove(56, 16, 23), chargeFrame: 8, hitboxes: [dhb(32, 14, 40, 16, 9.5, 5, 6.5, 30, 17, 16, 18, 0, { shieldstun: advStun(-21, 56, 16) })],
    },
    // Aerials: the plain id is the plastic stylus; the E id (smash input) the energized blade, 15 tokens.
    // Shield stun of the energized ones = advantage + landing lag.
    // Neutral Air: front, a 3-frame gap, then behind; nothing straight above or below.
    nair: {
      ...docMove(45, 7, 15), landingLag: 10, movable: true, hitboxes: [
        dhb(20, -2, 26, 26, 5.5, 3, 4, 40, 12, 7, 9, 0), dhb(-20, -2, 26, 26, 4.5, 3, 4, 140, 12, 13, 15, 1),
      ],
    },
    nairE: energized('nair', {
      ...docMove(45, 7, 15), landingLag: 10, movable: true, hitboxes: [
        dhb(22, -2, 30, 30, 9.5, 3.5, 5, 40, 13, 7, 9, 0, { shieldstun: -5 + 10 }),
        dhb(-22, -2, 30, 30, 8.0, 3.5, 5, 140, 13, 13, 15, 1, { shieldstun: -5 + 10 }),
      ],
    }),
    // Forward Air: a vertical arc in front; energized it covers slightly above the head to past the knees.
    fair: { ...docMove(41, 12, 14), landingLag: 12, movable: true, hitboxes: [dhb(24, -2, 24, 36, 7.5, 3, 5, 45, 14, 12, 14)] },
    fairE: energized('fair', { ...docMove(41, 12, 14), landingLag: 12, movable: true, hitboxes: [dhb(28, -2, 32, 52, 12.5, 4, 6.5, 45, 16, 12, 14, 0, { shieldstun: -6 + 12 })] }),
    // Back Air: a straight backward thrust at torso height, strong horizontal knockback.
    bair: { ...docMove(41, 9, 11), landingLag: 12, movable: true, hitboxes: [dhb(-26, -4, 26, 14, 9.0, 4, 5.5, 160, 15, 9, 11)] },
    bairE: energized('bair', { ...docMove(41, 9, 11), landingLag: 12, movable: true, hitboxes: [dhb(-32, -4, 36, 16, 15.0, 4.5, 7.5, 160, 19, 9, 11, 0, { shieldstun: -6 + 12 })] }),
    // Up Air: a wide crescent overhead covering both upper diagonals.
    uair: { ...docMove(41, 10, 14), landingLag: 11, movable: true, hitboxes: [dhb(0, -34, 40, 20, 8.0, 3.5, 5, 85, 13, 10, 14)] },
    uairE: energized('uair', { ...docMove(41, 10, 14), landingLag: 11, movable: true, hitboxes: [dhb(0, -36, 60, 26, 13.0, 4, 6, 85, 15, 10, 14, 0, { shieldstun: -6 + 11 })] }),
    // Down Air: a downward plunge; spikes on 13-14, launches sideways on 15-17.
    dair: {
      ...docMove(52, 13, 17), landingLag: 16, movable: true, hitboxes: [
        dhb(0, 34, 16, 24, 7.0, 3, 4.5, 270, 15, 13, 14, 0), dhb(0, 34, 16, 24, 5.0, 3, 4, 30, 12, 15, 17, 0),
      ],
    },
    dairE: energized('dair', {
      ...docMove(52, 13, 17), landingLag: 16, movable: true, hitboxes: [
        dhb(0, 36, 20, 28, 12.0, 3, 5.5, 270, 18, 13, 14, 0, { shieldstun: -8 + 16 }),
        dhb(0, 36, 20, 28, 8.0, 3, 4.5, 30, 14, 15, 17, 0, { shieldstun: -8 + 16 }),
      ],
    }),
    // Neutral Special, Prompt Generation: 10 frames to enter, then the charge builds; the stage reached
    // picks the fire move (Token 1-39, Paragraph 40-84, Context Orb 85-139, Full Output 140). SHIELD stores
    // (4 frames), JUMP stores and jumps; firing takes 10 frames. Locked in cooldown (cost 0, no fallback);
    // each stage pays its own cost.
    nspecial: {
      startup: 10, active: 1, endlag: 1, hitboxes: [], energy: { cost: 0 },
      chargeSpecial: {
        enter: 10, max: 140, fireMove: 'nspecialToken', cancelFrames: 4, storeOnJump: true,
        stages: [{ from: 0, fireMove: 'nspecialToken' }, { from: 40, fireMove: 'nspecialParagraph' }, { from: 85, fireMove: 'nspecialOrb' }, { from: 140, fireMove: 'nspecialBeam' }],
      },
    },
    nspecialToken: fire(46, TOKEN, 10),
    nspecialParagraph: fire(46, PARAGRAPH, 15),
    nspecialOrb: fire(46, ORB, 25),
    // Full Output: holding SPECIAL on doc frame 11 holds the move and keeps the beam alive (sustain).
    // The 600 px beam starts at the hand (its centre 300 px further).
    nspecialBeam: { ...fire(54, BEAM, 40), hold: { frame: 10, button: BTN.SPECIAL, max: 80 }, spawn: { frame: 9, kind: BEAM, x: f(320), y: f(-6) } },
    // Side Special, Syntax Error: the warning icon flies diagonally down, landing ~2 character lengths ahead.
    sspecial: { ...docMove(63, 17, 17), hitboxes: [], energy: { cost: 20 }, spawn: { frame: 16, kind: ICON, x: f(16), y: f(-10) } },
    // Up Special, Cloud Upload: two code pulses straight under his feet push him up (slight drift), then freefall.
    // Two pulses of code fired straight down from his feet (doc frames 8 and 18), each kicking him upward.
    uspecial: {
      ...docMove(42, 8, 20), energy: { cost: 20 }, movable: true, freefall: true, landingLag: 16, freefallLandingLag: 16,
      motion: [{ frame: 7, vy: f(-7.5) }, { frame: 17, vy: f(-6.5) }, { frame: 24 }],
      hitboxes: [],
      spawns: [{ frame: 7, kind: PULSE1, x: 0, y: f(38) }, { frame: 17, kind: PULSE2, x: 0, y: f(40) }],
    },
    // Down Special, Context Drain: a dark prompt box one character length in front at chest height
    // (doc frames 15-18) locks the first opponent it touches and starts dspecialDrain.
    dspecial: { ...docMove(59, 15, 18), hitboxes: [], energy: { cost: 20 }, lock: { from: 14, to: 17, x: f(33), y: f(-8), w: f(36), h: f(20), onCatch: 'dspecialDrain' } },
    // Five ticks, one every 8 frames, of 2.8% (Prem at 0%) to 4.2% (150%), x1.25 from behind; Prem heals the same.
    dspecialDrain: { startup: 40, active: 1, endlag: 3, hitboxes: [], drain: { every: 8, count: 5, min: 28, max: 42, behindMul: 320 } },
  },
  // life = doc active frames + 1: stepProjectiles counts life down before hits are checked.
  projectiles: [
    // TOKEN: a fast, short-range single-word spark (doc frames 10-35).
    { move: 'nspecialToken', w: f(14), h: f(10), vx: f(6), vy: 0, gravity: 0, life: 27, damage: 55, baseKb: f(2), kbGrowth: f(2.5), angle: 25, hitstun: 10 },
    // PARAGRAPH: a mid-range horizontal line of text with solid knockback (10-50).
    { move: 'nspecialParagraph', w: f(44), h: f(10), vx: f(5.5), vy: 0, gravity: 0, life: 42, damage: 105, baseKb: f(4), kbGrowth: f(6), angle: 35, hitstun: 16 },
    // ORB: a slow data orb (10-79); on a body or shield it erupts into the TRAP (its own touch only holds, 0%).
    { move: 'nspecialOrb', w: f(20), h: f(20), vx: f(2), vy: 0, gravity: 0, life: 71, damage: 0, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 6, pull: true, onContact: { spawn: TRAP } },
    // TRAP: a stationary prompt trap: 6 holding ticks of 1.5% (every 5 frames), then a 6.0% launch.
    // shortcut: the cross is one square box; upgrade if projectiles get compound shapes.
    {
      move: 'nspecialOrb', w: f(44), h: f(44), vx: 0, vy: 0, gravity: 0, life: 31, damage: 15, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 8, pull: true,
      pierce: true, rehit: 5, finalHit: { at: 30, damage: 60, baseKb: f(4.5), kbGrowth: f(6), angle: 50, hitstun: 20 },
    },
    // BEAM: a full-stage (600 px) piercing beam straight ahead, 18.0% once (10-34). Held: the beam stays
    // and hits again every 26 frames for 0.7% (4 more hits by about 80 frames of holding = 20.8%).
    // life = doc's 25 active frames + 1. Held, the beam lives on (sustain), capped by the fire move's hold.max.
    {
      move: 'nspecialBeam', w: f(600), h: f(14), vx: 0, vy: 0, gravity: 0, life: 26, damage: 180, baseKb: f(6), kbGrowth: f(8.5), angle: 30, hitstun: 22,
      pierce: true, rehit: 26, decay: { after: 25, damage: 7 }, sustain: true,
    },
    // ICON: the red warning icon, angled down; on a body, shield or the floor it becomes the PILLAR (its touch only holds, 0%).
    { move: 'sspecial', w: f(16), h: f(16), vx: f(3.5), vy: f(1.6), gravity: 0, life: 40, damage: 0, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 6, pull: true, shieldstun: advStun(-21, 63, 17), floor: 'burst', onContact: { spawn: PILLAR } },
    // PILLAR: a tall glitching code pillar: 10 holding ticks of 1.5% every 5 frames, then a 4.0% launch (19.0%).
    // No shield stun, so the icon's point-blank -21 stands (a shield dropped inside it is hit, though).
    {
      move: 'sspecial', w: f(28), h: f(120), vx: 0, vy: 0, gravity: 0, life: 51, damage: 15, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 8, pull: true, shieldstun: 0,
      pierce: true, rehit: 5, finalHit: { at: 50, damage: 40, baseKb: f(4), kbGrowth: f(5.5), angle: 80, hitstun: 20, shieldstun: 0 },
    },
    // PULSE1 / PULSE2 (Cloud Upload): green code fired straight down from his feet; a 7.0% meteor, then a
    // 5.0% launcher that knocks pursuers away.
    { move: 'uspecial', w: f(26), h: f(28), vx: 0, vy: f(12), gravity: 0, life: 10, damage: 70, baseKb: f(3), kbGrowth: f(4), angle: 270, hitstun: 14, color: '#3dff7a' },
    { move: 'uspecial', w: f(30), h: f(30), vx: 0, vy: f(12), gravity: 0, life: 10, damage: 50, baseKb: f(4), kbGrowth: f(5), angle: 25, hitstun: 14, color: '#3dff7a' },
  ],
}

// Prem is tall (owner, 2026-12-21: a head taller than Marco): he and his whole move geometry (hitboxes,
// lock box, shot origins) are his 48 px design scaled by PREM_SCALE, so reach in character lengths is
// unchanged. Width stays at 30 px: tall, not broad. The 3D model scales by the same factor (prem3d.ts).
const TALL = 340 // x1.328, fixed-point: his skull clears Marco's by a whole head
export const PREM_SCALE = TALL / 256
function tall(c: CharacterDef): CharacterDef {
  const k = (v: number) => fmul(v, TALL)
  const box = <T extends { x: number; y: number; w: number; h: number }>(b: T): T => ({ ...b, x: k(b.x), y: k(b.y), w: k(b.w), h: k(b.h) })
  const at = (sp: Spawn): Spawn => ({ ...sp, x: k(sp.x), y: k(sp.y) })
  const moves = Object.fromEntries(Object.entries(c.moves).map(([id, m]) => [id, {
    ...m, hitboxes: m.hitboxes.map(box),
    ...(m.lock && { lock: box(m.lock) }), ...(m.spawn && { spawn: at(m.spawn) }), ...(m.spawns && { spawns: m.spawns.map(at) }),
  }]))
  return { ...c, stats: { ...c.stats, height: k(c.stats.height) }, moves }
}
export const PREM: CharacterDef = tall(DESIGN)
