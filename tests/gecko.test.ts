import { expect, test } from 'vitest'
import { CHARACTERS, validateCharacters } from '../src/characters'
import { MOVE_IDS } from '../src/characters/types'
import { readKeyboard } from '../src/input/keyboard'
import { startMove } from '../src/sim/moves'
import type { Stage } from '../src/sim/stage'
import { checksum, cloneState } from '../src/sim/state'
import { toFixed } from '../src/sim/fixed'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { cosFP } from '../src/sim/trig'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'

const G = CHARACTERS.gecko
const g = G?.stats
const b = CHARACTERS.bruiser.stats
const f = toFixed
const inp = (buttons = 0, sx = 0, sy = 0): FrameInput => ({ buttons, sx, sy })

test('gecko is registered and passes validation', () => {
  expect(CHARACTERS.gecko.name).toBe('Gecko')
  expect(CHARACTERS.gecko.id).toBe('gecko')
  expect(() => validateCharacters(CHARACTERS)).not.toThrow()
})

test('gecko is lighter than bruiser with better air control, and has a keyboard ftilt window', () => {
  expect(g.weight).toBeLessThan(b.weight)
  expect(g.airSpeed).toBeGreaterThan(b.airSpeed)
  expect(g.airAccel).toBeGreaterThan(b.airAccel)
  expect(Math.ceil(g.runSpeed / g.groundAccel)).toBeGreaterThanOrEqual(6)
})

test('every gecko move has sane frame data', () => {
  const ids = Object.keys(G.moves)
  expect(ids.length).toBeGreaterThanOrEqual(8)
  for (const id of ids) {
    const m = G.moves[id]
    const ctx = `${id}`
    expect(m.startup, ctx).toBeGreaterThanOrEqual(1)
    expect(m.active, ctx).toBeGreaterThanOrEqual(1)
    expect(m.endlag, ctx).toBeGreaterThanOrEqual(0)
    for (const n of [m.startup, m.active, m.endlag, m.landingLag ?? 0]) expect(Number.isInteger(n), ctx).toBe(true)
    const first = m.startup, last = m.startup + m.active - 1
    if (m.hitboxes.length === 0) { expect(m.spawn, `${ctx} has no boxes and no spawn`).toBeDefined(); continue }
    for (const h of m.hitboxes) {
      for (const v of Object.values(h)) expect(Number.isInteger(v), `${ctx} ${JSON.stringify(h)}`).toBe(true)
      expect(h.activeFrom, ctx).toBeGreaterThanOrEqual(first)
      expect(h.activeTo, ctx).toBeLessThanOrEqual(last)
      expect(h.activeFrom, ctx).toBeLessThanOrEqual(h.activeTo)
      expect(h.angle, ctx).toBeGreaterThanOrEqual(0)
      expect(h.angle, ctx).toBeLessThan(360)
      expect(h.group, ctx).toBeGreaterThanOrEqual(0)
    }
    for (let fr = first; fr <= last; fr++) {
      expect(m.hitboxes.some(h => h.activeFrom <= fr && fr <= h.activeTo), `${ctx} frame ${fr} uncovered`).toBe(true)
    }
  }
})

test('ground kit: jab fastest; every smash out-damages and out-grows every tilt and jab', () => {
  const light = ['jab', 'ftilt', 'utilt', 'dtilt', 'dashattack']
  const smashes = ['fsmash', 'usmash', 'dsmash']
  for (const id of [...light, ...smashes].filter(i => i !== 'jab')) expect(G.moves.jab.startup).toBeLessThan(G.moves[id].startup)
  const boxes = (ids: string[]) => ids.flatMap(i => G.moves[i].hitboxes)
  const maxLight = (k: 'damage' | 'kbGrowth') => Math.max(...boxes(light).map(h => h[k]))
  const minSmash = (k: 'damage' | 'kbGrowth') => Math.min(...boxes(smashes).map(h => h[k]))
  expect(minSmash('damage')).toBeGreaterThan(maxLight('damage'))
  expect(minSmash('kbGrowth')).toBeGreaterThan(maxLight('kbGrowth'))
})

