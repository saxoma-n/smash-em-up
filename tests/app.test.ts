/// <reference types="vite/client" />
import { expect, test } from 'vitest'
import { dummyInput } from '../src/app/mode'
import { MOVE_IDS } from '../src/characters/types'
import { KEY_LAYOUT, UI_KEYS } from '../src/input/keyboard'
import { controlsHtml, keyLabel } from '../src/render/controls'
import { MOVE_NAMES } from '../src/render3d/hud'
import { BTN, NEUTRAL } from '../src/sim/types'
import indexHtml from '../index.html?raw'

test('dummyInput is NEUTRAL, or SHIELD held when toggled', () => {
  expect(dummyInput(false)).toEqual(NEUTRAL)
  expect(dummyInput(true)).toEqual({ buttons: BTN.SHIELD, sx: 0, sy: 0 })
})

test('footer lists every P1 key and every UI key, labelled from keyboard.ts', () => {
  const html = controlsHtml()
  for (const code of [...Object.values(KEY_LAYOUT), ...Object.values(UI_KEYS)]) expect(html, code).toContain(keyLabel(code))
  expect(keyLabel('KeyF')).toBe('F')
  expect(keyLabel('Comma')).toBe(',')
  expect(keyLabel('Period')).toBe('.')
  expect(keyLabel('Slash')).toBe('/')
  expect(keyLabel('Space')).toBe('Space')
  expect(keyLabel('Enter')).toBe('Enter')
  expect(keyLabel('ArrowLeft')).toBe('←')
  expect(keyLabel('ArrowUp')).toBe('↑')
  expect(keyLabel('F3')).toBe('F3')
  expect(html).not.toContain('?players')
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

test('footer specials follow the picked character', () => {
  expect(controlsHtml('ekansh')).toContain('reflector pulse')
  expect(controlsHtml()).toBe(controlsHtml('ekansh'))
  expect(controlsHtml('prem')).toContain('Token Budget')
  expect(controlsHtml('prem')).toContain('Context Limit')
  expect(controlsHtml('prem')).not.toContain('reflector pulse')
  expect(controlsHtml('marco')).toContain('Carb Armor')
  expect(controlsHtml('marco')).toContain('boomerang hat')
  for (const id of ['ekansh', 'prem', 'marco']) for (const m of ['nspecial', 'sspecial', 'uspecial', 'dspecial']) expect(controlsHtml(id), id + m).toContain(MOVE_NAMES[m])
})
