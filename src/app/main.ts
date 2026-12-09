import { GAME_KEYS, readKeyboard, UI_KEYS } from '../input/keyboard'
import { readGamepad, type PadLike } from '../input/gamepad'
import { drawGame } from '../render/draw'
import { controlsHtml } from '../render/controls'
import { drawHud } from '../render/hud'
import { MAIN_STAGE } from '../sim/stage'
import { createGame, resetDummy } from '../sim/state'
import { step } from '../sim/step'
import { NEUTRAL, type FrameInput, type GameState } from '../sim/types'
import { FixedLoop } from './loop'
import { dummyInput, parseMode } from './mode'

const canvas = document.getElementById('game') as HTMLCanvasElement
const ctx = canvas.getContext('2d')!

// Training (the default page): P1 plays Gecko on the keyboard against a standing Bruiser dummy.
// ?players=N: versus as before, all Bruiser.
const mode = parseMode(location.search)
const PLAYERS = mode.training ? 2 : mode.players
const STOCKS = 3
const KEYBOARD_SLOTS = 2 // slots 0-1 are keyboard; gamepads fill the slots after them

function newGame(): GameState {
  const seed = Date.now() >>> 0
  if (mode.training) return createGame(['gecko', 'bruiser'], 1, seed, { training: true })
  return createGame(Array.from({ length: PLAYERS }, () => 'bruiser'), STOCKS, seed)
}

let state = newGame()
let prevInputs: FrameInput[] = Array.from({ length: PLAYERS }, () => NEUTRAL)
let debug = false
let dummyShield = false
const keys = new Set<string>()
document.getElementById('controls')!.innerHTML = controlsHtml()

addEventListener('keydown', e => {
  if (GAME_KEYS.has(e.code)) e.preventDefault()
  if (e.repeat) return
  keys.add(e.code)
  if (e.code === UI_KEYS.debug) { e.preventDefault(); debug = !debug }
  if (mode.training) {
    if (e.code === UI_KEYS.reset) state = resetDummy(state)
    if (e.code === UI_KEYS.dummyShield) dummyShield = !dummyShield
  } else if (e.code === UI_KEYS.reset && state.over) {
    state = newGame()
    prevInputs = Array.from({ length: PLAYERS }, () => NEUTRAL)
  }
})
addEventListener('keyup', e => keys.delete(e.code))
addEventListener('blur', () => keys.clear())
// A hidden tab misses keyup events too, so drop held keys rather than leave them stuck.
document.addEventListener('visibilitychange', () => { if (document.hidden) keys.clear() })

// Re-read every tick: pads connect and disconnect at any time.
function readInputs(): FrameInput[] {
  if (mode.training) return [readKeyboard(0, keys), dummyInput(dummyShield)]
  const pads = (navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => p !== null) as PadLike[]
  return Array.from({ length: PLAYERS }, (_, i) =>
    i < KEYBOARD_SLOTS ? readKeyboard(i as 0 | 1, keys) : readGamepad(pads, i - KEYBOARD_SLOTS))
}

function tick(): void {
  const inputs = readInputs()
  state = step(state, inputs, prevInputs, MAIN_STAGE)
  prevInputs = inputs
}

function render(): void {
  const dpr = window.devicePixelRatio || 1
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr))
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr))
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  drawGame(ctx, state, MAIN_STAGE, debug)
  drawHud(ctx, state)
}

const loop = new FixedLoop(tick, render)
function raf(now: number): void {
  loop.frame(now)
  requestAnimationFrame(raf)
}
requestAnimationFrame(raf)
