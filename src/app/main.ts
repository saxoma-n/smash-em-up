import { CHARACTERS } from '../characters'
import { GAME_KEYS, readKeyboard } from '../input/keyboard'
import { readGamepad, type PadLike } from '../input/gamepad'
import { drawGame } from '../render/draw'
import { drawHud } from '../render/hud'
import { MAIN_STAGE } from '../sim/stage'
import { createGame } from '../sim/state'
import { step } from '../sim/step'
import { NEUTRAL, type FrameInput, type GameState } from '../sim/types'
import { FixedLoop } from './loop'

const canvas = document.getElementById('game') as HTMLCanvasElement
const ctx = canvas.getContext('2d')!

const params = new URLSearchParams(location.search)
const parsed = Number.parseInt(params.get('players') ?? '', 10)
const PLAYERS = Number.isFinite(parsed) ? Math.min(4, Math.max(2, parsed)) : 2
const STOCKS = 3
const KEYBOARD_SLOTS = 2 // slots 0-1 are keyboard; gamepads fill the slots after them

function newGame(): GameState {
  return createGame(Array.from({ length: PLAYERS }, () => Object.keys(CHARACTERS)[0]), STOCKS, Date.now() >>> 0)
}

let state = newGame()
let prevInputs: FrameInput[] = Array.from({ length: PLAYERS }, () => NEUTRAL)
let debug = false
const keys = new Set<string>()

addEventListener('keydown', e => {
  if (GAME_KEYS.has(e.code)) e.preventDefault()
  if (e.repeat) return
  keys.add(e.code)
  if (e.code === 'F3') { e.preventDefault(); debug = !debug }
  if (e.code === 'KeyR' && state.over) {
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
