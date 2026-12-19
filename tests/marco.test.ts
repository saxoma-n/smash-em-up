import { expect, test } from 'vitest'
import { CHARACTERS, validateCharacters } from '../src/characters'
import { MOVE_IDS } from '../src/characters/types'
import { resolveHits } from '../src/sim/combat'
import { toFixed } from '../src/sim/fixed'
import { advanceMove, startMove } from '../src/sim/moves'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type GameState } from '../src/sim/types'

const M = CHARACTERS.marco
const B = CHARACTERS.tester
const f = toFixed

test('marco is registered, passes validation, and has every move id plus the two landing moves', () => {
  expect(M.id).toBe('marco')
  expect(M.name).toBe('Marco')
  expect(() => validateCharacters(CHARACTERS)).not.toThrow()
  for (const id of MOVE_IDS) expect(M.moves[id], id).toBeDefined()
  expect(Object.keys(M.moves).sort()).toEqual([...MOVE_IDS, 'usmashLand', 'dsmashLand'].sort())
  for (const id of ['usmash', 'dsmash']) expect(M.moves[id].chargeFrame, id).toBeDefined()
})

test('marco is heavier, bigger, shorter-jumping and faster-falling than bruiser', () => {
  expect(M.stats.weight).toBeGreaterThan(B.stats.weight)
  expect(M.stats.width).toBeGreaterThan(B.stats.width)
  expect(M.stats.height).toBeGreaterThan(B.stats.height)
  expect(M.stats.fallSpeed).toBeGreaterThan(B.stats.fallSpeed)
  expect(M.stats.jumpVel ** 2 / M.stats.gravity).toBeLessThan(B.stats.jumpVel ** 2 / B.stats.gravity) // apex height
})

test('armor lives on usmash, dsmash, nair, sspecial and dspecial only', () => {
  expect(Object.keys(M.moves).filter(id => M.moves[id].armor).sort()).toEqual(['dsmash', 'dspecial', 'nair', 'sspecial', 'usmash'])
})

test('validation rejects a malformed armor window', () => {
  for (const armor of [{ from: -1, to: 3 }, { from: 5, to: 2 }, { from: 1.5, to: 3 }]) {
    const bad = { bad: { ...M, id: 'bad', moves: { ...M.moves, dspecial: { ...M.moves.dspecial, armor } } } }
    expect(() => validateCharacters(bad), JSON.stringify(armor)).toThrow(/armor/)
  }
})

// Bruiser (player 0) with an active jab hits marco (player 1), who is mid dspecial at `frame`.
function armorDuel(frame: number, move = 'dspecial'): GameState {
  const g = createGame(['tester', 'marco'], 3, 1)
  const [a, t] = g.players
  g.players.forEach(p => { p.y = 0; p.grounded = true; p.onPlatform = 0; p.jumpsLeft = 2; p.status = 'idle' })
  a.x = 0; a.facing = 1; t.x = f(30); t.facing = -1
  startMove(t, move, NEUTRAL); t.statusFrame = frame
  startMove(a, 'jab', NEUTRAL)
  for (let i = 0; i < B.moves.jab.startup; i++) advanceMove(a, B)
  return g
}

test('a hit inside the armor window adds damage but gives no knockback or hitstun and keeps the move', () => {
  const { from, to } = M.moves.dspecial.armor!
  for (const frame of [from, 10, to]) {
    const g = armorDuel(frame)
    resolveHits(g, CHARACTERS)
    const t = g.players[1]
    expect(t.percent, `frame ${frame}`).toBe(B.moves.jab.hitboxes[0].damage)
    expect(t.armorHp, `frame ${frame}`).toBe(M.stats.armor!.max - B.moves.jab.hitboxes[0].damage)
    expect(t.hitstun, `frame ${frame}`).toBe(0)
    expect(t.vx).toBe(0); expect(t.vy).toBe(0)
    expect(t.status).toBe('attack'); expect(t.moveId).toBe('dspecial'); expect(t.statusFrame).toBe(frame)
    expect(t.grounded).toBe(true)
  }
})

test('a hit outside the armor window launches normally', () => {
  const { from, to } = M.moves.dspecial.armor!
  for (const frame of [from - 1, to + 1]) {
    const g = armorDuel(frame)
    resolveHits(g, CHARACTERS)
    const t = g.players[1]
    expect(t.percent, `frame ${frame}`).toBe(B.moves.jab.hitboxes[0].damage)
    expect(t.hitstun, `frame ${frame}`).toBeGreaterThan(0)
    expect(t.status).toBe('hitstun'); expect(t.moveId).toBeNull()
    expect(t.vx !== 0 || t.vy !== 0).toBe(true)
  }
})

test('armor draws on the pool: the hit that empties it launches with breakStun extra hitstun', () => {
  const smash = B.moves.smash.hitboxes[0]
  const pool = M.stats.armor!
  const g = armorDuel(10)
  const [a, t] = g.players
  startMove(a, 'smash', NEUTRAL)
  for (let i = 0; i < B.moves.smash.startup; i++) advanceMove(a, B)
  expect(2 * smash.damage).toBe(pool.max) // two smashes empty the pool exactly
  resolveHits(g, CHARACTERS) // first hit absorbed
  expect(t.status).toBe('attack'); expect(t.armorHp).toBe(pool.max - smash.damage)
  a.hitIds = [] // the attacker hits again
  resolveHits(g, CHARACTERS) // the pool reaches 0: breaks
  expect(t.status).toBe('hitstun'); expect(t.moveId).toBeNull()
  expect(t.armorHp).toBe(0)
  expect(t.percent).toBe(2 * smash.damage)
  expect(t.hitstun).toBeGreaterThanOrEqual(smash.hitstun + pool.breakStun)
})

// Marco on the main platform, idle, facing right; a bruiser stands 40 px to each side.
function smashSetup(): GameState {
  let s = createGame(['marco', 'tester', 'tester'], 3, 1)
  const N3 = [NEUTRAL, NEUTRAL, NEUTRAL]
  const [p, l, r] = s.players
  for (const [q, x] of [[p, 0], [l, -40], [r, 40]] as const) {
    q.x = f(x); q.y = 0; q.vx = 0; q.vy = 0; q.grounded = true; q.onPlatform = 0; q.status = 'idle'; q.jumpsLeft = 2; q.facing = x < 0 ? 1 : -1
  }
  p.facing = 1
  s = step(s, N3, N3)
  return s
}

test('usmash and dsmash hop, land into their landing move, and the landing hits foes on the ground', () => {
  const N3 = [NEUTRAL, NEUTRAL, NEUTRAL]
  for (const [id, key, land] of [['usmash', BTN.C_UP, 'usmashLand'], ['dsmash', BTN.C_DOWN, 'dsmashLand']] as const) {
    let s = smashSetup()
    s = step(s, [{ buttons: key, sx: 0, sy: 0 }, NEUTRAL, NEUTRAL], N3)
    expect(s.players[0].moveId, id).toBe(id)
    let sawLand = false, high = 0
    for (let i = 0; i < 80 && s.players[0].moveId !== null; i++) {
      s = step(s, N3, N3)
      high = Math.min(high, s.players[0].y)
      if (s.players[0].moveId === land) sawLand = true
    }
    expect(high, id).toBeLessThan(0) // left the ground
    expect(sawLand, id).toBe(true)
    expect(s.players[0].grounded, id).toBe(true)
    expect(s.players[1].percent + s.players[2].percent, id).toBeGreaterThan(0)
  }
})
