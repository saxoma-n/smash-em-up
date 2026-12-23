import { expect, test } from 'vitest'
import { MAIN_STAGE } from '../src/sim/stage'
import { checksum, createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, type FrameInput, type GameState } from '../src/sim/types'

// Online play is rollback over WebRTC: peers exchange only inputs and must stay in lockstep.
const IDS = ['ekansh', 'prem', 'marco', 'tester']
const ALL = BTN.LEFT | BTN.RIGHT | BTN.UP | BTN.DOWN | BTN.JUMP | BTN.ATTACK | BTN.SPECIAL | BTN.SHIELD | BTN.C_LEFT | BTN.C_RIGHT | BTN.C_UP | BTN.C_DOWN

// Seeded per-player input streams (an LCG local to the test) that hold each input a few frames.
function inputs(seed: number, frames: number): FrameInput[][] {
  let s = seed >>> 0
  const r = (n: number) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s >>> 8) % n }
  const out: FrameInput[][] = []
  let cur: FrameInput[] = IDS.map(() => ({ buttons: 0, sx: 0, sy: 0 }))
  for (let i = 0; i < frames; i++) {
    cur = cur.map(c => (r(4) === 0 ? { buttons: r(ALL + 1) & ALL, sx: r(255) - 127, sy: r(255) - 127 } : c))
    out.push(cur)
  }
  return out
}

let hits = 0 // hit events seen by play(), to show a run is not idle
function play(s: GameState, log: FrameInput[][], from: number, to: number, sums: number[]): GameState {
  for (let i = from; i < to; i++) {
    s = step(s, log[i], i === 0 ? log[0].map(() => ({ buttons: 0, sx: 0, sy: 0 })) : log[i - 1], MAIN_STAGE)
    hits += s.events.filter(e => e.kind === 'hit').length
    sums.push(checksum(s))
  }
  return s
}

const LOG = inputs(12345, 3000)

test('determinism under every new rule', () => {
  const a: number[] = [], b: number[] = [], c: number[] = []
  hits = 0
  play(createGame(IDS, 99, 7, { training: true }), LOG, 0, 3000, a)
  play(createGame(IDS, 99, 7, { training: true }), LOG, 0, 3000, b)
  expect(a).toEqual(b)
  // A JSON round trip mid-match (what a rollback snapshot or a late joiner would get) continues identically.
  const mid = play(createGame(IDS, 99, 7, { training: true }), LOG, 0, 1500, c)
  play(JSON.parse(JSON.stringify(mid)) as GameState, LOG, 1500, 3000, c)
  expect(c).toEqual(a)
  expect(new Set(a).size).toBeGreaterThan(2000) // the match was not idle
  expect(hits).toBeGreaterThan(0)
})

test('no -0 anywhere in state', () => {
  const s = play(createGame(IDS, 99, 7, { training: true }), LOG, 0, 3000, [])
  const negZero: string[] = []
  const scan = (v: unknown, path: string) => {
    if (typeof v === 'number' && Object.is(v, -0)) negZero.push(path)
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) scan(x, `${path}.${k}`)
  }
  scan(s, 'state')
  expect(negZero).toEqual([])
})

// Skipped on CI, whose shared runners are too noisy for a timing threshold.
const CI = !!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.CI

test.skipIf(CI)('step is fast enough to roll back', () => {
  let s = play(createGame(IDS, 99, 7, { training: true }), LOG, 0, 200, [])
  const t0 = performance.now()
  s = play(s, LOG, 200, 1200, [])
  const mean = (performance.now() - t0) / 1000
  console.log(`mean 4-player step: ${mean.toFixed(3)} ms`)
  expect(mean).toBeLessThan(0.5)
})
