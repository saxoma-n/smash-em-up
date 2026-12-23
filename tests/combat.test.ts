import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import type { HitboxDef } from '../src/characters/types'
import { checkKOs, hitKey, knockback, RESPAWN_FRAMES, RESPAWN_INVULN, resolveHits, tickTimers } from '../src/sim/combat'
import { fmul, toFixed } from '../src/sim/fixed'
import { LAUNCH_MUL } from '../src/sim/physics'
import { advanceMove, startMove } from '../src/sim/moves'
import { MAIN_STAGE } from '../src/sim/stage'
import { checksum, cloneState, createGame } from '../src/sim/state'
import { NEUTRAL, type GameState, type PlayerState } from '../src/sim/types'

const def = CHARACTERS.tester
const jab = def.moves.jab
const jabBox = jab.hitboxes[0]
const f = toFixed

function hb(over: Partial<HitboxDef> = {}): HitboxDef {
  return { x: 0, y: 0, w: f(10), h: f(10), damage: 5, baseKb: 512, kbGrowth: 1024, angle: 45, hitstun: 10, activeFrom: 0, activeTo: 0, group: 0, ...over }
}

// Two grounded players on the main platform; p0 at x0 facing right, p1 at x1 facing left.
function duel(x0 = 0, x1 = f(26), n = 2): GameState {
  const g = createGame(Array(n).fill('tester'), 3, 1)
  g.players.forEach((p, i) => {
    p.x = i === 0 ? x0 : i === 1 ? x1 : f(-250) + i * f(10); p.y = 0
    p.grounded = true; p.onPlatform = 0; p.jumpsLeft = 2; p.status = 'idle'
    p.facing = p.x <= x0 ? 1 : -1
  })
  return g
}
// Starts a jab and advances it to its first active frame.
function jabActive(p: PlayerState) {
  startMove(p, 'jab', NEUTRAL)
  for (let i = 0; i < jab.startup; i++) advanceMove(p, def)
}

test('knockback increases with percent, decreases with weight, never below baseKb', () => {
  const h = hb()
  expect(knockback(0, 100, h)).toBe(h.baseKb)
  expect(knockback(1000, 100, h)).toBe(h.baseKb + h.kbGrowth) // kbGrowth is per 100% (1000 tenths), weight 100
  let last = -1
  for (let pct = 0; pct <= 3000; pct += 70) {
    const k = knockback(pct, 100, h)
    expect(Number.isInteger(k)).toBe(true)
    expect(k).toBeGreaterThanOrEqual(last)
    expect(k).toBeGreaterThanOrEqual(h.baseKb)
    last = k
  }
  expect(knockback(150, 140, h)).toBeLessThan(knockback(150, 100, h))
  expect(knockback(150, 70, h)).toBeGreaterThan(knockback(150, 100, h))
  for (const w of [50, 100, 1000, 100000]) expect(knockback(80, w, h)).toBeGreaterThanOrEqual(h.baseKb)
  expect(knockback(0, 1000, h)).toBe(h.baseKb)
})

test('hit applies damage, hitstun and velocity away from attacker', () => {
  const g = duel()
  const [a, t] = g.players
  t.percent = 40
  jabActive(a)
  resolveHits(g, CHARACTERS)
  const kb = fmul(knockback(40, def.stats.weight, jabBox), LAUNCH_MUL) // launch speed
  expect(t.percent).toBe(40 + jabBox.damage)
  expect(t.status).toBe('hitstun'); expect(t.statusFrame).toBe(0)
  expect(t.hitstun).toBeGreaterThanOrEqual(jabBox.hitstun)
  expect(t.vx).toBeGreaterThan(0) // pushed right, away from the attacker on its left
  expect(t.vy).toBeLessThan(0) // y-down: upward launch is negative
  // angle 30 deg: vx = kb cos 30, vy = -kb sin 30 (fixed-point, floored)
  expect(t.vx).toBe(Math.floor(kb * 222 / 256))
  expect(t.vy).toBe(-Math.floor(kb * 128 / 256))
  // Launch leaves the ground so physics does not glue the target back down.
  expect(t.grounded).toBe(false); expect(t.onPlatform).toBe(-1)
  expect(a.hitIds).toEqual([t.id])
  expect(a.percent).toBe(0)
})

