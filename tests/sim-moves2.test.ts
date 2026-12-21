import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import { validateCharacters } from '../src/characters'
import type { CharacterDef, MoveDef, ProjectileDef } from '../src/characters/types'
import { hitlagFor, resolveHits } from '../src/sim/combat'
import { toFixed } from '../src/sim/fixed'
import { advanceMove, startMove } from '../src/sim/moves'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { defsWith, SHOOTER, synthChar, TESTER } from './fixtures/synth'
import { onGround, runFrames } from './helpers/duel'

const f = toFixed
const btn = (buttons: number): FrameInput => ({ buttons, sx: 0, sy: 0 })
const empty = (extra: Partial<MoveDef> = {}): MoveDef => ({ startup: 5, active: 1, endlag: 5, hitboxes: [], ...extra })
const hitEvents = (ss: GameState[], target = 1) => ss.flatMap(s => s.events).filter(e => e.kind === 'hit' && e.target === target)

// ---- Rehit (HitboxDef.rehit) ----

const still = (from: number, to: number, rehit?: number) => ({ ...hb(20, 0, 40, 40, 1, 0, 0, 0, 30, from, to), ...(rehit ? { rehit } : {}) })
const RE: CharacterDef = synthChar('re', {
  ftilt: { startup: 0, active: 12, endlag: 5, hitboxes: [still(0, 11, 4)] },
  dtilt: { startup: 0, active: 12, endlag: 5, hitboxes: [still(0, 11)] },
})

test('a rehit hitbox hits the same target once per rehit frames of its window', () => {
  const defs = defsWith(RE)
  for (const [move, hits] of [['ftilt', 3], ['dtilt', 1]] as const) {
    const g = onGround(defs, ['re', 'tester'], [0, 26])
    startMove(g.players[0], move, NEUTRAL, RE)
    const ss = runFrames(g, defs, 40)
    expect(hitEvents(ss).length, move).toBe(hits)
    expect(ss[39].players[1].percent, move).toBe(10 * hits)
  }
})

// ---- Jab chain heldNext and hold loop (MoveDef.loop) ----

const LP: CharacterDef = synthChar('lp', {
  jab: empty({ startup: 2, active: 2, endlag: 10, chain: { next: 'jab2', from: 3, to: 6, heldNext: 'jabRapid' } }),
  jab2: empty({ startup: 2, endlag: 10 }),
  jabRapid: { startup: 4, active: 6, endlag: 8, hitboxes: [still(4, 9, 3)], loop: { button: BTN.ATTACK, from: 4, to: 9, release: 'jabRapidEnd' } },
  jabRapidEnd: empty(),
})
const LDEFS = defsWith(LP)

test('ATTACK still held when the chain window closes starts heldNext; a tap does not', () => {
  const held = runFrames(onGround(LDEFS, ['lp', 'tester'], [0, 200]), LDEFS, 8, i => (i === 0 ? btn(BTN.ATTACK) : NEUTRAL))
  expect(held[5].players[0].moveId).toBe('jab')
  expect(held[6].players[0]).toMatchObject({ moveId: 'jabRapid', statusFrame: 0 })
  const tap = runFrames(onGround(LDEFS, ['lp', 'tester'], [0, 200]), LDEFS, 20, (i, k) => (i === 0 && k === 0 ? btn(BTN.ATTACK) : NEUTRAL))
  expect(tap.every(s => s.players[0].moveId !== 'jabRapid')).toBe(true)
  expect(tap[14].players[0].status).toBe('idle')
  const chained = runFrames(onGround(LDEFS, ['lp', 'tester'], [0, 200]), LDEFS, 6, (i, k) => (i === 0 && (k === 0 || k === 4) ? btn(BTN.ATTACK) : NEUTRAL))
  expect(chained[4].players[0].moveId).toBe('jab2')
})

