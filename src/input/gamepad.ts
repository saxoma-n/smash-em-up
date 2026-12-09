import { BTN, NEUTRAL, type FrameInput } from '../sim/types'

// The part of the browser Gamepad this module reads (a real Gamepad satisfies it).
export interface PadLike {
  connected: boolean
  axes: readonly number[]
  buttons: readonly { pressed: boolean }[]
}

const DEAD_ZONE = 0.2 // normalised stick magnitude below this is neutral (physics' own dead zone is ~0.19)
const FULL = 127
const C_THRESHOLD = 0.5 // right stick past half tilt counts as a C direction

// "standard" mapping: 0 A, 1 B, 2 X, 3 Y, 4/5 bumpers, 6/7 triggers, 12-15 d-pad up/down/left/right.
const ATTACK = [0]
const SPECIAL = [1]
const JUMP = [2, 3]
const SHIELD = [4, 5, 6, 7]

function stick(v: number | undefined): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) < DEAD_ZONE) return 0
  return Math.round(Math.max(-1, Math.min(1, v)) * FULL) + 0 // + 0 normalises -0
}

// Reads pads[index]. A missing, null or disconnected pad is NEUTRAL; never throws.
export function readGamepad(pads: readonly (PadLike | null | undefined)[], index: number): FrameInput {
  const pad = pads[index]
  if (!pad || !pad.connected) return NEUTRAL
  const down = (ids: number[]) => ids.some(i => pad.buttons[i]?.pressed === true)
  let buttons = 0
  if (down(ATTACK)) buttons |= BTN.ATTACK
  if (down(SPECIAL)) buttons |= BTN.SPECIAL
  if (down(JUMP)) buttons |= BTN.JUMP
  if (down(SHIELD)) buttons |= BTN.SHIELD
  let sx = stick(pad.axes[0])
  let sy = stick(pad.axes[1])
  const dpadX = (down([15]) ? 1 : 0) - (down([14]) ? 1 : 0)
  const dpadY = (down([13]) ? 1 : 0) - (down([12]) ? 1 : 0)
  if (dpadX !== 0) sx = dpadX * FULL
  if (dpadY !== 0) sy = dpadY * FULL
  // Right stick (axes 2/3) -> one C direction, the dominant axis past C_THRESHOLD.
  const rx = Number.isFinite(pad.axes[2]) ? pad.axes[2] : 0
  const ry = Number.isFinite(pad.axes[3]) ? pad.axes[3] : 0
  if (Math.max(Math.abs(rx), Math.abs(ry)) >= C_THRESHOLD) {
    if (Math.abs(ry) >= Math.abs(rx)) buttons |= ry < 0 ? BTN.C_UP : BTN.C_DOWN
    else buttons |= rx < 0 ? BTN.C_LEFT : BTN.C_RIGHT
  }
  return { buttons, sx, sy }
}
