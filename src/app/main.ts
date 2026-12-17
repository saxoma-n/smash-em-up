import { CHARACTERS } from '../characters'
import { GAME_KEYS, readKeyboard, UI_KEYS } from '../input/keyboard'
import { controlsHtml } from '../render/controls'
import { drawHud } from '../render/hud'
import { createBoxFighters } from '../render3d/fighters/box'
import { createBackdrop } from '../render3d/backdrop'
import { createFx } from '../render3d/fx'
import { createPost } from '../render3d/post'
import { createRenderer } from '../render3d/renderer'
import { createContactShadows } from '../render3d/shadow'
import { createStage3D } from '../render3d/stage3d'
import { resizeView } from '../render3d/view'
import { MAIN_STAGE } from '../sim/stage'
import { createGame, resetDummy } from '../sim/state'
import { step } from '../sim/step'
import { NEUTRAL, type FrameInput } from '../sim/types'
import { FixedLoop } from './loop'
import { dummyInput } from './mode'

const canvas = document.getElementById('game') as HTMLCanvasElement
const hudCanvas = document.getElementById('hud-canvas') as HTMLCanvasElement // shortcut: old 2D HUD overlay until the DOM HUD (Task 2)
const ctx = hudCanvas.getContext('2d')!
const r3 = createRenderer(canvas, MAIN_STAGE)
r3.composer = createPost(r3)
r3.add(createBackdrop(r3))
r3.add(createStage3D(r3, MAIN_STAGE))
r3.add(createContactShadows(r3, MAIN_STAGE))
r3.add(createBoxFighters(r3, CHARACTERS))
r3.add(createFx(r3, MAIN_STAGE))
Object.assign(window, { __r3: r3 })

// Training: the local player (P1, keyboard) against a standing dummy (P2); both picked in the corner.
const picks = ['ekansh', 'marco']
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

function render(): void {
  const now = performance.now()
  const dpr = window.devicePixelRatio || 1
  const v = resizeView(canvas.clientWidth, canvas.clientHeight, dpr)
  r3.resize(v.w, v.h, v.ratio)
  r3.render(state, now / 1000)
  const w = Math.round(v.w * v.ratio), h = Math.round(v.h * v.ratio)
  if (hudCanvas.width !== w || hudCanvas.height !== h) { hudCanvas.width = w; hudCanvas.height = h }
  ctx.clearRect(0, 0, w, h)
  drawHud(ctx, state)
}

const loop = new FixedLoop(tick, render)
function raf(now: number): void {
  loop.frame(now)
  requestAnimationFrame(raf)
}
requestAnimationFrame(raf)
