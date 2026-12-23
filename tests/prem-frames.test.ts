import { describe, expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { PREM_SCALE } from '../src/characters/prem'
import type { CharacterDef } from '../src/characters/types'
import { toFixed } from '../src/sim/fixed'
import { energyMove, startMove } from '../src/sim/moves'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { PREM_DOC } from './fixtures/prem-doc'
import { measureOosFrame, measureShieldAdvantage } from './helpers/advantage'

const P = CHARACTERS.prem
const f = toFixed
const px = (v: number) => v / 256
const CHAR = 36 * PREM_SCALE // one character length (his 36 px design, scaled with him)

describe('prem matches the doc table', () => {
  for (const [id, doc] of Object.entries(PREM_DOC)) {
    test(id, () => {
      const m = P.moves[id]
      expect(m, id).toBeDefined()
      expect(m.startup + m.active + m.endlag, `${id} total`).toBe(doc.total)
      const key = (h: { from: number; to: number; damage: number }) => `${h.from}-${h.to}:${h.damage}`
      const got = m.hitboxes.map(h => key({ from: h.activeFrom + 1, to: h.activeTo + 1, damage: h.damage })).sort()
      expect(got, `${id} hits`).toEqual(doc.hits.map(key).sort())
      if (doc.adv !== undefined && doc.landingLag === undefined && id !== 'sspecial') expect(measureShieldAdvantage(P, id), `${id} shield advantage`).toBe(doc.adv)
      if (doc.landingLag !== undefined) expect(m.landingLag, `${id} landing lag`).toBe(doc.landingLag)
      if (doc.adv !== undefined && doc.landingLag !== undefined) {
        for (const h of m.hitboxes) expect(h.shieldstun! - doc.landingLag, `${id} aerial advantage`).toBe(doc.adv)
      }
    })
  }
})

function idle(): GameState {
  const g = createGame(['prem', 'tester'], 3, 1, { training: true })
  g.players.forEach((p, i) => { p.x = i === 0 ? 0 : f(250); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle'; p.facing = 1 })
  return g
}
function air(y = -300): GameState {
  const g = idle(); const p = g.players[0]
  p.y = f(y); p.grounded = false; p.onPlatform = -1; p.status = 'fall'; p.jumpsLeft = 1
  return g
}
function run(g: GameState, n: number, script: Record<number, FrameInput>, defs = CHARACTERS): GameState[] {
  const out: GameState[] = []
  let s = g, prev: FrameInput = NEUTRAL
  for (let i = 0; i < n; i++) {
    const inp = script[i] ?? NEUTRAL
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE, defs)
    prev = inp
    out.push(s)
  }
  return out
}
const btn = (b: number): FrameInput => ({ buttons: b, sx: 0, sy: 0 })
const ATK = btn(BTN.ATTACK), SP = btn(BTN.SPECIAL)
const held = (from: number, to: number, inp: FrameInput) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, inp]))
const spawnAt = (ss: GameState[]) => ss.findIndex(s => s.projectiles.some(pr => pr.owner === 0)) + 1 // doc frame
const dmgTo = (ss: GameState[], t = 1) => ss.flatMap(s => s.events.filter(e => e.kind === 'hit' && e.target === t && e.damage > 0).map(e => e.damage))

test('stats: a tall, lean 30 x 63.75 hurtbox (his 48 px design x1.328), a 100-token budget refreshed every 660 frames', () => {
  expect(P.stats.width).toBe(f(30))
  expect(P.stats.height).toBe(f(63.75))
  expect(P.stats.height).toBeGreaterThan(CHARACTERS.marco.stats.height)
  expect(P.stats.tokens).toEqual({ max: 100, refresh: 660 })
})

test('token cost per move (owner decisions 2026-12-19)', () => {
  const cost: Record<string, number> = {
    fsmash: 25, usmash: 25, dsmash: 25, nairE: 15, fairE: 15, bairE: 15, uairE: 15, dairE: 15, jab3: 10,
    sspecial: 20, uspecial: 20, dspecial: 20, nspecial: 0, nspecialToken: 10, nspecialParagraph: 15, nspecialOrb: 25, nspecialBeam: 40,
  }
  for (const [id, m] of Object.entries(P.moves)) expect(m.energy?.cost, id).toBe(cost[id])
})

