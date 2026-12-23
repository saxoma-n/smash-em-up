import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import type { CharacterDef } from '../src/characters/types'
import { toFixed } from '../src/sim/fixed'
import { ITEM_TABLET, TABLET_PROJECTILE } from '../src/sim/items'
import { MAIN_STAGE } from '../src/sim/stage'
import { BTN, NEUTRAL, type FrameInput, type GameState, type Item } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'
import { onGround, runFrames } from './helpers/duel'

const f = toFixed
const btn = (buttons: number): FrameInput => ({ buttons, sx: 0, sy: 0 })
const ATK = btn(BTN.ATTACK)
const HIT: CharacterDef = synthChar('hit', {
  jab: { startup: 0, active: 1, endlag: 5, hitboxes: [hb(20, 0, 40, 40, 5, 3, 4, 45, 10, 0, 0)] },
})
const DEFS = defsWith(HIT)
const tablet = (x: number, extra: Partial<Item> = {}): Item => ({ kind: 'tablet', owner: 0, x: f(x), y: 0, vx: 0, vy: 0, life: 600, heldBy: -1, ...extra })

test('the tablet projectile matches the owner decision: fast, 18.0%, heavy knockback', () => {
  expect(ITEM_TABLET).toBe(-1)
  expect(TABLET_PROJECTILE).toMatchObject({ w: f(20), h: f(26), vx: f(9), life: 60, damage: 180, baseKb: f(6), kbGrowth: f(9), angle: 35, hitstun: 22 })
})

test('ATTACK over an unheld item picks it up instead of attacking; the next ATTACK throws it', () => {
  const g = onGround(DEFS, ['hit', 'tester'], [-150, 100])
  g.items.push(tablet(100))
  const ss = runFrames(g, DEFS, 40, (i, k) => (i === 1 && (k === 0 || k === 2) ? ATK : NEUTRAL))
  const [, t] = ss[0].players
  expect(t.item).toBe(0)
  expect(t.status).not.toBe('attack')
  expect(ss[0].items[0].heldBy).toBe(1)
  expect(ss[0].events).toMatchObject([{ kind: 'pickup', target: 1 }])
  expect(ss[1].items[0]).toMatchObject({ x: t.x, y: t.y }) // carried
  // Thrown: the item becomes a tablet projectile flying the thrower's way.
  const s = ss[2]
  expect(s.items).toEqual([])
  expect(s.players[1]).toMatchObject({ item: -1 })
  expect(s.players[1].status).not.toBe('attack')
  expect(s.events.some(e => e.kind === 'throw' && e.attacker === 1)).toBe(true)
  expect(s.projectiles).toMatchObject([{ owner: 1, kind: ITEM_TABLET, vx: -f(9) + 0 }])
  // It reaches player 0 and hits for 18.0%.
  expect(ss[39].players[0].percent).toBe(180)
})

test('ATTACK with no item in reach attacks as usual', () => {
  const g = onGround(DEFS, ['hit', 'tester'], [-150, 100])
  g.items.push(tablet(0))
  const ss = runFrames(g, DEFS, 1, i => (i === 1 ? ATK : NEUTRAL))
  expect(ss[0].players[1].moveId).toBe('jab')
  expect(ss[0].items[0].heldBy).toBe(-1)
})

test('two fighters pressing on one item on the same frame: only the lower index gets it (Review Focus 2)', () => {
  const g = onGround(DEFS, ['hit', 'tester'], [100, 104])
  g.items.push(tablet(102))
  const s = runFrames(g, DEFS, 1, () => ATK)[0]
  expect(s.items[0].heldBy).toBe(0)
  expect([s.players[0].item, s.players[1].item]).toEqual([0, -1])
})

test('a held item drops when its holder is hit (Review Focus 2)', () => {
  const g = onGround(DEFS, ['hit', 'tester'], [0, 26])
  g.items.push(tablet(26, { heldBy: 1 })); g.players[1].item = 0
  const ss = runFrames(g, DEFS, 60, (i, k) => (i === 0 && k === 0 ? ATK : NEUTRAL))
  expect(ss[0].players[1].item).toBe(-1)
  expect(ss[0].items[0].heldBy).toBe(-1)
  expect(ss[59].items[0]).toMatchObject({ y: 0, vy: 0, heldBy: -1 }) // fell back to the floor
})

test('a KO removes the held item and keeps the other holders\' indexes right (Review Focus 2)', () => {
  const g = onGround(DEFS, ['hit', 'tester', 'tester'], [0, 100, 200])
  g.items.push(tablet(100, { heldBy: 1 }), tablet(200, { heldBy: 2 }))
  g.players[1].item = 0; g.players[2].item = 1
  g.players[1].x = MAIN_STAGE.blast.right + f(10)
  const s = runFrames(g, DEFS, 1)[0]
  expect(s.players[1].item).toBe(-1)
  expect(s.items.length).toBe(1)
  expect(s.players[2].item).toBe(0)
  expect(s.items[0].heldBy).toBe(2)
  // The respawned fighter never carries it.
  expect(runFrames(s, DEFS, 200).every(x => x.players[1].item === -1)).toBe(true)
})

test('items fall onto platforms, leave at the blast zone, and unheld tablets expire', () => {
  const g = onGround(DEFS, ['hit', 'tester'], [-250, 250])
  g.items.push(tablet(0, { y: f(-60), life: 30 }), tablet(400, { y: f(-60) }))
  const ss = runFrames(g, DEFS, 200)
  expect(ss[25].items[0]).toMatchObject({ y: 0, vy: 0 })
  expect(ss[28].items.length).toBe(2)
  expect(ss[29].items.length).toBe(1) // life 30 ran out
  expect(ss[199].items.length).toBe(0) // the off-stage one fell out of the blast zone
})

test('a hat item is picked up by its owner by touch, and ignored by everyone else', () => {
  const g = onGround(DEFS, ['hit', 'tester'], [-150, 100])
  g.items.push({ kind: 'hat', owner: 0, x: f(100), y: 0, vx: 0, vy: 0, life: 0, heldBy: -1 })
  g.players[0].hatOff = 2
  let ss = runFrames(g, DEFS, 100, i => (i === 1 ? ATK : NEUTRAL))
  expect(ss[99].items.length).toBe(1) // tester can't take it, and it never expires
  expect(ss[99].players[1].item).toBe(-1)
  const own = structuredClone(ss[99]) as GameState
  own.players[0].x = f(100)
  ss = runFrames(own, DEFS, 1)
  expect(ss[0].items).toEqual([])
  expect(ss[0].players[0].hatOff).toBe(0)
})
