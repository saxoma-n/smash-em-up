import { BTN, type FrameInput } from '../sim/types'

// Key names are KeyboardEvent.code values, so the layout is physical (WASD works on AZERTY too).
// left/right/up/down = left stick; attack = A button, special = B button; c* = right stick.
interface Layout {
  left: string; right: string; up: string; down: string; jump: string; attack: string; special: string; shield: string
  cLeft: string; cRight: string; cUp: string; cDown: string
}

export const KEY_LAYOUTS: readonly [Layout, Layout] = [
  {
    left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', jump: 'Space', attack: 'KeyO', special: 'KeyU', shield: 'KeyH',
    cLeft: 'KeyJ', cRight: 'KeyL', cUp: 'KeyI', cDown: 'KeyK',
  },
  {
    left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', jump: 'Enter', attack: 'Comma', special: 'Period', shield: 'Slash',
    cLeft: 'Numpad4', cRight: 'Numpad6', cUp: 'Numpad8', cDown: 'Numpad5',
  },
]

// Page-level keys (not player input): hitbox overlay, training dummy reset, dummy shield toggle.
export const UI_KEYS = { debug: 'F3', reset: 'KeyR', dummyShield: 'KeyT' } as const

export const GAME_KEYS: ReadonlySet<string> = new Set(KEY_LAYOUTS.flatMap(l => Object.values(l)))

const FULL = 127
const DIAGONAL_X = 90 // horizontal magnitude when a vertical key is also held

// Digital keys to a FrameInput. Opposite keys cancel (LEFT+RIGHT is neutral horizontal).
//
// Diagonals (Ruling 15): selectMove picks ftilt on ties between |sx| and |sy|, and it reads a held
// direction BUTTON as a full 127 tilt, overriding the analog value. So with a vertical and a
// horizontal key both held, the horizontal button bit is left out and the direction is carried by
// sx = +-90 alone (physics.horizontal only reads the sign past its dead zone, so running is
// unaffected), while the vertical key keeps its button and sy = +-127: vertical wins ties and
// UP+attack gives utilt. Otherwise every direction is a full +-127 with its button bit.
export function readKeyboard(player: 0 | 1, keys: ReadonlySet<string>): FrameInput {
  const k = KEY_LAYOUTS[player]
  const dx = (keys.has(k.right) ? 1 : 0) - (keys.has(k.left) ? 1 : 0)
  const dy = (keys.has(k.down) ? 1 : 0) - (keys.has(k.up) ? 1 : 0) // +y = down
  let buttons = 0
  if (keys.has(k.jump)) buttons |= BTN.JUMP
  if (keys.has(k.attack)) buttons |= BTN.ATTACK
  if (keys.has(k.special)) buttons |= BTN.SPECIAL
  if (keys.has(k.shield)) buttons |= BTN.SHIELD
  // Right stick: opposite keys cancel, like the left stick.
  const cx = (keys.has(k.cRight) ? 1 : 0) - (keys.has(k.cLeft) ? 1 : 0)
  const cy = (keys.has(k.cDown) ? 1 : 0) - (keys.has(k.cUp) ? 1 : 0)
  if (cx < 0) buttons |= BTN.C_LEFT
  if (cx > 0) buttons |= BTN.C_RIGHT
  if (cy < 0) buttons |= BTN.C_UP
  if (cy > 0) buttons |= BTN.C_DOWN
  if (dy < 0) buttons |= BTN.UP
  if (dy > 0) buttons |= BTN.DOWN
  let sx = dx * FULL
  if (dx !== 0 && dy !== 0) sx = dx * DIAGONAL_X
  else if (dx < 0) buttons |= BTN.LEFT
  else if (dx > 0) buttons |= BTN.RIGHT
  return { buttons, sx, sy: dy * FULL }
}
