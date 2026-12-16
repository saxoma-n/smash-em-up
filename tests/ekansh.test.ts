import { expect, test } from 'vitest'
import { CHARACTERS, validateCharacters } from '../src/characters'
import { MOVE_IDS } from '../src/characters/types'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { MAIN_STAGE } from '../src/sim/stage'
import { BTN, NEUTRAL, type FrameInput } from '../src/sim/types'

const P = CHARACTERS.ekansh

test('ekansh is registered, valid, and has every MOVE_ID (plus doc extras like jab2/jab3)', () => {
  expect(P.name).toBe('Ekansh')
  expect(() => validateCharacters(CHARACTERS)).not.toThrow()
  for (const id of MOVE_IDS) expect(P.moves[id], id).toBeDefined()
})

test('every ekansh hitbox sits inside its move', () => {
  for (const [id, m] of Object.entries(P.moves)) for (const h of m.hitboxes) {
    expect(h.activeFrom, id).toBeGreaterThanOrEqual(m.startup)
    expect(h.activeTo, id).toBeLessThan(m.startup + m.active)
  }
})

test('neutral special pressed twice from a standstill (enter the charge, then fire) fires the blast', () => {
  let s = createGame(['ekansh', 'tester'], 3, 7)
  for (let i = 0; i < 60; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE) // land
  const sp: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
  let fired = false
  for (let i = 0; i < 20; i++) {
    s = step(s, [i === 0 || i === 12 ? sp : NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
    if (s.projectiles.some(pr => pr.owner === 0)) fired = true
  }
  expect(fired).toBe(true)
})

test('ekansh vs tester survives 3000 frames of mashed inputs', () => {
  let s = createGame(['ekansh', 'tester'], 3, 7)
  let prev: FrameInput[] = [NEUTRAL, NEUTRAL]
  const btns = [BTN.ATTACK, BTN.SPECIAL, BTN.JUMP, 0]
  for (let i = 0; i < 3000; i++) {
    const inputs: FrameInput[] = [{ buttons: btns[(i >> 3) % 4], sx: ((i >> 5) % 3 - 1) * 127, sy: ((i >> 7) % 3 - 1) * 127 }, NEUTRAL]
    s = step(s, inputs, prev, MAIN_STAGE)
    prev = inputs
  }
  expect(Number.isFinite(s.players[0].x)).toBe(true)
})
