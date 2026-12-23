import { expect, test } from 'vitest'
import { CHARACTERS, validateCharacters } from '../src/characters'
import { MOVE_IDS } from '../src/characters/types'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { MAIN_STAGE } from '../src/sim/stage'
import { BTN, NEUTRAL, type FrameInput } from '../src/sim/types'

const P = CHARACTERS.prem

test('prem is registered, valid, and has every MOVE_IDS move', () => {
  expect(P.name).toBe('Prem')
  expect(() => validateCharacters(CHARACTERS)).not.toThrow()
  for (const id of MOVE_IDS) expect(P.moves[id], id).toBeDefined()
})

test('prem vs tester survives 3000 frames of mashed inputs', () => {
  let s = createGame(['prem', 'tester'], 3, 7)
  let prev: FrameInput[] = [NEUTRAL, NEUTRAL]
  const btns = [BTN.ATTACK, BTN.SPECIAL, BTN.JUMP, 0]
  for (let i = 0; i < 3000; i++) {
    const inputs: FrameInput[] = [{ buttons: btns[(i >> 3) % 4], sx: ((i >> 5) % 3 - 1) * 127, sy: ((i >> 7) % 3 - 1) * 127 }, NEUTRAL]
    s = step(s, inputs, prev, MAIN_STAGE)
    prev = inputs
  }
  expect(Number.isFinite(s.players[0].x)).toBe(true)
})
