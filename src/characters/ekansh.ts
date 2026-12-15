import { toFixed } from '../sim/fixed'
import { hb } from './build'
import type { CharacterDef } from './types'

const f = toFixed

// Ekansh, "Coder Supreme" (docs/fighterdesigns.md #3): a slow, floaty zoner with a laptop. Strong
// projectiles and lingering traps, sluggish ground speed and slow close-range swings. First estimates.
// 32x50 px: centre 16 px from either side, 25 px above the feet.
// shortcut: Compile Blast is a fixed mid-size shot (no stored charge) and Malware Spike's pillar is a
// tall slow projectile; both need per-player charge / spawn-on-hit sim support to match the design.
export const EKANSH: CharacterDef = {
  id: 'ekansh',
  name: 'Ekansh',
  color: '#7a5cff',
  stats: {
    runSpeed: 448, // 1.75 px/f: sluggish
    airSpeed: 288,
    airAccel: 22,
    groundAccel: 56, // 8 frames to full run
    friction: 46,
    gravity: 168, // floaty
    fallSpeed: 2688, // 10.5 px/f
    jumpVel: 3456,
    doubleJumpVel: 3200,
    maxJumps: 2,
    weight: 94,
    width: f(32),
    height: f(50),
    shieldMax: 12800,
    dodgeFrames: 27,
    dodgeInvuln: 15,
    ledgeRange: 6144,
  },
  moves: {
    // Laptop-lid tap: slow for a jab.
    jab: { startup: 5, active: 2, endlag: 13, hitboxes: [hb(22, -6, 22, 16, 3, 1.5, 1, 40, 8, 5, 6)] },
    // Forward Tilt: compressed binary pulse from the screen, pushes foes back.
    ftilt: { startup: 8, active: 4, endlag: 18, hitboxes: [hb(40, -6, 40, 18, 8, 4, 4, 20, 13, 8, 11)] },
    // Up Tilt: open laptop swung in a tight arc overhead.
    utilt: { startup: 7, active: 5, endlag: 17, hitboxes: [hb(4, -34, 40, 22, 7, 3.5, 4, 88, 13, 7, 11)] },
    // Down Tilt: low blast of fan exhaust across the floor that pops foes up.
    dtilt: { startup: 7, active: 4, endlag: 16, hitboxes: [hb(38, 20, 46, 10, 6, 3.5, 2.5, 75, 14, 7, 10)] },
    // Dash attack: stumbling laptop shove.
    dashattack: {
      startup: 9, active: 5, endlag: 22,
      motion: [{ frame: 0, vx: f(2) }, { frame: 14 }],
      hitboxes: [hb(24, -2, 30, 24, 9, 3.5, 4.5, 45, 14, 9, 13)],
    },
    // Forward Smash: multi-hit firewall beam; four ticks (kbGrowth 0) then the launching hit.
    fsmash: {
      startup: 18, chargeFrame: 5, active: 15, endlag: 30, hitboxes: [
        hb(50, -6, 70, 16, 2, 1, 0, 0, 10, 18, 20, 0),
        hb(50, -6, 70, 16, 2, 1, 0, 0, 10, 21, 23, 1),
        hb(50, -6, 70, 16, 2, 1, 0, 0, 10, 24, 26, 2),
        hb(50, -6, 70, 16, 2, 1, 0, 0, 10, 27, 29, 3),
        hb(54, -6, 76, 20, 8, 6, 8.5, 35, 20, 30, 32, 4),
      ],
    },
    // Up Smash: vertical column of glitching code, drags up into a finishing pop.
    usmash: {
      startup: 14, chargeFrame: 4, active: 10, endlag: 30, hitboxes: [
        hb(0, -54, 28, 64, 3, 2, 0, 90, 10, 14, 18, 0),
        hb(0, -60, 32, 70, 11, 5.5, 8.5, 90, 20, 19, 23, 1),
      ],
    },
    // Down Smash: plasma burst in front, then a second blast behind.
    dsmash: {
      startup: 11, chargeFrame: 3, active: 10, endlag: 30, hitboxes: [
        hb(34, 18, 38, 16, 12, 5, 8, 28, 19, 11, 13),
        hb(-34, 18, 38, 16, 13, 5.5, 8.5, 152, 20, 17, 20),
      ],
    },
    // Neutral Air: laptop waved in a wide ring of static around him.
    nair: { startup: 7, active: 12, endlag: 14, landingLag: 10, movable: true, hitboxes: [hb(0, 0, 60, 60, 7, 3, 4, 50, 12, 7, 18)] },
    // Forward Air: burst of cursor sparks forward that pushes him slightly back.
    fair: {
      startup: 8, active: 4, endlag: 17, landingLag: 10, movable: true,
      motion: [{ frame: 8, vx: f(-1.5) }, { frame: 14 }],
      hitboxes: [hb(38, -2, 40, 22, 8, 3, 4.5, 35, 13, 8, 11)],
    },
    // Back Air: corrupted-data surge behind him, his strongest aerial (180 - 35).
    bair: { startup: 10, active: 3, endlag: 20, landingLag: 12, movable: true, hitboxes: [hb(-36, -2, 40, 20, 14, 4.5, 7.5, 145, 19, 10, 12)] },
    // Up Air: rapid multi-hit stream of binary sparks upward, last hit launches.
    uair: {
      startup: 7, active: 12, endlag: 15, landingLag: 9, movable: true, hitboxes: [
        hb(0, -40, 26, 40, 2, 1.5, 0, 90, 9, 7, 9, 0),
        hb(0, -40, 26, 40, 2, 1.5, 0, 90, 9, 10, 12, 1),
        hb(0, -40, 26, 40, 2, 1.5, 0, 90, 9, 13, 15, 2),
        hb(0, -44, 30, 44, 6, 4, 6.5, 88, 16, 16, 18, 3),
      ],
    },
    // Down Air: laptop slammed downward, spikes.
    dair: { startup: 12, active: 5, endlag: 20, landingLag: 15, movable: true, hitboxes: [hb(0, 30, 30, 24, 12, 3, 5, 270, 17, 12, 16)] },
    // Neutral Special (Compile Blast): a slow, heavy binary orb (projectiles[0]).
    nspecial: { startup: 16, active: 1, endlag: 22, hitboxes: [], spawn: { frame: 16, kind: 0, x: f(22), y: f(-6) } },
    // Side Special (Malware Spike): fast low surge of corruption along the floor (projectiles[1]).
    sspecial: { startup: 12, active: 1, endlag: 24, hitboxes: [], spawn: { frame: 12, kind: 1, x: f(20), y: f(18) } },
    // Up Special (Overclock Thruster): sustained steerable fan-exhaust flight, no damage.
    uspecial: {
      startup: 6, active: 26, endlag: 20, movable: true,
      motion: [{ frame: 6, vy: f(-4.5), gravityScale: 0 }, { frame: 32 }],
      hitboxes: [],
    },
    // Down Special (Trojan Mines): drops an error pop-up that lingers at his feet, launching upward.
    dspecial: { startup: 10, active: 1, endlag: 28, hitboxes: [], spawn: { frame: 10, kind: 2, x: f(18), y: f(14) } },
  },
  projectiles: [
    // Compile Blast orb: slow, big, strong.
    { move: 'nspecial', w: f(22), h: f(22), vx: f(3.5), vy: 0, gravity: 0, life: 90, damage: 120, baseKb: f(4), kbGrowth: f(6.5), angle: 38, hitstun: 18 },
    // Malware Spike surge: fast, low, light.
    { move: 'sspecial', w: f(26), h: f(12), vx: f(6.5), vy: 0, gravity: 0, life: 40, damage: 70, baseKb: f(2.5), kbGrowth: f(3), angle: 70, hitstun: 16 },
    // Trojan Mine: hangs still for 1.5 s, then expires; launches straight up. Short life + long dspecial
    // endlag keep at most ~3 alive, so mines cannot fill the shared MAX_PROJECTILES cap.
    { move: 'dspecial', w: f(20), h: f(16), vx: 0, vy: 0, gravity: 0, life: 90, damage: 100, baseKb: f(4.5), kbGrowth: f(5), angle: 90, hitstun: 18 },
  ],
}
