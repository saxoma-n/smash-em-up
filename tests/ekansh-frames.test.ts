import { describe, expect, test } from 'vitest'
import { advStun, dhb, docMove } from '../src/characters/build'
import { CHARACTERS } from '../src/characters'
import { toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { startMove } from '../src/sim/moves'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { EKANSH_DOC } from './fixtures/ekansh-doc'
import { measureOosFrame, measureShieldAdvantage } from './helpers/advantage'
import { onGround, runFrames } from './helpers/duel'
import { hitlagFor } from '../src/sim/combat'

const E = CHARACTERS.ekansh
const f = toFixed
const px = (v: number) => v / 256

test('docMove, dhb and advStun convert doc numbers', () => {
  expect(docMove(77, 17, 40)).toEqual({ startup: 16, active: 24, endlag: 37 })
  expect(dhb(0, 0, 1, 1, 1.8, 0, 0, 0, 0, 17, 17).activeFrom).toBe(16)
  expect(dhb(0, 0, 1, 1, 1.8, 0, 0, 0, 0, 17, 17).activeTo).toBe(16)
  expect(dhb(0, 0, 1, 1, 1.8, 0, 0, 0, 0, 17, 17, 2, { pull: true }).pull).toBe(true)
  expect(advStun(-31, 77, 40)).toBe(6)
})

describe('ekansh matches the doc table', () => {
  for (const [id, doc] of Object.entries(EKANSH_DOC)) {
    test(id, () => {
      const m = E.moves[id]
      expect(m, id).toBeDefined()
      expect(m.startup + m.active + m.endlag, `${id} total`).toBe(doc.total)
      const key = (h: { from: number; to: number; damage: number }) => `${h.from}-${h.to}:${h.damage}`
      const got = m.hitboxes.map(h => key({ from: h.activeFrom + 1, to: h.activeTo + 1, damage: h.damage })).sort()
      expect(got, `${id} hits`).toEqual(doc.hits.map(key).sort())
      if (doc.adv !== undefined && doc.landingLag === undefined) expect(measureShieldAdvantage(E, id), `${id} shield advantage`).toBe(doc.adv)
      if (doc.adv !== undefined && doc.landingLag !== undefined) {
        expect(m.landingLag, `${id} landing lag`).toBe(doc.landingLag)
        for (const h of m.hitboxes) expect(h.shieldstun! - doc.landingLag, `${id} aerial advantage`).toBe(doc.adv)
      }
    })
  }
})

function idle(): GameState {
  const g = createGame(['ekansh', 'tester'], 3, 1, { training: true })
  g.players.forEach((p, i) => { p.x = i === 0 ? 0 : f(250); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle'; p.facing = 1 })
  return g
}
function run(g: GameState, n: number, script: Record<number, FrameInput>): GameState[] {
  const out: GameState[] = []
  let s = g, prev: FrameInput = NEUTRAL
  for (let i = 0; i < n; i++) {
    const inp = script[i] ?? NEUTRAL
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE)
    prev = inp
    out.push(s)
  }
  return out
}
const ATK: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: 0 }

test('jab chains jab -> jab2 -> jab3 with ATTACK presses', () => {
  const ss = run(idle(), 30, { 0: ATK, 8: ATK, 16: ATK })
  expect(ss[0].players[0].moveId).toBe('jab')
  expect(ss[8].players[0].moveId).toBe('jab2')
  expect(ss[16].players[0].moveId).toBe('jab3')
})

test('ftilt reaches about 2.5 character lengths and hits strictly in front', () => {
  const half = px(E.stats.height) / 2
  for (const h of E.moves.ftilt.hitboxes) {
    expect(px(h.x + h.w / 2)).toBeGreaterThanOrEqual(85)
    expect(px(h.x + h.w / 2)).toBeLessThanOrEqual(95)
    expect(px(h.x - h.w / 2)).toBeGreaterThanOrEqual(0)
    expect(px(h.y + h.h / 2)).toBeGreaterThan(-half) // never entirely above the head
  }
})

test('dtilt reaches a ledge-hanging opponent', () => {
  const g = createGame(['ekansh', 'tester'], 3, 1, { training: true })
  const edge = MAIN_STAGE.platforms[0].x2
  const [e, t] = g.players
  e.x = edge - f(10); e.y = 0; e.grounded = true; e.onPlatform = 0; e.status = 'idle'; e.facing = 1
  t.x = edge + (CHARACTERS.tester.stats.width >> 1); t.y = CHARACTERS.tester.stats.height; t.grounded = false; t.onPlatform = -1
  t.status = 'ledge'; t.statusFrame = 40; t.facing = -1 // past the hang invulnerability
  const DOWN: FrameInput = { buttons: BTN.DOWN, sx: 0, sy: 0 } // held first, so ATTACK reads as a tilt, not a flick
  const ss = run(g, 15, { 0: DOWN, 1: { buttons: BTN.ATTACK | BTN.DOWN, sx: 0, sy: 0 }, 2: DOWN, 3: DOWN, 4: DOWN })
  expect(ss[1].players[0].moveId).toBe('dtilt')
  expect(ss.some(s => s.events.some(ev => ev.kind === 'hit' && ev.target === 1))).toBe(true)
})

test('dash attack is bigger on frames 10-11 than on 12-14', () => {
  const [big, small] = [...E.moves.dashattack.hitboxes].sort((a, b) => a.activeFrom - b.activeFrom)
  expect(big.w * big.h).toBeGreaterThan(small.w * small.h)
})

test('stats: 34 x 56 hurtbox', () => {
  expect(E.stats.width).toBe(f(34))
  expect(E.stats.height).toBe(f(56))
})

const total = (id: string) => E.moves[id].hitboxes.reduce((n, h) => n + h.damage, 0)
const boxTop = (h: { y: number; h: number }) => px(h.y - h.h / 2)
const aboveFeet = (yRel: number) => px(E.stats.height) / 2 - yRel // px above the feet of a point yRel from the centre

test('smash totals: fsmash 22.8%, usmash 17.5%', () => {
  expect(total('fsmash')).toBe(228)
  expect(total('usmash')).toBe(175)
})

test('usmash ticks freeze 7 frames each; the finisher uses the formula', () => {
  const hs = [...E.moves.usmash.hitboxes].sort((a, b) => a.activeFrom - b.activeFrom)
  expect(hs.slice(0, 4).map(h => h.hitlag)).toEqual([7, 7, 7, 7])
  expect(hs[4].hitlag).toBeUndefined()
})

test('a clean usmash at 0% leaves Ekansh actionable before the target', () => {
  const g = onGround(CHARACTERS, ['ekansh', 'marco'], [0, 30])
  const ss = runFrames(g, CHARACTERS, 120, (i, k) => (i === 0 && k === 0 ? { buttons: BTN.C_UP, sx: 0, sy: 0 } : NEUTRAL))
  const fin = ss.findIndex(s => s.events.some(e => e.kind === 'hit' && e.damage === 70))
  expect(fin).toBeGreaterThan(0)
  const ekansh = ss.findIndex((s, i) => i > fin && s.players[0].status !== 'attack')
  const marco = ss.findIndex((s, i) => i > fin && s.players[1].status !== 'hitstun')
  expect(ekansh).toBeGreaterThan(0)
  expect(ekansh).toBeLessThanOrEqual(marco)
})

test('fsmash: the six ticks pull and the finisher launches', () => {
  const hs = [...E.moves.fsmash.hitboxes].sort((a, b) => a.activeFrom - b.activeFrom)
  expect(hs.slice(0, 6).every(h => h.pull === true)).toBe(true)
  expect(hs[6].pull).toBeUndefined()
})

test('fsmash reaches 3.5 to 4 character lengths', () => {
  for (const h of E.moves.fsmash.hitboxes) {
    expect(px(h.x + h.w / 2)).toBeGreaterThanOrEqual(126)
    expect(px(h.x + h.w / 2)).toBeLessThanOrEqual(144)
  }
})

test('the fsmash beam passes over a 30 px-tall grounded target', () => {
  for (const h of E.moves.fsmash.hitboxes) expect(aboveFeet(px(h.y + h.h / 2))).toBeGreaterThan(30)
})

test('usmash is an overhead arc sweeping front to back, highest on its third burst', () => {
  const hs = [...E.moves.usmash.hitboxes].sort((a, b) => a.activeFrom - b.activeFrom)
  for (let i = 1; i < 5; i++) expect(hs[i].x, `burst ${i + 1}`).toBeLessThan(hs[i - 1].x) // front -> back
  expect(hs[0].x).toBeGreaterThan(0)
  expect(hs[4].x).toBeLessThan(0)
  const top = hs.map(boxTop)
  expect(Math.min(...top)).toBe(top[2]) // the middle burst reaches highest
  // An even arc, not a spike: every burst centre is the same distance from the arc's centre.
  const radii = (oy: number) => hs.map(h => Math.hypot(px(h.x), px(h.y) - oy))
  const best = [...Array(81).keys()].map(i => -40 + i).map(oy => radii(oy)).reduce((a, b) => (Math.max(...b) - Math.min(...b) < Math.max(...a) - Math.min(...a) ? b : a))
  expect(Math.max(...best) - Math.min(...best)).toBeLessThanOrEqual(3)
  expect(hs.slice(0, 4).every(h => h.pull === true)).toBe(true)
  expect(hs[4].angle).toBe(90) // the pop launches straight up from the end of the arc
  expect(hs[4].pull).toBeUndefined()
})

test("usmash's third burst hits an opponent standing on the platform above", () => {
  const plat = MAIN_STAGE.platforms[2] // soft side platform, 100 px up
  const g = createGame(['ekansh', 'tester'], 3, 1, { training: true })
  const [e, t] = g.players
  const mid = (plat.x1 + plat.x2) >> 1
  e.x = mid; e.y = 0; e.grounded = true; e.onPlatform = 0; e.status = 'idle'; e.facing = 1
  t.x = mid; t.y = plat.y; t.grounded = true; t.onPlatform = plat.id; t.status = 'idle'
  startMove(e, 'usmash', NEUTRAL, E)
  let s = g
  const hitFrames: number[] = []
  for (let i = 0; i < 40; i++) {
    s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
    if (s.events.some(ev => ev.kind === 'hit' && ev.target === 1)) hitFrames.push(s.players[0].statusFrame)
  }
  expect(hitFrames).toContain(18) // the third burst (doc frame 19) reaches the platform
})

test('dsmash front hit is in front, back hit is behind', () => {
  const [front, back] = [...E.moves.dsmash.hitboxes].sort((a, b) => a.activeFrom - b.activeFrom)
  expect(px(front.x - front.w / 2)).toBeGreaterThanOrEqual(0)
  expect(px(back.x + back.w / 2)).toBeLessThanOrEqual(0)
})

test('dsmash advantage: -35 with the dummy in front, -19 with it behind', () => {
  expect(measureShieldAdvantage(E, 'dsmash')).toBe(-35)
  expect(measureShieldAdvantage(E, 'dsmash', { dx: -26 })).toBe(-19)
})

test('usmash out of shield is frame 11', () => {
  expect(measureOosFrame(E, 'usmash')).toBe(11)
})

test('uair totals 13.0%', () => {
  expect(total('uair')).toBe(130)
})

test('nair covers front, overhead, behind and under in that order', () => {
  const [front, over, behind, under] = [...E.moves.nair.hitboxes].sort((a, b) => a.activeFrom - b.activeFrom)
  expect(front.x).toBeGreaterThan(0)
  expect(over.y).toBeLessThan(-f(20))
  expect(behind.x).toBeLessThan(0)
  expect(under.y).toBeGreaterThan(f(20))
})

test('nair out of shield is frame 11 and bair is frame 12', () => {
  expect(measureOosFrame(E, 'nair')).toBe(11)
  expect(measureOosFrame(E, 'bair')).toBe(12)
})

test('fair: the spark spawns on doc frame 12, lives 9 frames, deals 8.0 for 5 frames then 6.0, and pushes Ekansh back', () => {
  const g = idle()
  const p = g.players[0]
  p.y = f(-300); p.grounded = false; p.onPlatform = -1; p.status = 'fall'
  const ss = run(g, 20, { 0: { buttons: BTN.ATTACK | BTN.RIGHT, sx: 0, sy: 0 } })
  expect(ss[0].players[0].moveId).toBe('fair')
  expect(ss.findIndex(s => s.projectiles.length > 0) + 1).toBe(12)
  expect(ss[11].players[0].vx).toBeLessThan(0)
  const pd = E.projectiles![E.moves.fair.spawn!.kind]
  expect(pd.life).toBe(10) // 9 active frames (life counts down before hits)
  expect(pd.damage).toBe(80)
  expect(pd.decay).toEqual({ after: 5, damage: 60 })
  expect(pd.shieldstun! - EKANSH_DOC.fair.landingLag!).toBe(EKANSH_DOC.fair.adv)
})

test('uair is a tall narrow column straight up, like the forward smash beam turned upward', () => {
  for (const h of E.moves.uair.hitboxes) {
    expect(h.x).toBe(0)
    expect(px(h.w)).toBeLessThanOrEqual(30)
    expect(px(h.h)).toBeGreaterThanOrEqual(100)
  }
})

test('uair hits strictly overhead', () => {
  for (const h of E.moves.uair.hitboxes) expect(px(h.y + h.h / 2)).toBeLessThan(-px(E.stats.height) / 2 + 8)
})

test('dair tip spikes straight down', () => {
  const hs = E.moves.dair.hitboxes
  expect(hs[0].angle).toBe(270)
  for (const h of hs) expect(hs[0].y).toBeGreaterThanOrEqual(h.y)
})

const SP: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
const spawnAt = (ss: GameState[]) => ss.findIndex(s => s.projectiles.some(pr => pr.owner === 0)) + 1 // doc frame
const air = (y = -300) => {
  const g = idle(); const p = g.players[0]
  p.y = f(y); p.grounded = false; p.onPlatform = -1; p.status = 'fall'; p.jumpsLeft = 1
  return g
}

test('Compile Blast: charging starts on doc frame 13, full after 132 frames, shield cancel 4, stored fire on frame 3, immediate fire on frame 15, move 39 frames, shot lives 60 frames', () => {
  const charge = run(idle(), 150, { 0: SP })
  expect(charge[11].players[0].storedCharge).toBe(0)
  expect(charge[12].players[0].storedCharge).toBe(1)
  expect(charge[143].players[0].storedCharge).toBe(132)
  expect(charge[143].players[0].status).toBe('idle')
  expect(spawnAt(run(idle(), 20, { 0: SP, 12: SP }))).toBe(15)
  const cancel = run(idle(), 50, { 0: SP, 40: { buttons: BTN.SHIELD, sx: 0, sy: 0 } })
  expect(cancel[43].players[0].status).toBe('landing')
  expect(cancel[44].players[0].status).toBe('idle')
  const full = idle(); full.players[0].storedCharge = 132
  expect(spawnAt(run(full, 10, { 0: SP }))).toBe(3)
  const m = E.moves.nspecialFire
  expect(m.startup + m.active + m.endlag).toBe(39)
  expect(E.projectiles![m.spawn!.kind].life).toBe(61) // 60 active frames
})

test('the shot grows from a 4.0% ping to a 26.0% beam from above the head to the knees', () => {
  const pd = E.projectiles![E.moves.nspecialFire.spawn!.kind]
  expect(pd.damage).toBe(40)
  expect(pd.full!.damage).toBe(260)
  const y = px(E.moves.nspecialFire.spawn!.y)
  expect(y - px(pd.full!.h) / 2).toBeLessThan(-px(E.stats.height) / 2) // above the head
  expect(y + px(pd.full!.h) / 2).toBeGreaterThanOrEqual(10) // down to the knees
})

test('the blast fires strictly in front', () => {
  expect(E.moves.nspecialFire.spawn!.x).toBeGreaterThan(0)
  let s = idle(); s.players[0].storedCharge = 132
  const t = s.players[1]
  let prev: FrameInput = NEUTRAL
  for (let i = 0; i < 40; i++) {
    t.x = 0; t.y = f(-70); t.vy = 0; t.grounded = false; t.onPlatform = -1; t.status = 'fall' // pinned right above Ekansh
    const inp = i === 0 ? SP : NEUTRAL
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE)
    prev = inp
    expect(s.events.some(e => e.kind === 'hit' && e.target === 1)).toBe(false)
  }
})