test('dsmash hits both sides: a front box launching forward, a back box launching backward', () => {
  const m = G.moves.dsmash
  expect(m.hitboxes.some(h => h.x > 0 && cosFP(h.angle) > 0)).toBe(true)
  expect(m.hitboxes.some(h => h.x < 0 && cosFP(h.angle) < 0)).toBe(true)
  expect(m.hitboxes.every(h => h.group === 0)).toBe(true)
})

test('dash attack lunges forward (motion vx > 0)', () => {
  const m = G.moves.dashattack
  expect(m.motion?.some(k => (k.vx ?? 0) > 0)).toBe(true)
})

test('through step: dsmash launches a bruiser standing behind gecko away from gecko', () => {
  let s = createGame(['gecko', 'bruiser'], 3, 1)
  for (let i = 0; i < 120; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL])
  const [p, t] = s.players
  expect(p.grounded && t.grounded).toBe(true)
  p.x = 0; p.facing = 1; t.x = -f(30); t.vx = 0; p.vx = 0
  s = step(s, [inp(BTN.ATTACK | BTN.DOWN), NEUTRAL], [NEUTRAL, NEUTRAL])
  expect(s.players[0].moveId).toBe('dsmash')
  let prev = inp(BTN.ATTACK | BTN.DOWN)
  for (let i = 0; i < 20 && s.players[1].hitstun === 0; i++) { s = step(s, [inp(BTN.DOWN), NEUTRAL], [prev, NEUTRAL]); prev = inp(BTN.DOWN) }
  const t2 = s.players[1], p2 = s.players[0]
  expect(t2.hitstun).toBeGreaterThan(0)
  expect(t2.percent).toBeGreaterThan(0)
  expect(Math.sign(t2.vx)).toBe(Math.sign(t2.x - p2.x))
  expect(Math.sign(t2.vx)).toBe(-1)
})

// ---- Task 6: aerials, specials, end to end ----

const EMPTY: Stage = { platforms: [], blast: { left: f(-5000), right: f(5000), top: f(-5000), bottom: f(5000) }, spawns: [] }
const kb = (...keys: string[]) => readKeyboard(new Set(keys))
const N2 = [NEUTRAL, NEUTRAL]

// Gecko (player 0) landed on the main stage, idle, facing right; bruiser far away.
function landed(): GameState {
  let s = createGame(['gecko', 'bruiser'], 3, 1)
  for (let i = 0; i < 120; i++) s = step(s, N2, N2)
  const p = s.players[0]
  expect(p.grounded).toBe(true)
  p.x = f(-100); p.y = 0; p.onPlatform = 0 // the solid main platform (spawn lands on a soft one)
  expect(p.facing).toBe(1)
  return s
}
// Gecko airborne at rest on the EMPTY stage, facing right; bruiser far away.
function airborne(): GameState {
  const s = createGame(['gecko', 'bruiser'], 3, 1)
  const [p, t] = s.players
  p.x = 0; p.y = 0; p.vx = 0; p.vy = 0; p.facing = 1
  t.x = f(3000); t.y = 0
  return s
}

test('gecko has exactly MOVE_IDS plus dspecialLand', () => {
  expect(Object.keys(G.moves).sort()).toEqual([...MOVE_IDS, 'dspecialLand'].sort())
})