test('facing left mirrors hitbox position and knockback direction', () => {
  // Attacker on the right facing left, target on its left at the mirrored distance.
  const g = duel(f(26), 0)
  const [a, t] = g.players
  a.facing = -1
  jabActive(a)
  resolveHits(g, CHARACTERS)
  expect(t.percent).toBe(jabBox.damage)
  const r = duel(); jabActive(r.players[0]); resolveHits(r, CHARACTERS)
  expect(t.vx).toBe(-r.players[1].vx)
  expect(t.vy).toBe(r.players[1].vy)
  // Facing away from the target misses.
  const m = duel(f(26), 0); m.players[0].facing = 1
  jabActive(m.players[0]); resolveHits(m, CHARACTERS)
  expect(m.players[1].percent).toBe(0)
})

test('hurtbox is centred on the body: p.y is the feet, box spans y-height..y', () => {
  const g = duel(0, f(26))
  const [a, t] = g.players
  // Jab box centre is 6 px above the attacker's centre (24 px above its feet), 16 px tall:
  // spans feet-38 .. feet-22 px. Target standing 39 px higher has its feet at -39: miss.
  t.y = -f(39); t.grounded = false; t.onPlatform = -1
  jabActive(a); resolveHits(g, CHARACTERS)
  expect(t.percent).toBe(0)
  // Target 37 px higher: feet at -37 overlap the box. Hit.
  const h = duel(0, f(26)); h.players[1].y = -f(37)
  jabActive(h.players[0]); resolveHits(h, CHARACTERS)
  expect(h.players[1].percent).toBe(jabBox.damage)
})

test('active window overlapping a target for many frames hits once only', () => {
  const g = duel()
  const [a, t] = g.players
  startMove(a, 'nair', NEUTRAL) // two hitboxes spanning 12 active frames
  const len = def.moves.nair.startup + def.moves.nair.active
  for (let i = 0; i < len; i++) {
    resolveHits(g, CHARACTERS)
    t.x = f(26); t.y = 0; t.vx = 0; t.vy = 0 // keep the target inside the boxes
    advanceMove(a, def)
  }
  expect(t.percent).toBe(def.moves.nair.hitboxes[0].damage)
  expect(a.hitIds).toEqual([t.id])
})

test('attacker cannot hit self; invulnerable and dead targets are ignored', () => {
  // Self: a hitbox centred on the attacker (nair) never hits it.
  const s = duel(0, f(500))
  startMove(s.players[0], 'nair', NEUTRAL)
  for (let i = 0; i < def.moves.nair.startup; i++) advanceMove(s.players[0], def)
  resolveHits(s, CHARACTERS)
  expect(s.players[0].percent).toBe(0); expect(s.players[0].hitIds).toEqual([])
  // Invulnerable target.
  const g = duel(); g.players[1].invuln = 5
  jabActive(g.players[0]); resolveHits(g, CHARACTERS)
  expect(g.players[1].percent).toBe(0); expect(g.players[0].hitIds).toEqual([])
  // Dead target.
  const d = duel(); d.players[1].status = 'dead'
  jabActive(d.players[0]); resolveHits(d, CHARACTERS)
  expect(d.players[1].percent).toBe(0); expect(d.players[1].status).toBe('dead')
  // Respawning (waiting off-stage) target.
  const r = duel(); r.players[1].respawn = 10
  jabActive(r.players[0]); resolveHits(r, CHARACTERS)
  expect(r.players[1].percent).toBe(0)
})