test('a hold loop repeats from..to while the button is held, rehitting, and releases into its release move', () => {
  const ss = runFrames(onGround(LDEFS, ['lp', 'tester'], [0, 26]), LDEFS, 120, (i, k) => (i === 0 && k < 100 ? btn(BTN.ATTACK) : NEUTRAL))
  const p = ss[99].players[0]
  expect(p.moveId).toBe('jabRapid')
  expect(p.statusFrame).toBeGreaterThanOrEqual(4)
  expect(p.statusFrame).toBeLessThanOrEqual(9)
  expect(hitEvents(ss.slice(0, 100)).length).toBeGreaterThan(4) // more than one pass of 2 hits
  // The first released frame inside the loop starts the release move.
  const rel = ss.findIndex((s, k) => k >= 100 && s.players[0].moveId === 'jabRapidEnd')
  expect(rel).toBeGreaterThanOrEqual(100)
  expect(ss[rel].players[0].statusFrame).toBe(0)
  expect(rel - 100).toBeLessThanOrEqual(15) // at most the hitlag of the last tick
})

// ---- Staged charge (chargeSpecial.stages, storeOnJump) ----

const shot = (n: number): ProjectileDef => ({ move: `f${n}`, w: f(10), h: f(10), vx: f(2), vy: 0, gravity: 0, life: 30, damage: 10, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 1 })
const fire = (kind: number) => empty({ startup: 10, endlag: 10, spawn: { frame: 9, kind, x: f(20), y: 0 } })
const stagesCs = { enter: 10, max: 140, fireMove: 'f0', cancelFrames: 4, storeOnJump: true as const,
  stages: [{ from: 0, fireMove: 'f0' }, { from: 39, fireMove: 'f1' }, { from: 84, fireMove: 'f2' }, { from: 139, fireMove: 'f3' }] }
const ST: CharacterDef = synthChar('st', {
  nspecial: empty({ startup: 10, endlag: 1, chargeSpecial: stagesCs }),
  f0: fire(0), f1: fire(1), f2: fire(2), f3: fire(3),
}, { projectiles: [shot(0), shot(1), shot(2), shot(3)] })
const ST2: CharacterDef = { ...ST, id: 'st2', moves: { ...ST.moves, nspecial: empty({ startup: 10, endlag: 1, chargeSpecial: { ...stagesCs, storeOnJump: undefined } }) } }
const SDEFS = defsWith(ST, ST2)
const stGame = (id = 'st') => onGround(SDEFS, [id, 'tester'], [-250, 250])

test('firing picks the last stage whose from the stored charge has reached, and spends the charge', () => {
  for (const [charge, move] of [[38, 'f0'], [39, 'f1'], [83, 'f1'], [84, 'f2'], [139, 'f3']] as const) {
    const at = 9 + charge
    const ss = runFrames(stGame(), SDEFS, at + 12, (i, k) => (i === 0 && (k === 0 || k === at) ? btn(BTN.SPECIAL) : NEUTRAL))
    expect(ss[at].players[0].moveId, `charge ${charge}`).toBe(move)
    expect(ss[at + 11].projectiles.length).toBe(1)
    expect(ss[at + 11].players[0].storedCharge).toBe(0)
  }
})

test('a stored charge fires its stage straight away: full on the ground, any charge in the air', () => {
  const full = stGame(); full.players[0].storedCharge = 140
  expect(runFrames(full, SDEFS, 1, i => (i === 0 ? btn(BTN.SPECIAL) : NEUTRAL))[0].players[0].moveId).toBe('f3')
  const air = stGame(); const p = air.players[0]
  p.storedCharge = 90; p.y = f(-150); p.grounded = false; p.onPlatform = -1; p.status = 'fall'
  expect(runFrames(air, SDEFS, 1, i => (i === 0 ? btn(BTN.SPECIAL) : NEUTRAL))[0].players[0].moveId).toBe('f2')
})

