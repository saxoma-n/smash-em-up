import type { CharacterDef } from './types'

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
  },
  moves: {},
}
