import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { checksum, cloneState, createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'

const st = CHARACTERS.tester.stats
const f = toFixed
const inp = (buttons = 0, sx = 0, sy = 0): FrameInput => ({ buttons, sx, sy })
const neutral = (n: number) => Array.from({ length: n }, () => NEUTRAL)

// Local seeded generator (LCG) so the scripted inputs never touch Math.random.
function lcg(seed: number) {
  let s = seed >>> 0
  return (n: number) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s >>> 8) % n }
}

const main = MAIN_STAGE.platforms[0]
const dirBtn = (d: number) => (d > 0 ? BTN.RIGHT : BTN.LEFT)

// A scripted, noisy bot: chases the nearest opponent and attacks, shields, dodges, jumps, and
// recovers to the stage (which produces ledge grabs). It reads the state, so a match is recorded
// once into an input log and every test replays that log.
function botInput(s: GameState, i: number, prev: FrameInput, r: (n: number) => number): FrameInput {
  const p = s.players[i]
  if (p.status === 'dead' || p.respawn > 0) return r(2) ? NEUTRAL : inp(r(256), r(255) - 127, r(255) - 127)
  const held = (b: number) => (prev.buttons & b) !== 0
  const tap = (b: number) => (held(b) ? 0 : b) // rising edge, released every other frame
  const toCentre = p.x < 0 ? 1 : -1
  if (p.status === 'ledge') {
    const k = r(30)
    if (k === 0) return inp(tap(BTN.JUMP))
    if (k === 1) return inp(BTN.UP)
    if (k === 2) return inp(BTN.DOWN)
    return inp(dirBtn(toCentre))
  }
  const offStage = !p.grounded && (p.x < main.x1 || p.x > main.x2 || p.y > main.y)
  if (offStage) {
    // Hold toward the stage; air jump when falling, except when already beside the ledge at grab
    // height (the solid slab pushes a drifting body flush to its side, i.e. into the hang spot).
    const edgeX = toCentre > 0 ? main.x1 : main.x2
    const atLedge = Math.abs(p.x - edgeX) < f(60) && p.y > main.y - f(40) && p.y < main.y + f(80)
    return inp(dirBtn(toCentre) | (p.vy > 0 && !atLedge && r(3) === 0 ? tap(BTN.JUMP) : 0))
  }
  // Pure noise frame (not while hanging or recovering, where a stray attack ends the recovery).
  if (r(25) === 0) return inp(r(256), r(255) - 127, r(255) - 127)
  let target = -1; let best = 0
  for (const q of s.players) {
    if (q.id === i || q.status === 'dead' || q.respawn > 0) continue
    const d = Math.abs(q.x - p.x) + Math.abs(q.y - p.y)
    if (target === -1 || d < best) { target = q.id; best = d }
  }
  if (target === -1) return NEUTRAL
  const t = s.players[target]
  const dx = t.x - p.x
  const toward = dx >= 0 ? 1 : -1
  if (Math.abs(dx) > f(44) || Math.abs(t.y - p.y) > f(60)) {
    const nearEdge = p.x < main.x1 + f(40) || p.x > main.x2 - f(40)
    const j = (t.y < p.y - f(40) && r(8) === 0) || r(60) === 0 ? tap(BTN.JUMP) : 0
    if (nearEdge && t.x * toward > p.x * toward && r(2) === 0) return inp(dirBtn(toCentre) | j)
    // Sometimes walk off the edge (and keep going once started); the recovery then grabs the ledge.
    const out = dirBtn(-toCentre)
    if (nearEdge && p.grounded && (held(out) || r(12) === 0)) return inp(out)
    return inp(dirBtn(toward) | j)
  }
  // In range.
  if (held(BTN.SHIELD) && r(4) !== 0) return inp(BTN.SHIELD)
  const k = r(14)
  if (k < 3) return inp(tap(BTN.ATTACK)) // jab / nair
  if (k < 5) return inp(tap(BTN.ATTACK) | dirBtn(toward)) // ftilt / fair; a smash when the direction was not held
  if (k === 5) return inp(0) // release, so the next forward press can be a flick
  if (k === 6) return inp(tap(BTN.ATTACK), 0, -127) // utilt
  if (k === 7) return inp(tap(BTN.ATTACK), 0, 127) // dtilt
  if (k === 8) return inp(tap(BTN.SPECIAL))
  if (k < 11) return inp(BTN.SHIELD)
  if (k === 11) return inp(BTN.SHIELD | (held(BTN.SHIELD) ? BTN.DOWN : 0)) // spot dodge
  if (k === 12) return inp(tap(BTN.JUMP) | dirBtn(toward))
  return inp(dirBtn(toward))
}