test('storeOnJump: JUMP while charging keeps the charge and starts jumpsquat', () => {
  const ss = runFrames(stGame(), SDEFS, 60, (i, k) => (i === 0 && k === 0 ? btn(BTN.SPECIAL) : i === 0 && k === 50 ? btn(BTN.JUMP) : NEUTRAL))
  expect(ss[50].players[0]).toMatchObject({ status: 'jumpsquat', storedCharge: 41, moveId: null })
  expect(ss[53].players[0].status).toBe('jump')
  expect(ss[59].players[0].storedCharge).toBe(41)
  const no = runFrames(stGame('st2'), SDEFS, 52, (i, k) => (i === 0 && k === 0 ? btn(BTN.SPECIAL) : i === 0 && k === 50 ? btn(BTN.JUMP) : NEUTRAL))
  expect(no[51].players[0].status).toBe('attack')
})

// ---- Counter (MoveDef.counter) ----

const CO: CharacterDef = synthChar('co', {
  dspecial: { startup: 4, active: 22, endlag: 33, hitboxes: [], counter: { from: 4, to: 25, mul: 384, min: 120, baseKb: f(5), kbGrowth: f(6), angle: 40, hitstun: 25, freeze: 12, move: 'dspecialCounter' } },
  dspecialCounter: empty({ startup: 2, active: 2, endlag: 20 }),
})
const CDEFS = defsWith(CO)

// co (player 0) in dspecial at statusFrame sf, facing `facing`; a tester at 26 px on the jab's (or smash's) first active frame.
function counterDuel(sf: number, move = 'jab', facing: 1 | -1 = 1): GameState {
  const g = onGround(CDEFS, ['co', 'tester'], [0, 26])
  const [c, t] = g.players
  c.facing = facing
  startMove(c, 'dspecial', NEUTRAL, CO); c.statusFrame = sf
  startMove(t, move, NEUTRAL, TESTER)
  for (let i = 0; i < TESTER.moves[move].startup; i++) advanceMove(t, TESTER)
  return g
}

test('a melee hit from the front inside the window is countered: max(min, damage x mul) back at the attacker', () => {
  const g = counterDuel(10)
  resolveHits(g, CDEFS)
  const [c, t] = g.players
  expect(c.percent).toBe(0)
  expect(c.moveId).toBe('dspecialCounter')
  expect(t.percent).toBe(120) // jab 3.0% x 1.5 = 4.5% < 12.0%
  expect(t.status).toBe('hitstun')
  expect(t.vx).toBeGreaterThan(0) // launched along the counterer's facing
  expect([c.hitlag, t.hitlag]).toEqual([12, 12])
  expect(g.events.map(e => e.kind)).toEqual(['counter'])
  expect(g.events[0]).toMatchObject({ attacker: 0, target: 1, damage: 120 })
  const big = counterDuel(10, 'smash')
  resolveHits(big, CDEFS)
  expect(big.players[1].percent).toBe(270) // 18.0% x 1.5
})

test('no counter from behind, outside the window, or against projectiles', () => {
  for (const g of [counterDuel(10, 'jab', -1), counterDuel(3), counterDuel(26)]) {
    resolveHits(g, CDEFS)
    expect(g.players[0].status).toBe('hitstun')
    expect(g.players[0].percent).toBe(30)
  }
  const g = onGround(CDEFS, ['co', 'shooter'], [0, 200])
  startMove(g.players[0], 'dspecial', NEUTRAL, CO); g.players[0].statusFrame = 10
  g.projectiles.push({ owner: 1, charId: 'shooter', kind: 0, x: f(10), y: f(-24), vx: -f(4), vy: 0, facing: -1, life: 30, dmgScale: 256, reflected: 0, power: 0, age: 1, hits: [] })
  resolveHits(g, CDEFS)
  expect(g.players[0].percent).toBe(SHOOTER.projectiles![0].damage)
})

// ---- Bury (HitboxDef.bury) ----

const BU: CharacterDef = synthChar('bu', {
  dtilt: { startup: 0, active: 2, endlag: 10, hitboxes: [{ ...hb(20, 0, 40, 60, 11.5, 3, 4, 45, 10, 0, 1), bury: 40 }] },
  jab: { startup: 0, active: 1, endlag: 5, hitboxes: [hb(20, 0, 40, 60, 5, 3, 4, 45, 10, 0, 0)] },
})
const BDEFS = defsWith(BU)

