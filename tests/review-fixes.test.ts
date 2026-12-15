import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import type { CharacterDef, ProjectileDef } from '../src/characters/types'
import { resolveHits } from '../src/sim/combat'
import { toFixed } from '../src/sim/fixed'
import { startMove } from '../src/sim/moves'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { defsWith, synthChar, TESTER } from './fixtures/synth'

const f = toFixed
const shot: ProjectileDef = { move: 'nspecial', w: f(6), h: f(6), vx: f(1), vy: 0, gravity: 0, life: 200, damage: 10, baseKb: f(1), kbGrowth: 0, angle: 0, hitstun: 5 }
const X: CharacterDef = synthChar('fx', {
  // A melee hit and a spawn on the same frame: the hit freezes the shooter on its spawn frame.
  nspecial: { startup: 2, active: 1, endlag: 20, hitboxes: [hb(20, 0, 30, 30, 5, 2, 2, 45, 10, 2, 2)], spawn: { frame: 2, kind: 0, x: f(10), y: f(-40) } },
  dspecial: { startup: 2, active: 30, endlag: 5, airStall: { frames: 30 }, hitboxes: [] },
  nair: { startup: 0, active: 3, endlag: 5, hitboxes: [hb(20, 0, 40, 40, 8, 5, 2, 80, 20, 0, 2)] },
}, { projectiles: [shot] })
const DEFS = defsWith(X)

function duel(): GameState {
  const g = createGame(['fx', 'tester'], 3, 1, { defs: DEFS, training: true })
  g.players.forEach((p, i) => { p.x = i === 0 ? 0 : f(26); p.y = 0; p.grounded = true; p.onPlatform = 0; p.jumpsLeft = 2; p.status = 'idle'; p.facing = i === 0 ? 1 : -1 })
  return g
}

test('a shooter frozen in hitlag on its spawn frame fires once', () => {
  let s = duel()
  let prev: FrameInput = NEUTRAL
  const counts: number[] = []
  for (let i = 0; i < 14; i++) {
    const inp = i === 0 ? { buttons: BTN.SPECIAL, sx: 0, sy: 0 } : NEUTRAL
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE, DEFS)
    prev = inp
    counts.push(s.projectiles.length)
  }
  expect(s.players[1].percent).toBeGreaterThan(0)
  expect(Math.max(...counts)).toBe(1)
})

test('a hit during an air stall launches normally (the stall ends)', () => {
  const g = duel()
  const [a, t] = g.players
  a.y = t.y = f(-200); a.grounded = t.grounded = false; a.onPlatform = t.onPlatform = -1
  startMove(t, 'dspecial', NEUTRAL, X)
  expect(t.stallLeft).toBe(30)
  startMove(a, 'nair', NEUTRAL, X)
  resolveHits(g, DEFS)
  expect(t.stallLeft).toBe(0)
  let s = g
  const y0 = s.players[1].y
  for (let i = 0; i < 12; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
  expect(s.players[1].y).toBeLessThan(y0 - f(10)) // flew upward after the 6-frame freeze (a stalled target would not move)
})

test('holding shield, up + attack is up smash and up + special is up special (not a spot dodge)', () => {
  const T2 = synthChar('t2', { ...TESTER.moves, usmash: TESTER.moves.utilt, uspecial: { startup: 3, active: 2, endlag: 10, hitboxes: [] } })
  const defs = defsWith(T2)
  for (const [btn, id] of [[BTN.ATTACK, 'usmash'], [BTN.SPECIAL, 'uspecial']] as const) {
    const g = createGame(['t2', 'tester'], 3, 1, { defs })
    const p = g.players[0]
    p.x = 0; p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'shield'
    g.players[1].x = f(250); g.players[1].y = 0; g.players[1].grounded = true; g.players[1].onPlatform = 0; g.players[1].status = 'idle'
    const s = step(g, [{ buttons: BTN.SHIELD | BTN.UP | btn, sx: 0, sy: 0 }, NEUTRAL], [{ buttons: BTN.SHIELD, sx: 0, sy: 0 }, NEUTRAL], MAIN_STAGE, defs)
    expect(s.players[0].status, id).toBe('attack')
    expect(s.players[0].moveId).toBe(id)
  }
})

test('a ground jump that slides off an edge in jumpsquat keeps the double jump', () => {
  const g = createGame(['tester', 'tester'], 3, 1)
  const p = g.players[0]
  const edge = MAIN_STAGE.platforms[0].x2
  p.x = edge - f(4); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'run'; p.facing = 1; p.vx = TESTER.stats.runSpeed; p.jumpsLeft = 2
  g.players[1].x = f(-250); g.players[1].y = 0; g.players[1].grounded = true; g.players[1].onPlatform = 0; g.players[1].status = 'idle'
  let s = g
  let prev: FrameInput = { buttons: BTN.RIGHT, sx: 0, sy: 0 }
  for (let i = 0; i < 4; i++) {
    const inp: FrameInput = i === 0 ? { buttons: BTN.JUMP | BTN.RIGHT, sx: 0, sy: 0 } : { buttons: BTN.RIGHT, sx: 0, sy: 0 }
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE)
    prev = inp
  }
  expect(s.players[0].status).toBe('jump')
  expect(s.players[0].jumpsLeft).toBe(TESTER.stats.maxJumps - 1)
})
