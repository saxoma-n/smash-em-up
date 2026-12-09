import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { MOVE_IDS, type CharacterDef } from '../src/characters/types'
import { checkKOs, resolveHits } from '../src/sim/combat'
import { applyDefense } from '../src/sim/defense'
import { toFixed } from '../src/sim/fixed'
import { activeHitboxes, advanceMove, selectMove, startMove } from '../src/sim/moves'
import { applyMovement } from '../src/sim/physics'
import { MAIN_STAGE } from '../src/sim/stage'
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

// Bruiser with every MOVE_IDS entry present (jab data), so selection is seen without fallbacks.
const ALL: CharacterDef = { ...def, moves: Object.fromEntries(MOVE_IDS.map(id => [id, def.moves.jab])) }

test('grounded vertical: flick picks usmash/dsmash, held picks utilt/dtilt', () => {
  const p = player()
  expect(selectMove(p, inp(BTN.ATTACK | BTN.UP), NEUTRAL, ALL)).toBe('usmash'); expect(selectMove(p, inp(BTN.ATTACK | BTN.UP), inp(BTN.UP), ALL)).toBe('utilt')
  expect(selectMove(p, inp(BTN.ATTACK, 0, 127), inp(0, 0, 30), ALL)).toBe('dsmash'); expect(selectMove(p, inp(BTN.ATTACK, 0, 80), inp(0, 0, 80), ALL)).toBe('dtilt')
  expect(selectMove(p, inp(BTN.ATTACK, 0, -127), inp(0, 0, -127), ALL)).toBe('utilt') // full tilt already there
  expect(selectMove(p, inp(BTN.ATTACK), NEUTRAL, ALL)).toBe('jab')
})

test('dash attack only at full run speed with the stick held forward; flick is still fsmash', () => {
  const p = player(); p.status = 'run'; p.vx = def.stats.runSpeed
  expect(selectMove(p, inp(BTN.ATTACK | BTN.RIGHT), inp(BTN.RIGHT), ALL)).toBe('dashattack')
  expect(selectMove(p, inp(BTN.ATTACK | BTN.RIGHT), NEUTRAL, ALL)).toBe('fsmash')
  expect(selectMove(p, inp(BTN.ATTACK | BTN.LEFT), inp(BTN.LEFT), ALL)).toBe('ftilt') // stick away from facing
  p.vx = def.stats.runSpeed - 1
  expect(selectMove(p, inp(BTN.ATTACK | BTN.RIGHT), inp(BTN.RIGHT), ALL)).toBe('ftilt')
  // Facing left at full speed left.
  const q = player(); q.status = 'run'; q.facing = -1; q.vx = -def.stats.runSpeed
  expect(selectMove(q, inp(BTN.ATTACK | BTN.LEFT), inp(BTN.LEFT), ALL)).toBe('dashattack')
  // Not running (idle at full speed cannot happen, but status gates it).
  const r = player(); r.vx = def.stats.runSpeed
  expect(selectMove(r, inp(BTN.ATTACK | BTN.RIGHT), inp(BTN.RIGHT), ALL)).toBe('ftilt')
})

test('airborne direction relative to facing picks fair/bair/uair/dair/nair; stick diagonals with |sy| > |sx| are vertical', () => {
  const p = player(false)
  expect(selectMove(p, inp(BTN.ATTACK | BTN.RIGHT), NEUTRAL, ALL)).toBe('fair')
  expect(selectMove(p, inp(BTN.ATTACK | BTN.LEFT), NEUTRAL, ALL)).toBe('bair')
  expect(selectMove(p, inp(BTN.ATTACK | BTN.UP), NEUTRAL, ALL)).toBe('uair')
  expect(selectMove(p, inp(BTN.ATTACK | BTN.DOWN), NEUTRAL, ALL)).toBe('dair')
  expect(selectMove(p, inp(BTN.ATTACK), NEUTRAL, ALL)).toBe('nair')
  expect(selectMove(p, inp(BTN.ATTACK, 90, -127), NEUTRAL, ALL)).toBe('uair')
  p.facing = -1
  expect(selectMove(p, inp(BTN.ATTACK | BTN.LEFT), NEUTRAL, ALL)).toBe('fair')
  expect(selectMove(p, inp(BTN.ATTACK | BTN.RIGHT), NEUTRAL, ALL)).toBe('bair')
})

