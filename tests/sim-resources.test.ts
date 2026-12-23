import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import type { CharacterDef } from '../src/characters/types'
import { resolveHits } from '../src/sim/combat'
import { toFixed } from '../src/sim/fixed'
import { startMove } from '../src/sim/moves'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'
import { defsWith, synthChar, TESTER } from './fixtures/synth'
import { onGround, runFrames } from './helpers/duel'

const f = toFixed
const btn = (buttons: number): FrameInput => ({ buttons, sx: 0, sy: 0 })
const empty = (extra = {}) => ({ startup: 5, active: 1, endlag: 5, hitboxes: [], ...extra })

// ---- Token Budget (CharStats.tokens, MoveDef.energy) ----

const TOK: CharacterDef = synthChar('tok', {
  jab: empty({ energy: { cost: 10, fallback: 'jab' } }), // a self fallback: free in cooldown
  fsmash: empty({ energy: { cost: 25, fallback: 'fsmashPlastic' } }),
  fsmashPlastic: empty(),
  sspecial: empty({ energy: { cost: 20 } }), // no fallback: locked in cooldown
  nair: empty({ landingLag: 4 }), nairE: empty({ landingLag: 4, energy: { cost: 15, fallback: 'nair' } }),
  fair: empty({ landingLag: 4 }), fairE: empty({ landingLag: 4, energy: { cost: 15, fallback: 'fair' } }),
  bair: empty({ landingLag: 4 }),
}, { stats: { ...TESTER.stats, tokens: { max: 100, refresh: 660 } } })
const ARM: CharacterDef = synthChar('arm', {
  dspecial: empty({ startup: 40, armor: { from: 0, to: 40 } }),
}, { stats: { ...TESTER.stats, armor: { max: 360, regenDelay: 90, regenRate: 1, breakStun: 120 } } })
const ARM0: CharacterDef = { ...ARM, id: 'arm0', stats: TESTER.stats } // armor windows but no pool
const HIT: CharacterDef = synthChar('hit', {
  jab: { startup: 0, active: 1, endlag: 5, hitboxes: [hb(20, 0, 40, 40, 10, 3, 4, 45, 10, 0, 0)] },
  ftilt: { startup: 0, active: 30, endlag: 5, hitboxes: [{ ...hb(20, 0, 40, 40, 1.5, 0, 0, 0, 6, 0, 29), rehit: 4 }] },
})
const DEFS = defsWith(TOK, ARM, ARM0, HIT)

const tokGame = () => onGround(DEFS, ['tok', 'tester'], [-100, 200])
const p0 = (ss: GameState[], i = ss.length - 1) => ss[i].players[0]

test('createGame seeds the new player fields', () => {
  const g = createGame(['tok', 'arm', 'tester'], 3, 1, { defs: DEFS })
  const [t, a, x] = g.players
  expect([t.tokens, t.tokenCooldown, t.tokenRefresh, t.armorHp, t.armorWait]).toEqual([100, 0, 660, 0, 0])
  expect([a.tokens, a.armorHp]).toEqual([0, 360])
  expect([x.tokens, x.armorHp, x.hatOff, x.heldBy, x.holding, x.buried, x.item]).toEqual([0, 0, 0, -1, -1, 0, -1])
  expect(g.items).toEqual([])
})

test('starting an energy move spends its cost', () => {
  const ss = runFrames(tokGame(), DEFS, 1, i => (i === 0 ? btn(BTN.C_RIGHT) : NEUTRAL))
  expect(p0(ss).moveId).toBe('fsmash')
  expect(p0(ss).tokens).toBe(75)
})

test('emptying the budget clamps at 0, starts the cooldown and drops exactly one tablet at the feet', () => {
  const g = tokGame(); g.players[0].tokens = 10
  const ss = runFrames(g, DEFS, 11, (i, k) => (i === 0 && k === 0 ? btn(BTN.C_RIGHT) : NEUTRAL))
  const p = p0(ss, 0)
  expect(p.tokens).toBe(0)
  expect(p.tokenCooldown).toBe(p.tokenRefresh) // locked until the next rolling refresh
  expect(ss[0].items).toEqual([{ kind: 'tablet', owner: 0, x: p.x, y: 0, vx: 0, vy: 0, life: 600, heldBy: -1 }])
  expect(ss[10].items.length).toBe(1)
  expect(ss[10].items[0].life).toBe(590)
  expect(p0(ss).tokenCooldown).toBe(p.tokenCooldown - 10)
})