test('shield seam: a shielding target takes no damage, knockback or hitstun', () => {
  const g = duel()
  const [a, t] = g.players
  t.status = 'shield'
  jabActive(a); resolveHits(g, CHARACTERS)
  expect(t.percent).toBe(0); expect(t.vx).toBe(0); expect(t.vy).toBe(0); expect(t.hitstun).toBe(0)
  expect(t.status).toBe('shield'); expect(t.grounded).toBe(true)
  expect(a.hitIds).toEqual([t.id]) // the move is spent on the shield
})

test('hitIds is cleared when the move ends (can hit same target with next move)', () => {
  const g = duel()
  const [a, t] = g.players
  jabActive(a); resolveHits(g, CHARACTERS)
  expect(t.percent).toBe(jabBox.damage)
  // Finish the jab; target recovers and stands still in range.
  while (a.status === 'attack') advanceMove(a, def)
  expect(a.hitIds).toEqual([])
  Object.assign(t, { x: f(26), y: 0, vx: 0, vy: 0, grounded: true, onPlatform: 0, status: 'idle', hitstun: 0 })
  jabActive(a); resolveHits(g, CHARACTERS)
  expect(t.percent).toBe(2 * jabBox.damage)
})

test('hit interrupts the target\'s own move', () => {
  const g = duel(0, f(200))
  const [a, t] = g.players
  startMove(t, 'smash', NEUTRAL); t.hitIds = [0]
  t.x = f(26)
  jabActive(a); resolveHits(g, CHARACTERS)
  expect(t.status).toBe('hitstun'); expect(t.moveId).toBeNull(); expect(t.hitIds).toEqual([])
})

test('same-frame mutual hit: both take damage (order-independent result)', () => {
  const build = () => {
    const g = duel()
    g.players[0].percent = 50 // different percents so knockback differs per target
    jabActive(g.players[0]); jabActive(g.players[1])
    return g
  }
  const g = build()
  resolveHits(g, CHARACTERS)
  const [p0, p1] = g.players
  expect(p0.percent).toBe(50 + jabBox.damage)
  expect(p1.percent).toBe(jabBox.damage)
  expect(p0.status).toBe('hitstun'); expect(p1.status).toBe('hitstun')
  // Knockback uses each target's percent from before this frame's damage.
  const kb0 = fmul(knockback(50, def.stats.weight, jabBox), LAUNCH_MUL)
  const kb1 = fmul(knockback(0, def.stats.weight, jabBox), LAUNCH_MUL)
  expect(p0.vx).toBe(-Math.floor(kb0 * 222 / 256))
  expect(p1.vx).toBe(Math.floor(kb1 * 222 / 256))
  // Same result with the player array in the opposite order.
  const r = build()
  r.players.reverse()
  resolveHits(r, CHARACTERS)
  r.players.reverse()
  expect(r).toEqual(g)
})

test('two attackers hitting one target on the same frame both deal damage from pre-frame percent', () => {
  const g = duel(0, f(26), 3)
  const [a, t, b] = g.players
  b.x = f(52); b.facing = -1; b.y = 0
  t.percent = 10
  jabActive(a); jabActive(b)
  resolveHits(g, CHARACTERS)
  expect(t.percent).toBe(10 + 2 * jabBox.damage)
  // Later attacker index applies last: b (facing left) sends t left.
  expect(t.vx).toBe(-Math.floor(fmul(knockback(10, def.stats.weight, jabBox), LAUNCH_MUL) * 222 / 256))
})

