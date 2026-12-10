import { expect, test } from 'vitest'
import { CHARACTERS, validateCharacters } from '../src/characters'
import { MOVE_IDS } from '../src/characters/types'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { MAIN_STAGE } from '../src/sim/stage'
import { BTN, NEUTRAL, type FrameInput } from '../src/sim/types'

const P = CHARACTERS.prem

test('prem is registered, valid, and has exactly MOVE_IDS', () => {
  expect(P.name).toBe('Prem')
  expect(() => validateCharacters(CHARACTERS)).not.toThrow()
  expect(Object.keys(P.moves).sort()).toEqual([...MOVE_IDS].sort())
})

test('every prem smash out-damages every tilt and jab; hitboxes sit inside each move', () => {
  const dmg = (id: string) => Math.max(0, ...P.moves[id].hitboxes.map(h => h.damage))
  for (const s of ['fsmash', 'usmash', 'dsmash']) for (const t of ['jab', 'ftilt', 'utilt', 'dtilt']) expect(dmg(s), `${s}>${t}`).toBeGreaterThan(dmg(t))
  for (const [id, m] of Object.entries(P.moves)) for (const h of m.hitboxes) {
    expect(h.activeFrom, id).toBeGreaterThanOrEqual(m.startup)
    expect(h.activeTo, id).toBeLessThan(m.startup + m.active)
  }
})

test('up special: first pulse spikes, dsmash covers both sides, bair launches backward', () => {
  expect(P.moves.uspecial.hitboxes[0].angle).toBe(270)
  expect(P.moves.uspecial.motion!.filter(k => (k.vy ?? 0) < 0)).toHaveLength(2)
  const [front, back] = P.moves.dsmash.hitboxes
  expect(front.x).toBeGreaterThan(0)
  expect(back.x).toBeLessThan(0)
  expect(P.moves.bair.hitboxes[0].angle).toBeGreaterThan(90)
})

test('neutral special from a standstill fires the spark projectile', () => {
  let s = createGame(['prem', 'bruiser'], 3, 7)
  for (let i = 0; i < 60; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE) // land
  const sp: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
  let fired = false
  for (let i = 0; i < 20; i++) {
    s = step(s, [i === 0 ? sp : NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
    if (s.projectiles.some(pr => pr.owner === 0)) fired = true
  }
  expect(fired).toBe(true)
})

test('prem vs bruiser survives 3000 frames of mashed inputs', () => {
  let s = createGame(['prem', 'bruiser'], 3, 7)
  let prev: FrameInput[] = [NEUTRAL, NEUTRAL]
  const btns = [BTN.ATTACK, BTN.SPECIAL, BTN.JUMP, 0]
  for (let i = 0; i < 3000; i++) {
    const inputs: FrameInput[] = [{ buttons: btns[(i >> 3) % 4], sx: ((i >> 5) % 3 - 1) * 127, sy: ((i >> 7) % 3 - 1) * 127 }, NEUTRAL]
    s = step(s, inputs, prev, MAIN_STAGE)
    prev = inputs
  }
  expect(Number.isFinite(s.players[0].x)).toBe(true)
})