test('every move is reachable with the documented keyboard inputs (through step)', () => {
  const rows: [string, string[], string[], string][] = [
    ['ground', [], ['KeyO'], 'jab'],
    ['ground', ['KeyD'], ['KeyD', 'KeyO'], 'ftilt'],
    ['ground', [], ['KeyD', 'KeyO'], 'fsmash'],
    ['ground', [], ['KeyL'], 'fsmash'],
    ['ground', [], ['KeyI'], 'usmash'],
    ['ground', [], ['KeyK'], 'dsmash'],
    ['ground', ['KeyD'], ['KeyD', 'KeyJ'], 'fsmash'],
    ['air', [], ['KeyL'], 'fair'],
    ['air', [], ['KeyJ'], 'bair'],
    ['air', [], ['KeyI'], 'uair'],
    ['air', [], ['KeyK'], 'dair'],
    ['air', [], ['KeyD', 'KeyU'], 'sspecial'],
    ['air', [], ['KeyS', 'KeyU'], 'dspecial'],
    ['air', [], ['KeyU'], 'nspecial'],
    ['ground', ['KeyW'], ['KeyW', 'KeyO'], 'utilt'],
    ['ground', [], ['KeyW', 'KeyO'], 'usmash'],
    ['ground', ['KeyS'], ['KeyS', 'KeyO'], 'dtilt'],
    ['ground', [], ['KeyS', 'KeyO'], 'dsmash'],
    ['ground', [], ['KeyU'], 'nspecial'],
    ['ground', [], ['KeyD', 'KeyU'], 'sspecial'],
    ['ground', [], ['KeyS', 'KeyU'], 'dspecial'],
    ['run', ['KeyD'], ['KeyD', 'KeyO'], 'dashattack'],
    ['air', [], ['KeyO'], 'nair'],
    ['air', [], ['KeyD', 'KeyO'], 'fair'],
    ['air', [], ['KeyA', 'KeyO'], 'bair'],
    ['air', [], ['KeyW', 'KeyO'], 'uair'],
    ['air', [], ['KeyS', 'KeyO'], 'dair'],
    ['air', [], ['KeyW', 'KeyU'], 'uspecial'],
  ]
  for (const [setup, prevKeys, keys, expected] of rows) {
    const name = `${setup} [${prevKeys}] -> [${keys}]`
    const stage = setup === 'air' ? EMPTY : undefined
    let s = setup === 'air' ? airborne() : landed()
    let prev: FrameInput = NEUTRAL
    if (setup === 'run') for (let i = 0; i < 20; i++) { const d = kb('KeyD'); s = step(s, [d, NEUTRAL], [prev, NEUTRAL]); prev = d }
    const pk = kb(...prevKeys)
    s = step(s, [pk, NEUTRAL], [prev, NEUTRAL], stage)
    expect(s.players[0].moveId, `${name}: setup frame started a move`).toBeNull()
    s = step(s, [kb(...keys), NEUTRAL], [pk, NEUTRAL], stage)
    expect(s.players[0].moveId, name).toBe(expected)
  }
})

test('nair is multi-hit: >= 3 groups and >= 3 hits on an airborne gecko beside it (EMPTY stage, through step)', () => {
  expect(new Set(G.moves.nair.hitboxes.map(h => h.group)).size).toBeGreaterThanOrEqual(3)
  let s = createGame(['gecko', 'gecko'], 3, 1)
  const [p, t] = s.players
  p.x = 0; p.y = 0; p.vx = 0; p.vy = 0; p.facing = 1
  t.x = f(22); t.y = 0; t.vx = 0; t.vy = 0
  s = step(s, [kb('KeyO'), NEUTRAL], N2, EMPTY)
  expect(s.players[0].moveId).toBe('nair')
  let hits = 0, pct = 0
  while (s.players[0].moveId === 'nair') {
    s = step(s, N2, N2, EMPTY)
    if (s.players[1].percent > pct) { hits++; pct = s.players[1].percent }
  }
  expect(hits).toBeGreaterThanOrEqual(3)
})

