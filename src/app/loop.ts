export const TICK_HZ = 60
export const MAX_TICKS_PER_FRAME = 5

const STEP_MS = 1000 / TICK_HZ
const EPS = 1e-6 // absorbs float error so 60 frames of 1000/60 ms are exactly 60 ticks

// Fixed-timestep driver. The caller supplies the clock (e.g. the requestAnimationFrame timestamp)
// through frame(), so the class has no browser dependency. Each call runs the ticks that are due,
// at most MAX_TICKS_PER_FRAME; if more are owed (tab stalled or hidden, slow machine) the excess
// backlog is discarded rather than replayed, so there is no catch-up spiral. Then render runs once.
export class FixedLoop {
  private last: number | null = null
  private acc = 0

  constructor(private readonly tick: () => void, private readonly render: () => void) {}

  frame(nowMs: number): void {
    if (this.last !== null) this.acc += Math.max(0, nowMs - this.last) // a backwards clock adds nothing
    this.last = this.last === null ? nowMs : Math.max(this.last, nowMs)
    let n = 0
    while (this.acc >= STEP_MS - EPS && n < MAX_TICKS_PER_FRAME) {
      this.acc -= STEP_MS
      n++
      this.tick()
    }
    if (this.acc >= STEP_MS - EPS) this.acc = 0 // discard the backlog
    this.acc = Math.max(0, this.acc)
    this.render()
  }
}
