import { expect, test } from 'vitest'
import { CHARACTERS, validateCharacters } from '../src/characters'
import { MOVE_IDS } from '../src/characters/types'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { MAIN_STAGE } from '../src/sim/stage'
import { BTN, NEUTRAL, type FrameInput } from '../src/sim/types'

const P = CHARACTERS.ekansh

test('ekansh is registered, valid, and has exactly MOVE_IDS', () => {
  expect(P.name).toBe('Ekansh')
  expect(() => validateCharacters(CHARACTERS)).not.toThrow()
  expect(Object.keys(P.moves).sort()).toEqual([...MOVE_IDS].sort())
})

test('every ekansh smash out-damages (in total) every tilt and jab; hitboxes sit inside each move', () => {
  const dmg = (id: string) => P.moves[id].hitboxes.reduce((n, h) => n + h.damage, 0) // total: smashes are multi-hit
  for (const s of ['fsmash', 'usmash', 'dsmash']) for (const t of ['jab', 'ftilt', 'utilt', 'dtilt']) expect(dmg(s), `${s}>${t}`).toBeGreaterThan(dmg(t))
  for (const [id, m] of Object.entries(P.moves)) for (const h of m.hitboxes) {
    expect(h.activeFrom, id).toBeGreaterThanOrEqual(m.startup)
    expect(h.activeTo, id).toBeLessThan(m.startup + m.active)
  }
})

test('zoner kit: slower runner than gecko, multi-hit fsmash and uair, mine lingers and launches up, uspecial deals no damage', () => {
  expect(P.stats.runSpeed).toBeLessThan(CHARACTERS.gecko.stats.runSpeed)
  expect(new Set(P.moves.fsmash.hitboxes.map(h => h.group)).size).toBeGreaterThanOrEqual(4)
  expect(new Set(P.moves.uair.hitboxes.map(h => h.group)).size).toBeGreaterThanOrEqual(3)
  const mine = P.projectiles![P.moves.dspecial.spawn!.kind]
  expect(mine.vx).toBe(0)
  expect(mine.angle).toBe(90)
  const dsp = P.moves.dspecial
  expect(Math.ceil(mine.life / (dsp.startup + dsp.active + dsp.endlag))).toBeLessThanOrEqual(3)
  expect(P.moves.uspecial.hitboxes).toHaveLength(0)
})

test('neutral special from a standstill fires the spark projectile', () => {
  let s = createGame(['ekansh', 'bruiser'], 3, 7)
  for (let i = 0; i < 60; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE) // land
  const sp: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
  let fired = false
  for (let i = 0; i < 20; i++) {
    s = step(s, [i === 0 ? sp : NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
    if (s.projectiles.some(pr => pr.owner === 0)) fired = true
  }
  expect(fired).toBe(true)
})

test('ekansh vs bruiser survives 3000 frames of mashed inputs', () => {
  let s = createGame(['ekansh', 'bruiser'], 3, 7)
  let prev: FrameInput[] = [NEUTRAL, NEUTRAL]
  const btns = [BTN.ATTACK, BTN.SPECIAL, BTN.JUMP, 0]
  for (let i = 0; i < 3000; i++) {
    const inputs: FrameInput[] = [{ buttons: btns[(i >> 3) % 4], sx: ((i >> 5) % 3 - 1) * 127, sy: ((i >> 7) % 3 - 1) * 127 }, NEUTRAL]
    s = step(s, inputs, prev, MAIN_STAGE)
    prev = inputs
  }
  expect(Number.isFinite(s.players[0].x)).toBe(true)
})