test('SPECIAL + direction picks nspecial/sspecial/uspecial/dspecial; sspecial turns to the stick in the air', () => {
  for (const grounded of [true, false]) {
    const p = player(grounded)
    expect(selectMove(p, inp(BTN.SPECIAL), NEUTRAL, ALL)).toBe('nspecial')
    expect(selectMove(p, inp(BTN.SPECIAL | BTN.LEFT), NEUTRAL, ALL)).toBe('sspecial')
    expect(selectMove(p, inp(BTN.SPECIAL, 127, 0), NEUTRAL, ALL)).toBe('sspecial')
    expect(selectMove(p, inp(BTN.SPECIAL | BTN.UP), NEUTRAL, ALL)).toBe('uspecial')
    expect(selectMove(p, inp(BTN.SPECIAL | BTN.DOWN), NEUTRAL, ALL)).toBe('dspecial')
    // ATTACK still beats SPECIAL.
    expect(selectMove(p, inp(BTN.ATTACK | BTN.SPECIAL | BTN.UP), NEUTRAL, ALL)).toBe(grounded ? 'usmash' : 'uair')
  }
  const air = player(false)
  startMove(air, 'sspecial', inp(BTN.SPECIAL | BTN.LEFT)); expect(air.facing).toBe(-1)
  const ground = player()
  startMove(ground, 'sspecial', inp(BTN.SPECIAL | BTN.LEFT)); expect(ground.facing).toBe(-1)
  const fs = player()
  startMove(fs, 'fsmash', inp(BTN.ATTACK | BTN.LEFT)); expect(fs.facing).toBe(-1)
  const fa = player(false)
  startMove(fa, 'bair', inp(BTN.ATTACK | BTN.LEFT)); expect(fa.facing).toBe(1) // aerials never turn
})

test('bruiser keeps its old moves for every new input via fallbacks', () => {
  const p = player()
  expect(selectMove(p, inp(BTN.ATTACK | BTN.UP), NEUTRAL)).toBe('utilt')
  expect(selectMove(p, inp(BTN.ATTACK | BTN.DOWN), NEUTRAL)).toBe('dtilt')
  expect(selectMove(p, inp(BTN.ATTACK | BTN.RIGHT), NEUTRAL)).toBe('smash')
  const run = player(); run.status = 'run'; run.vx = def.stats.runSpeed
  expect(selectMove(run, inp(BTN.ATTACK | BTN.RIGHT), inp(BTN.RIGHT))).toBe('ftilt')
  const air = player(false)
  expect(selectMove(air, inp(BTN.ATTACK | BTN.LEFT), NEUTRAL)).toBe('nair')
  expect(selectMove(air, inp(BTN.ATTACK | BTN.UP), NEUTRAL)).toBe('nair')
  expect(selectMove(air, inp(BTN.ATTACK | BTN.DOWN), NEUTRAL)).toBe('nair')
  for (const q of [player(), player(false)]) {
    for (const b of [0, BTN.LEFT, BTN.RIGHT, BTN.UP, BTN.DOWN]) expect(selectMove(q, inp(BTN.SPECIAL | b), NEUTRAL)).toBe('special')
  }
  // Bruiser has no uspecial, so its up+SPECIAL never sets or checks the once-per-airtime flag.
  air.upSpecialUsed = 1
  expect(selectMove(air, inp(BTN.SPECIAL | BTN.UP), NEUTRAL)).toBe('special')
  const s = player(false); startMove(s, 'special', inp(BTN.SPECIAL | BTN.UP)); expect(s.upSpecialUsed).toBe(0)
})

test('a character with neither the move nor a fallback selects nothing', () => {
  const p = player()
  expect(selectMove(p, inp(BTN.ATTACK), NEUTRAL, { ...def, moves: {} })).toBeNull()
  expect(selectMove(p, inp(BTN.SPECIAL | BTN.UP), NEUTRAL, { ...def, moves: {} })).toBeNull()
  // fsmash falls back to ftilt when smash is also missing.
  expect(selectMove(p, inp(BTN.ATTACK | BTN.RIGHT), NEUTRAL, { ...def, moves: { ftilt: def.moves.ftilt } })).toBe('ftilt')
})