interface Stats { hits: number; stocksLost: number; ledge: number; shield: number; dodge: number; respawns: number }

// Plays a scripted match and records every frame's inputs. Also counts what happened.
function record(n: number, frames: number, seed: number, stocks = 4) {
  const r = lcg(seed)
  let s = createGame(Array(n).fill('tester'), stocks, seed)
  let prev = neutral(n)
  const log: FrameInput[][] = []
  const stats: Stats = { hits: 0, stocksLost: 0, ledge: 0, shield: 0, dodge: 0, respawns: 0 }
  for (let k = 0; k < frames; k++) {
    const inputs = s.players.map((_, i) => botInput(s, i, prev[i], r))
    const next = step(s, inputs, prev)
    next.players.forEach((q, i) => {
      const o = s.players[i]
      if (q.status === 'hitstun' && q.statusFrame === 0 && o.percent < q.percent) stats.hits++
      if (q.stocks < o.stocks) stats.stocksLost++
      if (q.status === 'ledge' && o.status !== 'ledge') stats.ledge++
      if (q.status === 'shield' && o.status !== 'shield') stats.shield++
      if (q.status === 'dodge' && o.status !== 'dodge') stats.dodge++
      if (q.respawn === 0 && o.respawn > 0) stats.respawns++
    })
    log.push(inputs); prev = inputs; s = next
  }
  return { log, stats, final: s }
}

// Replays an input log from a state, frames [from, to). Returns the state and per-frame checksums.
function replay(s0: GameState, log: FrameInput[][], from = 0, to = log.length) {
  let s = s0
  const sums: number[] = []
  for (let k = from; k < to; k++) {
    s = step(s, log[k], k === 0 ? neutral(log[k].length) : log[k - 1])
    sums.push(checksum(s))
  }
  return { s, sums }
}

const SEED = 1 // chosen for a match where hits, KOs, shields, dodges and ledge grabs all happen (re-chosen whenever a sim rule changes the bot match; last: the input buffer)
const LONG = record(4, 2000, SEED)

test('step does not mutate its input state', () => {
  const s = createGame(['tester', 'tester', 'tester', 'tester'], 3, 1)
  let cur = s
  for (let k = 0; k < 300; k++) {
    const before = checksum(cur); const copy = cloneState(cur)
    const next = step(cur, LONG.log[k], k === 0 ? neutral(4) : LONG.log[k - 1])
    expect(checksum(cur)).toBe(before); expect(cur).toEqual(copy)
    expect(next).not.toBe(cur); expect(next.players[0]).not.toBe(cur.players[0])
    cur = next
  }
  const inputs = neutral(4); const frozen = JSON.stringify(inputs)
  step(cur, inputs, inputs)
  expect(JSON.stringify(inputs)).toBe(frozen)
})

test('the scripted match is not vacuous: hits land, stocks are lost, shields, dodges, ledges, respawns happen', () => {
  const { stats } = LONG
  expect(stats.hits).toBeGreaterThan(0)
  expect(stats.stocksLost).toBeGreaterThan(0)
  expect(stats.respawns).toBeGreaterThan(0)
  expect(stats.shield).toBeGreaterThan(0)
  expect(stats.dodge).toBeGreaterThan(0)
  expect(stats.ledge).toBeGreaterThan(0)
  expect(LONG.final.players.some(p => p.percent > 0)).toBe(true)
  console.log('scripted match (4p, 2000f):', JSON.stringify(stats), 'frame', LONG.final.frame, 'over', LONG.final.over)
})

