import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { activeHitboxes, advanceMove, selectMove, startMove } from '../src/sim/moves'
import { createGame } from '../src/sim/state'
import { BTN, NEUTRAL, type FrameInput, type PlayerState } from '../src/sim/types'

const def = CHARACTERS.bruiser
const inp = (buttons = 0, sx = 0, sy = 0): FrameInput => ({ buttons, sx, sy })
const total = (id: string) => { const m = def.moves[id]; return m.startup + m.active + m.endlag }

function player(grounded = true): PlayerState {
  const p = createGame(['bruiser', 'bruiser'], 3, 1).players[0]
  p.x = 0; p.y = 0; p.facing = 1
  p.grounded = grounded; p.onPlatform = grounded ? 0 : -1
  p.status = grounded ? 'idle' : 'fall'
  return p
}
// The per-frame driver Task 7's step uses: advance a running move, otherwise try to start one.
function tick(p: PlayerState, input: FrameInput, prev: FrameInput) {
  if (p.status === 'attack') { advanceMove(p, def); return }
  const id = selectMove(p, input, prev)
  if (id !== null) startMove(p, id, input)
}

test('ATTACK on ground neutral starts jab, status attack, moveId jab', () => {
  const p = player()
  expect(selectMove(p, inp(BTN.ATTACK), NEUTRAL)).toBe('jab')
  tick(p, inp(BTN.ATTACK), NEUTRAL)
  expect(p.status).toBe('attack'); expect(p.moveId).toBe('jab'); expect(p.statusFrame).toBe(0)
  // Held ATTACK is not a rising edge.
  expect(selectMove(player(), inp(BTN.ATTACK), inp(BTN.ATTACK))).toBeNull()
})

test('stick direction selects ftilt/utilt/dtilt', () => {
  const p = player()
  // Stick already tilted on the previous frame (not a flick) -> tilts.
  expect(selectMove(p, inp(BTN.ATTACK, 80, 0), inp(0, 80, 0))).toBe('ftilt')
  expect(selectMove(p, inp(BTN.ATTACK, -80, 0), inp(0, -80, 0))).toBe('ftilt')
  expect(selectMove(p, inp(BTN.ATTACK, 0, -80), inp(0, 0, -80))).toBe('utilt') // -sy = up
  expect(selectMove(p, inp(BTN.ATTACK, 0, 80), inp(0, 0, 80))).toBe('dtilt')
  // A full-tilt stick that was already there is still a tilt.
  expect(selectMove(p, inp(BTN.ATTACK, 127, 0), inp(0, 127, 0))).toBe('ftilt')
  // Flicked past 100 on the same frame -> forward smash, facing the flick.
  expect(selectMove(p, inp(BTN.ATTACK, 127, 0), NEUTRAL)).toBe('smash')
  expect(selectMove(p, inp(BTN.ATTACK, -120, 0), inp(0, 30, 0))).toBe('smash')
  // Digital direction pressed together with ATTACK counts as a flick.
  expect(selectMove(p, inp(BTN.ATTACK | BTN.RIGHT), NEUTRAL)).toBe('smash')
  expect(selectMove(p, inp(BTN.ATTACK | BTN.DOWN), inp(BTN.DOWN))).toBe('dtilt')
  startMove(p, 'smash', inp(BTN.ATTACK, -127, 0))
  expect(p.facing).toBe(-1)
  // SPECIAL rising edge -> special, grounded or airborne.
  expect(selectMove(player(), inp(BTN.SPECIAL), NEUTRAL)).toBe('special')
  expect(selectMove(player(false), inp(BTN.SPECIAL), NEUTRAL)).toBe('special')
})

test('airborne ATTACK selects nair or fair', () => {
  const p = player(false)
  expect(selectMove(p, inp(BTN.ATTACK), NEUTRAL)).toBe('nair')
  expect(selectMove(p, inp(BTN.ATTACK, 127, 0), NEUTRAL)).toBe('fair') // toward facing (right)
  expect(selectMove(p, inp(BTN.ATTACK, -127, 0), NEUTRAL)).toBe('nair') // away from facing
  p.facing = -1
  expect(selectMove(p, inp(BTN.ATTACK, -127, 0), NEUTRAL)).toBe('fair')
  startMove(p, 'fair', inp(BTN.ATTACK, 127, 0))
  expect(p.facing).toBe(-1) // aerials never turn the player
})

