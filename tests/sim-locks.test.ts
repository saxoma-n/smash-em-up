import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import type { CharacterDef, MoveDef } from '../src/characters/types'
import { toFixed } from '../src/sim/fixed'
import { startMove } from '../src/sim/moves'
import { MAIN_STAGE } from '../src/sim/stage'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'
import { onGround, runFrames } from './helpers/duel'

const f = toFixed
const btn = (buttons: number): FrameInput => ({ buttons, sx: 0, sy: 0 })
const empty = (extra: Partial<MoveDef> = {}): MoveDef => ({ startup: 5, active: 1, endlag: 5, hitboxes: [], ...extra })
const LOCK = { x: f(30), y: 0, w: f(36), h: f(30) }

const LK: CharacterDef = synthChar('lk', {
  // Prem's drain: catch on 14..17, five ticks every 6 frames, then the hold ends with no launch.
  dspecial: empty({ startup: 14, active: 4, endlag: 41, lock: { from: 14, to: 17, ...LOCK, onCatch: 'dspecialDrain' } }),
  dspecialDrain: empty({ startup: 0, active: 34, endlag: 1, drain: { every: 6, count: 5, min: 28, max: 42, behindMul: 320 } }),
  // Marco's vacuum: catch (and capture projectiles), then spit by stick on frame 10.
  nspecial: empty({ startup: 2, active: 20, endlag: 10, lock: { from: 2, to: 21, ...LOCK, onCatch: 'nspecialSpit', captureProjectiles: true } }),
  nspecialSpit: empty({ startup: 10, active: 1, endlag: 20, release: { frame: 10, damage: 160, baseKb: f(6), kbGrowth: f(8), angle: 30, hitstun: 30, dirByStick: true } }),
  jab: { startup: 0, active: 1, endlag: 5, hitboxes: [hb(20, 0, 40, 40, 5, 3, 4, 45, 10, 0, 0)] },
})
const DEFS = defsWith(LK)

// lk (player 0) at x 0 facing right starts `move`; a tester stands at dx px.
function grab(move: string, dx = 30, ids = ['lk', 'tester']): GameState {
  const xs = ids.map((_, i) => (i === 0 ? 0 : i === 1 ? dx : 150))
  const g = onGround(DEFS, ids, xs)
  startMove(g.players[0], move, NEUTRAL, LK)
  return g
}
const heldNow = (s: GameState) => s.players[1].status === 'held'

test('a lock catches the first opponent in its box: held, linked, and the holder starts onCatch', () => {
  const ss = runFrames(grab('dspecial'), DEFS, 16)
  expect(heldNow(ss[12])).toBe(false)
  const s = ss[13] // statusFrame 14
  const [h, v] = s.players
  expect([h.moveId, h.statusFrame, h.holding]).toEqual(['dspecialDrain', 0, 1])
  expect([v.status, v.heldBy, v.moveId]).toEqual(['held', 0, null])
  // The victim's body centre sits on the catch point (the lock box centre), feet never below the holder's.
  expect(v.x).toBe(h.x + f(30)) // relative: push may nudge the holder on the approach
  expect(v.y).toBe(0)
  expect(runFrames(grab('dspecial', 80), DEFS, 30).some(heldNow)).toBe(false) // out of reach
})

test('an invulnerable or already-held opponent is not caught', () => {
  const g = grab('dspecial'); g.players[1].invuln = 100
  expect(runFrames(g, DEFS, 30).some(heldNow)).toBe(false)
  // Two holders reach the same victim on the same frame: the lower index wins.
  const two = onGround(DEFS, ['lk', 'tester', 'lk'], [0, 30, 60])
  startMove(two.players[0], 'dspecial', NEUTRAL, LK); startMove(two.players[2], 'dspecial', NEUTRAL, LK)
  const s = runFrames(two, DEFS, 14)[13]
  expect(s.players[1].heldBy).toBe(0)
  expect([s.players[0].holding, s.players[2].holding]).toEqual([1, -1])
  expect(s.players[2].moveId).toBe('dspecial')
})

test('drain ticks: lerp(min, max) by the holder percent at each tick, the holder heals the same, behind multiplies', () => {
  for (const [holderPct, behind] of [[0, false], [1500, false], [3000, false], [1000, false], [1000, true]] as const) {
    // Expected ticks: the holder's percent drops after each one, so later ticks use the healed percent.
    const want: number[] = []
    let pct: number = holderPct
    for (let i = 0; i < 5; i++) {
      let amt = 28 + Math.floor((14 * Math.min(pct, 1500)) / 1500)
      if (behind) amt = Math.floor((amt * 320) / 256)
      want.push(amt)
      pct = Math.max(0, pct - amt)
    }
    const g = grab('dspecial')
    g.players[0].percent = holderPct
    if (behind) g.players[1].facing = 1
    const ss = runFrames(g, DEFS, 60)
    const drains = ss.flatMap(s => s.events).filter(e => e.kind === 'drain')
    expect(drains.map(e => e.damage), `${holderPct} ${behind}`).toEqual(want)
    expect(drains.every(e => e.attacker === 0 && e.target === 1)).toBe(true)
    const total = want.reduce((a, b) => a + b, 0)
    expect(ss[59].players[1].percent).toBe(total)
    expect(ss[59].players[0].percent).toBe(pct)
    // The hold ends with the move: the victim goes free without a launch.
    expect(ss[59].players[1].heldBy).toBe(-1)
    expect(ss[59].players[0].holding).toBe(-1)
  }
  expect([28, 42].map(x => x * 5)).toEqual([140, 210]) // the doc's 14.0%..21.0% at the extremes
})

