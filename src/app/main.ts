import { CHARACTERS } from '../characters'
import { GAME_KEYS, readKeyboard, UI_KEYS } from '../input/keyboard'
import { drawGame, focusView, lerpView } from '../render/draw'
import { controlsHtml } from '../render/controls'
import { drawHud } from '../render/hud'
import { MAIN_STAGE } from '../sim/stage'
import { createGame, resetDummy } from '../sim/state'
import { step } from '../sim/step'
import { NEUTRAL, type FrameInput } from '../sim/types'
import { FixedLoop } from './loop'
import { dummyInput } from './mode'

const canvas = document.getElementById('game') as HTMLCanvasElement
const ctx = canvas.getContext('2d')!

// Training: the local player (P1, keyboard) against a standing dummy (P2); both picked in the corner.
const picks = ['gecko', 'bruiser']
let state = createGame(picks, 1, Date.now() >>> 0, { training: true })
const picker = document.getElementById('picker')!
picks.forEach((id, i) => {
  const label = document.createElement('label')
  label.textContent = i === 0 ? 'You ' : ' Dummy '
  const sel = document.createElement('select')
  for (const c of Object.values(CHARACTERS)) sel.add(new Option(c.name, c.id, false, c.id === id))
  sel.addEventListener('change', () => {
    picks[i] = sel.value
    state = createGame(picks, 1, Date.now() >>> 0, { training: true })
    sel.blur() // keep game keys from changing the selection
  })
  label.append(sel)
  picker.append(label)
})
let prevInputs: FrameInput[] = [NEUTRAL, NEUTRAL]
let debug = false
let dummyShield = false
const keys = new Set<string>()
document.getElementById('controls')!.innerHTML = controlsHtml()

addEventListener('keydown', e => {
  if (GAME_KEYS.has(e.code)) e.preventDefault()
  if (e.repeat) return
  keys.add(e.code)
  if (e.code === UI_KEYS.debug) { e.preventDefault(); debug = !debug }
  if (e.code === UI_KEYS.reset) state = resetDummy(state)
  if (e.code === UI_KEYS.dummyShield) dummyShield = !dummyShield
})
addEventListener('keyup', e => keys.delete(e.code))
addEventListener('blur', () => keys.clear())
// A hidden tab misses keyup events too, so drop held keys rather than leave them stuck.
document.addEventListener('visibilitychange', () => { if (document.hidden) keys.clear() })

function readInputs(): FrameInput[] {
  return [readKeyboard(keys), dummyInput(dummyShield)]
}

function tick(): void {
  const inputs = readInputs()
  state = step(state, inputs, prevInputs, MAIN_STAGE)
  prevInputs = inputs
}

const CAMERA_EASE = 0.12 // fraction of the way to the target view per rendered frame
let view = focusView(MAIN_STAGE, state)

function render(): void {
  const dpr = window.devicePixelRatio || 1
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr))
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr))
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  view = lerpView(view, focusView(MAIN_STAGE, state), CAMERA_EASE)
  drawGame(ctx, state, MAIN_STAGE, debug, view)
  drawHud(ctx, state)
}

const loop = new FixedLoop(tick, render)
function raf(now: number): void {
  loop.frame(now)
  requestAnimationFrame(raf)
}
requestAnimationFrame(raf)