test('cooldown: smashes and aerials go plastic, jab 3 is free, every special is locked', () => {
  const p = idle().players[0]
  p.tokenCooldown = 100
  const want: Record<string, string | null> = {
    fsmash: 'fsmashPlastic', usmash: 'usmashPlastic', dsmash: 'dsmashPlastic',
    nairE: 'nair', fairE: 'fair', bairE: 'bair', uairE: 'uair', dairE: 'dair', jab3: 'jab3',
    nspecial: null, nspecialToken: null, nspecialParagraph: null, nspecialOrb: null, nspecialBeam: null, sspecial: null, uspecial: null, dspecial: null,
  }
  for (const [id, to] of Object.entries(want)) expect(energyMove(p, id, P), id).toBe(to)
})

test('in the sim: a flicked fsmash spends 25 tokens; in cooldown it is plastic and free, and SPECIAL does nothing', () => {
  const ss = run(idle(), 2, { 0: btn(BTN.ATTACK | BTN.RIGHT) })
  expect(ss[0].players[0].moveId).toBe('fsmash')
  expect(ss[0].players[0].tokens).toBe(75)
  const g = idle(); g.players[0].tokens = 0; g.players[0].tokenCooldown = 300
  const cd = run(g, 2, { 0: btn(BTN.ATTACK | BTN.RIGHT) })
  expect(cd[0].players[0].moveId).toBe('fsmashPlastic')
  const g2 = idle(); g2.players[0].tokens = 0; g2.players[0].tokenCooldown = 300
  for (const b of [BTN.SPECIAL, BTN.SPECIAL | BTN.UP, BTN.SPECIAL | BTN.DOWN, BTN.SPECIAL | BTN.RIGHT]) {
    expect(run(g2, 1, { 0: btn(b) })[0].players[0].moveId, String(b)).toBeNull()
  }
})

test('jab 3 spends 10 tokens; in cooldown it still comes out', () => {
  const ss = run(idle(), 20, { 0: ATK, 8: ATK, 16: ATK })
  expect(ss[16].players[0].moveId).toBe('jab3')
  expect(ss[16].players[0].tokens).toBe(90)
  const g = idle(); g.players[0].tokens = 0; g.players[0].tokenCooldown = 300
  expect(run(g, 20, { 0: ATK, 8: ATK, 16: ATK })[16].players[0].moveId).toBe('jab3')
})

test('holding ATTACK streams the rapid jab every 3 frames, release pulses', () => {
  const ss = run(idle(), 60, { ...held(0, 40, ATK) })
  expect(ss[17].players[0].moveId).toBe('jabRapid')
  const frames = ss.map((s, i) => (s.players[0].moveId === 'jabRapid' && s.players[0].statusFrame === 4 ? i : -1)).filter(i => i >= 0)
  for (let k = 1; k < frames.length; k++) expect(frames[k] - frames[k - 1]).toBe(3)
  expect(ss[42].players[0].moveId).toBe('jabRapidEnd')
})

test('energized aerials: a flick spends 15, a plain press is the free plastic version', () => {
  const ss = run(air(), 2, { 0: btn(BTN.ATTACK | BTN.LEFT) })
  expect(ss[0].players[0].moveId).toBe('bairE')
  expect(ss[0].players[0].tokens).toBe(85)
  const plain = run(air(), 2, { 0: ATK })
  expect(plain[0].players[0].moveId).toBe('nair')
  expect(plain[0].players[0].tokens).toBe(100)
})

test('up smash and back air are 12-frame out-of-shield options', () => {
  expect(measureOosFrame(P, 'usmash')).toBe(12)
  expect(measureOosFrame(P, 'bair')).toBe(12)
})

