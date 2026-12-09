import { toFixed } from '../sim/fixed'
import { hb } from './build'
import type { CharacterDef } from './types'

const f = toFixed

// Original light-to-mid agile archetype: floatier and quicker in the air than bruiser, lighter,
// with fast ground pokes and strong but slow smashes. All numbers are first estimates, tunable
// by feel against benchmark frame data; none are copied from any real character.
// 30x44 px, so the centre is 15 px from either side and 22 px above the feet.
export const GECKO: CharacterDef = {
  id: 'gecko',
  name: 'Gecko',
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
    fsmash: { startup: 15, active: 3, endlag: 32, hitboxes: [hb(32, -4, 40, 24, 16, 6, 9.5, 36, 22, 15, 17)] },
    // Frill flare above the head.
    usmash: { startup: 11, active: 4, endlag: 30, hitboxes: [hb(0, -34, 44, 26, 15, 5.5, 9, 90, 21, 11, 14)] },
    // Tail sweep around both sides: front launches forward, back launches backward (180 - 30).
    dsmash: {
      startup: 8, active: 3, endlag: 30, hitboxes: [
        hb(28, 16, 32, 14, 13, 5, 8.5, 30, 20, 8, 10),
        hb(-28, 16, 32, 14, 13, 5, 8.5, 150, 20, 8, 10),
      ],
    },
  },
}
