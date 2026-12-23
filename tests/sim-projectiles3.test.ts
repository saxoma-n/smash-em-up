import { expect, test } from 'vitest'
import { hb } from '../src/characters/build'
import type { CharacterDef, MoveDef, ProjectileDef } from '../src/characters/types'
import { toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { BTN, NEUTRAL, type FrameInput, type GameState, type Projectile } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'
import { onGround, runFrames } from './helpers/duel'

const f = toFixed
const btn = (buttons: number): FrameInput => ({ buttons, sx: 0, sy: 0 })
const empty = (extra: Partial<MoveDef> = {}): MoveDef => ({ startup: 5, active: 1, endlag: 5, hitboxes: [], ...extra })
const base = { move: 'nspecial', w: f(10), h: f(10), vx: 0, vy: 0, gravity: 0, life: 100, damage: 50, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 10 }
const BALL = 0, ICON = 1, PILLAR = 2, HAT = 3, BEAM = 4, SHORTHAT = 5
const PROJ: ProjectileDef[] = [
  { ...base, vy: f(4), floor: 'bounce' },
  { ...base, vy: f(3), life: 60, floor: 'burst', onContact: { spawn: PILLAR } },
  { ...base, move: 'sspecial', w: f(30), h: f(120), damage: 15, life: 51, pierce: true, rehit: 5, finalHit: { at: 50, damage: 40, baseKb: f(5), kbGrowth: f(6), angle: 90, hitstun: 20 } },
  { ...base, move: 'sspecial', w: f(28), h: f(20), vx: f(5), life: 200, damage: 110, boomerang: { outFrames: 20, accel: f(0.5), returnHit: { damage: 90, baseKb: 0, kbGrowth: 0, angle: 80, hitstun: 15 }, catchLag: 6 } },
  { ...base, move: 'beam', life: 10, sustain: true, pierce: true },
  { ...base, move: 'sspecial', w: f(28), h: f(20), vx: f(5), life: 10, boomerang: { outFrames: 20, accel: f(0.5), returnHit: { damage: 90, baseKb: 0, kbGrowth: 0, angle: 80, hitstun: 15 }, catchLag: 6 } },
]
const PJ: CharacterDef = synthChar('pj', {
  sspecial: empty({ startup: 1, needsHat: true, spawn: { frame: 1, kind: HAT, x: f(20), y: 0 } }),
  beamMove: empty({ startup: 5, endlag: 5, hold: { frame: 5, button: BTN.SPECIAL }, spawn: { frame: 0, kind: BEAM, x: 0, y: 0 } }), // sustain needs the move that fires it
  jab: { startup: 0, active: 1, endlag: 5, hitboxes: [hb(20, 0, 40, 40, 5, 3, 4, 45, 10, 0, 0)] },
}, { projectiles: PROJ })
const DEFS = defsWith(PJ)

function shot(g: GameState, kind: number, x: number, y: number, extra: Partial<Projectile> = {}): Projectile {
  const pd = PROJ[kind]
  const pr: Projectile = { owner: 0, charId: 'pj', kind, x: f(x), y: f(y), vx: pd.vx, vy: pd.vy, facing: 1, life: pd.life, dmgScale: 256, reflected: 0, power: 0, age: 0, hits: [], ...extra }
  g.projectiles.push(pr)
  return pr
}
const far = () => onGround(DEFS, ['pj', 'tester'], [-250, 250])
const projHits = (ss: GameState[]) => ss.flatMap(s => s.events).filter(e => (e.kind === 'hit' || e.kind === 'shield') && e.attacker === 0)

test('floor bounce: crossing a platform top reflects vy x0.55 and keeps flying', () => {
  const g = far(); shot(g, BALL, 0, -20)
  const ss = runFrames(g, DEFS, 10)
  const k = ss.findIndex(s => s.projectiles[0].vy < 0)
  expect(k).toBeGreaterThan(0)
  expect(ss[k].projectiles[0]).toMatchObject({ y: -f(5), vy: -564 }) // 1024 * 141 / 256
})

test('floor burst: the projectile is replaced by its onContact spawn where it landed', () => {
  const g = far(); shot(g, ICON, 0, -20)
  const ss = runFrames(g, DEFS, 10)
  const k = ss.findIndex(s => s.projectiles[0]?.kind === PILLAR)
  expect(k).toBeGreaterThan(0)
  expect(ss[k].projectiles.length).toBe(1)
  expect(ss[k].projectiles[0]).toMatchObject({ owner: 0, charId: 'pj', age: 0, life: 51, hits: [] })
  expect(ss[k - 1].projectiles[0].kind).toBe(ICON)
})

test('onContact also fires on a player or a shield hit', () => {
  for (const shield of [false, true]) {
    const g = onGround(DEFS, ['pj', 'tester'], [-250, 100])
    shot(g, ICON, 100, -24, { vy: 0 })
    const ss = runFrames(g, DEFS, 2, i => (i === 1 && shield ? btn(BTN.SHIELD) : NEUTRAL))
    expect(projHits(ss).length).toBeGreaterThan(0)
    const s = ss.find(x => x.projectiles[0]?.kind === PILLAR)!
    expect(s.projectiles.length).toBe(1)
  }
})

test('pierce + rehit + finalHit: 10 ticks of 1.5% every 5 frames, then a 4.0% finisher, then gone', () => {
  const g = onGround(DEFS, ['pj', 'tester'], [-250, 100])
  shot(g, PILLAR, 100, -60)
  const ss = runFrames(g, DEFS, 60)
  const hits = projHits(ss)
  expect(hits.map(e => e.damage)).toEqual([...Array(10).fill(15), 40])
  expect(ss[59].players[1].percent).toBe(190)
  expect(ss[49].projectiles.length).toBe(0)
  expect(ss[48].projectiles.length).toBe(1)
  // With no one in it, the finisher still ends it on time.
  const lone = far(); shot(lone, PILLAR, 0, -60)
  const ls = runFrames(lone, DEFS, 51)
  expect([ls[48].projectiles.length, ls[49].projectiles.length]).toEqual([1, 0])
})

test('boomerang: hits on the way out, returns with returnHit, and the owner catches it (catchLag)', () => {
  const g = onGround(DEFS, ['pj', 'tester'], [0, 60])
  const ss = runFrames(g, DEFS, 80, (i, k) => (i === 0 && k === 0 ? btn(BTN.SPECIAL | BTN.RIGHT) : NEUTRAL))
  const spawned = ss.findIndex(s => s.projectiles.length > 0)
  expect(ss[spawned].players[0].hatOff).toBe(1)
  expect(projHits(ss).map(e => e.damage)).toEqual([110, 90])
  expect(projHits(ss)[1].angle).toBe(100) // returning leftward: 180 - 80
  const caught = ss.findIndex((s, k) => k > spawned && s.projectiles.length === 0)
  expect(caught).toBeGreaterThan(spawned + 20)
  expect(ss[caught].players[0]).toMatchObject({ hatOff: 0, status: 'landing', lag: 6 })
})

test('hit while the hat is out: it drops where it is, side special is locked until he walks over it (Review Focus 5)', () => {
  const g = onGround(DEFS, ['pj', 'pj'], [0, -26])
  g.players[1].facing = 1
  shot(g, HAT, 60, -24); g.players[0].hatOff = 1
  let ss = runFrames(g, DEFS, 2, (i, k) => (i === 1 && k === 0 ? btn(BTN.ATTACK) : NEUTRAL))
  const s = ss[0]
  expect(s.players[0].hatOff).toBe(2)
  expect(s.projectiles).toEqual([])
  expect(s.items).toMatchObject([{ kind: 'hat', owner: 0, heldBy: -1 }])
  // Locked while it lies on the floor.
  const locked = structuredClone(ss[1]); const p = locked.players[0]
  p.status = 'idle'; p.hitstun = 0; p.hitlag = 0; p.x = 0; p.y = 0; p.grounded = true; p.onPlatform = 0; p.vx = 0; p.vy = 0
  ss = runFrames(locked, DEFS, 1, i => (i === 0 ? btn(BTN.SPECIAL | BTN.RIGHT) : NEUTRAL))
  expect(ss[0].players[0].status).not.toBe('attack')
  // Walking over it restores the hat.
  const walk = structuredClone(ss[0]); walk.players[0].x = walk.items[0].x
  ss = runFrames(walk, DEFS, 2, (i, k) => (i === 0 && k === 1 ? btn(BTN.SPECIAL | BTN.RIGHT) : NEUTRAL))
  expect(ss[0].players[0].hatOff).toBe(0)
  expect(ss[0].items).toEqual([])
  expect(ss[1].players[0].moveId).toBe('sspecial')
})

test('a hat that expires uncaught drops as an item; a KO restores the hat (Review Focus 5)', () => {
  const g = far(); g.players[0].hatOff = 1
  shot(g, SHORTHAT, -200, -100)
  let ss = runFrames(g, DEFS, 12)
  expect(ss[9].items).toMatchObject([{ kind: 'hat', owner: 0 }])
  expect(ss[9].players[0].hatOff).toBe(2)
  const ko = structuredClone(ss[11]); ko.players[0].x = MAIN_STAGE.blast.left - f(10)
  ss = runFrames(ko, DEFS, 1)
  expect(ss[0].players[0].hatOff).toBe(0)
  expect(ss[0].items).toEqual([])
})

test('sustain: life does not count down while the owner holds the move on its hold frame', () => {
  const g = far()
  const p = g.players[0]
  p.status = 'attack'; p.moveId = 'beamMove'; p.statusFrame = 5
  shot(g, BEAM, 0, -100)
  const held = runFrames(g, DEFS, 20, i => (i === 0 ? btn(BTN.SPECIAL) : NEUTRAL))
  expect(held[19].projectiles[0].life).toBe(10)
  const rel = runFrames(g, DEFS, 20)
  expect(rel[19].projectiles.length).toBe(0)
})