test('tickTimers: hitstun counts down and returns to idle (grounded) or fall (airborne)', () => {
  const p = duel().players[0]
  p.status = 'hitstun'; p.hitstun = 3; p.grounded = false
  tickTimers(p); tickTimers(p)
  expect(p.hitstun).toBe(1); expect(p.status).toBe('hitstun')
  tickTimers(p)
  expect(p.hitstun).toBe(0); expect(p.status).toBe('fall')
  const q = duel().players[0]
  q.status = 'hitstun'; q.hitstun = 1; q.grounded = true
  tickTimers(q)
  expect(q.status).toBe('idle'); expect(q.statusFrame).toBe(0)
  tickTimers(q)
  expect(q.hitstun).toBe(0) // never negative
  // A non-hitstun status is left alone when the counter expires.
  const s = duel().players[0]
  s.status = 'shield'; s.hitstun = 1
  tickTimers(s)
  expect(s.status).toBe('shield')
})

test('tickTimers: invuln counts down to 0 and stops', () => {
  const p = duel().players[0]
  p.invuln = 2
  tickTimers(p); expect(p.invuln).toBe(1)
  tickTimers(p); expect(p.invuln).toBe(0)
  tickTimers(p); expect(p.invuln).toBe(0)
})

test('tickTimers: respawn counts down, then grants invuln', () => {
  const p = duel().players[0]
  p.respawn = 2
  tickTimers(p); expect(p.respawn).toBe(1); expect(p.invuln).toBe(0)
  tickTimers(p); expect(p.respawn).toBe(0); expect(p.invuln).toBe(RESPAWN_INVULN)
  tickTimers(p); expect(p.invuln).toBe(RESPAWN_INVULN - 1)
})

test('leaving the blast zone costs a stock, resets percent, respawns invulnerable at a spawn', () => {
  const g = duel()
  const p = g.players[1]
  p.percent = 120; p.x = MAIN_STAGE.blast.right + 1; p.vx = 5000; p.status = 'hitstun'; p.hitstun = 30
  p.grounded = false; p.onPlatform = -1
  checkKOs(g, MAIN_STAGE)
  expect(p.stocks).toBe(2); expect(p.percent).toBe(0)
  expect(p.respawn).toBe(RESPAWN_FRAMES)
  expect(p.vx).toBe(0); expect(p.vy).toBe(0); expect(p.hitstun).toBe(0)
  expect(p.status).toBe('fall'); expect(p.grounded).toBe(false); expect(p.onPlatform).toBe(-1)
  const sp = MAIN_STAGE.spawns[p.id]
  expect(p.x).toBe(sp.x); expect(p.y).toBe(sp.y)
  expect(p.facing).toBe(sp.x < 0 ? 1 : -1) // reset to face the stage centre
  // Same for a player KO'd facing away from the centre on the other spawn side.
  const g2 = duel(); const q = g2.players[0]
  q.facing = -1; q.x = MAIN_STAGE.blast.left - 1
  checkKOs(g2, MAIN_STAGE)
  expect(q.x).toBeLessThan(0); expect(q.facing).toBe(1)
  expect(g.over).toBe(false); expect(g.winner).toBeNull()
  // A second check while waiting does not cost another stock.
  checkKOs(g, MAIN_STAGE)
  expect(p.stocks).toBe(2)
  for (let i = 0; i < RESPAWN_FRAMES; i++) tickTimers(p)
  expect(p.respawn).toBe(0); expect(p.invuln).toBe(RESPAWN_INVULN); expect(RESPAWN_INVULN).toBe(120)
  // Every blast edge counts; inside (or exactly on) the edge does not.
  const b = MAIN_STAGE.blast
  for (const [x, y, out] of [[b.left - 1, 0, true], [0, b.top - 1, true], [0, b.bottom + 1, true], [b.right, 0, false], [0, b.bottom, false]] as const) {
    const h = duel(); h.players[0].x = x; h.players[0].y = y
    checkKOs(h, MAIN_STAGE)
    expect(h.players[0].stocks, `${x},${y}`).toBe(out ? 2 : 3)
  }
})

