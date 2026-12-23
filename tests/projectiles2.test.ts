import { expect, test } from 'vitest'
import type { CharacterDef, ProjectileDef } from '../src/characters/types'
import { toFixed } from '../src/sim/fixed'
import { projectileStats } from '../src/sim/projectiles'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { NEUTRAL, type GameState, type Projectile } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'

const f = toFixed
const orb: ProjectileDef = {
  move: 'nspecial', w: f(10), h: f(10), vx: f(2), vy: 0, gravity: 0, life: 200, damage: 40, baseKb: f(2), kbGrowth: f(2), angle: 30, hitstun: 10,
  full: { w: f(30), h: f(60), vx: f(6), damage: 260, baseKb: f(6), kbGrowth: f(8) },
}
const spark: ProjectileDef = { move: 'fair', w: f(10), h: f(10), vx: 0, vy: 0, gravity: 0, life: 200, damage: 80, baseKb: f(2), kbGrowth: f(2), angle: 30, hitstun: 10, decay: { after: 5, damage: 60 } }
const packet: ProjectileDef = { move: 'sspecial', w: f(8), h: f(8), vx: f(2), vy: 0, gravity: 0, life: 200, damage: 75, baseKb: f(2), kbGrowth: f(2), angle: 30, hitstun: 10, homing: { accel: 32, maxVy: 256 } }
const P: CharacterDef = synthChar('pp', {}, { projectiles: [orb, spark, packet] })
const DEFS = defsWith(P)

const pr = (kind: number, over: Partial<Projectile> = {}): Projectile =>
  ({ owner: 0, charId: 'pp', kind, x: 0, y: f(-25), vx: 0, vy: 0, facing: 1, life: 200, dmgScale: 256, reflected: 0, power: 0, age: 0, hits: [], ...over })

test('power 0 uses base stats, 256 uses full, 128 is halfway', () => {
  expect(projectileStats(orb, pr(0))).toMatchObject({ w: f(10), h: f(10), damage: 40, baseKb: f(2), kbGrowth: f(2) })
  expect(projectileStats(orb, pr(0, { power: 256 }))).toMatchObject({ w: f(30), h: f(60), damage: 260, baseKb: f(6), kbGrowth: f(8) })
  expect(projectileStats(orb, pr(0, { power: 128 }))).toMatchObject({ w: f(20), h: f(35), damage: 150, baseKb: f(4), kbGrowth: f(5) })
})

test('decay switches damage once age passes after (full damage for the first `after` frames)', () => {
  expect(projectileStats(spark, pr(1, { age: 5 })).damage).toBe(80)
  expect(projectileStats(spark, pr(1, { age: 6 })).damage).toBe(60)
  expect(projectileStats(spark, pr(1, { age: 6, dmgScale: 384 })).damage).toBe(90) // scale applies last
})

function field(): GameState {
  const g = createGame(['pp', 'tester'], 3, 1, { defs: DEFS, training: true })
  g.players.forEach((p, i) => { p.x = i === 0 ? f(-200) : f(150); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle' })
  return g
}

test('a homing projectile climbs toward a target above it and never exceeds maxVy', () => {
  let s = field()
  s.players[1].x = f(250); s.players[1].y = f(-100); s.players[1].grounded = false; s.players[1].status = 'fall'
  s.players[1].onPlatform = -1
  s.projectiles.push(pr(2, { x: f(-150), y: f(-25), vx: f(2) }))
  const vys: number[] = []
  for (let i = 0; i < 12; i++) {
    s.players[1].y = f(-100); s.players[1].vy = 0 // pin the target in the air
    s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
    vys.push(s.projectiles[0].vy)
  }
  expect(vys[0]).toBe(-32)
  expect(Math.min(...vys)).toBe(-256)
  expect(vys.every(v => v >= -256)).toBe(true)
  expect(s.projectiles[0].vx).toBe(f(2))
})

test('with no target, homing flies straight', () => {
  let s = field()
  s.players[1].status = 'dead'
  s.projectiles.push(pr(2, { x: f(-150), vx: f(2) }))
  for (let i = 0; i < 10; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
  expect(s.projectiles[0].vy).toBe(0)
  expect(s.projectiles[0].y).toBe(f(-25))
})

test('projectile hits use projectileStats (a decayed hit adds the decayed damage)', () => {
  let s = field()
  s.projectiles.push(pr(1, { x: f(150), y: f(-25), age: 9 }))
  s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
  expect(s.players[1].percent).toBe(60)
})

test('age counts frames flown', () => {
  let s = field()
  s.projectiles.push(pr(1, { x: f(0), y: f(-200) }))
  for (let i = 0; i < 3; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
  expect(s.projectiles[0].age).toBe(3)
})