test('no new move can start during startup, active or endlag', () => {
  const p = player()
  tick(p, inp(BTN.ATTACK), NEUTRAL)
  const len = total('jab')
  for (let f = 1; f < len; f++) {
    // Fresh rising edges of both buttons every frame, alternating with a release.
    const press = f % 2 === 1 ? inp(BTN.ATTACK | BTN.SPECIAL, 127, 0) : NEUTRAL
    expect(selectMove(p, press, NEUTRAL)).toBeNull()
    tick(p, press, NEUTRAL)
    expect(p.moveId).toBe('jab')
  }
  // Also blocked in hitstun and other non-actionable statuses.
  const h = player(); h.status = 'hitstun'; h.hitstun = 10
  expect(selectMove(h, inp(BTN.ATTACK), NEUTRAL)).toBeNull()
  for (const s of ['shield', 'dodge', 'ledge', 'dead'] as const) {
    const q = player(); q.status = s
    expect(selectMove(q, inp(BTN.ATTACK), NEUTRAL), s).toBeNull()
  }
})

test('move ends exactly at startup+active+endlag frames and returns to idle', () => {
  for (const id of Object.keys(def.moves)) {
    const p = player()
    startMove(p, id, NEUTRAL)
    p.hitIds = [1]
    const len = total(id)
    for (let f = 1; f < len; f++) {
      advanceMove(p, def)
      expect(p.status, `${id} frame ${f}`).toBe('attack'); expect(p.statusFrame).toBe(f)
    }
    advanceMove(p, def)
    expect(p.status, id).toBe('idle'); expect(p.moveId).toBeNull(); expect(p.statusFrame).toBe(0)
    expect(p.hitIds).toEqual([])
  }
  // Airborne at the end -> fall.
  const a = player(false)
  startMove(a, 'nair', NEUTRAL)
  for (let f = 0; f < total('nair'); f++) advanceMove(a, def)
  expect(a.status).toBe('fall'); expect(a.moveId).toBeNull()
})

test('activeHitboxes is empty during startup, non-empty during active, empty during endlag', () => {
  for (const id of Object.keys(def.moves)) {
    const m = def.moves[id]
    const p = player()
    startMove(p, id, NEUTRAL)
    for (let f = 0; f < total(id); f++) {
      const boxes = activeHitboxes(p, def)
      if (f < m.startup) expect(boxes, `${id} startup f${f}`).toEqual([])
      else if (f < m.startup + m.active) expect(boxes.length, `${id} active f${f}`).toBeGreaterThan(0)
      else expect(boxes, `${id} endlag f${f}`).toEqual([])
      advanceMove(p, def)
    }
    expect(activeHitboxes(p, def)).toEqual([]) // not attacking
  }
})

test('every bruiser move has startup>=1, active>=1, endlag>=0 and hitbox windows inside active range', () => {
  const ids = ['jab', 'ftilt', 'utilt', 'dtilt', 'nair', 'fair', 'smash', 'special']
  expect(Object.keys(def.moves).sort()).toEqual([...ids].sort())
  for (const id of ids) {
    const m = def.moves[id]
    expect(m.startup, id).toBeGreaterThanOrEqual(1)
    expect(m.active, id).toBeGreaterThanOrEqual(1)
    expect(m.endlag, id).toBeGreaterThanOrEqual(0)
    expect(m.hitboxes.length, id).toBeGreaterThan(0)
    // Every active frame is covered by at least one hitbox.
    for (let f = m.startup; f < m.startup + m.active; f++) {
      expect(m.hitboxes.some(h => h.activeFrom <= f && f <= h.activeTo), `${id} f${f}`).toBe(true)
    }
    for (const h of m.hitboxes) {
      expect(h.activeFrom, id).toBeGreaterThanOrEqual(m.startup)
      expect(h.activeTo, id).toBeLessThanOrEqual(m.startup + m.active - 1)
      expect(h.activeFrom, id).toBeLessThanOrEqual(h.activeTo)
      expect(h.w > 0 && h.h > 0 && h.damage > 0 && h.hitstun > 0, id).toBe(true)
      for (const v of [h.x, h.y, h.w, h.h, h.damage, h.baseKb, h.kbGrowth, h.angle, h.hitstun]) {
        expect(Number.isInteger(v), id).toBe(true)
      }
    }
  }
  // Archetype shape: jab is the fastest, smash the slowest-starting and hardest-hitting.
  const startups = ids.map(id => def.moves[id].startup)
  expect(def.moves.jab.startup).toBe(Math.min(...startups))
  expect(def.moves.smash.startup).toBe(Math.max(...startups))
  const maxOf = (id: string, k: 'damage' | 'baseKb' | 'kbGrowth') => Math.max(...def.moves[id].hitboxes.map(h => h[k]))
  for (const id of ids.filter(i => i !== 'smash')) {
    expect(maxOf('smash', 'damage'), id).toBeGreaterThan(maxOf(id, 'damage'))
    expect(maxOf('smash', 'kbGrowth'), id).toBeGreaterThan(maxOf(id, 'kbGrowth'))
  }
})