test('bair launches backward; dair spikes (vy > 0 on hit)', () => {
  for (const [id, keys] of [['bair', ['KeyA', 'KeyO']], ['dair', ['KeyS', 'KeyO']]] as const) {
    let s = airborne()
    const [p, t] = s.players
    const box = G.moves[id].hitboxes[0]
    t.x = p.x + box.x; t.y = p.y - (G.stats.height >> 1) + box.y + (CHARACTERS.bruiser.stats.height >> 1)
    s = step(s, [kb(...keys), NEUTRAL], N2, EMPTY)
    expect(s.players[0].moveId).toBe(id)
    for (let i = 0; i < 30 && s.players[1].hitstun === 0; i++) {
      // keep the target pinned in the box until the hit, so only the move's launch is measured
      s.players[1].x = s.players[0].x + box.x
      s.players[1].y = s.players[0].y - (G.stats.height >> 1) + box.y + (CHARACTERS.bruiser.stats.height >> 1)
      s.players[1].vx = 0; s.players[1].vy = 0
      s = step(s, N2, N2, EMPTY)
    }
    const t2 = s.players[1]
    expect(t2.hitstun, id).toBeGreaterThan(0)
    if (id === 'bair') expect(t2.vx).toBeLessThan(0)
    else expect(t2.vy).toBeGreaterThan(0)
  }
})

test('nspecial fires a glob that hits a bruiser 150 px ahead', () => {
  let s = landed()
  const [p, t] = s.players
  p.x = f(-100); t.x = p.x + f(150); t.y = 0; t.vx = 0; t.vy = 0; t.grounded = true; t.onPlatform = 0; t.status = 'idle'
  s = step(s, [kb('KeyU'), NEUTRAL], N2)
  expect(s.players[0].moveId).toBe('nspecial')
  let seen = false
  for (let i = 0; i < 100 && s.players[1].percent === 0; i++) {
    s = step(s, N2, N2)
    if (s.projectiles.length > 0) seen = true
  }
  expect(seen).toBe(true)
  expect(s.players[1].percent).toBe(G.projectiles![0].damage)
  expect(s.projectiles.length).toBe(0) // consumed by the hit
})

test('sspecial travels >= 60 px forward and does not gain height', () => {
  let s = airborne()
  const x0 = s.players[0].x, y0 = s.players[0].y
  s = step(s, [kb('KeyD', 'KeyU'), NEUTRAL], N2, EMPTY)
  expect(s.players[0].moveId).toBe('sspecial')
  let minY = y0
  while (s.players[0].moveId === 'sspecial') { s = step(s, N2, N2, EMPTY); minY = Math.min(minY, s.players[0].y) }
  expect(s.players[0].x - x0).toBeGreaterThanOrEqual(f(60))
  expect(minY).toBe(y0)
})

test('uspecial rises once; a second SPECIAL+UP in the same airtime starts nothing', () => {
  let s = airborne()
  const y0 = s.players[0].y
  const up = kb('KeyW', 'KeyU')
  s = step(s, [up, NEUTRAL], N2, EMPTY)
  expect(s.players[0].moveId).toBe('uspecial')
  while (s.players[0].moveId !== null) s = step(s, N2, N2, EMPTY)
  expect(s.players[0].status).toBe('fall')
  expect(y0 - s.players[0].y).toBeGreaterThan(f(100)) // a real recovery: over 100 px up
  const yBefore = s.players[0].y
  s = step(s, [up, NEUTRAL], N2, EMPTY)
  expect(s.players[0].moveId).toBeNull()
  expect(s.players[0].y).toBeGreaterThan(yBefore)
})

test('a motion lift-off from the ground forfeits the ground jump, like walking off an edge', () => {
  let s = landed()
  expect(s.players[0].jumpsLeft).toBe(G.stats.maxJumps)
  s = step(s, [kb('KeyS', 'KeyU'), NEUTRAL], N2)
  expect(s.players[0].moveId).toBe('dspecial')
  expect(s.players[0].grounded).toBe(false)
  expect(s.players[0].jumpsLeft).toBe(G.stats.maxJumps - 1)
})

