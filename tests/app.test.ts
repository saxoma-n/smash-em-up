/// <reference types="vite/client" />
import { expect, test } from 'vitest'
import { parseMode, dummyInput } from '../src/app/mode'
import { MOVE_IDS } from '../src/characters/types'
import { KEY_LAYOUTS, UI_KEYS } from '../src/input/keyboard'
import { controlsHtml, keyLabel } from '../src/render/controls'
import { MOVE_NAMES } from '../src/render/hud'
import { BTN, NEUTRAL } from '../src/sim/types'
import indexHtml from '../index.html?raw'

test('parseMode: default and invalid -> training; ?players=N -> versus clamped 2..4', () => {
  expect(parseMode('')).toEqual({ training: true })
  expect(parseMode('?players=abc')).toEqual({ training: true })
  expect(parseMode('?players=')).toEqual({ training: true })
  expect(parseMode('?foo=1')).toEqual({ training: true })
  expect(parseMode('?players=3')).toEqual({ training: false, players: 3 })
  expect(parseMode('?players=9')).toEqual({ training: false, players: 4 })
  expect(parseMode('?players=1')).toEqual({ training: false, players: 2 })
  expect(parseMode('?players=2')).toEqual({ training: false, players: 2 })
})

test('dummyInput is NEUTRAL, or SHIELD held when toggled', () => {
  expect(dummyInput(false)).toEqual(NEUTRAL)
  expect(dummyInput(true)).toEqual({ buttons: BTN.SHIELD, sx: 0, sy: 0 })
})

test('footer lists every P1 key and every UI key, labelled from keyboard.ts', () => {
  const html = controlsHtml()
  for (const code of [...Object.values(KEY_LAYOUTS[0]), ...Object.values(UI_KEYS)]) expect(html, code).toContain(keyLabel(code))
  expect(keyLabel('KeyF')).toBe('F')
  expect(keyLabel('Comma')).toBe(',')
  expect(keyLabel('Period')).toBe('.')
  expect(keyLabel('Slash')).toBe('/')
  expect(keyLabel('Space')).toBe('Space')
  expect(keyLabel('Enter')).toBe('Enter')
  expect(keyLabel('ArrowLeft')).toBe('←')
  expect(keyLabel('ArrowUp')).toBe('↑')
  expect(keyLabel('F3')).toBe('F3')
  expect(html).toContain('?players=2')
})

test('footer explains every move by name (tilts, smashes, dash attack, aerials, all four specials)', () => {
  const html = controlsHtml()
  for (const id of MOVE_IDS) expect(html, id).toContain(MOVE_NAMES[id])
  expect(html).toContain('once per airtime')
})

test('index.html has the controls footer and still loads main.ts', () => {
  const src = indexHtml
  expect(src).toContain('id="controls"')
  expect(src).toContain('/src/app/main.ts')
})
