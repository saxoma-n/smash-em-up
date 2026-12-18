import type { GameState, SimEvent } from '../../sim/types'

const FORGET = 120 // frames a key is remembered

// What the app hands the renderer: the newest state, plus (optionally) every tick's events since the
// last render, each with its own frame, so a slow frame that ran several ticks still sees them all.
export type RenderState = GameState & { tickEvents?: { frame: number; events: SimEvent[] }[] }

// Rollback-safe event intake: each (frame, kind, attacker, target) is handed out once, however often a
// frame is rendered or re-simulated. Keys survive a rewind, so a re-simulation that confirms an event
// does not spawn it twice; an event the re-simulation produces differently is new. A mispredicted
// effect simply plays out (rollback windows are a few frames).
export class FxLedger {
  private seen = new Map<string, number>() // key -> frame
  private newest = -1

  get size(): number { return this.seen.size }

  take(s: RenderState): SimEvent[] {
    const batch = s.tickEvents ?? [{ frame: s.frame, events: s.events }]
    if (s.frame > this.newest) {
      this.newest = s.frame
      for (const [k, fr] of this.seen) if (fr < s.frame - FORGET) this.seen.delete(k)
    }
    return batch.flatMap(b => b.events.filter(e => this.once(b.frame, `${e.kind}:${e.attacker}:${e.target}`)))
  }

  // True the first time a key is seen on a frame (effects that spawn from state, e.g. vent puffs).
  once(frame: number, key: string): boolean {
    const k = `${frame}:${key}`
    if (this.seen.has(k)) return false
    this.seen.set(k, frame)
    return true
  }
}
