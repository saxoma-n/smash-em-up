import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import type { CharacterDef, ProjectileDef } from '../src/characters/types'
import { toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'

const f = toFixed
const blast: ProjectileDef = {
  move: 'nspecialFire', w: f(10), h: f(10), vx: f(2), vy: 0, gravity: 0, life: 60, damage: 40, baseKb: f(2), kbGrowth: f(2), angle: 30, hitstun: 10,
  full: { w: f(30), h: f(50), vx: f(6), damage: 260, baseKb: f(6), kbGrowth: f(8) },
}
const C: CharacterDef = synthChar('cc', {
  nspecial: { startup: 12, active: 1, endlag: 1, hitboxes: [], chargeSpecial: { enter: 12, max: 132, fireMove: 'nspecialFire', cancelFrames: 4 } },
  nspecialFire: { startup: 3, active: 1, endlag: 35, hitboxes: [], spawn: { frame: 2, kind: 0, x: f(20), y: 0 } },
  jab: { startup: 2, active: 1, endlag: 5, hitboxes: [hb(20, 0, 10, 10, 1, 1, 1, 45, 5, 2, 2)] },
}, { projectiles: [blast] })
const DEFS = defsWith(C)
const SP: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
const SH: FrameInput = { buttons: BTN.SHIELD, sx: 0, sy: 0 }
const ATK: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: 0 }

function idle(): GameState {
  const g = createGame(['cc', 'tester'], 3, 1, { defs: DEFS, training: true })
  g.players.forEach((p, i) => { p.x = i === 0 ? f(-250) : f(250); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle'; p.facing = 1 })
  return g
}
// Runs P1 through `script` (index -> input, NEUTRAL elsewhere) for n frames; returns every state.
function run(n: number, script: Record<number, FrameInput>, g = idle()): GameState[] {
  const out: GameState[] = []
  let s = g, prev: FrameInput = NEUTRAL
  for (let i = 0; i < n; i++) {
    const inp = script[i] ?? NEUTRAL
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE, DEFS)
    prev = inp
    out.push(s)
  }
  return out
}
const spawnIndex = (ss: GameState[]) => ss.findIndex(s => s.projectiles.length > 0)

test('charging starts after enter frames and fills in 132 frames, then stores and ends', () => {
  const ss = run(160, { 0: SP })
  expect(ss[11].players[0].storedCharge).toBe(0)
  expect(ss[12].players[0].storedCharge).toBe(1)
  expect(ss[142].players[0].storedCharge).toBe(131)
  expect(ss[142].players[0].status).toBe('attack')
  expect(ss[143].players[0].storedCharge).toBe(132)
  expect(ss[143].players[0].status).toBe('idle')
})

test('SPECIAL on the first charging frame fires: the projectile spawns on doc frame 15 counted from the first press', () => {
  const ss = run(30, { 0: SP, 12: SP })
  expect(spawnIndex(ss) + 1).toBe(15)
  expect(ss[29].players[0].storedCharge).toBe(0)
})

test('SHIELD stores the charge and the player can act 4 frames later', () => {
  const ss = run(60, { 0: SP, 40: SH, 41: SH, 42: SH, 43: SH, 44: ATK })
  expect(ss[40].players[0].status).toBe('landing')
  expect(ss[40].players[0].storedCharge).toBe(29)
  expect(ss[43].players[0].status).toBe('landing')
  expect(ss[44].players[0].moveId).toBe('jab')
  expect(ss[59].players[0].storedCharge).toBe(29)
})

test('with full charge, SPECIAL fires at once: spawn on doc frame 3', () => {
  const g = idle(); g.players[0].storedCharge = 132
  const ss = run(10, { 0: SP }, g)
  expect(ss[0].players[0].moveId).toBe('nspecialFire')
  expect(spawnIndex(ss) + 1).toBe(3)
  expect(ss[2].projectiles[0].power).toBe(256)
  expect(ss[2].players[0].storedCharge).toBe(0)
})

test('power follows the charge: 66 frames gives power 128', () => {
  const ss = run(90, { 0: SP, 77: SP })
  const k = spawnIndex(ss)
  expect(ss[k].projectiles[0].power).toBe(128)
  expect(ss[k].projectiles[0].vx).toBe(f(4))
})

test('in the air, SPECIAL fires with the stored charge', () => {
  const g = idle(); const p = g.players[0]
  p.storedCharge = 66; p.grounded = false; p.onPlatform = -1; p.y = f(-200); p.status = 'fall'
  const ss = run(5, { 0: SP }, g)
  expect(ss[0].players[0].moveId).toBe('nspecialFire')
  expect(ss[2].projectiles[0].power).toBe(128)
})

test('the charge persists across other moves and is lost on KO', () => {
  const g = idle(); g.players[0].storedCharge = 50
  let ss = run(20, { 0: ATK }, g)
  expect(ss[19].players[0].storedCharge).toBe(50)
  const k = ss[19]
  k.players[0].x = MAIN_STAGE.blast.left - f(10)
  ss = run(1, {}, k)
  expect(ss[0].players[0].storedCharge).toBe(0)
})

test('chargeFull is emitted once', () => {
  const ss = run(200, { 0: SP })
  const full = ss.flatMap(s => s.events.filter(e => e.kind === 'chargeFull'))
  expect(full).toHaveLength(1)
  expect(full[0].target).toBe(0)
})
