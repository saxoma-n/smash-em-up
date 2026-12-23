import { expect, test } from 'vitest'
import { TESTER as BRUISER } from './fixtures/tester'
import { validateCharacters } from '../src/characters'
import type { CharacterDef, MoveDef } from '../src/characters/types'
import { hitKey, resolveHits } from '../src/sim/combat'
import { fmul, toFixed } from '../src/sim/fixed'
import { advanceMove, motionAt } from '../src/sim/moves'
import { applyMovement, HITSTUN_GRAVITY, KB_DECAY } from '../src/sim/physics'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { NEUTRAL, type PlayerState } from '../src/sim/types'

const f = toFixed
const base = (motion: MoveDef['motion'], extra: Partial<MoveDef> = {}): MoveDef =>
  ({ startup: 5, active: 5, endlag: 20, hitboxes: [], motion, ...extra })
// Synthetic bruiser with motion moves. 'pound' dives and switches to 'land' (a shockwave) on landing.
const MOVER: CharacterDef = {
  ...BRUISER,
  moves: {
    ...BRUISER.moves,
    dash: base([{ frame: 0, vx: f(6) }, { frame: 10 }]),
    rise: base([{ frame: 0, vy: f(-2) }]),
    fast: base([{ frame: 0, vy: f(20) }]),
    float: base([{ frame: 0, gravityScale: 0 }]),
    half: base([{ frame: 0, gravityScale: 128 }]),
    hop: base([{ frame: 0, vy: f(-3) }]),
    pound: base([{ frame: 0, vy: f(8) }], { landingLag: 10, onLand: 'land' }),
    land: {
      startup: 2, active: 3, endlag: 10,
      hitboxes: [{ x: 0, y: 0, w: f(120), h: f(60), damage: 6, baseKb: f(3), kbGrowth: f(2), angle: 45, hitstun: 10, activeFrom: 2, activeTo: 4, group: 0 }],
    },
  },
}
const DEFS = { tester: MOVER }
const st = MOVER.stats

function player(x: number, y: number, grounded: boolean): PlayerState {
  const p = createGame(['tester', 'tester'], 3, 1).players[0]
  p.x = x; p.y = y; p.vx = 0; p.vy = 0; p.grounded = grounded; p.onPlatform = grounded ? 0 : -1; p.facing = 1
  return p
}
function begin(p: PlayerState, moveId: string): void {
  p.status = 'attack'; p.moveId = moveId; p.statusFrame = -1; p.hitIds = []
}
// One frame as step runs it: advance the move, then movement.
function tick(p: PlayerState): void {
  advanceMove(p, MOVER)
  applyMovement(p, NEUTRAL, NEUTRAL, MOVER, MAIN_STAGE)
}

test('motionAt: last key at or before statusFrame, undefined before the first key', () => {
  const m = base([{ frame: 2, vx: 1 }, { frame: 4, vx: 2 }, { frame: 8 }])
  expect(motionAt(m, 0)).toBeUndefined()
  expect(motionAt(m, 2)).toBe(m.motion![0])
  expect(motionAt(m, 5)).toBe(m.motion![1])
  expect(motionAt(m, 99)).toBe(m.motion![2])
  expect(motionAt(base(undefined), 5)).toBeUndefined()
})

test('held vx key: vx === facing*vx each active frame (overrides friction), released by an empty key', () => {
  const p = player(0, 0, true)
  p.facing = -1
  begin(p, 'dash')
  for (let i = 0; i < 10; i++) { tick(p); expect(p.vx).toBe(-f(6)) }
  tick(p)
  expect(p.statusFrame).toBe(10)
  expect(p.vx).toBe(-f(6) + st.friction)
  expect(p.x).toBe(-10 * f(6) - f(6) + st.friction)
})

test('vy key holds vertical speed; gravityScale 0 freezes vy; gravityScale 128 halves gravity', () => {
  const air = () => player(f(-500), f(-300), false) // off-stage, nothing below
  const r = air(); begin(r, 'rise')
  for (let i = 0; i < 5; i++) { tick(r); expect(r.vy).toBe(-f(2)) }
  expect(r.y).toBe(f(-300) - 5 * f(2))
  const fast = air(); begin(fast, 'fast'); tick(fast)
  expect(fast.vy).toBe(f(20)) // may exceed fallSpeed
  expect(f(20)).toBeGreaterThan(st.fallSpeed)
  const fl = air(); fl.vy = f(1); begin(fl, 'float')
  for (let i = 0; i < 5; i++) tick(fl)
  expect(fl.vy).toBe(f(1))
  const h = air(); begin(h, 'half')
  tick(h); tick(h)
  expect(h.vy).toBe(2 * fmul(st.gravity, 128))
  expect(fmul(st.gravity, 128)).toBe(st.gravity >> 1)
})