test('same seed + same input log -> identical checksum on every frame (2 runs, 2000 frames, scripted inputs for 4 players)', () => {
  const g = () => createGame(['tester', 'tester', 'tester', 'tester'], 4, SEED)
  const a = replay(g(), LONG.log)
  const b = replay(g(), LONG.log)
  expect(a.sums).toHaveLength(2000)
  expect(a.sums).toEqual(b.sums)
  expect(a.s).toEqual(b.s)
  expect(JSON.parse(JSON.stringify(a.s))).toEqual(a.s) // also catches -0
  // Re-recording with the bot from scratch gives the same match too.
  expect(checksum(record(4, 2000, SEED).final)).toBe(checksum(LONG.final))
  expect(checksum(a.s)).toBe(checksum(LONG.final))
})

test('snapshot restore: run 500 frames, clone at 250, resume from clone -> same final checksum', () => {
  const s0 = createGame(['tester', 'tester', 'tester', 'tester'], 4, SEED)
  const first = replay(s0, LONG.log, 0, 250)
  const snap = cloneState(first.s)
  const full = replay(first.s, LONG.log, 250, 500)
  const resumed = replay(snap, LONG.log, 250, 500)
  expect(resumed.sums).toEqual(full.sums)
  expect(checksum(resumed.s)).toBe(checksum(full.s))
  expect(resumed.s).toEqual(full.s)
})

test('JSON round trip of state mid-match resumes identically', () => {
  const s0 = createGame(['tester', 'tester', 'tester', 'tester'], 4, SEED)
  for (const at of [250, 777, 1500]) {
    const mid = replay(s0, LONG.log, 0, at).s
    const rt = JSON.parse(JSON.stringify(mid)) as GameState
    expect(rt).toEqual(mid)
    const a = replay(mid, LONG.log, at, at + 300)
    const b = replay(rt, LONG.log, at, at + 300)
    expect(b.sums).toEqual(a.sums)
    expect(JSON.parse(JSON.stringify(b.s))).toEqual(a.s)
  }
})

test('step throws on wrong input count', () => {
  const s = createGame(['tester', 'tester', 'tester'], 3, 1)
  expect(() => step(s, neutral(2), neutral(3))).toThrow()
  expect(() => step(s, neutral(4), neutral(3))).toThrow()
  expect(() => step(s, neutral(3), neutral(2))).toThrow()
  expect(() => step(s, neutral(3), neutral(3))).not.toThrow()
})

// Every number in the state is a finite integer and not -0.
function badNumbers(v: unknown, path = 'state', out: string[] = []): string[] {
  if (typeof v === 'number') { if (!Number.isInteger(v) || Object.is(v, -0)) out.push(`${path}=${v}`) }
  else if (Array.isArray(v)) v.forEach((x, i) => badNumbers(x, `${path}[${i}]`, out))
  else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) badNumbers(x, `${path}.${k}`, out)
  return out
}

test('no NaN or non-integer in any numeric state field after 5000 random-input frames', () => {
  // Scripted bot plus pure random input on player 3, with lots of stocks so the match runs long.
  const r = lcg(12345)
  let s = createGame(['tester', 'tester', 'tester', 'tester'], 99, 3)
  let prev = neutral(4)
  for (let k = 0; k < 5000; k++) {
    const inputs = s.players.map((_, i) => (i === 3 ? inp(r(256), r(255) - 127, r(255) - 127) : botInput(s, i, prev[i], r)))
    s = step(s, inputs, prev); prev = inputs
    const bad = badNumbers(s)
    if (bad.length) throw new Error(`frame ${k}: ${bad.slice(0, 5).join(', ')}`)
  }
  expect(s.frame).toBe(5000)
  expect(s.players.some(p => p.stocks < 99)).toBe(true)
})

test('over: step returns an unchanged clone and does not advance the frame', () => {
  const s = createGame(['tester', 'tester'], 1, 1)
  s.over = true; s.winner = 0
  const next = step(s, neutral(2), neutral(2))
  expect(next).toEqual(s); expect(next).not.toBe(s); expect(next.frame).toBe(0)
})

// Puts player 0 hanging on the main platform's left ledge, others parked far away on the stage.
function hanging(): GameState {
  const s = createGame(['tester', 'tester'], 3, 1)
  const [p, q] = s.players
  Object.assign(q, { x: f(200), y: 0, grounded: true, onPlatform: 0, status: 'idle', jumpsLeft: 2 })
  Object.assign(p, { x: main.x1 - (st.width >> 1), y: main.y + st.height, grounded: false, onPlatform: -1, status: 'ledge', jumpsLeft: 2, facing: 1, vx: 0, vy: 0 })
  return s
}