test('homing packet: fires on doc frame 27, 46-frame move, 7.5%, lives 95 frames, follows a target height, slower than his run', () => {
  const R: FrameInput = { buttons: BTN.RIGHT, sx: 0, sy: 0 }
  const g = idle()
  const ss = run(g, 60, { 0: R, 1: { buttons: BTN.SPECIAL | BTN.RIGHT, sx: 0, sy: 0 } })
  expect(ss[1].players[0].moveId).toBe('sspecial')
  expect(spawnAt(ss) - 1).toBe(27) // pressed on doc frame 2
  const pd = E.projectiles![E.moves.sspecial.spawn!.kind]
  expect(pd.damage).toBe(75)
  expect(pd.life).toBe(96)
  expect(pd.homing).toBeDefined()
  expect(pd.vx).toBeLessThan(E.stats.runSpeed)
  // Follows height: a target 100 px up draws the packet upward.
  let s = idle(); const t = s.players[1]
  s.projectiles.push({ owner: 0, charId: 'ekansh', kind: E.moves.sspecial.spawn!.kind, x: f(20), y: f(-34), vx: pd.vx, vy: 0, facing: 1, life: 95, dmgScale: 256, reflected: 0, power: 0, age: 0, hits: [] })
  for (let i = 0; i < 30; i++) {
    t.x = f(200); t.y = f(-100); t.vy = 0; t.grounded = false; t.onPlatform = -1; t.status = 'fall'
    s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
  }
  expect(s.projectiles[0].y).toBeLessThan(f(-34))
})