const reach = (h: { x: number; w: number }) => px(h.x + h.w / 2)
test('ftilt reaches about 1.5 character lengths, fsmash about 2.5, both strictly in front', () => {
  for (const h of P.moves.ftilt.hitboxes) { expect(reach(h)).toBeCloseTo(1.5 * CHAR, -1); expect(px(h.x - h.w / 2)).toBeGreaterThanOrEqual(0) }
  for (const h of P.moves.fsmash.hitboxes) { expect(reach(h)).toBeCloseTo(2.5 * CHAR, -1); expect(px(h.x - h.w / 2)).toBeGreaterThanOrEqual(0) }
  for (const h of P.moves.fsmashPlastic.hitboxes) expect(reach(h)).toBeLessThan(reach(P.moves.fsmash.hitboxes[0]))
})

test('utilt sweeps front, overhead, then behind the head', () => {
  const [a, b, c] = [...P.moves.utilt.hitboxes].sort((x, y) => x.activeFrom - y.activeFrom)
  expect(a.x).toBeGreaterThan(0)
  expect(b.y).toBeLessThan(a.y)
  expect(c.x).toBeLessThan(0)
})

test('usmash reaches an opponent on the soft platform above', () => {
  const plat = MAIN_STAGE.platforms[2]
  const g = idle()
  const [e, t] = g.players
  const mid = (plat.x1 + plat.x2) >> 1
  e.x = mid; t.x = mid; t.y = plat.y; t.grounded = true; t.onPlatform = plat.id
  startMove(e, 'usmash', NEUTRAL, P)
  const ss = run(g, 20, {})
  expect(dmgTo(ss)).toEqual([150])
})

test('dsmash: the strike is in front; the energized surges reach both sides, low', () => {
  const [strike, ...surges] = [...P.moves.dsmash.hitboxes].sort((a, b) => a.activeFrom - b.activeFrom)
  expect(px(strike.x - strike.w / 2)).toBeGreaterThanOrEqual(0)
  expect(surges.map(h => Math.sign(h.x)).sort()).toEqual([-1, 1])
  for (const h of surges) expect(px(h.y + h.h / 2)).toBe(px(P.stats.height) / 2) // along the floor
  expect(P.moves.dsmashPlastic.hitboxes).toHaveLength(1)
})

test('dair spikes on 13-14 and launches sideways on 15-17', () => {
  const [spike, late] = [...P.moves.dairE.hitboxes].sort((a, b) => a.activeFrom - b.activeFrom)
  expect(spike.angle).toBe(270)
  expect(late.angle).toBeLessThan(90)
})

// Neutral special.
const chargeThen = (k: number) => run(idle(), 10 + k + 3, { 0: SP, [9 + k]: SP }) // SPECIAL again on charge frame k
// Fires the stage for `charge` (stored charge - 1, back in, SPECIAL on the first charge frame); opponent at dx px.
function fireAt(charge: number, dx = 250): GameState[] {
  const g = idle(); g.players[0].storedCharge = charge; g.players[1].x = f(dx) // a stored charge fires on the press
  return run(g, 200, { 0: SP })
}
test('Prompt Generation: the stage is the charge reached (Token 1-39, Paragraph 40-84, Orb 85-139, Full Output 140)', () => {
  const at = (k: number) => chargeThen(k)[9 + k].players[0].moveId
  expect(at(1)).toBe('nspecialToken')
  expect(at(39)).toBe('nspecialToken')
  expect(at(40)).toBe('nspecialParagraph')
  expect(at(84)).toBe('nspecialParagraph')
  expect(at(85)).toBe('nspecialOrb')
  expect(at(139)).toBe('nspecialOrb')
  const full = run(idle(), 160, { 0: SP })
  expect(full[149].players[0].storedCharge).toBe(140)
  expect(full[149].players[0].status).toBe('idle')
  const g = idle(); g.players[0].storedCharge = 140
  expect(run(g, 2, { 0: SP })[0].players[0].moveId).toBe('nspecialBeam')
})