test('release launches the victim by stick: forward 30, up 85, back 150', () => {
  for (const [hold, dir] of [[0, 'fwd'], [BTN.UP, 'up'], [BTN.LEFT, 'back']] as const) {
    const g = grab('nspecial')
    const ss = runFrames(g, DEFS, 20, i => (i === 0 ? btn(hold) : NEUTRAL))
    const k = ss.findIndex(s => s.events.some(e => e.kind === 'hit' && e.target === 1))
    expect(k, dir).toBeGreaterThan(0)
    const v = ss[k].players[1]
    expect([v.status, v.heldBy, ss[k].players[0].holding, v.percent]).toEqual(['hitstun', -1, -1, 160])
    const angle = ss[k].events.find(e => e.kind === 'hit')!.angle
    expect(angle, dir).toBe(dir === 'fwd' ? 30 : dir === 'up' ? 85 : 150)
    if (dir === 'back') expect(v.vx).toBeLessThan(0)
    else expect(v.vx).toBeGreaterThan(0)
  }
})

// Review Focus 3: whatever happens to the holder, the victim never stays held.
test('a holder hit, KO\'d, or whose move ends frees the victim with no launch (Review Focus 3)', () => {
  // Hit by a third fighter.
  const hit = grab('dspecial', 30, ['lk', 'tester', 'lk'])
  hit.players[2].x = f(-26); hit.players[2].facing = 1
  let ss = runFrames(hit, DEFS, 20, (i, k) => (i === 2 && k === 15 ? btn(BTN.ATTACK) : NEUTRAL))
  const k = ss.findIndex(s => s.players[0].status === 'hitstun')
  expect(k).toBeGreaterThan(13)
  expect(ss[k].players[1]).toMatchObject({ heldBy: -1 })
  expect(ss[k].players[1].status).not.toBe('held')
  expect([ss[k].players[1].vx, ss[k].players[1].vy]).toEqual([0, 0])
  expect(ss[k].players[0].holding).toBe(-1)
  // KO'd.
  ss = runFrames(grab('dspecial'), DEFS, 14)
  const ko = structuredClone(ss[13]); ko.players[0].x = MAIN_STAGE.blast.left - f(10)
  ss = runFrames(ko, DEFS, 2)
  expect(ss[0].events.some(e => e.kind === 'ko' && e.target === 0)).toBe(true)
  expect(ss[0].players[1].heldBy).toBe(-1)
  expect(ss[0].players[1].status).not.toBe('held')
  expect(ss[0].players[0].holding).toBe(-1)
  // An airborne holder whose move ends (and who then may grab a ledge).
  const air = grab('dspecial')
  for (const p of air.players) { p.grounded = false; p.onPlatform = -1; p.y = f(40); p.x -= f(340) }
  ss = runFrames(air, DEFS, 120, i => (i === 0 ? btn(BTN.RIGHT) : NEUTRAL))
  for (const s of ss) {
    const [h, v] = s.players
    if (v.status === 'held') expect(h.status === 'attack' && h.holding === 1 && v.heldBy === 0).toBe(true)
    if (h.status !== 'attack') expect(v.status).not.toBe('held')
  }
})

test('a held victim hit by a third fighter is freed and launched normally', () => {
  const g = grab('dspecial', 30, ['lk', 'tester', 'lk'])
  g.players[2].x = f(56); g.players[2].facing = -1
  const ss = runFrames(g, DEFS, 20, (i, k) => (i === 2 && k === 15 ? btn(BTN.ATTACK) : NEUTRAL))
  const k = ss.findIndex(s => s.events.some(e => e.kind === 'hit' && e.attacker === 2))
  expect(k).toBeGreaterThan(13)
  expect(ss[k].players[1]).toMatchObject({ status: 'hitstun', heldBy: -1 })
  expect(ss[k].players[0].holding).toBe(-1)
})

test('captureProjectiles: an opponent projectile in the box is re-fired by stick with x1.5 damage', () => {
  const g = grab('nspecial', 200, ['lk', 'shooter'])
  g.projectiles.push({ owner: 1, charId: 'shooter', kind: 0, x: f(60), y: f(-24), vx: -f(4), vy: 0, facing: -1, life: 30, dmgScale: 256, reflected: 0, power: 0, age: 1, hits: [] })
  const s = runFrames(g, DEFS, 3, i => (i === 0 ? btn(BTN.UP) : NEUTRAL)).find(x => x.projectiles[0]?.owner === 0)!
  const pr = s.projectiles[0]
  expect(pr.dmgScale).toBe(384)
  expect(pr.facing).toBe(1)
  expect(pr.vy).toBeLessThan(0) // up: 85 degrees
  expect(Math.abs(pr.vx)).toBeLessThan(Math.abs(pr.vy))
})

test("captureProjectiles: the holder's own projectile is captured too, once (Marco's meatball)", () => {
  const g = grab('nspecial', 200, ['lk', 'shooter'])
  g.projectiles.push({ owner: 0, charId: 'shooter', kind: 0, x: f(30), y: f(-24), vx: f(2), vy: 0, facing: 1, life: 30, dmgScale: 256, reflected: 0, power: 0, age: 40, hits: [] }) // an older shot: the one a move just fired is not capturable
  const ss = runFrames(g, DEFS, 8, i => (i === 0 ? btn(BTN.UP) : NEUTRAL))
  const s = ss.find(x => x.projectiles[0]?.reflected === 1)!
  expect(s).toBeDefined()
  expect(s.projectiles[0].owner).toBe(0)
  expect(s.projectiles[0].dmgScale).toBe(384)
  expect(s.projectiles[0].vy).toBeLessThan(0) // up: 90 degrees for a projectile
  expect(ss[7].projectiles[0].dmgScale).toBe(384) // not re-captured every frame it stays in the box
})