test('the budget refreshes on a rolling timer even with tokens left', () => {
  const g = tokGame(); g.players[0].tokens = 40; g.players[0].tokenRefresh = 5
  const ss = runFrames(g, DEFS, 6)
  expect([p0(ss, 3).tokens, p0(ss, 3).tokenRefresh]).toEqual([40, 1])
  expect([p0(ss, 4).tokens, p0(ss, 4).tokenRefresh]).toEqual([100, 660])
})

test('running dry just before a refresh locks only until it', () => {
  const g = tokGame(); g.players[0].tokens = 10; g.players[0].tokenRefresh = 100
  const ss = runFrames(g, DEFS, 101, (i, k) => (i === 0 && k === 0 ? btn(BTN.C_RIGHT) : NEUTRAL))
  expect([p0(ss, 0).tokens, p0(ss, 0).tokenCooldown]).toEqual([0, 99])
  expect([p0(ss, 99).tokens, p0(ss, 99).tokenCooldown]).toEqual([100, 0])
})

test('in cooldown: fallbacks replace energy moves, fallback-less ones do not start, self fallbacks are free', () => {
  const cool = () => { const g = tokGame(); g.players[0].tokens = 0; g.players[0].tokenCooldown = 300; return g }
  const smash = runFrames(cool(), DEFS, 1, i => (i === 0 ? btn(BTN.C_RIGHT) : NEUTRAL))
  expect(p0(smash).moveId).toBe('fsmashPlastic')
  const special = runFrames(cool(), DEFS, 1, i => (i === 0 ? btn(BTN.SPECIAL | BTN.RIGHT) : NEUTRAL))
  expect(p0(special).status).not.toBe('attack')
  const jab = runFrames(cool(), DEFS, 1, i => (i === 0 ? btn(BTN.ATTACK) : NEUTRAL))
  expect(p0(jab).moveId).toBe('jab')
  expect(p0(jab).tokens).toBe(0)
  expect(p0(jab).tokenCooldown).toBe(299)
})

test('the budget refills to max exactly once, when the cooldown reaches 0', () => {
  const g = tokGame(); g.players[0].tokens = 0; g.players[0].tokenCooldown = 660; g.players[0].tokenRefresh = 660
  const ss = runFrames(g, DEFS, 700)
  expect([p0(ss, 658).tokens, p0(ss, 658).tokenCooldown]).toEqual([0, 1])
  expect([p0(ss, 659).tokens, p0(ss, 659).tokenCooldown]).toEqual([100, 0])
  expect(p0(ss).tokens).toBe(100)
  expect(ss.filter(s => s.items.length > 0).length).toBe(0) // no tablet without spending
})

test('a KO during the cooldown neither resets nor extends it (Review Focus 1)', () => {
  const g = tokGame(); g.players[0].tokens = 0; g.players[0].tokenCooldown = 660; g.players[0].tokenRefresh = 660
  g.players[0].x = MAIN_STAGE.blast.right + f(10) // KO'd on the first frame
  const ss = runFrames(g, DEFS, 700)
  expect(ss[0].events.some(e => e.kind === 'ko' && e.target === 0)).toBe(true)
  expect(p0(ss, 0).tokens).toBe(0)
  expect([p0(ss, 658).tokens, p0(ss, 658).tokenCooldown]).toEqual([0, 1])
  expect([p0(ss, 659).tokens, p0(ss, 659).tokenCooldown]).toEqual([100, 0])
})

function airborne(): GameState {
  const g = tokGame()
  const p = g.players[0]
  p.y = f(-150); p.grounded = false; p.onPlatform = -1; p.status = 'fall'
  return g
}
const aerial = (g: GameState, inputs: FrameInput[]) => p0(runFrames(g, DEFS, inputs.length, (i, k) => (i === 0 ? inputs[k] : NEUTRAL)))

test('energized aerials: right stick, a flick on the ATTACK frame, or ATTACK+SPECIAL; plain otherwise', () => {
  expect(aerial(airborne(), [btn(BTN.C_RIGHT)])).toMatchObject({ moveId: 'fairE', tokens: 85 })
  expect(aerial(airborne(), [btn(BTN.ATTACK | BTN.RIGHT)])).toMatchObject({ moveId: 'fairE', tokens: 85 })
  expect(aerial(airborne(), [btn(BTN.RIGHT), btn(BTN.RIGHT | BTN.ATTACK)])).toMatchObject({ moveId: 'fair', tokens: 100 })
  expect(aerial(airborne(), [btn(BTN.ATTACK)])).toMatchObject({ moveId: 'nair', tokens: 100 })
  expect(aerial(airborne(), [btn(BTN.ATTACK | BTN.SPECIAL)])).toMatchObject({ moveId: 'nairE', tokens: 85 })
  expect(aerial(airborne(), [btn(BTN.C_LEFT)])).toMatchObject({ moveId: 'bair', tokens: 100 }) // no bairE
  const cool = airborne(); cool.players[0].tokens = 0; cool.players[0].tokenCooldown = 100
  expect(aerial(cool, [btn(BTN.C_RIGHT)]).moveId).toBe('fair')
})

