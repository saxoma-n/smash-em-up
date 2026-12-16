import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import type { CharacterDef, HitboxDef } from '../src/characters/types'
import { PULL_MAX, resolveHits } from '../src/sim/combat'
import { toFixed } from '../src/sim/fixed'
import { startMove } from '../src/sim/moves'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { NEUTRAL, type GameState } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'

const f = toFixed
// baseKb 8 would push a target out of the beam if the hit were not a pull.
const pullBox = (x: number, from: number, group: number): HitboxDef => ({ ...hb(x, 0, 80, 30, 1.8, 8, 0, 0, 12, from, from + 1, group), pull: true  })
const PULLER: CharacterDef = synthChar('pull', {
  jab: { startup: 0, active: 2, endlag: 5, hitboxes: [pullBox(60, 0, 0)] },
  // A beam: four pull ticks every 4 frames, then a launching finisher.
  fsmash: {
    startup: 4, active: 21, endlag: 10, hitboxes: [
      pullBox(70, 4, 0), pullBox(70, 8, 1), pullBox(70, 12, 2), pullBox(70, 16, 3),
      hb(70, 0, 90, 34, 7.5, 6, 8, 35, 20, 20, 24, 4),
    ],
  },
})
const DEFS = defsWith(PULLER)

function duel(dx: number): GameState {
  const g = createGame(['pull', 'tester'], 3, 1, { defs: DEFS, training: true })
  g.players.forEach((p, i) => { p.x = i === 0 ? 0 : f(dx); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle'; p.facing = i === 0 ? 1 : -1 })
  return g
}

test('a pull hit moves the target toward the box centre, capped at PULL_MAX', () => {
  expect(PULL_MAX).toBe(1536) // 6 px/frame: fast enough to drag a grounded foe up Ekansh's up smash arc
  const g = duel(30)
  startMove(g.players[0], 'jab', NEUTRAL, PULLER)
  resolveHits(g, DEFS)
  const t = g.players[1]
  expect(t.vx).toBe(PULL_MAX) // box centre 60 px, target 30 px: (30 px >> 2) is past the cap
  expect(t.vy).toBe(0)
  expect(t.status).toBe('hitstun')
  expect(t.hitstun).toBe(12)
  expect(g.events[0].angle).toBe(0)
  const near = duel(58)
  startMove(near.players[0], 'jab', NEUTRAL, PULLER)
  resolveHits(near, DEFS)
  expect(near.players[1].vx).toBe((f(60) - f(58)) >> 2)
})

test('a grounded target pulled sideways stays grounded', () => {
  const g = duel(30)
  startMove(g.players[0], 'jab', NEUTRAL, PULLER)
  resolveHits(g, DEFS)
  expect(g.players[1].grounded).toBe(true)
})

test('pull ticks keep a target inside a multi-hit beam until the finisher', () => {
  let s = duel(40)
  startMove(s.players[0], 'fsmash', NEUTRAL, PULLER)
  const groups = new Set<number>()
  let hits = 0
  for (let i = 0; i < 60; i++) {
    s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
    hits += s.events.filter(e => e.kind === 'hit' && e.target === 1).length
    for (const k of s.players[0].hitIds) groups.add(k >> 3)
  }
  expect(hits).toBe(5)
  expect(groups.size).toBe(5)
})

test("a pull hit carries the attacker's own velocity (so a falling multi-hit keeps its target)", () => {
  const g = duel(30)
  const a = g.players[0]
  a.vx = f(1); a.vy = f(10)
  startMove(a, 'jab', NEUTRAL, PULLER)
  resolveHits(g, DEFS)
  expect(g.players[1].vx).toBe(PULL_MAX + f(1))
  expect(g.players[1].vy).toBe(f(10))
})