test('overclocked payload: doc frame 23, 49 frames, 14.5%, lives 71 frames, flies straight and fast', () => {
  const ss = run(idle(), 30, { 0: { buttons: BTN.SPECIAL | BTN.RIGHT, sx: 0, sy: 0 } })
  expect(ss[0].players[0].moveId).toBe('sspecialSmash')
  expect(spawnAt(ss)).toBe(23)
  const pd = E.projectiles![E.moves.sspecialSmash.spawn!.kind]
  expect(pd.damage).toBe(145)
  expect(pd.life).toBe(72)
  expect(pd.homing).toBeUndefined()
  expect(pd.vx).toBeGreaterThan(2 * E.stats.runSpeed)
})

test('up special: thrust from doc frame 15, no damage, freefall after, landing lag 14 in the move and 18 from freefall', () => {
  const m = E.moves.uspecial
  expect(m.hitboxes).toHaveLength(0)
  expect(m.landingLag).toBe(14)
  expect(m.freefallLandingLag).toBe(18)
  const ss = run(air(), 60, { 0: { buttons: BTN.SPECIAL | BTN.UP, sx: 0, sy: 0 } })
  expect(ss[0].players[0].moveId).toBe('uspecial')
  expect(ss[13].players[0].vy).toBeGreaterThanOrEqual(0) // still startup
  expect(ss[14].players[0].vy).toBe(-m.thrust!.speed)
  expect(ss[50].players[0].status).toBe('freefall')
})

