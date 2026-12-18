import '@fontsource/barlow-condensed/900-italic.css'
import { CHARACTERS } from '../characters'
import { GAME_KEYS, readKeyboard, UI_KEYS } from '../input/keyboard'
import { controlsHtml } from '../render/controls'
import { createBackdrop } from '../render3d/backdrop'
import { fighterViews } from '../render3d/fighters'
import { createDebug } from '../render3d/debug'
import { createFx } from '../render3d/fx'
import { initControlsFold, mountHud } from '../render3d/hud'
import { createPost } from '../render3d/post'
import { createRenderer } from '../render3d/renderer'
import { createContactShadows } from '../render3d/shadow'
import { createStage3D } from '../render3d/stage3d'
import { resizeView } from '../render3d/view'
import { MAIN_STAGE } from '../sim/stage'
import { createGame, resetDummy } from '../sim/state'
import { step } from '../sim/step'
import { NEUTRAL, type FrameInput, type SimEvent } from '../sim/types'
import { FixedLoop } from './loop'
import { dummyInput } from './mode'

const canvas = document.getElementById('game') as HTMLCanvasElement
const hud = mountHud(document.getElementById('hud')!)
const r3 = createRenderer(canvas, MAIN_STAGE)
r3.composer = createPost(r3)
r3.add(createBackdrop(r3))
r3.add(createStage3D(r3, MAIN_STAGE))
r3.add(createContactShadows(r3, MAIN_STAGE))
r3.add(fighterViews(r3, CHARACTERS))
r3.add(createFx(r3, MAIN_STAGE))
const dbg = createDebug(r3)
r3.add(dbg)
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
let dummyShield = false
const keys = new Set<string>()
document.getElementById('controls')!.innerHTML = controlsHtml()
initControlsFold(document.getElementById('controls-toggle') as HTMLButtonElement, document.getElementById('controls')!)

addEventListener('keydown', e => {
  if (GAME_KEYS.has(e.code)) e.preventDefault()
  if (e.repeat) return
  keys.add(e.code)
  if (e.code === UI_KEYS.debug) { e.preventDefault(); dbg.enabled = !dbg.enabled }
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

// Events of every tick since the last render: a slow frame can run several ticks, and state.events
// holds only the newest one, so effects would miss the earlier frames' hits.
// shortcut: they reach the effects under the newest frame number, so two identical events (same kind,
// attacker and target) in one batch spark once; fine at 60 Hz, revisit if render rates drop far below.
let tickEvents: SimEvent[] = []
function tick(): void {
  const inputs = readInputs()
  state = step(state, inputs, prevInputs, MAIN_STAGE)
  prevInputs = inputs
  tickEvents.push(...state.events)
}

function render(): void {
  const now = performance.now()
  const dpr = window.devicePixelRatio || 1
  const v = resizeView(canvas.clientWidth, canvas.clientHeight, dpr)
  r3.resize(v.w, v.h, v.ratio)
  r3.render(tickEvents.length > state.events.length ? { ...state, events: tickEvents } : state, now / 1000)
  tickEvents = []
  hud.update(state)
}

const loop = new FixedLoop(tick, render)
function raf(now: number): void {
  loop.frame(now)
  requestAnimationFrame(raf)
}
requestAnimationFrame(raf)