// ---- Carb Armor pool (CharStats.armor) ----

// hit (player 0) has its jab (or ftilt) on its first active frame; arm (player 1) is in dspecial.
function armorDuel(move = 'jab', defId = 'arm'): GameState {
  const g = onGround(DEFS, ['hit', defId], [0, 26])
  startMove(g.players[1], 'dspecial', NEUTRAL, DEFS[defId])
  startMove(g.players[0], move, NEUTRAL, HIT)
  return g
}

test('a hit inside an armor window comes out of the pool: percent still taken, no launch', () => {
  const g = armorDuel()
  g.players[1].armorWait = 50
  resolveHits(g, DEFS)
  const t = g.players[1]
  expect(t.percent).toBe(100)
  expect(t.armorHp).toBe(260)
  expect(t.armorWait).toBe(0)
  expect([t.status, t.moveId, t.hitstun, t.vx, t.vy]).toEqual(['attack', 'dspecial', 0, 0, 0])
})

test('the hit that empties the pool breaks it: launch plus breakStun, one armorBreak event, pool at 0', () => {
  const g = armorDuel()
  g.players[1].armorHp = 60
  resolveHits(g, DEFS)
  const t = g.players[1]
  expect(t.armorHp).toBe(0)
  expect(t.status).toBe('hitstun')
  expect(t.hitstun).toBeGreaterThanOrEqual(10 + 120)
  expect(g.events.filter(e => e.kind === 'armorBreak')).toMatchObject([{ attacker: 0, target: 1 }])
  // With an empty pool the window no longer absorbs: a normal launch, no second break.
  g.events = []
  g.players[0].hitIds = []
  startMove(t, 'dspecial', NEUTRAL, ARM); t.hitstun = 0
  resolveHits(g, DEFS)
  expect(t.status).toBe('hitstun')
  expect(t.hitstun).toBeLessThan(120)
  expect(t.armorHp).toBe(0)
  expect(g.events.some(e => e.kind === 'armorBreak')).toBe(false)
})

test('multi-hits on a nearly empty pool: one break, no negative pool (Review Focus 4)', () => {
  const g = armorDuel('ftilt')
  g.players[1].armorHp = 20
  const ss = runFrames(g, DEFS, 40)
  expect(ss.flatMap(s => s.events).filter(e => e.kind === 'armorBreak').length).toBe(1)
  expect(Math.min(...ss.map(s => s.players[1].armorHp))).toBe(0)
  // Two attackers on the same frame: still one break, and the dizzy survives the second hit.
  const two = onGround(DEFS, ['hit', 'arm', 'hit'], [0, 26, 52])
  startMove(two.players[1], 'dspecial', NEUTRAL, ARM)
  startMove(two.players[0], 'jab', NEUTRAL, HIT); startMove(two.players[2], 'jab', NEUTRAL, HIT)
  two.players[1].armorHp = 10
  resolveHits(two, DEFS)
  expect(two.events.filter(e => e.kind === 'armorBreak').length).toBe(1)
  expect(two.players[1].armorHp).toBe(0)
  expect(two.players[1].hitstun).toBeGreaterThanOrEqual(120)
})

test('a hit outside a window leaves the pool but resets armorWait', () => {
  const g = onGround(DEFS, ['hit', 'arm'], [0, 26])
  startMove(g.players[0], 'jab', NEUTRAL, HIT)
  g.players[1].armorHp = 300; g.players[1].armorWait = 50
  resolveHits(g, DEFS)
  expect([g.players[1].armorHp, g.players[1].armorWait, g.players[1].status]).toEqual([300, 0, 'hitstun'])
})

test('the pool regenerates regenRate a frame once regenDelay frames pass without a hit, up to max', () => {
  const g = onGround(DEFS, ['arm', 'tester'], [0, 200])
  g.players[0].armorHp = 100
  const ss = runFrames(g, DEFS, 400)
  expect(p0(ss, 88).armorHp).toBe(100)
  expect(p0(ss, 89).armorHp).toBe(101)
  expect(p0(ss, 99).armorHp).toBe(111)
  expect(p0(ss).armorHp).toBe(360)
})

test('without a pool an armor window absorbs nothing', () => {
  const g = armorDuel('jab', 'arm0')
  resolveHits(g, DEFS)
  expect(g.players[1].status).toBe('hitstun')
})
