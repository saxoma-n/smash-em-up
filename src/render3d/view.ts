import type { GameState } from '../sim/types'

// Every 3D view module: reads the newest state each rendered frame (t = render time in seconds), never writes it.
export interface View3D { update(s: GameState, t: number): void; dispose(): void }

export const MAX_PIXEL_RATIO = 1.5

// Drawing-buffer size for a CSS size and device pixel ratio, with the ratio capped (HiDPI budget).
export function resizeView(cssW: number, cssH: number, dpr: number): { w: number; h: number; ratio: number } {
  return { w: Math.max(1, Math.round(cssW)), h: Math.max(1, Math.round(cssH)), ratio: Math.min(MAX_PIXEL_RATIO, dpr || 1) }
}