test('up special re-arms after landing and after a ledge grab', () => {
  const ss = run(air(-60), 200, { 0: { buttons: BTN.SPECIAL | BTN.UP, sx: 0, sy: 0 } })
  const landed = ss.findIndex(s => s.players[0].grounded)
  expect(ss[landed - 1].players[0].upSpecialUsed).toBe(1)
  expect(ss[landed].players[0].upSpecialUsed).toBe(0)
  const g = idle(); const p = g.players[0]
  const plat = MAIN_STAGE.platforms[0]
  p.x = plat.x2 + f(30); p.y = f(30); p.grounded = false; p.onPlatform = -1; p.status = 'freefall'; p.vy = f(1); p.upSpecialUsed = 1; p.facing = -1
  const ledge = run(g, 30, Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i, { buttons: BTN.LEFT, sx: 0, sy: 0 }])))
  const k = ledge.findIndex(s => s.players[0].status === 'ledge')
  expect(k).toBeGreaterThanOrEqual(0)
  expect(ledge[k].players[0].upSpecialUsed).toBe(0)
})

test('down special: pulse on frame 3, reflects from frame 4, 38 frames when tapped, 15 frames of endlag after a long hold, out of shield on frame 6', () => {
  const m = E.moves.dspecial
  expect(m.reflect!.from).toBe(3)
  expect(m.reflect!.damageMul).toBe(384)
  expect(m.reflect!.speedMul).toBe(486)
  const DSP: FrameInput = { buttons: BTN.SPECIAL | BTN.DOWN, sx: 0, sy: 0 }
  const tap = run(idle(), 50, { 0: DSP })
  expect(tap.filter(s => s.players[0].status === 'attack')).toHaveLength(38)
  const held = run(idle(), 120, { 0: DSP, ...Object.fromEntries(Array.from({ length: 79 }, (_, i) => [i + 1, SP])) })
  expect(held[79].players[0].statusFrame).toBe(22)
  expect(held.slice(80).filter(s => s.players[0].status === 'attack')).toHaveLength(15)
  expect(measureOosFrame(E, 'dspecial')).toBe(6)
})

