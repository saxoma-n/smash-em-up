import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { checksum, cloneState, createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'

const f = toFixed
const T = CHARACTERS.tester
const ATK: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: 0 }
const SHIELD: FrameInput = { buttons: BTN.SHIELD, sx: 0, sy: 0 }

// Two grounded testers 26 px apart facing each other.
function duel(): GameState {
  const g = createGame(['tester', 'tester'], 3, 1)
  g.players.forEach((p, i) => {
    p.x = i === 0 ? 0 : f(26); p.y = 0; p.grounded = true; p.onPlatform = 0; p.jumpsLeft = 2
    p.status = 'idle'; p.facing = i === 0 ? 1 : -1
  })
  return g
}

// Jabs with P1 (P2 holding `p2`) until the first event appears; returns that state.
function jabUntilEvent(p2: FrameInput): GameState {
  let s = duel()
  let prev: FrameInput[] = [NEUTRAL, NEUTRAL]
  for (let i = 0; i < 30; i++) {
    const inputs = [i === 2 ? ATK : NEUTRAL, p2]
    s = step(s, inputs, prev, MAIN_STAGE)
    prev = inputs
    if (s.events.length > 0) return s
  }
  throw new Error('no event')
}

test('a jab hit emits one hit event at the overlap centre', () => {
  const s = jabUntilEvent(NEUTRAL)
  expect(s.events).toHaveLength(1)
  const e = s.events[0]
  expect(e.kind).toBe('hit')
  expect(e.attacker).toBe(0)
  expect(e.target).toBe(1)
  expect(e.damage).toBe(T.moves.jab.hitboxes[0].damage)
  expect(e.x).toBeGreaterThan(0)
  expect(e.x).toBeLessThan(f(26) + T.stats.width / 2)
  expect(e.angle).toBe(T.moves.jab.hitboxes[0].angle)
})

test('a shielded hit emits shield, not hit', () => {
  const s = jabUntilEvent(SHIELD)
  expect(s.events.map(e => e.kind)).toEqual(['shield'])
})

test('a KO emits ko with the pre-reset position', () => {
  const g = createGame(['tester', 'tester'], 3, 1)
  g.players[1].x = MAIN_STAGE.blast.right + f(10); g.players[1].y = f(-50)
  const s = step(g, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
  const ko = s.events.find(e => e.kind === 'ko')!
  expect(ko.target).toBe(1)
  expect(ko.attacker).toBe(-1)
  expect(ko.x).toBeGreaterThan(MAIN_STAGE.blast.right)
})

test('events are cleared on the next frame', () => {
  const s = jabUntilEvent(NEUTRAL)
  const n = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
  expect(n.events).toEqual([])
})

test('events survive cloneState and change the checksum', () => {
  const s = jabUntilEvent(NEUTRAL)
  expect(cloneState(s)).toEqual(s)
  const quiet = { ...cloneState(s), events: [] }
  expect(checksum(quiet)).not.toBe(checksum(s))
})
