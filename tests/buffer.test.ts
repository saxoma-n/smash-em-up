import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import { CHARACTERS } from '../src/characters'
import { BUFFER } from '../src/sim/step'
import { checksum, cloneState } from '../src/sim/state'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'
import { onGround, runFrames } from './helpers/duel'

const ATK: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: 0 }
const SP: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
const JUMP: FrameInput = { buttons: BTN.JUMP, sx: 0, sy: 0 }
const R: FrameInput = { buttons: BTN.RIGHT, sx: 127, sy: 0 }
const R_ATK: FrameInput = { buttons: BTN.RIGHT | BTN.ATTACK, sx: 127, sy: 0 }
const JAB_END = 17 // tester jab: 3 startup + 2 active + 12 endlag

// Player 0 jabs on frame 0 (dummy far away), then plays `script` (frame -> input); returns states.
function afterJab(script: Record<number, FrameInput>, n = 30): GameState[] {
  const g = onGround(CHARACTERS, ['tester', 'tester'], [0, 200])
  return runFrames(g, CHARACTERS, n, (i, k) => (i !== 0 ? NEUTRAL : k === 0 ? ATK : script[k] ?? NEUTRAL))
}
const firstMove = (ss: GameState[], id: string) => ss.findIndex(s => s.players[0].moveId === id)

test('the buffer is 6 frames', () => expect(BUFFER).toBe(6))

test('a special pressed during endlag comes out when the jab ends', () => {
  const ss = afterJab({ [JAB_END - 4]: SP })
  expect(firstMove(ss, 'special')).toBe(JAB_END)
})

test('a press older than 6 frames is dropped', () => {
  const ss = afterJab({ [JAB_END - 8]: SP })
  expect(firstMove(ss, 'special')).toBe(-1)
})

test('buffered tilt stays a tilt', () => {
  const script: Record<number, FrameInput> = {}
  for (let k = JAB_END - 5; k < 30; k++) script[k] = R
  script[JAB_END - 3] = R_ATK
  const ss = afterJab(script)
  expect(firstMove(ss, 'smash')).toBe(-1)
  expect(firstMove(ss, 'ftilt')).toBe(JAB_END)
})

test('buffer age does not run during hitlag', () => {
  // jab hits on frame 1 (7 frames of hitlag at 5%), then 2 frames of endlag: a special pressed on the
  // first frozen frame is 9 frames old by then, but only 2 of them count.
  const BF = synthChar('bf', {
    jab: { startup: 1, active: 1, endlag: 2, hitboxes: [hb(20, 0, 40, 60, 5, 3, 0, 0, 10, 1, 1)] },
    special: { startup: 3, active: 1, endlag: 5, hitboxes: [] },
  })
  const D = defsWith(BF)
  const g = onGround(D, ['bf', 'tester'], [0, 26])
  const ss = runFrames(g, D, 30, (i, k) => (i !== 0 ? NEUTRAL : k === 0 ? ATK : k === 2 ? SP : NEUTRAL))
  expect(ss[1].players[0].hitlag).toBeGreaterThan(0)
  expect(firstMove(ss, 'special')).toBeGreaterThan(2)
})

test('a jump pressed during landing lag jumps when it ends', () => {
  const g = onGround(CHARACTERS, ['tester', 'tester'], [0, 200])
  Object.assign(g.players[0], { status: 'landing', lag: 7, statusFrame: 0 })
  const ss = runFrames(g, CHARACTERS, 20, (i, k) => (i === 0 && k === 3 ? JUMP : NEUTRAL))
  expect(ss.some(s => s.players[0].status === 'jumpsquat')).toBe(true)
})

test('a press already used is not replayed (one jump, not two)', () => {
  const g = onGround(CHARACTERS, ['tester', 'tester'], [0, 200])
  const ss = runFrames(g, CHARACTERS, 12, (i, k) => (i === 0 && k === 0 ? JUMP : NEUTRAL))
  expect(ss[11].players[0].jumpsLeft).toBe(CHARACTERS.tester.stats.maxJumps - 1)
})

test('checksum covers the buffer', () => {
  const g = onGround(CHARACTERS, ['tester', 'tester'], [0, 200])
  const h = cloneState(g)
  h.players[0].bufAge = 3
  expect(checksum(h)).not.toBe(checksum(g))
})

test('a press spent on a jab chain is not replayed', () => {
  const CH = synthChar('ch', {
    jab: { startup: 1, active: 1, endlag: 8, chain: { next: 'jab2', from: 2, to: 8 }, hitboxes: [] },
    jab2: { startup: 1, active: 1, endlag: 1, hitboxes: [] },
  })
  const D = defsWith(CH)
  const g = onGround(D, ['ch', 'tester'], [0, 200])
  const ss = runFrames(g, D, 14, (i, k) => (i === 0 && (k === 0 || k === 3) ? ATK : NEUTRAL))
  const j2 = ss.findIndex(s => s.players[0].moveId === 'jab2')
  expect(j2).toBeGreaterThan(0)
  expect(ss.slice(j2).some(s => s.players[0].moveId === 'jab')).toBe(false)
})
