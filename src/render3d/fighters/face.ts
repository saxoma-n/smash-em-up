import { toPx } from '../../sim/fixed'
import type { PlayerState } from '../../sim/types'

export type Face = 'idle' | 'attack' | 'hurt' | 'launched'
export const FACES: Face[] = ['idle', 'attack', 'hurt', 'launched']

const LAUNCH_SPEED = 8 // px/frame: faster than this in hitstun reads as flying toward a blast zone

export function faceFor(p: PlayerState): Face {
  if (p.status === 'hitstun') return Math.hypot(toPx(p.vx), toPx(p.vy)) > LAUNCH_SPEED ? 'launched' : 'hurt'
  return p.status === 'attack' ? 'attack' : 'idle'
}