test('Prompt Generation: 20 frames from neutral, 10 when stored, shield stores in 4 frames, jump stores and jumps', () => {
  expect(spawnAt(run(idle(), 30, { 0: SP, 10: SP }))).toBe(20)
  const g = idle(); g.players[0].storedCharge = 140 // full: SPECIAL fires straight away
  expect(spawnAt(run(g, 20, { 0: SP }))).toBe(10)
  const part = idle(); part.players[0].storedCharge = 50 // stored part-way also fires straight away ("startup after storing: 10")
  const ps = run(part, 30, { 0: SP })
  expect(ps[0].players[0].moveId).toBe('nspecialParagraph')
  expect(spawnAt(ps)).toBe(10)
  const shield = run(idle(), 40, { 0: SP, 30: btn(BTN.SHIELD) })
  expect(shield[30].players[0].storedCharge).toBe(21)
  expect(shield[33].players[0].status).toBe('landing')
  expect(shield[34].players[0].status).not.toBe('landing')
  const jump = run(idle(), 40, { 0: SP, 30: btn(BTN.JUMP) })
  expect(jump[30].players[0].status).toBe('jumpsquat')
  expect(jump[39].players[0].grounded).toBe(false)
  expect(jump[39].players[0].storedCharge).toBe(21)
})

test('each stage pays its own cost when it fires', () => {
  const cases: [number, number][] = [[10, 90], [50, 85], [100, 75], [140, 60]]
  for (const [charge, left] of cases) {
    expect(fireAt(charge)[10].players[0].tokens, `charge ${charge}`).toBe(left)
  }
})

test('every projectile is active for exactly the doc frame count', () => {
  const cases: [string, number, number][] = [['token', 26, 10], ['paragraph', 41, 50], ['orb', 70, 100], ['beam', 25, 140]]
  for (const [name, frames, charge] of cases) {
    const ss = fireAt(charge, -250) // the opponent behind: out of every shot's path
    expect(ss.filter(s => s.projectiles.some(pr => pr.owner === 0)).length, name).toBe(frames)
  }
})

test('stage damage: Token 5.5%, Paragraph 10.5%, Paragraph out-ranges Token, all fired from the front', () => {
  const pd = P.projectiles!
  const tok = pd[P.moves.nspecialToken.spawn!.kind], par = pd[P.moves.nspecialParagraph.spawn!.kind]
  expect(tok.damage).toBe(55)
  expect(par.damage).toBe(105)
  expect(par.vx * (par.life - 1)).toBeGreaterThan(tok.vx * (tok.life - 1))
  expect(tok.vx).toBeGreaterThan(par.vx) // the spark is the fast one
  for (const id of ['nspecialToken', 'nspecialParagraph', 'nspecialOrb', 'nspecialBeam']) {
    expect(P.moves[id].spawn!.x, id).toBeGreaterThan(0)
    expect(pd[P.moves[id].spawn!.kind].vy, id).toBe(0)
  }
})

test('Context Orb erupts on contact into a trap: 6 x 1.5% then 6.0% (15.0%)', () => {
  expect(dmgTo(fireAt(100, 80))).toEqual([15, 15, 15, 15, 15, 15, 60])
})

test('Full Output: a full-stage beam, 18.0% once; held about 90 frames it hits 5 times for 20.8%', () => {
  const tap = idle(); tap.players[0].x = f(-280); tap.players[0].storedCharge = 140; tap.players[1].x = f(280)
  expect(dmgTo(run(tap, 80, { 0: SP }))).toEqual([180])
  // Held: a shielding opponent takes the beam again and again.
  const g = idle(); g.players[0].storedCharge = 140; g.players[1].x = f(200); g.players[1].status = 'shield'
  let s = g, prev: [FrameInput, FrameInput] = [NEUTRAL, NEUTRAL]
  const shieldHits: number[] = []
  for (let i = 0; i < 200; i++) {
    const inp: [FrameInput, FrameInput] = [i <= 90 ? SP : NEUTRAL, btn(BTN.SHIELD)]
    s = step(s, inp, prev, MAIN_STAGE)
    prev = inp
    s.players[1].shield = 12800 // keep the shield up
    shieldHits.push(...s.events.filter(e => e.kind === 'shield' && e.target === 1).map(e => e.damage))
  }
  expect(shieldHits).toEqual([180, 7, 7, 7, 7])
  expect(shieldHits.reduce((a, b) => a + b, 0)).toBe(208)
})