test('up special is once per airtime: re-armed by landing, ledge grab and respawn, not by a hit', () => {
  const f = toFixed
  const used = () => { const q = player(false); startMove(q, 'uspecial', inp(BTN.SPECIAL | BTN.UP)); return q }
  const p = used()
  expect(p.upSpecialUsed).toBe(1)
  p.status = 'fall'; p.moveId = null
  expect(selectMove(p, inp(BTN.SPECIAL | BTN.UP), NEUTRAL, ALL)).toBeNull()
  expect(selectMove(p, inp(BTN.SPECIAL), NEUTRAL, ALL)).toBe('nspecial') // only up special is spent

  // Landing on the solid main platform, idle fall.
  p.x = 0; p.y = -f(1); p.vy = 512
  applyMovement(p, NEUTRAL, NEUTRAL, ALL, MAIN_STAGE)
  expect(p.grounded).toBe(true); expect(p.upSpecialUsed).toBe(0)
  expect(selectMove(p, inp(BTN.SPECIAL | BTN.UP), NEUTRAL, ALL)).toBe('uspecial')

  // Landing mid-move through the onLand switch, and through landing lag, on a soft platform.
  const soft = MAIN_STAGE.platforms.find(pl => !pl.solid)!
  const landDef: CharacterDef = { ...ALL, moves: { ...ALL.moves, uspecial: { ...def.moves.jab, onLand: 'jab' }, fair: { ...def.moves.jab, landingLag: 3 } } }
  for (const [id, sx] of [['uspecial', soft.x1 + f(10)], ['fair', 0]] as const) {
    const q = used(); q.moveId = id
    q.x = sx; q.y = (id === 'fair' ? 0 : soft.y) - f(1); q.vy = 512
    applyMovement(q, NEUTRAL, NEUTRAL, landDef, MAIN_STAGE)
    expect(q.grounded, id).toBe(true); expect(q.upSpecialUsed, id).toBe(0)
  }
  // Rising past a soft platform is not a landing.
  const r = used(); r.status = 'fall'; r.moveId = null; r.x = soft.x1 + f(10); r.y = soft.y + f(1); r.vy = -512
  applyMovement(r, NEUTRAL, NEUTRAL, ALL, MAIN_STAGE)
  expect(r.grounded).toBe(false); expect(r.upSpecialUsed).toBe(1)

  // Ledge grab.
  const g = createGame(['bruiser', 'bruiser'], 3, 1)
  const main = MAIN_STAGE.platforms[0]
  const l = g.players[0]
  l.x = main.x1 - (def.stats.width >> 1) - f(10); l.y = main.y + def.stats.height - f(10)
  l.grounded = false; l.onPlatform = -1; l.vx = 0; l.vy = 512; l.status = 'fall'; l.upSpecialUsed = 1
  applyDefense(l, inp(BTN.RIGHT), NEUTRAL, def, MAIN_STAGE, g.players)
  expect(l.status).toBe('ledge'); expect(l.upSpecialUsed).toBe(0)

  // Respawn after a KO.
  const k = createGame(['bruiser', 'bruiser'], 3, 1)
  const ko = k.players[0]; ko.x = MAIN_STAGE.blast.right + 1; ko.upSpecialUsed = 1
  checkKOs(k, MAIN_STAGE)
  expect(ko.stocks).toBe(2); expect(ko.upSpecialUsed).toBe(0)

  // Being hit does not re-arm it.
  const h = createGame(['bruiser', 'bruiser'], 3, 1)
  const [a, t] = h.players
  a.x = 0; t.x = f(26)
  for (const q of h.players) { q.y = 0; q.grounded = true; q.onPlatform = 0; q.status = 'idle' }
  a.facing = 1; t.facing = -1; t.upSpecialUsed = 1
  startMove(a, 'jab', NEUTRAL)
  for (let i = 0; i < def.moves.jab.startup; i++) advanceMove(a, def)
  resolveHits(h, CHARACTERS)
  expect(t.percent).toBeGreaterThan(0); expect(t.upSpecialUsed).toBe(1)
})

test('right stick: smash on the ground, aerial in the air (relative to facing); turns for fsmash; held C does nothing', () => {
  const c = (b: number) => inp(b)
  const g = player(true)
  expect(selectMove(g, c(BTN.C_UP), NEUTRAL, ALL)).toBe('usmash')
  expect(selectMove(g, c(BTN.C_DOWN), NEUTRAL, ALL)).toBe('dsmash')
  expect(selectMove(g, c(BTN.C_RIGHT), NEUTRAL, ALL)).toBe('fsmash')
  expect(selectMove(g, c(BTN.C_LEFT), NEUTRAL, ALL)).toBe('fsmash')
  expect(selectMove(g, c(BTN.C_UP), c(BTN.C_UP), ALL)).toBeNull()
  // C overrides the left stick direction
  expect(selectMove(g, inp(BTN.C_DOWN | BTN.RIGHT), inp(BTN.RIGHT), ALL)).toBe('dsmash')
  startMove(g, 'fsmash', c(BTN.C_LEFT))
  expect(g.facing).toBe(-1)
  const a = player(false)
  expect(selectMove(a, c(BTN.C_UP), NEUTRAL, ALL)).toBe('uair')
  expect(selectMove(a, c(BTN.C_DOWN), NEUTRAL, ALL)).toBe('dair')
  expect(selectMove(a, c(BTN.C_RIGHT), NEUTRAL, ALL)).toBe('fair')
  expect(selectMove(a, c(BTN.C_LEFT), NEUTRAL, ALL)).toBe('bair')
  startMove(a, 'bair', c(BTN.C_LEFT))
  expect(a.facing).toBe(1) // aerials never turn
  // bruiser falls back: C forward on ground -> smash, C up -> utilt, C back in air -> nair
  const b = player(true)
  expect(selectMove(b, c(BTN.C_RIGHT), NEUTRAL)).toBe('smash')
  expect(selectMove(b, c(BTN.C_UP), NEUTRAL)).toBe('utilt')
  expect(selectMove(player(false), c(BTN.C_LEFT), NEUTRAL)).toBe('nair')
})
