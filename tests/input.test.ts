import { expect, test } from 'vitest'
import { readGamepad, type PadLike } from '../src/input/gamepad'
import { readKeyboard } from '../src/input/keyboard'
import { selectMove } from '../src/sim/moves'
import { createGame } from '../src/sim/state'
import { BTN, NEUTRAL } from '../src/sim/types'

const keys = (...k: string[]) => new Set(k)

test('readKeyboard maps P1 keys to buttons and stick', () => {
  expect(readKeyboard(keys())).toEqual(NEUTRAL)
  const r = readKeyboard(keys('KeyD'))
  expect(r.buttons & BTN.RIGHT).toBeTruthy()
  expect(r.sx).toBe(127)
  expect(r.sy).toBe(0)
  const l = readKeyboard(keys('KeyA'))
  expect(l.buttons & BTN.LEFT).toBeTruthy()
  expect(l.sx).toBe(-127)
  const d = readKeyboard(keys('KeyS'))
  expect(d.buttons & BTN.DOWN).toBeTruthy()
  expect(d.sy).toBe(127) // +sy = down
  const u = readKeyboard(keys('KeyW'))
  expect(u.buttons & BTN.UP).toBeTruthy()
  expect(u.sy).toBe(-127)
  expect(readKeyboard(keys('KeyO')).buttons).toBe(BTN.ATTACK)
  expect(readKeyboard(keys('KeyU')).buttons).toBe(BTN.SPECIAL)
  expect(readKeyboard(keys('KeyH')).buttons).toBe(BTN.SHIELD)
  expect(readKeyboard(keys('Space')).buttons).toBe(BTN.JUMP)
  // keys outside the layout are ignored
  expect(readKeyboard(keys('ArrowLeft', 'Comma', 'Enter', 'KeyF', 'KeyG'))).toEqual(NEUTRAL)
})

test('readKeyboard LEFT+RIGHT held yields neutral horizontal', () => {
  {
    const r = readKeyboard(keys('KeyA', 'KeyD'))
    expect(r.sx).toBe(0)
    expect(r.buttons & (BTN.LEFT | BTN.RIGHT)).toBe(0)
  }
  // UP+DOWN cancel as well
  const v = readKeyboard(keys('KeyW', 'KeyS'))
  expect(v.sy).toBe(0)
  expect(v.buttons & (BTN.UP | BTN.DOWN)).toBe(0)
})

test('readKeyboard diagonal: vertical wins ties (|sx| 90, |sy| 127)', () => {
  const ur = readKeyboard(keys('KeyW', 'KeyD'))
  expect(ur.sx).toBe(90)
  expect(ur.sy).toBe(-127)
  const dl = readKeyboard(keys('KeyS', 'KeyA'))
  expect(dl.sx).toBe(-90)
  expect(dl.sy).toBe(127)
})

test('diagonal keyboard input + attack picks utilt/dtilt, straight keys keep ftilt/smash', () => {
  const g = createGame(['bruiser', 'bruiser'], 3, 1)
  const p = { ...g.players[0], grounded: true, status: 'idle' as const }
  const atk = (...k: string[]) => readKeyboard(keys('KeyO', ...k))
  expect(selectMove(p, atk('KeyW', 'KeyD'), NEUTRAL)).toBe('utilt')
  expect(selectMove(p, atk('KeyS', 'KeyA'), NEUTRAL)).toBe('dtilt')
  expect(selectMove(p, atk('KeyW'), NEUTRAL)).toBe('utilt')
  expect(selectMove(p, atk('KeyD'), NEUTRAL)).toBe('smash')
  expect(selectMove(p, atk(), NEUTRAL)).toBe('jab')
})

test('diagonal keyboard input still runs at full direction (sign only, magnitude ignored by physics)', async () => {
  const { horizontal } = await import('../src/sim/physics')
  expect(horizontal(readKeyboard(keys('KeyW', 'KeyD')))).toBe(1)
  expect(horizontal(readKeyboard(keys('KeyS', 'KeyA')))).toBe(-1)
  expect(horizontal(readKeyboard(keys('KeyD')))).toBe(1)
})