test('in mid-air no gecko move except uspecial ends higher than it started (no infinite recovery)', () => {
  const air = ['nair', 'fair', 'bair', 'uair', 'dair', 'nspecial', 'sspecial', 'uspecial', 'dspecial']
  for (const id of air) {
    let s = airborne()
    const y0 = s.players[0].y
    startMove(s.players[0], id, NEUTRAL)
    for (let i = 0; i < 300 && s.players[0].moveId !== null; i++) s = step(s, N2, N2, EMPTY)
    expect(s.players[0].moveId, id).toBeNull()
    const yEnd = s.players[0].y
    if (id === 'uspecial') expect(yEnd, id).toBeLessThan(y0)
    else expect(yEnd, id).toBeGreaterThan(y0)
  }
})

test('dspecial: stall, dive, then the landing shockwave hits bruisers on both sides', () => {
  let s = createGame(['gecko', 'bruiser', 'bruiser'], 3, 1)
  const [p, l, r] = s.players
  p.x = 0; p.y = -f(80); p.vx = 0; p.vy = 0; p.facing = 1
  for (const [t, dx] of [[l, -25], [r, 25]] as const) {
    t.x = f(dx); t.y = 0; t.vx = 0; t.vy = 0; t.grounded = true; t.onPlatform = 0; t.status = 'idle'; t.jumpsLeft = 2
  }
  const N3 = [NEUTRAL, NEUTRAL, NEUTRAL]
  s = step(s, [kb('KeyS', 'KeyU'), NEUTRAL, NEUTRAL], N3)
  expect(s.players[0].moveId).toBe('dspecial')
  const yStart = s.players[0].y
  // hop then stall: no falling before the dive
  for (let i = 0; i < 13; i++) s = step(s, N3, N3)
  expect(s.players[0].y).toBeLessThan(yStart)
  for (let i = 0; i < 40 && s.players[0].moveId === 'dspecial'; i++) s = step(s, N3, N3)
  expect(s.players[0].moveId).toBe('dspecialLand')
  for (let i = 0; i < 6; i++) s = step(s, N3, N3)
  const shock = G.moves.dspecialLand.hitboxes[0].damage
  expect(s.players[1].percent).toBe(shock)
  expect(s.players[2].percent).toBe(shock)
  expect(s.players[1].vx).toBeLessThan(0)
  expect(s.players[2].vx).toBeGreaterThan(0)
})

test('determinism with projectiles live: identical checksums on replay; snapshot and JSON round trip mid-flight resume identically', () => {
  let seed = 7 >>> 0
  const r = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed >>> 8) % n }
  const log: FrameInput[][] = []
  for (let i = 0; i < 1500; i++) {
    log.push([0, 1].map(() => {
      const k = r(10)
      const buttons = (k < 3 ? BTN.SPECIAL : 0) | (k === 3 ? BTN.ATTACK : 0) | (k === 4 ? BTN.JUMP : 0) | (r(3) === 0 ? BTN.LEFT : r(2) ? BTN.RIGHT : 0) | (r(6) === 0 ? BTN.UP : 0)
      return { buttons, sx: 0, sy: 0 }
    }))
  }
  const run = (from: GameState, start: number) => {
    let s = from
    const sums: number[] = []
    for (let i = start; i < log.length; i++) { s = step(s, log[i], i === 0 ? N2 : log[i - 1]); sums.push(checksum(s)) }
    return sums
  }
  const a = run(createGame(['gecko', 'gecko'], 3, 1), 0)
  expect(run(createGame(['gecko', 'gecko'], 3, 1), 0)).toEqual(a)
  // find a frame with a glob in flight
  let s = createGame(['gecko', 'gecko'], 3, 1)
  let at = -1
  for (let i = 0; i < log.length; i++) {
    s = step(s, log[i], i === 0 ? N2 : log[i - 1])
    if (s.projectiles.length > 0 && i > 100) { at = i; break }
  }
  expect(at).toBeGreaterThan(0)
  const tail = a.slice(at + 1)
  expect(run(cloneState(s), at + 1)).toEqual(tail)
  const json = JSON.parse(JSON.stringify(s)) as GameState
  expect(json).toEqual(s)
  expect(run(json, at + 1)).toEqual(tail)
})

// ---- charged smashes ----

