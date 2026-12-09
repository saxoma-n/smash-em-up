import { expect, test } from 'vitest'
import { CHARACTERS, validateCharacters } from '../src/characters'
import { toFixed } from '../src/sim/fixed'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { cosFP } from '../src/sim/trig'
import { BTN, NEUTRAL, type FrameInput } from '../src/sim/types'

const G = CHARACTERS.gecko
const g = G?.stats
const b = CHARACTERS.bruiser.stats
const f = toFixed
const inp = (buttons = 0, sx = 0, sy = 0): FrameInput => ({ buttons, sx, sy })

test('gecko is registered and passes validation', () => {
  expect(CHARACTERS.gecko.name).toBe('Gecko')
  expect(CHARACTERS.gecko.id).toBe('gecko')
  expect(() => validateCharacters(CHARACTERS)).not.toThrow()
})

test('gecko is lighter than bruiser with better air control, and has a keyboard ftilt window', () => {
  expect(g.weight).toBeLessThan(b.weight)
  expect(g.airSpeed).toBeGreaterThan(b.airSpeed)
  expect(g.airAccel).toBeGreaterThan(b.airAccel)
  expect(Math.ceil(g.runSpeed / g.groundAccel)).toBeGreaterThanOrEqual(6)
})

test('every gecko move has sane frame data', () => {
  const ids = Object.keys(G.moves)
  expect(ids.length).toBeGreaterThanOrEqual(8)
  for (const id of ids) {
    const m = G.moves[id]
    const ctx = `${id}`
    expect(m.startup, ctx).toBeGreaterThanOrEqual(1)
    expect(m.active, ctx).toBeGreaterThanOrEqual(1)
    expect(m.endlag, ctx).toBeGreaterThanOrEqual(0)
    for (const n of [m.startup, m.active, m.endlag, m.landingLag ?? 0]) expect(Number.isInteger(n), ctx).toBe(true)
    const first = m.startup, last = m.startup + m.active - 1
    if (m.hitboxes.length === 0) { expect(m.spawn, `${ctx} has no boxes and no spawn`).toBeDefined(); continue }
    for (const h of m.hitboxes) {
      for (const v of Object.values(h)) expect(Number.isInteger(v), `${ctx} ${JSON.stringify(h)}`).toBe(true)
      expect(h.activeFrom, ctx).toBeGreaterThanOrEqual(first)
      expect(h.activeTo, ctx).toBeLessThanOrEqual(last)
      expect(h.activeFrom, ctx).toBeLessThanOrEqual(h.activeTo)
      expect(h.angle, ctx).toBeGreaterThanOrEqual(0)
      expect(h.angle, ctx).toBeLessThan(360)
      expect(h.group, ctx).toBeGreaterThanOrEqual(0)
    }
    for (let fr = first; fr <= last; fr++) {
      expect(m.hitboxes.some(h => h.activeFrom <= fr && fr <= h.activeTo), `${ctx} frame ${fr} uncovered`).toBe(true)
    }
  }
})

test('ground kit: jab fastest; every smash out-damages and out-grows every tilt and jab', () => {
  const light = ['jab', 'ftilt', 'utilt', 'dtilt', 'dashattack']
  const smashes = ['fsmash', 'usmash', 'dsmash']
  for (const id of [...light, ...smashes].filter(i => i !== 'jab')) expect(G.moves.jab.startup).toBeLessThan(G.moves[id].startup)
  const boxes = (ids: string[]) => ids.flatMap(i => G.moves[i].hitboxes)
  const maxLight = (k: 'damage' | 'kbGrowth') => Math.max(...boxes(light).map(h => h[k]))
  const minSmash = (k: 'damage' | 'kbGrowth') => Math.min(...boxes(smashes).map(h => h[k]))
  expect(minSmash('damage')).toBeGreaterThan(maxLight('damage'))
  expect(minSmash('kbGrowth')).toBeGreaterThan(maxLight('kbGrowth'))
})

test('dsmash hits both sides: a front box launching forward, a back box launching backward', () => {
  const m = G.moves.dsmash
  expect(m.hitboxes.some(h => h.x > 0 && cosFP(h.angle) > 0)).toBe(true)
  expect(m.hitboxes.some(h => h.x < 0 && cosFP(h.angle) < 0)).toBe(true)
  expect(m.hitboxes.every(h => h.group === 0)).toBe(true)
})

test('dash attack lunges forward (motion vx > 0)', () => {
  const m = G.moves.dashattack
  expect(m.motion?.some(k => (k.vx ?? 0) > 0)).toBe(true)
})

test('through step: dsmash launches a bruiser standing behind gecko away from gecko', () => {
  let s = createGame(['gecko', 'bruiser'], 3, 1)
  for (let i = 0; i < 120; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL])
  const [p, t] = s.players
  expect(p.grounded && t.grounded).toBe(true)
  p.x = 0; p.facing = 1; t.x = -f(30); t.vx = 0; p.vx = 0
  s = step(s, [inp(BTN.ATTACK | BTN.DOWN), NEUTRAL], [NEUTRAL, NEUTRAL])
  expect(s.players[0].moveId).toBe('dsmash')
  let prev = inp(BTN.ATTACK | BTN.DOWN)
  for (let i = 0; i < 20 && s.players[1].hitstun === 0; i++) { s = step(s, [inp(BTN.DOWN), NEUTRAL], [prev, NEUTRAL]); prev = inp(BTN.DOWN) }
  const t2 = s.players[1], p2 = s.players[0]
  expect(t2.hitstun).toBeGreaterThan(0)
  expect(t2.percent).toBeGreaterThan(0)
  expect(Math.sign(t2.vx)).toBe(Math.sign(t2.x - p2.x))
  expect(Math.sign(t2.vx)).toBe(-1)
})