test('defense runs before movement: JUMP from the ledge releases and jumps on the same frame', () => {
  const s = step(hanging(), [inp(BTN.JUMP), NEUTRAL], neutral(2))
  const p = s.players[0]
  expect(p.status).toBe('jump')
  expect(p.vy).toBe(-st.doubleJumpVel + st.gravity)
  expect(p.jumpsLeft).toBe(st.maxJumps - 1)
  // Holding on (no input) keeps hanging and invulnerable.
  const h = step(hanging(), neutral(2), neutral(2)).players[0]
  expect(h.status).toBe('ledge'); expect(h.y).toBe(main.y + st.height)
})

test('a player waiting to respawn is parked: no defense, moves or movement, but timers tick', () => {
  const s = createGame(['tester', 'tester'], 3, 1)
  const p = s.players[0]
  p.respawn = 5
  const x = p.x; const y = p.y
  let cur = s
  for (let k = 0; k < 4; k++) cur = step(cur, [inp(k % 2 ? BTN.ATTACK | BTN.RIGHT : BTN.JUMP | BTN.SHIELD), NEUTRAL], [inp(k % 2 ? 0 : BTN.ATTACK), NEUTRAL])
  const q = cur.players[0]
  expect(q.x).toBe(x); expect(q.y).toBe(y); expect(q.vy).toBe(0); expect(q.status).toBe('fall'); expect(q.moveId).toBeNull()
  expect(q.shield).toBe(st.shieldMax); expect(q.respawn).toBe(1)
  cur = step(cur, neutral(2), neutral(2))
  expect(cur.players[0].respawn).toBe(0); expect(cur.players[0].invuln).toBeGreaterThan(0)
  cur = step(cur, neutral(2), neutral(2))
  expect(cur.players[0].y).toBeGreaterThan(y) // free to fall now
})

test('dead players are skipped entirely', () => {
  const s = createGame(['tester', 'tester', 'tester'], 3, 1)
  Object.assign(s.players[2], { status: 'dead', stocks: 0, x: f(1000), y: f(1000), invuln: 3, hitstun: 2 })
  const before = JSON.stringify(s.players[2])
  const next = step(s, [NEUTRAL, NEUTRAL, inp(BTN.JUMP | BTN.ATTACK)], neutral(3))
  expect(JSON.stringify(next.players[2])).toBe(before)
})

test('step runs moves: ATTACK starts a jab on the frame it is pressed, and advances each frame', () => {
  let s = createGame(['tester', 'tester'], 3, 1)
  for (let k = 0; k < 120; k++) s = step(s, neutral(2), neutral(2)) // land
  expect(s.players[0].grounded).toBe(true)
  s = step(s, [inp(BTN.ATTACK), NEUTRAL], neutral(2))
  expect(s.players[0].status).toBe('attack'); expect(s.players[0].moveId).toBe('jab'); expect(s.players[0].statusFrame).toBe(0)
  s = step(s, [inp(BTN.ATTACK), NEUTRAL], [inp(BTN.ATTACK), NEUTRAL])
  expect(s.players[0].statusFrame).toBe(1)
  expect(s.frame).toBe(122)
})

test('falling beside the solid slab while holding toward it still grabs the ledge', () => {
  let s = createGame(['tester', 'tester'], 3, 1)
  Object.assign(s.players[1], { x: f(200), y: 0, grounded: true, onPlatform: 0, status: 'idle', jumpsLeft: 2 })
  Object.assign(s.players[0], { x: main.x1 - f(30), y: f(10), vx: 0, vy: 0, grounded: false, onPlatform: -1, status: 'fall', jumpsLeft: 1 })
  const R = [inp(BTN.RIGHT), NEUTRAL]
  let grabbed = false
  for (let k = 0; k < 60 && !grabbed; k++) {
    s = step(s, R, k === 0 ? neutral(2) : R)
    const p = s.players[0]
    if (p.y > main.y && p.y - st.height < main.y + main.depth) expect(p.x + (st.width >> 1)).toBeLessThanOrEqual(main.x1)
    grabbed = p.status === 'ledge'
  }
  expect(grabbed).toBe(true)
  expect(s.players[0].x).toBe(main.x1 - (st.width >> 1))
})