test('a bury hit plants a grounded target: no launch, no actions, then idle', () => {
  const g = onGround(BDEFS, ['bu', 'tester'], [0, 26])
  startMove(g.players[0], 'dtilt', NEUTRAL, BU)
  resolveHits(g, BDEFS)
  const t = g.players[1]
  expect(t).toMatchObject({ status: 'buried', buried: 40, percent: 115, vx: 0, vy: 0, grounded: true })
  expect(t.hitlag).toBe(hitlagFor(115))
  g.players[0].status = 'idle'; g.players[0].moveId = null
  const ss = runFrames(g, BDEFS, 60, (i, k) => (i === 1 ? btn(k % 2 ? BTN.ATTACK | BTN.JUMP : BTN.SPECIAL) : NEUTRAL))
  const end = hitlagFor(115) + 39 // frozen first, then 40 buried frames
  expect(ss[end - 1].players[1].status).toBe('buried')
  expect(ss[end].players[1]).toMatchObject({ status: 'idle', buried: 0 })
  expect(ss.slice(0, end).every(s => s.players[1].x === f(26) && s.players[1].y === 0)).toBe(true)
})

test('a hit while buried launches normally and clears it; an airborne target is launched, not buried', () => {
  const g = onGround(BDEFS, ['bu', 'tester'], [0, 26])
  const t = g.players[1]
  t.status = 'buried'; t.buried = 30
  startMove(g.players[0], 'jab', NEUTRAL, BU)
  resolveHits(g, BDEFS)
  expect(t).toMatchObject({ status: 'hitstun', buried: 0 })
  const air = onGround(BDEFS, ['bu', 'tester'], [0, 26])
  air.players[1].grounded = false; air.players[1].onPlatform = -1; air.players[1].status = 'fall'
  startMove(air.players[0], 'dtilt', NEUTRAL, BU)
  resolveHits(air, BDEFS)
  expect(air.players[1]).toMatchObject({ status: 'hitstun', buried: 0 })
})

// ---- needsHat ----

test('a needsHat move cannot start while the hat is off', () => {
  const HAT = synthChar('hatty', { sspecial: empty({ needsHat: true }) })
  const defs = defsWith(HAT)
  for (const [hatOff, starts] of [[0, true], [1, false], [2, false]] as const) {
    const g = onGround(defs, ['hatty', 'tester'], [0, 200]); g.players[0].hatOff = hatOff
    const ss = runFrames(g, defs, 1, i => (i === 0 ? btn(BTN.SPECIAL | BTN.RIGHT) : NEUTRAL))
    expect(ss[0].players[0].moveId === 'sspecial', `hatOff ${hatOff}`).toBe(starts)
  }
})

// ---- Validation of the new references ----

test('validation rejects dangling references in the new fields', () => {
  const bad: [string, Partial<MoveDef>][] = [
    ['energy', { energy: { cost: 10, fallback: 'nope' } }],
    ['loop', { loop: { button: BTN.ATTACK, from: 0, to: 2, release: 'nope' } }],
    ['heldNext', { chain: { next: 'jab', from: 0, to: 2, heldNext: 'nope' } }],
    ['lock', { lock: { from: 0, to: 1, x: 0, y: 0, w: 10, h: 10, onCatch: 'nope' } }],
    ['counter', { counter: { from: 0, to: 1, mul: 256, min: 0, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 1, freeze: 1, move: 'nope' } }],
  ]
  for (const [name, extra] of bad) {
    const c = synthChar('bad', { jab: empty(), x: empty(extra) })
    expect(() => validateCharacters({ bad: c }), name).toThrow()
  }
  const rehit = synthChar('bad', { jab: { ...empty(), hitboxes: [{ ...hb(0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0), rehit: 0 }] } })
  expect(() => validateCharacters({ bad: rehit })).toThrow(/rehit/)
})
