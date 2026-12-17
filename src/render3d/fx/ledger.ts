import type { GameState, SimEvent } from '../../sim/types'

const FORGET = 120 // frames a key is remembered

// Rollback-safe event intake: each (frame, kind, attacker, target) is handed out once, however
// often a frame is rendered or re-simulated. A state older than the last one seen is a rewind:
// keys after its frame are dropped (the re-simulation may emit them differently), and rewoundTo
// tells the effect views to fade what those frames spawned.
export class FxLedger {
  private seen = new Map<string, number>() // key -> frame
  private last = -1
  rewoundTo: number | null = null // set by the take() that saw a rewind, else null

  get size(): number { return this.seen.size }

  take(s: GameState): SimEvent[] {
    this.rewoundTo = null
    if (s.frame < this.last) {
      this.rewoundTo = s.frame
      for (const [k, fr] of this.seen) if (fr > s.frame) this.seen.delete(k)
    }
    if (s.frame !== this.last) for (const [k, fr] of this.seen) if (fr < s.frame - FORGET) this.seen.delete(k)
    this.last = s.frame
    return s.events.filter(e => this.once(s.frame, `${e.kind}:${e.attacker}:${e.target}`))
  }

  // True the first time a key is seen on a frame (effects that spawn from state, e.g. vent puffs).
  once(frame: number, key: string): boolean {
    const k = `${frame}:${key}`
    if (this.seen.has(k)) return false
    this.seen.set(k, frame)
    return true
  }
}
