import { BTN, NEUTRAL, type FrameInput } from '../sim/types'

export type Mode = { training: true } | { training: false; players: number }

// Training unless the URL has ?players=N with an integer N (versus, clamped to 2..4).
export function parseMode(search: string): Mode {
  const n = Number.parseInt(new URLSearchParams(search).get('players') ?? '', 10)
  return Number.isFinite(n) ? { training: false, players: Math.min(4, Math.max(2, n)) } : { training: true }
}

// The training dummy stands still, holding shield when toggled on.
export function dummyInput(shield: boolean): FrameInput {
  return shield ? { buttons: BTN.SHIELD, sx: 0, sy: 0 } : NEUTRAL
}