test('last stock lost -> status dead; last survivor wins', () => {
  const g = duel(0, f(26), 3)
  g.players[1].stocks = 1; g.players[1].y = MAIN_STAGE.blast.bottom + 1
  checkKOs(g, MAIN_STAGE)
  expect(g.players[1].status).toBe('dead'); expect(g.players[1].stocks).toBe(0)
  expect(g.over).toBe(false) // two players still alive
  // A dead player outside the blast zone is not KO'd again.
  checkKOs(g, MAIN_STAGE)
  expect(g.players[1].stocks).toBe(0)
  g.players[2].stocks = 1; g.players[2].x = MAIN_STAGE.blast.left - 1
  checkKOs(g, MAIN_STAGE)
  expect(g.players[2].status).toBe('dead')
  expect(g.over).toBe(true); expect(g.winner).toBe(0)
})

test('two players lose last stock on the same frame -> over, winner -1', () => {
  const g = duel()
  for (const p of g.players) { p.stocks = 1; p.y = MAIN_STAGE.blast.top - 1 }
  checkKOs(g, MAIN_STAGE)
  expect(g.players.every(p => p.status === 'dead')).toBe(true)
  expect(g.over).toBe(true); expect(g.winner).toBe(-1)
  // A respawning player still counts as alive.
  const h = duel()
  h.players[0].stocks = 1; h.players[0].x = MAIN_STAGE.blast.right + 1
  h.players[1].stocks = 2; h.players[1].x = MAIN_STAGE.blast.right + 1
  checkKOs(h, MAIN_STAGE)
  expect(h.over).toBe(true); expect(h.winner).toBe(1)
})

test('combat output is integer and survives a JSON round trip', () => {
  const g = duel()
  g.players[1].percent = 137
  startMove(g.players[0], 'smash', NEUTRAL)
  g.players[0].x = -f(8)
  for (let i = 0; i < def.moves.smash.startup; i++) advanceMove(g.players[0], def)
  resolveHits(g, CHARACTERS)
  const t = g.players[1]
  expect(t.percent).toBe(137 + def.moves.smash.hitboxes[0].damage)
  for (const v of [t.vx, t.vy, t.hitstun]) expect(Number.isInteger(v)).toBe(true)
  expect(checksum(cloneState(g))).toBe(checksum(g))
})

test('launch velocities never produce -0 (JSON round trip stays equal)', () => {
  // 90 degrees with a left-facing attacker: vx = -1 * fmul(kb, cos 90) = -0 without normalisation.
  const g = duel(f(26), 0)
  const [a, t] = g.players
  a.facing = -1
  a.status = 'attack'; a.moveId = 'test90'; a.statusFrame = 0
  const defs = { tester: { ...def, moves: { ...def.moves, test90: { startup: 0, active: 1, endlag: 0, hitboxes: [hb({ x: f(26), y: 0, w: f(30), h: f(30), angle: 90 })] } } } }
  resolveHits(g, defs)
  expect(t.status).toBe('hitstun')
  expect(Object.is(t.vx, 0)).toBe(true)
  expect(t.vy).toBeLessThan(0)
  expect(JSON.parse(JSON.stringify(g))).toEqual(g)
  // angle 0: vy = -fmul(kb, sin 0) = -0 without normalisation.
  const g2 = duel()
  const [a2, t2] = g2.players
  a2.status = 'attack'; a2.moveId = 'test0'; a2.statusFrame = 0
  const defs2 = { tester: { ...def, moves: { ...def.moves, test0: { startup: 0, active: 1, endlag: 0, hitboxes: [hb({ x: f(26), y: 0, w: f(30), h: f(30), angle: 0 })] } } } }
  resolveHits(g2, defs2)
  expect(t2.status).toBe('hitstun')
  expect(Object.is(t2.vy, 0)).toBe(true)
  expect(JSON.parse(JSON.stringify(g2))).toEqual(g2)
})

// Synthetic multi-hit move: startup 1, active frames 1..3. Box k is group k, active on frame k+1.
const mbox = (group: number, from: number, to = from, damage = 2) =>
  hb({ w: f(80), h: f(80), damage, group, activeFrom: from, activeTo: to })