const pad = (axes: number[], pressed: number[] = []): PadLike => ({
  connected: true,
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })),
})

test('readGamepad with null pad returns NEUTRAL', () => {
  expect(readGamepad([null], 0)).toEqual(NEUTRAL)
  expect(readGamepad([], 0)).toEqual(NEUTRAL)
  expect(readGamepad([null, pad([1, 0])], 5)).toEqual(NEUTRAL)
  expect(readGamepad([{ ...pad([1, 0]), connected: false }], 0)).toEqual(NEUTRAL)
  // a malformed pad must not throw
  expect(() => readGamepad([{ connected: true, axes: [], buttons: [] }], 0)).not.toThrow()
})

test('readGamepad applies dead zone: tiny stick values give sx = 0', () => {
  const r = readGamepad([pad([0.05, -0.1])], 0)
  expect(r.sx).toBe(0)
  expect(r.sy).toBe(0)
  const full = readGamepad([pad([1, -1])], 0)
  expect(full.sx).toBe(127)
  expect(full.sy).toBe(-127)
  expect(readGamepad([pad([-0.6, 0.6])], 0)).toMatchObject({ sx: Math.round(-0.6 * 127), sy: Math.round(0.6 * 127) })
})

test('readGamepad maps buttons and d-pad', () => {
  expect(readGamepad([pad([0, 0], [0])], 0).buttons).toBe(BTN.ATTACK)
  expect(readGamepad([pad([0, 0], [1])], 0).buttons).toBe(BTN.SPECIAL)
  expect(readGamepad([pad([0, 0], [2])], 0).buttons).toBe(BTN.JUMP)
  expect(readGamepad([pad([0, 0], [3])], 0).buttons).toBe(BTN.JUMP)
  expect(readGamepad([pad([0, 0], [4])], 0).buttons).toBe(BTN.SHIELD)
  expect(readGamepad([pad([0, 0], [7])], 0).buttons).toBe(BTN.SHIELD)
  expect(readGamepad([pad([0, 0], [15])], 0).sx).toBe(127) // d-pad right
  expect(readGamepad([pad([0, 0], [14])], 0).sx).toBe(-127)
  expect(readGamepad([pad([0, 0], [12])], 0).sy).toBe(-127)
  expect(readGamepad([pad([0, 0], [13])], 0).sy).toBe(127)
  expect(readGamepad([null, pad([0, 0], [0])], 1).buttons).toBe(BTN.ATTACK)
})

test('right stick: IJKL set the C bits without moving the left stick', () => {
  const c = (...k: string[]) => readKeyboard(keys(...k))
  expect(c('KeyI')).toEqual({ buttons: BTN.C_UP, sx: 0, sy: 0 })
  expect(c('KeyK')).toEqual({ buttons: BTN.C_DOWN, sx: 0, sy: 0 })
  expect(c('KeyJ')).toEqual({ buttons: BTN.C_LEFT, sx: 0, sy: 0 })
  expect(c('KeyL')).toEqual({ buttons: BTN.C_RIGHT, sx: 0, sy: 0 })
  expect(c('KeyJ', 'KeyL').buttons).toBe(0) // opposite pair cancels
  expect(c('KeyO').buttons).toBe(BTN.ATTACK)
  expect(c('KeyU').buttons).toBe(BTN.SPECIAL)
})

test('readGamepad maps the right stick past half tilt to C bits', () => {
  const pad = (rx: number, ry: number): PadLike => ({ connected: true, axes: [0, 0, rx, ry], buttons: [] })
  expect(readGamepad([pad(0, -0.9)], 0).buttons).toBe(BTN.C_UP)
  expect(readGamepad([pad(0, 0.9)], 0).buttons).toBe(BTN.C_DOWN)
  expect(readGamepad([pad(-0.9, 0.2)], 0).buttons).toBe(BTN.C_LEFT)
  expect(readGamepad([pad(0.9, 0)], 0).buttons).toBe(BTN.C_RIGHT)
  expect(readGamepad([pad(0.3, 0.3)], 0).buttons).toBe(0)
})