// Gecko on the main stage facing right with a bruiser just in front, ready for a forward smash.
function smashSetup(): GameState {
  const s = landed()
  const t = s.players[1]
  t.x = s.players[0].x + f(35); t.y = 0; t.vx = 0; t.vy = 0; t.grounded = true; t.onPlatform = 0; t.status = 'idle'; t.invuln = 0
  return s
}
// Presses L on frame 0, keeps it held for `hold` frames in total, then releases; returns the
// frames until the target is hit and the damage dealt.
function fsmashHeld(hold: number) {
  let s = smashSetup()
  const L = kb('KeyL')
  let prev: FrameInput = NEUTRAL
  let frames = 0
  for (; frames < 200 && s.players[1].percent === 0; frames++) {
    const now = frames < hold ? L : NEUTRAL
    s = step(s, [now, NEUTRAL], [prev, NEUTRAL])
    prev = now
  }
  return { frames, damage: s.players[1].percent, charge: s.players[0].charge, s }
}

test('smashes charge only while held: a tap fires on its normal startup with base damage', () => {
  const m = G.moves.fsmash
  expect(m.chargeFrame).toBeGreaterThanOrEqual(1)
  expect(m.chargeFrame).toBeLessThan(m.startup)
  const tap = fsmashHeld(1)
  expect(tap.damage).toBe(m.hitboxes[0].damage)
  expect(tap.frames).toBe(m.startup + 1) // frame 0 starts the move; the hit lands on statusFrame === startup
})

test('holding pauses the smash at its charge frame; the release fires it, stronger', () => {
  const m = G.moves.fsmash
  const held = fsmashHeld(m.chargeFrame! + 31) // 30 frames past the charge frame (hold includes frame 0)
  expect(held.frames).toBe(m.startup + 1 + 30)
  expect(held.damage).toBe(Math.floor((m.hitboxes[0].damage * (256 + Math.floor((30 * 102) / 60))) / 256))
  expect(held.damage).toBeGreaterThan(m.hitboxes[0].damage)
})

test('charge caps at 60 frames and then fires on its own, at 1.4x damage', () => {
  const m = G.moves.fsmash
  const full = fsmashHeld(1000)
  expect(full.frames).toBe(m.startup + 1 + 60)
  expect(full.damage).toBe(Math.floor((m.hitboxes[0].damage * 358) / 256))
})

test('every smash (and only smashes) can charge; charge resets when the next move starts', () => {
  for (const id of Object.keys(G.moves)) expect(G.moves[id].chargeFrame !== undefined, id).toBe(['fsmash', 'usmash', 'dsmash'].includes(id))
  const { s } = fsmashHeld(40)
  let g = s
  while (g.players[0].moveId !== null) g = step(g, N2, N2)
  g = step(g, [kb('KeyO'), NEUTRAL], N2)
  expect(g.players[0].moveId).toBe('jab')
  expect(g.players[0].charge).toBe(0)
})

test('dair hits a standing bruiser when started 50 to 130 px above it (no hand-placed target)', () => {
  for (const h of [50, 70, 90, 110, 130]) {
    let s = createGame(['gecko', 'bruiser'], 1, 1, { training: true })
    const [p, t] = s.players
    Object.assign(t, { x: 0, y: 0, vx: 0, vy: 0, grounded: true, onPlatform: 0, status: 'idle', invuln: 0 })
    Object.assign(p, { x: f(10), y: -f(h), vx: 0, vy: 0, grounded: false, onPlatform: -1, status: 'fall', facing: 1, invuln: 0 })
    s = step(s, [kb('KeyK'), NEUTRAL], N2)
    expect(s.players[0].moveId, `h${h}`).toBe('dair')
    for (let i = 0; i < 40 && s.players[1].percent === 0; i++) s = step(s, N2, N2)
    expect(s.players[1].percent, `h${h}`).toBe(G.moves.dair.hitboxes[0].damage)
    expect(s.players[1].vy, `h${h}`).toBeGreaterThanOrEqual(0) // spiked down (into the ground)
  }
})