test('a negative vy key lifts a grounded player off the ground that frame', () => {
  const p = player(0, 0, true)
  begin(p, 'hop'); tick(p)
  expect(p.grounded).toBe(false)
  expect(p.onPlatform).toBe(-1)
  expect(p.y).toBeLessThan(0)
  expect(p.vy).toBe(-f(3))
})

test('a vy key >= 0 on the ground does not lift the player', () => {
  const p = player(0, 0, true)
  begin(p, 'fast'); tick(p)
  expect(p.grounded).toBe(true)
  expect(p.y).toBe(0)
  expect(p.vy).toBe(0)
})

test('no motion once a hit interrupts the move (moveId null)', () => {
  const p = player(f(-500), f(-300), false)
  begin(p, 'fast'); tick(p)
  p.status = 'hitstun'; p.moveId = null; p.hitstun = 20; p.vx = f(3); p.vy = 0
  applyMovement(p, NEUTRAL, NEUTRAL, MOVER, MAIN_STAGE)
  expect(p.vy).toBe(fmul(st.gravity, HITSTUN_GRAVITY)) // hitstun: half gravity, knockback decay
  expect(p.vx).toBe(f(3) - KB_DECAY)
  // gated on moveId itself, not only on status: no key applies with moveId null
  const q = player(f(-500), f(-300), false)
  begin(q, 'fast'); tick(q)
  q.moveId = null; q.vy = 0
  applyMovement(q, NEUTRAL, NEUTRAL, MOVER, MAIN_STAGE)
  expect(q.vy).toBe(st.gravity)
})

test('landing mid-move with onLand switches to that move at statusFrame 0 with empty hitIds, no landingLag skip', () => {
  const q = player(0, -f(4), false)
  begin(q, 'pound'); q.hitIds = [hitKey(1, 0)]
  tick(q) // 4 px above the top with vy 8: crosses it on frame 0
  expect(q.grounded).toBe(true)
  expect(q.status).toBe('attack')
  expect(q.moveId).toBe('land')
  expect(q.statusFrame).toBe(0)
  expect(q.hitIds).toEqual([])
  expect(q.y).toBe(0)
  tick(q)
  expect(q.moveId).toBe('land')
  expect(q.statusFrame).toBe(1)
})

test('onLand shockwave can hit a target the airborne part already hit', () => {
  const g = createGame(['tester', 'tester'], 3, 1)
  const [a, t] = g.players
  Object.assign(a, { x: 0, y: -f(20), vx: 0, vy: 0, grounded: false, onPlatform: -1, facing: 1 })
  Object.assign(t, { x: f(30), y: 0, vx: 0, vy: 0, grounded: true, onPlatform: 0, status: 'idle', invuln: 0 })
  begin(a, 'pound')
  tick(a); tick(a) // y -20 -> -12 -> -4: still airborne
  expect(a.moveId).toBe('pound')
  a.hitIds = [hitKey(t.id, 0)] // the dive already hit t
  tick(a) // lands
  expect(a.moveId).toBe('land')
  tick(a); tick(a) // statusFrame 2: shockwave active
  expect(a.statusFrame).toBe(2)
  resolveHits(g, DEFS)
  expect(t.percent).toBeGreaterThan(0)
})

test('validation rejects unsorted motion frames and an onLand naming a missing move', () => {
  const withMove = (m: MoveDef) => ({ x: { ...MOVER, moves: { ...MOVER.moves, x: m } } })
  expect(() => validateCharacters(DEFS)).not.toThrow()
  expect(() => validateCharacters(withMove(base([{ frame: 3 }, { frame: 1 }])))).toThrow(/motion/)
  expect(() => validateCharacters(withMove(base([{ frame: 2 }, { frame: 2 }])))).toThrow(/motion/)
  expect(() => validateCharacters(withMove(base(undefined, { onLand: 'nope' })))).toThrow(/onLand/)
  expect(() => validateCharacters(withMove(base([{ frame: -1 }])))).toThrow(/motion/)
  expect(() => validateCharacters(withMove(base([{ frame: 1.5 }])))).toThrow(/motion/)
  expect(() => validateCharacters(withMove(base(undefined, { chargeFrame: 5 })))).toThrow(/chargeFrame/) // startup is 5
  expect(() => validateCharacters(withMove(base(undefined, { chargeFrame: -1 })))).toThrow(/chargeFrame/)
  expect(() => validateCharacters(withMove(base(undefined, { chargeFrame: 2 })))).not.toThrow()
})