test('the reflector returns a charged blast at 1.5x damage and 1.9x speed, credited to the reflector', () => {
  const g = createGame(['ekansh', 'ekansh'], 3, 1, { training: true })
  g.players.forEach((p, i) => { p.x = i === 0 ? f(-100) : f(100); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle'; p.facing = i === 0 ? 1 : -1 })
  g.players[0].storedCharge = 132
  let s = g
  let prev: FrameInput[] = [NEUTRAL, NEUTRAL]
  let reflected = false
  for (let i = 0; i < 80 && s.players[0].percent === 0; i++) {
    const inputs: FrameInput[] = [i === 0 ? SP : NEUTRAL, i === 0 ? { buttons: BTN.SPECIAL | BTN.DOWN, sx: 0, sy: 0 } : SP]
    s = step(s, inputs, prev, MAIN_STAGE)
    prev = inputs
    const ev = s.events.find(e => e.kind === 'reflect')
    if (ev) {
      reflected = true
      expect(ev.attacker).toBe(1)
      expect(Math.abs(s.projectiles[0].vx)).toBe(Math.floor((f(7) * 486) / 256))
    }
  }
  expect(reflected).toBe(true)
  expect(s.players[0].percent).toBe(Math.floor((260 * 384) / 256)) // 39.0%
  expect(s.players[1].percent).toBe(0)
})

test('held in the air: one air stall per airtime, still reflecting after the stall', () => {
  const DSP: FrameInput = { buttons: BTN.SPECIAL | BTN.DOWN, sx: 0, sy: 0 }
  const script: Record<number, FrameInput> = { 0: DSP }
  for (let i = 1; i < 30; i++) script[i] = SP
  script[48] = DSP
  const ss = run(air(-600), 60, script)
  for (let i = 0; i < 12; i++) expect(ss[i].players[0].vy, `stall ${i}`).toBe(0)
  expect(ss[20].players[0].vy).toBeGreaterThan(0)
  expect(ss[25].players[0].statusFrame).toBe(22) // held: the reflect window (3..22) is still open
  expect(ss[25].players[0].status).toBe('attack')
  expect(ss[48].players[0].moveId).toBe('dspecial')
  expect(ss[48].players[0].grounded).toBe(false)
  expect(ss[49].players[0].vy).toBeGreaterThan(0) // second use this airtime: no stall
})

test('every Ekansh move id has a MOVE_NAMES entry', async () => {
  const { MOVE_NAMES } = await import('../src/render3d/hud')
  for (const id of Object.keys(E.moves)) expect(MOVE_NAMES[id], id).toBeDefined()
})

// Review fixes: measured in the sim, not read off the data.
test('every projectile is active for exactly the doc frame count', () => {
  const R: FrameInput = { buttons: BTN.RIGHT, sx: 0, sy: 0 }
  const cases: [string, number, () => GameState, Record<number, FrameInput>][] = [
    ['fair', 9, () => air(-300), { 0: { buttons: BTN.ATTACK | BTN.RIGHT, sx: 0, sy: 0 } }],
    ['blast', 60, idle, { 0: SP, 12: SP }],
    ['packet', 95, idle, { 0: R, 1: { buttons: BTN.SPECIAL | BTN.RIGHT, sx: 0, sy: 0 } }],
    ['payload', 71, idle, { 0: { buttons: BTN.SPECIAL | BTN.RIGHT, sx: 0, sy: 0 } }],
  ]
  for (const [name, frames, make, script] of cases) {
    const g = make()
    g.players[1].x = f(-250) // out of every shot's path
    const ss = run(g, 200, script)
    const alive = ss.filter(s => s.projectiles.some(pr => pr.owner === 0)).length
    expect(alive, name).toBe(frames)
  }
})

test('usmash drags a grounded opponent in front through all five hits', () => {
  for (const dx of [10, 25, 40]) {
    const g = idle()
    g.players[1].x = f(dx)
    g.players[1].facing = -1
    let s = g
    startMove(s.players[0], 'usmash', NEUTRAL, E)
    let hits = 0
    for (let i = 0; i < 60; i++) {
      s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
      hits += s.events.filter(e => e.kind === 'hit' && e.target === 1).length
    }
    expect(hits, `dx ${dx}`).toBe(5)
    expect(s.players[1].percent, `dx ${dx}`).toBe(175)
  }
})

test('uair connects all six hits at the apex and while falling', () => {
  for (const vy of [0, f(4)]) {
    const g = air(-300)
    const [e, t] = g.players
    e.x = f(-500); e.vy = vy; e.status = 'jump' // off-stage: no platform to land on mid-move
    t.x = 0; t.y = f(-360); t.grounded = false; t.onPlatform = -1; t.status = 'fall'; t.vy = 0
    let s = g
    startMove(s.players[0], 'uair', NEUTRAL, E)
    let hits = 0
    for (let i = 0; i < 70; i++) { // hitlag freezes stretch the 59-frame move
      if (hits === 0) { const tt = s.players[1]; tt.x = s.players[0].x; tt.y = s.players[0].y - f(60); tt.vy = 0 } // hold until hit 1
      s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
      hits += s.events.filter(ev => ev.kind === 'hit' && ev.target === 1).length
    }
    expect(hits, `vy ${vy}`).toBe(6)
  }
})

test('the usmash finisher launches straight up from the end of the arc, not from above Ekansh', () => {
  const g = idle()
  g.players[1].x = f(25); g.players[1].facing = -1
  startMove(g.players[0], 'usmash', NEUTRAL, E)
  let s = g
  for (let i = 0; i < 60; i++) {
    s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE)
    const pop = s.events.find(ev => ev.kind === 'hit' && ev.damage === 70)
    if (pop) {
      expect(pop.angle).toBe(90)
      expect(pop.x).toBeLessThan(s.players[0].x - f(20)) // behind him, where the arc ends
      return
    }
  }
  throw new Error('the finisher never hit')
})

test('fsmash pull ticks freeze like any small hit; only the finisher gets the smash bonus', () => {
  const g = onGround(CHARACTERS, ['ekansh', 'marco'], [0, 60])
  const ss = runFrames(g, CHARACTERS, 140, (i, k) => (i === 0 && k < 2 ? { buttons: BTN.C_RIGHT, sx: 0, sy: 0 } : NEUTRAL))
  const freezes = ss.filter(s => s.events.some(e => e.kind === 'hit' && e.target === 1)).map(s => [s.events.find(e => e.kind === 'hit')!.damage, s.players[1].hitlag])
  expect(freezes.length).toBe(7)
  for (const [dmg, hl] of freezes.slice(0, 6)) expect([dmg, hl]).toEqual([18, hitlagFor(18)])
  expect(freezes[6]).toEqual([120, Math.min(15, Math.floor((hitlagFor(120) * 5) / 4))])
})
