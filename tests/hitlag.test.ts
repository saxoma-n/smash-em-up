import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import type { CharacterDef, ProjectileDef } from '../src/characters/types'
import { hitlagFor } from '../src/sim/combat'
import { toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'

const f = toFixed
const ATK: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: 0 }
const SP: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
const SHIELD: FrameInput = { buttons: BTN.SHIELD, sx: 0, sy: 0 }

const shot: ProjectileDef = { move: 'nspecial', w: f(10), h: f(10), vx: f(4), vy: 0, gravity: 0, life: 30, damage: 75, baseKb: f(2), kbGrowth: f(2), angle: 30, hitstun: 10 }
// jab: 7.5% at frame 2; ftilt: 6.0% at frame 2; nspecial fires `shot` on frame 1 from 20 px ahead.
const HL: CharacterDef = synthChar('hl', {
  jab: { startup: 2, active: 1, endlag: 10, hitboxes: [hb(20, 0, 30, 30, 7.5, 3, 2, 45, 10, 2, 2)] },
  ftilt: { startup: 2, active: 1, endlag: 10, hitboxes: [hb(20, 0, 30, 30, 6, 3, 2, 45, 10, 2, 2)] },
  utilt: { startup: 2, active: 1, endlag: 10, hitboxes: [{ ...hb(20, 0, 30, 30, 2.5, 3, 2, 45, 10, 2, 2), hitlag: 7 }] },
  usmash: { startup: 2, active: 1, endlag: 10, chargeFrame: 1, hitboxes: [hb(20, 0, 30, 30, 7.5, 3, 2, 45, 10, 2, 2)] },
  nspecial: { startup: 1, active: 1, endlag: 10, hitboxes: [], spawn: { frame: 1, kind: 0, x: f(20), y: 0 } },
}, { projectiles: [shot] })
const DEFS = defsWith(HL)

function duel(dx = 26): GameState {
  const g = createGame(['hl', 'hl'], 3, 1, { defs: DEFS })
  g.players.forEach((p, i) => {
    p.x = i === 0 ? 0 : f(dx); p.y = 0; p.grounded = true; p.onPlatform = 0; p.jumpsLeft = 2
    p.status = 'idle'; p.facing = i === 0 ? 1 : -1
  })
  return g
}

// Steps with fixed per-player input sequences until the first hit/shield event; returns the state
// after that frame, and a stepper that continues with neutral input (holding `hold`).
function runToHit(g: GameState, first: FrameInput[], hold: FrameInput[] = [NEUTRAL, NEUTRAL]) {
  let s = g
  let prev: FrameInput[] = [NEUTRAL, NEUTRAL]
  for (let i = 0; i < 40; i++) {
    const inputs = i === 0 ? first : hold
    s = step(s, inputs, prev, MAIN_STAGE, DEFS)
    prev = inputs
    if (s.events.some(e => e.kind === 'hit' || e.kind === 'shield')) break
  }
  const next = (st: GameState) => step(st, hold, hold, MAIN_STAGE, DEFS)
  return { s, next }
}

const snap = (s: GameState, i: number) => {
  const p = s.players[i]
  return { x: p.x, y: p.y, vx: p.vx, vy: p.vy, statusFrame: p.statusFrame, hitstun: p.hitstun, status: p.status }
}

test('hitlagFor: 4 + 0.65 per percent, 4..15', () => {
  expect(hitlagFor(0)).toBe(4)
  expect(hitlagFor(18)).toBe(5)
  expect(hitlagFor(75)).toBe(8)
  expect(hitlagFor(130)).toBe(12)
  expect(hitlagFor(260)).toBe(15)
  expect(hitlagFor(2000)).toBe(15)
})

test('a hitbox hitlag overrides the formula', () => {
  const up: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: -64 } // a tilt, not a smash flick
  const { s } = runToHit(duel(), [up, NEUTRAL])
  expect(s.players[0].hitlag).toBe(7)
  expect(s.players[1].hitlag).toBe(7)
})

test('smash attacks freeze 25% longer', () => {
  const { s } = runToHit(duel(), [{ buttons: BTN.C_UP, sx: 0, sy: 0 }, NEUTRAL])
  expect(s.players[0].moveId).toBe('usmash')
  expect(s.players[1].hitlag).toBe(Math.min(15, Math.floor((hitlagFor(75) * 5) / 4)))
})

test('a 7.5% melee hit freezes attacker and target hitlagFor(75) frames', () => {
  const H = hitlagFor(75)
  let { s, next } = runToHit(duel(), [ATK, NEUTRAL])
  expect(s.players[0].hitlag).toBe(H)
  expect(s.players[1].hitlag).toBe(H)
  const a0 = snap(s, 0), t0 = snap(s, 1)
  for (let i = 0; i < H; i++) {
    s = next(s)
    expect(snap(s, 0)).toEqual(a0)
    expect(snap(s, 1)).toEqual(t0)
  }
  s = next(s)
  expect(s.players[0].statusFrame).not.toBe(a0.statusFrame)
  expect(s.players[1].x).not.toBe(t0.x)
})

test('projectile body hits freeze only the target', () => {
  const { s } = runToHit(duel(40), [SP, NEUTRAL])
  expect(s.events[0].kind).toBe('hit')
  expect(s.players[0].hitlag).toBe(0)
  expect(s.players[1].hitlag).toBe(hitlagFor(75))
})

test('projectile shield hits freeze nobody', () => {
  const { s } = runToHit(duel(40), [SP, SHIELD], [NEUTRAL, SHIELD])
  expect(s.events[0].kind).toBe('shield')
  expect(s.players[0].hitlag).toBe(0)
  expect(s.players[1].hitlag).toBe(0)
})

test('trading hits: both frozen for the larger hitlag of the hits each took part in', () => {
  const ftiltIn: FrameInput = { buttons: BTN.ATTACK | BTN.LEFT, sx: 0, sy: 0 }
  const { s } = runToHit(duel(), [ATK, ftiltIn])
  expect(s.events.map(e => e.kind)).toEqual(['hit', 'hit'])
  expect(s.players[0].hitlag).toBe(hitlagFor(75))
  expect(s.players[1].hitlag).toBe(hitlagFor(75))
})

test('KO clears hitlag', () => {
  const g = duel()
  g.players[1].hitlag = 5
  g.players[1].x = MAIN_STAGE.blast.right + f(10)
  const s = step(g, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
  expect(s.players[1].respawn).toBeGreaterThan(0)
  expect(s.players[1].hitlag).toBe(0)
})