test('the beam fires strictly in front: nothing behind or overhead', () => {
  const g = idle(); g.players[0].storedCharge = 140
  let s = g, prev: FrameInput = NEUTRAL
  for (let i = 0; i < 60; i++) {
    const t = s.players[1]
    t.x = 0; t.y = f(-80); t.vy = 0; t.grounded = false; t.onPlatform = -1; t.status = 'fall' // pinned right above Prem
    if (i % 2) { t.x = f(-100); t.y = 0; t.grounded = true; t.onPlatform = 0; t.status = 'idle' } // or behind him
    const inp = i === 0 ? SP : NEUTRAL
    s = step(s, [inp, NEUTRAL], [prev, NEUTRAL], MAIN_STAGE)
    prev = inp
    expect(s.events.some(e => e.kind === 'hit' && e.target === 1)).toBe(false)
  }
})

// Side special.
test('Syntax Error: the icon launches on frame 17, lands about 2 character lengths ahead, and a tall pillar stands there', () => {
  const ss = run(idle(), 60, { 0: btn(BTN.SPECIAL | BTN.RIGHT) })
  expect(ss[0].players[0].moveId).toBe('sspecial')
  expect(ss[0].players[0].tokens).toBe(80)
  expect(spawnAt(ss)).toBe(17)
  const pillarKind = P.projectiles![P.projectiles![P.moves.sspecial.spawn!.kind].onContact!.spawn]
  const k = ss.findIndex(s => s.projectiles.some(pr => P.projectiles![pr.kind] === pillarKind))
  expect(k).toBeGreaterThan(16)
  const pillar = ss[k].projectiles[0]
  expect(px(pillar.x)).toBeGreaterThanOrEqual(1.75 * CHAR)
  expect(px(pillar.x)).toBeLessThanOrEqual(2.25 * CHAR)
  expect(pillar.y + (pillarKind.h >> 1)).toBe(0) // standing on the floor
  expect(px(pillarKind.h)).toBeGreaterThanOrEqual(100) // tall: catches jumps
  expect(k + pillarKind.life - 1).toBeGreaterThanOrEqual(80) // gone about 90 frames after the press
})

test('the pillar hits 10 x 1.5% every 5 frames, then 4.0% (19.0%)', () => {
  const g = idle(); g.players[1].x = f(72)
  const ss = run(g, 120, { 0: btn(BTN.SPECIAL | BTN.RIGHT) })
  expect(dmgTo(ss)).toEqual([15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 40])
  const at = ss.map((s, i) => (s.events.some(e => e.kind === 'hit' && e.target === 1 && e.damage === 15) ? i : -1)).filter(i => i >= 0)
  for (let i = 2; i < at.length; i++) expect(at[i] - at[i - 1]).toBe(5)
})

test('Syntax Error point-blank on shield is -21 (the icon; the pillar puts no shield stun on top)', () => {
  const pd = P.projectiles!.map(p => (p.onContact && p.move === 'sspecial' ? { ...p, onContact: undefined, floor: undefined } : p))
  const iconOnly: CharacterDef = { ...P, projectiles: pd }
  expect(measureShieldAdvantage(iconOnly, 'sspecial')).toBe(-21)
  const pillar = P.projectiles![P.projectiles![P.moves.sspecial.spawn!.kind].onContact!.spawn]
  expect(pillar.shieldstun).toBe(0)
  expect(pillar.finalHit!.shieldstun).toBe(0)
})

// Up special.
test('Cloud Upload fires two pulses straight down from his feet: a 7.0% meteor on frame 8, a 5.0% launcher on frame 18', () => {
  const u = P.moves.uspecial
  expect(u.hitboxes).toEqual([])
  const sp = u.spawns!
  expect(sp.map(s => s.frame + 1)).toEqual([8, 18])
  const [p1, p2] = sp.map(s => P.projectiles![s.kind])
  expect([p1.damage, p1.angle]).toEqual([70, 270])
  expect(p2.damage).toBe(50)
  expect(p2.angle).toBeLessThan(45)
  for (const pd of [p1, p2]) { expect(pd.vy).toBeGreaterThan(0); expect(pd.vx).toBe(0) }
  // In flight: each pulse appears beneath his feet and flies down.
  const ss = run(air(-400), 30, { 0: btn(BTN.SPECIAL | BTN.UP) })
  const prem = (i: number) => ss[i].players[0]
  expect(ss[6].projectiles).toHaveLength(0)
  expect(ss[7].projectiles).toHaveLength(1)
  expect(ss[7].projectiles[0].y - (p1.h >> 1)).toBeGreaterThanOrEqual(prem(7).y)
  expect(ss[17].projectiles.map(pr => pr.kind)).toContain(sp[1].kind) // pulse 2 (pulse 1 lives 10 frames)
  expect(ss[9].projectiles[0].y).toBeGreaterThan(ss[8].projectiles[0].y)
})

