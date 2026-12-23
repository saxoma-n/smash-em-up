import { describe, expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { toFixed } from '../src/sim/fixed'
import { advanceMove, startMove } from '../src/sim/moves'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { MARCO_DOC } from './fixtures/marco-doc'
import { defsWith, SHOOTER } from './fixtures/synth'
import { measureOosFrame, measureShieldAdvantage } from './helpers/advantage'

const M = CHARACTERS.marco
const T = CHARACTERS.tester
const f = toFixed
const px = (v: number) => v / 256
const key = (h: { from: number; to: number; damage: number }) => `${h.from}-${h.to}:${h.damage}`

// Builder hits beyond the transcribed rows: dtilt's outer bury impact (13-14) next to the inner hit, and the
// up special's apex launcher (the doc gives no frame; placed on the last frame). Pull boxes with no damage
// (the vacuum's suction) are not doc hits.
const EXTRA: Record<string, string[]> = { dtilt: ['13-14:115'], uspecial: ['167-167:40'] }

describe('marco matches the doc table', () => {
  for (const [id, doc] of Object.entries(MARCO_DOC)) {
    if (id === 'nspecialVacuum') continue // the vacuum is nspecial's hold loop (own test below)
    test(id, () => {
      const m = M.moves[id]
      expect(m, id).toBeDefined()
      expect(m.startup + m.active + m.endlag, `${id} total`).toBe(doc.total)
      const got = m.hitboxes.filter(h => h.damage > 0).map(h => key({ from: h.activeFrom + 1, to: h.activeTo + 1, damage: h.damage })).sort()
      expect(got, `${id} hits`).toEqual([...doc.hits.map(key), ...(EXTRA[id] ?? [])].sort())
      if (doc.landingLag !== undefined) expect(m.landingLag, `${id} landing lag`).toBe(doc.landingLag)
      if (doc.adv !== undefined && doc.landingLag === undefined) expect(measureShieldAdvantage(M, id), `${id} shield advantage`).toBe(doc.adv)
      if (doc.adv !== undefined && doc.landingLag !== undefined) for (const h of m.hitboxes) expect(h.shieldstun! - doc.landingLag, `${id} aerial advantage`).toBe(doc.adv)
    })
  }
})

test('Carb Armor: 36.0% pool on ftilt 5-15, dsmash 6-23, dash attack 7-18, nair 7-25, side special 9-25 and the up special ascent', () => {
  expect(M.stats.armor).toEqual({ max: 360, regenDelay: 90, regenRate: 1, breakStun: 120 })
  const doc = (id: string) => { const a = M.moves[id].armor!; return [a.from + 1, a.to + 1] }
  expect(doc('ftilt')).toEqual([5, 15])
  expect(doc('dsmash')).toEqual([6, 23])
  expect(doc('dashattack')).toEqual([7, 18])
  expect(doc('nair')).toEqual([7, 25])
  expect(doc('sspecial')).toEqual([9, 25])
  const up = M.moves.uspecial
  expect(up.armor!.from).toBe(up.motion![0].frame) // armor from the first rising frame...
  expect(up.armor!.to).toBe(up.motion![1].frame - 1) // ...to the apex
  expect(Object.keys(M.moves).filter(id => M.moves[id].armor).sort()).toEqual(['dashattack', 'dsmash', 'ftilt', 'nair', 'sspecial', 'uspecial'])
})

// A tester (player 0) with a jab on its active frame hits Marco (player 1, facing it) at statusFrame `frame` of `move`.
function duel(move: string, frame: number, behind = false): GameState {
  const g = createGame(['tester', 'marco'], 3, 1, { training: true })
  const [a, t] = g.players
  g.players.forEach(p => { p.y = 0; p.grounded = true; p.onPlatform = 0; p.jumpsLeft = 2; p.status = 'idle' })
  a.x = 0; a.facing = 1; t.x = f(30); t.facing = behind ? 1 : -1
  startMove(t, move, NEUTRAL, M); t.statusFrame = frame
  startMove(a, 'jab', NEUTRAL, T)
  for (let i = 0; i < T.moves.jab.startup - 1; i++) advanceMove(a, T)
  return g
}
const stepN = (g: GameState, n: number) => { let s = g; for (let i = 0; i < n; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE); return s }

test('a hit inside an armor window comes out of the pool with no launch; outside it launches', () => {
  const jab = T.moves.jab.hitboxes[0].damage
  const inside = stepN(duel('ftilt', 6), 1).players[1]
  expect([inside.status, inside.moveId, inside.percent, inside.armorHp]).toEqual(['attack', 'ftilt', jab, 360 - jab])
  const outside = stepN(duel('ftilt', 15), 1).players[1]
  expect(outside.status).toBe('hitstun')
})

test('Marinara Counter: a melee hit from the front on frames 5-26 deals 1.5x (min 12.0%) back and starts the belly bump', () => {
  for (const frame of [3, 24]) { // statusFrame: the hit lands one frame later (doc 5 and 26)
    const s = stepN(duel('dspecial', frame), 1)
    const [a, t] = s.players
    expect(t.percent, `frame ${frame}`).toBe(0)
    expect(a.percent).toBe(Math.max(120, Math.floor((T.moves.jab.hitboxes[0].damage * 384) / 256)))
    expect(t.moveId).toBe('dspecialCounter')
    expect(s.events.some(e => e.kind === 'counter')).toBe(true)
  }
  expect(stepN(duel('dspecial', 2), 1).players[1].percent).toBeGreaterThan(0) // frame 4: too early
  expect(stepN(duel('dspecial', 25), 1).players[1].percent).toBeGreaterThan(0) // frame 27: too late
  expect(stepN(duel('dspecial', 10, true), 1).players[1].percent).toBeGreaterThan(0) // from behind
  const big = M.moves.dspecial.counter!
  expect([big.mul, big.min]).toEqual([384, 120])
})

test('the counter also reflects projectiles in front at 1.4x damage and 1.5x speed', () => {
  const defs = defsWith(SHOOTER)
  const g = createGame(['marco', 'shooter'], 3, 1, { defs, training: true })
  const [m, sh] = g.players
  g.players.forEach(p => { p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle' })
  m.x = 0; m.facing = 1; sh.x = f(200); sh.facing = -1
  startMove(m, 'dspecial', NEUTRAL, M)
  g.projectiles.push({ owner: 1, charId: 'shooter', kind: 0, x: f(50), y: f(-26), vx: -f(4), vy: 0, facing: -1, life: 60, dmgScale: 256, reflected: 0, power: 0, age: 0, hits: [] })
  let s = g
  for (let i = 0; i < 12 && s.projectiles[0]?.owner !== 0; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, defs)
  const pr = s.projectiles[0]
  expect(pr.owner).toBe(0)
  expect(pr.dmgScale).toBe(358)
  expect(pr.vx).toBe(Math.floor((f(4) * 384) / 256))
  expect(M.moves.dspecial.reflect!.x - M.moves.dspecial.reflect!.w / 2).toBeGreaterThanOrEqual(0) // strictly in front
})

function idle(dx = 250): GameState {
  const g = createGame(['marco', 'tester'], 3, 1, { training: true })
  g.players.forEach((p, i) => { p.x = i === 0 ? 0 : f(dx); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle'; p.facing = i === 0 ? 1 : -1 })
  return g
}
function run(g: GameState, n: number, script: (i: number) => FrameInput = () => NEUTRAL, p1: (i: number) => FrameInput = () => NEUTRAL): GameState[] {
  const out: GameState[] = []
  let s = g, prev: FrameInput[] = [NEUTRAL, NEUTRAL]
  for (let i = 0; i < n; i++) {
    const inp = [script(i), p1(i)]
    s = step(s, inp, prev, MAIN_STAGE)
    prev = inp
    out.push(s)
  }
  return out
}
const btn = (b: number): FrameInput => ({ buttons: b, sx: 0, sy: 0 })
const SP = btn(BTN.SPECIAL)
const attacking = (ss: GameState[]) => ss.filter(s => s.players[0].status === 'attack').length

test('meatball: fires on frame 30, 61 frames on a tap, 13.0%, ~95 active frames, slow, bounces on the floor', () => {
  const ss = run(idle(), 120, i => (i === 0 ? SP : NEUTRAL))
  expect(ss.findIndex(s => s.projectiles.length > 0) + 1).toBe(30)
  expect(attacking(ss)).toBe(61)
  const pd = M.projectiles![M.moves.nspecial.spawn!.kind]
  expect(pd.damage).toBe(130)
  expect(pd.life).toBe(96)
  expect(pd.vx).toBeLessThan(2 * M.stats.runSpeed)
  const g = idle(); g.players[1].x = f(-300)
  const alive = run(g, 200, i => (i === 0 ? SP : NEUTRAL))
  expect(alive.filter(s => s.projectiles.length > 0)).toHaveLength(95)
  const vys = alive.map(s => s.projectiles[0]?.vy ?? 0)
  expect(vys.some((v, i) => i > 0 && vys[i - 1] > 0 && v < 0)).toBe(true) // bounced
  expect(vys.findIndex((v, i) => i > 0 && vys[i - 1] > 0 && v < 0)).toBeGreaterThan(50) // near the end of its arc
})

test('vacuum: holding SPECIAL opens the suction on frame 45, catches a foe in front and spits 16.0% forward, up or back', () => {
  for (const [dir, angle] of [[0, 30], [BTN.UP, 85], [BTN.LEFT, 150]] as const) {
    const g = idle(110)
    const ss = run(g, 140, i => btn(BTN.SPECIAL | (i > 50 ? dir : 0)))
    const caught = ss.findIndex(s => s.players[1].status === 'held')
    expect(caught + 1, `dir ${dir}`).toBeGreaterThanOrEqual(45)
    expect(ss[caught].players[0].moveId).toBe('nspecialSpit')
    const ev = ss.flatMap(s => s.events).find(e => e.kind === 'hit' && e.target === 1 && e.damage === 160)
    expect(ev, `dir ${dir}`).toBeDefined()
    expect(ev!.angle).toBe(angle)
  }
  // Before frame 45 nothing is sucked in, and a tap never opens it.
  const early = run(idle(60), 44, () => SP)
  expect(early.some(s => s.players[1].status === 'held' || s.events.some(e => e.target === 1 && e.damage === 0))).toBe(false)
  expect(run(idle(60), 80, i => (i === 0 ? SP : NEUTRAL)).some(s => s.players[1].status === 'held')).toBe(false)
  // Strictly in front of the nozzle: nothing behind or overhead.
  for (const h of M.moves.nspecial.hitboxes) expect(px(h.x - h.w / 2)).toBeGreaterThanOrEqual(0)
  const lk = M.moves.nspecial.lock!
  expect(lk.x - lk.w / 2).toBeGreaterThanOrEqual(0)
})

test('vacuum: held SPECIAL sucks an earlier meatball back in and re-fires it by stick, once (not the one it just fired)', () => {
  const g = idle(); g.players[1].x = f(-300)
  const m = g.players[0]
  const kind = M.moves.nspecial.spawn!.kind
  // An earlier meatball, 40 frames old, sitting in front of the nozzle.
  g.projectiles.push({ owner: 0, charId: 'marco', kind, x: m.x + m.facing * f(50), y: m.y - f(28), vx: 0, vy: 0, facing: m.facing, life: 60, dmgScale: 256, reflected: 0, power: 0, age: 40, hits: [] })
  const ss = run(g, 80, i => btn(BTN.SPECIAL | (i > 40 ? BTN.UP : 0)))
  const old = (s: (typeof ss)[0]) => s.projectiles.find(p => p.age >= 40 + 1 && p.reflected === 1)
  const k = ss.findIndex(s => old(s) !== undefined)
  expect(k + 1).toBeGreaterThanOrEqual(45)
  const pr = old(ss[k])!
  expect(pr.owner).toBe(0)
  expect(pr.vy).toBeLessThan(0) // up held: 90 degrees
  expect(pr.dmgScale).toBe(384)
  // The meatball this nspecial fired itself is never captured.
  expect(ss.every(s => s.projectiles.every(p => p.age >= 40 || p.reflected === 0))).toBe(true)
})

test('hat: spawns on frame 26, reaches ~400 px, returns and is caught with a 6-frame catch', () => {
  const ss = run(idle(), 200, i => (i === 0 ? btn(BTN.SPECIAL | BTN.RIGHT) : NEUTRAL))
  expect(ss[0].players[0].moveId).toBe('sspecial')
  expect(ss.findIndex(s => s.projectiles.length > 0) + 1).toBe(26)
  expect(ss[25].players[0].hatOff).toBe(1)
  const far = Math.max(...ss.map(s => px(s.projectiles[0]?.x ?? 0)))
  expect(far).toBeGreaterThanOrEqual(360)
  expect(far).toBeLessThanOrEqual(440)
  const back = ss.findIndex((s, i) => i > 30 && s.projectiles.length === 0)
  expect(back).toBeGreaterThan(0)
  expect(ss[back].players[0].hatOff).toBe(0)
  expect(ss[back].players[0].status).toBe('landing')
  expect(ss[back].players[0].lag).toBe(6)
  const pd = M.projectiles![M.moves.sspecial.spawn!.kind]
  expect(pd.damage).toBe(110)
  expect(pd.boomerang!.returnHit.damage).toBe(90)
  expect(pd.boomerang!.returnHit.angle).toBeGreaterThan(45) // angled up
})

test('hat: side special is unavailable while the hat is out; hit while it flies, the hat drops and must be walked over', () => {
  const ss = run(idle(), 80, i => (i === 0 || i === 70 ? btn(BTN.SPECIAL | BTN.RIGHT) : NEUTRAL))
  expect(ss[69].players[0].hatOff).toBe(1)
  expect(ss[70].players[0].moveId).toBeNull() // hat out: nothing starts
  const g = ss[30]
  const t = g.players[1]
  t.x = f(30); t.facing = -1
  startMove(t, 'jab', NEUTRAL, T)
  const after = run(g, 40)
  const hit = after.findIndex(s => s.players[0].hatOff === 2)
  expect(hit).toBeGreaterThanOrEqual(0)
  expect(after[hit].items.some(it => it.kind === 'hat')).toBe(true)
})

test('down tilt: the outer impact buries a grounded foe long enough for a guaranteed up tilt', () => {
  const g = idle(48) // inside the outer impact (the inner box is listed second, so the outer one wins)
  const DOWN = btn(BTN.DOWN), UP = btn(BTN.UP)
  // dtilt, then up tilt pressed on every frame after (the first actionable frame takes it).
  const ss = run(g, 80, i => (i === 0 ? DOWN : i === 1 ? btn(BTN.DOWN | BTN.ATTACK) : i < 6 ? DOWN : i % 2 ? UP : btn(BTN.UP | BTN.ATTACK)))
  expect(ss[1].players[0].moveId).toBe('dtilt')
  const buried = ss.findIndex(s => s.players[1].status === 'buried')
  expect(buried).toBeGreaterThan(0)
  const ut = ss.findIndex(s => s.events.some(e => e.kind === 'hit' && e.target === 1 && (e.damage === 125 || e.damage === 85)))
  expect(ut).toBeGreaterThan(buried)
  expect(ss.slice(buried, ut).every(s => s.players[1].status === 'buried')).toBe(true)
  // Marco's first actionable frame: the buffered up tilt starts on it.
  const free = ss.findIndex((s, i) => i > buried && s.players[0].moveId === 'utilt')
  expect(ss[free].players[1].buried).toBeGreaterThanOrEqual(M.moves.utilt.startup + 10)
})

test('up smash comes out of shield on frame 6', () => {
  expect(measureOosFrame(M, 'usmash')).toBe(6)
})

test('forward smash reaches ~2.5 character lengths, strictly in front; ftilt ~2', () => {
  const reach = (id: string) => Math.max(...M.moves[id].hitboxes.map(h => px(h.x + h.w / 2)))
  expect(reach('fsmash')).toBeGreaterThanOrEqual(85); expect(reach('fsmash')).toBeLessThanOrEqual(95)
  expect(reach('ftilt')).toBeGreaterThanOrEqual(68); expect(reach('ftilt')).toBeLessThanOrEqual(76)
  for (const id of ['fsmash', 'ftilt', 'dtilt', 'fair']) for (const h of M.moves[id].hitboxes) expect(px(h.x - h.w / 2), id).toBeGreaterThanOrEqual(0)
})

test('down smash shockwaves reach ~2 character lengths past the body on each side', () => {
  const [, a, b] = M.moves.dsmash.hitboxes
  expect(px(a.x + a.w / 2)).toBeGreaterThanOrEqual(22 + 64)
  expect(px(b.x - b.w / 2)).toBeLessThanOrEqual(-22 - 64)
})

test('up special: rises with drift from frame 8, rotor above the head every 7 frames, 4.0% at the apex, landing lag 18', () => {
  const g = idle()
  const ss = run(g, 200, i => (i === 0 ? btn(BTN.SPECIAL | BTN.UP) : i > 20 && i < 40 ? btn(BTN.RIGHT) : NEUTRAL))
  expect(ss[0].players[0].moveId).toBe('uspecial')
  expect(ss[6].players[0].y).toBe(0)
  expect(ss[10].players[0].y).toBeLessThan(0)
  expect(ss[45].players[0].x).toBeGreaterThan(0) // drifted right
  expect(ss[150].players[0].y).toBeLessThan(f(-140))
  const rotor = M.moves.uspecial.hitboxes[0]
  expect(rotor.rehit).toBe(7)
  expect(px(rotor.y + rotor.h / 2)).toBeLessThanOrEqual(-28) // above the head, nothing underneath
  expect(M.moves.uspecial.landingLag).toBe(18)
  // A foe held above him takes the rotor every 7 frames.
  const g2 = idle()
  let s = g2, ticks = 0
  startMove(s.players[0], 'uspecial', NEUTRAL, M)
  for (let i = 0; i < 60; i++) {
    if (ticks === 0) { const vv = s.players[1]; vv.x = s.players[0].x; vv.y = s.players[0].y - f(60); vv.vy = 0; vv.grounded = false; vv.onPlatform = -1; vv.status = 'fall' }
    s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
    ticks += s.events.filter(e => e.kind === 'hit' && e.target === 1 && e.damage === 20).length
  }
  expect(ticks).toBeGreaterThanOrEqual(5)
})