function withMulti(hitboxes: HitboxDef[]): Record<string, typeof def> {
  return { tester: { ...def, moves: { ...def.moves, multi: { startup: 1, active: 3, endlag: 2, hitboxes } } } }
}
// Runs `frames` frames of 'multi' (resolve, re-pin the target, advance), starting the move first.
function runMulti(g: GameState, defs: Record<string, typeof def>, frames: number) {
  const [a, t] = g.players
  startMove(a, 'multi', NEUTRAL)
  for (let i = 0; i < frames; i++) {
    resolveHits(g, defs)
    t.x = f(26); t.y = 0; t.vx = 0; t.vy = 0
    advanceMove(a, defs.tester)
  }
}

test('hitKey: group 0 is the target id; distinct for targets 0..3 x groups 0..7', () => {
  expect(hitKey(3, 0)).toBe(3)
  const keys = new Set<number>(); for (let t = 0; t < 4; t++) for (let g = 0; g < 8; g++) keys.add(hitKey(t, g))
  expect(keys.size).toBe(32)
})

test('multi-hit: one box per group lands once per group', () => {
  const g = duel()
  const [a, t] = g.players
  runMulti(g, withMulti([mbox(0, 1), mbox(1, 2), mbox(2, 3)]), 4)
  expect(t.percent).toBe(6); expect([...a.hitIds].sort((x, y) => x - y)).toEqual([hitKey(1, 0), hitKey(1, 1), hitKey(1, 2)])
})

test('two boxes of the same group never hit one target twice in a move use, even on different frames', () => {
  const g = duel()
  runMulti(g, withMulti([mbox(1, 1), mbox(1, 3)]), 4)
  expect(g.players[1].percent).toBe(2)
})

test('two groups overlapping on the same frame land one hit that frame (first listed), the other next frame', () => {
  const g = duel()
  const defs = withMulti([mbox(0, 1, 2, 3), mbox(1, 1, 2, 5)])
  runMulti(g, defs, 2) // frames 0 and 1
  expect(g.players[1].percent).toBe(3)
  resolveHits(g, defs) // frame 2
  expect(g.players[1].percent).toBe(8)
})

test('hit keys never carry into the next move use (multi-hit re-hit across moves)', () => {
  const g = duel()
  const [a, t] = g.players
  const defs = withMulti([mbox(0, 1), mbox(1, 2), mbox(2, 3)])
  runMulti(g, defs, 6) // whole move: 1 + 3 + 2 frames
  expect(a.status).not.toBe('attack'); expect(a.hitIds).toEqual([])
  runMulti(g, defs, 4)
  expect(t.percent).toBe(12)
})

test('hb stores damage in tenths of a percent', async () => {
  const { hb: build } = await import('../src/characters/build')
  expect(build(0, 0, 1, 1, 1.7, 0, 0, 0, 0, 0, 0).damage).toBe(17)
})

test('knockback reads percent in tenths', () => {
  const h = hb()
  expect(knockback(1000, 100, h)).toBe(h.baseKb + h.kbGrowth) // 100.0% at weight 100
})

test('a 2.5% hit adds 25 tenths and costs 640 shield units', () => {
  const g = duel()
  const box = hb({ x: f(26), w: f(30), h: f(30), damage: 25 })
  const defs = { tester: { ...def, moves: { ...def.moves, t: { startup: 0, active: 1, endlag: 0, hitboxes: [box] } } } }
  startMove(g.players[0], 't', NEUTRAL)
  resolveHits(g, defs)
  expect(g.players[1].percent).toBe(25)
  const s = duel()
  s.players[1].status = 'shield'
  const before = s.players[1].shield
  startMove(s.players[0], 't', NEUTRAL)
  resolveHits(s, defs)
  expect(before - s.players[1].shield).toBe(640)
})