test('Cloud Upload pulse 1 spikes a foe beneath him', () => {
  const g = air(-400)
  const t = g.players[1]
  t.x = 0; t.y = f(-330); t.grounded = false; t.onPlatform = -1; t.status = 'fall'
  const ss = run(g, 20, { 0: btn(BTN.SPECIAL | BTN.UP) })
  const hit = ss.findIndex(s => s.events.some(e => e.kind === 'hit' && e.target === 1))
  expect(hit).toBeGreaterThan(0)
  expect(ss[hit].players[1].vy).toBeGreaterThan(0) // sent down
})

test('Cloud Upload rises, then freefall after frame 42 with 16 frames of landing lag', () => {
  const g = air(-400)
  const ss = run(g, 200, { 0: btn(BTN.SPECIAL | BTN.UP) })
  expect(ss[0].players[0].moveId).toBe('uspecial')
  expect(ss[0].players[0].tokens).toBe(80)
  expect(ss[30].players[0].y).toBeLessThan(f(-500)) // rose more than 100 px
  expect(ss[41].players[0].status).toBe('attack')
  expect(ss[42].players[0].status).toBe('freefall')
  const landed = ss.findIndex(s => s.players[0].grounded)
  expect(ss[landed].players[0].status).toBe('landing')
  expect(ss.slice(landed).filter(s => s.players[0].status === 'landing')).toHaveLength(16)
})

// Down special.
test('Context Drain: locks on frames 15-18 one character length in front at chest height; 59 frames on a whiff', () => {
  const m = P.moves.dspecial
  expect([m.lock!.from + 1, m.lock!.to + 1]).toEqual([15, 18])
  expect(px(m.lock!.x + m.lock!.w / 2)).toBeCloseTo(15 + CHAR, -1)
  expect(Math.abs(px(m.lock!.y))).toBeLessThanOrEqual(12) // chest height
  const ss = run(idle(), 70, { 0: btn(BTN.SPECIAL | BTN.DOWN) })
  expect(ss.filter(s => s.players[0].status === 'attack')).toHaveLength(59)
})

function drain(premPct: number, behind: boolean) {
  const g = idle()
  g.players[0].percent = premPct
  g.players[1].x = f(40); g.players[1].facing = behind ? 1 : -1
  const ss = run(g, 80, { 0: btn(BTN.SPECIAL | BTN.DOWN) })
  const ticks = ss.flatMap(s => s.events.filter(e => e.kind === 'drain').map(e => e.damage))
  return { ticks, caughtAt: ss.findIndex(s => s.players[0].moveId === 'dspecialDrain'), end: ss[79] }
}
test('Context Drain: 5 ticks of 2.8% (Prem at 0%) to 4.2% (150%), Prem heals exactly what he drains', () => {
  const low = drain(0, false)
  expect(low.caughtAt).toBe(14) // doc frame 15
  expect(low.ticks).toEqual([28, 28, 28, 28, 28])
  expect(low.end.players[1].percent).toBe(140)
  const hi = drain(1500, false)
  expect(hi.ticks[0]).toBe(42)
  const healed = 1500 - hi.end.players[0].percent
  expect(healed).toBe(hi.ticks.reduce((a, b) => a + b, 0))
  expect(hi.end.players[1].percent).toBe(healed)
  expect(hi.end.players[1].heldBy).toBe(-1) // released when the drain ends
})

test('Context Drain from behind drains (and heals) more', () => {
  const front = drain(0, false), back = drain(0, true)
  expect(back.ticks[0]).toBe(Math.floor((28 * 320) / 256))
  expect(back.end.players[1].percent).toBeGreaterThan(front.end.players[1].percent)
})
