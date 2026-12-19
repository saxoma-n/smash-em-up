import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import type { CharacterDef, MoveDef, ProjectileDef } from '../src/characters/types'
import { toFixed } from '../src/sim/fixed'
import { BTN, NEUTRAL, type FrameInput } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'
import { onGround, runFrames } from './helpers/duel'

const f = toFixed
const SP: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
const shot: ProjectileDef = { move: 'fire', w: f(10), h: f(10), vx: f(2), vy: 0, gravity: 0, life: 20, damage: 10, baseKb: f(1), kbGrowth: 0, angle: 0, hitstun: 5, sustain: true }
const mv = (extra: Partial<MoveDef>): MoveDef => ({ startup: 2, active: 1, endlag: 10, hitboxes: [], ...extra })
const C: CharacterDef = synthChar('hc', {
  nspecial: mv({ startup: 10, endlag: 1, chargeSpecial: { enter: 10, max: 100, fireMove: 'fire', cancelFrames: 4 } }),
  fire: mv({ startup: 3, endlag: 20, spawn: { frame: 2, kind: 0, x: f(20), y: 0 }, hold: { frame: 3, button: BTN.SPECIAL, max: 10 } }),
  jab: mv({ startup: 2, endlag: 6, hitboxes: [hb(20, 0, 20, 20, 1, 1, 0, 0, 5, 2, 2)], loop: { button: BTN.ATTACK, from: 2, to: 4, release: 'jabEnd', max: 20 } }),
  jabEnd: mv({ startup: 2, endlag: 5 }),
}, { projectiles: [shot] })
const DEFS = defsWith(C)
const at = () => onGround(DEFS, ['hc', 'tester'], [-200, 200])

test('a partly stored charge fires straight away (the docs: "once stored, firing takes N frames")', () => {
  const g = at(); g.players[0].storedCharge = 50
  const ss = runFrames(g, DEFS, 3, (i, k) => (i === 0 && k === 0 ? SP : NEUTRAL))
  expect(ss[0].players[0].moveId).toBe('fire')
})

test('a held move stays on its hold frame at most hold.max frames', () => {
  const g = at(); g.players[0].storedCharge = 100
  const held = runFrames(g, DEFS, 60, (i) => (i === 0 ? SP : NEUTRAL))
  const onHold = held.filter(s => s.players[0].moveId === 'fire' && s.players[0].statusFrame === 3).length
  expect(onHold).toBe(11) // reaching the frame once, then 10 held frames
})

test('a hold loop releases on its own after loop.max held frames', () => {
  const A: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: 0 }
  const ss = runFrames(at(), DEFS, 60, (i) => (i === 0 ? A : NEUTRAL))
  const k = ss.findIndex(s => s.players[0].moveId === 'jabEnd')
  expect(k).toBeGreaterThan(15)
  expect(k).toBeLessThan(26)
})

test('sustain keeps a projectile alive only while the button is actually held', () => {
  const tap = at(); tap.players[0].storedCharge = 100
  const tapped = runFrames(tap, DEFS, 40, (i, k) => (i === 0 && k === 0 ? SP : NEUTRAL))
  expect(tapped.filter(s => s.projectiles.length > 0)).toHaveLength(19) // life 20 = 19 frames out (life counts down before hits), no sustain when not held
  const hold = at(); hold.players[0].storedCharge = 100
  const held = runFrames(hold, DEFS, 60, (i) => (i === 0 ? SP : NEUTRAL))
  expect(held.filter(s => s.projectiles.length > 0)).toHaveLength(29) // + the 10 held frames
})

test("doc caps on the real fighters: Prem's held Full Output hits 5 times at most; Marco's vacuum ends by frame 120", async () => {
  const { CHARACTERS } = await import('../src/characters')
  const real = { ...CHARACTERS }
  let ps = onGround(real, ['prem', 'tester'], [-150, 150])
  ps.players[0].storedCharge = 140
  let beamHits = 0
  for (let k = 0; k < 300; k++) {
    const t = ps.players[1]
    t.x = toFixed(150); t.y = 0; t.vx = 0; t.vy = 0; t.grounded = true; t.onPlatform = 0 // pinned in the beam
    ps = runFrames(ps, real, 1, (i) => (i === 0 ? SP : NEUTRAL))[0]
    beamHits += ps.events.filter(e => e.kind === 'hit' && e.attacker === 0).length
  }
  expect(beamHits).toBe(5)
  const m = onGround(real, ['marco', 'tester'], [-200, 250])
  const ms = runFrames(m, real, 300, (i) => (i === 0 ? SP : NEUTRAL))
  const first = ms.findIndex(s => s.players[0].moveId === 'nspecial')
  const spit = ms.findIndex(s => s.players[0].moveId === 'nspecialSpit')
  expect(spit - first).toBeLessThanOrEqual(120)
  expect(spit - first).toBeGreaterThan(60)
})
