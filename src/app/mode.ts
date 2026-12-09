import { BTN, NEUTRAL, type FrameInput } from '../sim/types'

// The training dummy stands still, holding shield when toggled on.
export function dummyInput(shield: boolean): FrameInput {
  return shield ? { buttons: BTN.SHIELD, sx: 0, sy: 0 } : NEUTRAL
}
