import { expect, test } from 'vitest'
import type { CharacterDef, MoveDef, ProjectileDef } from '../src/characters/types'
import { fmul, toFixed } from '../src/sim/fixed'
import { startMove } from '../src/sim/moves'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { NEUTRAL, type FrameInput, type GameState, type Projectile } from '../src/sim/types'
import { defsWith, synthChar } from './fixtures/synth'

const f = toFixed
const shot: ProjectileDef = { move: 'nspecial', w: f(10), h: f(10), vx: f(4), vy: 0, gravity: 0, life: 200, damage: 50, baseKb: f(2), kbGrowth: f(2), angle: 30, hitstun: 10 }
const SH: CharacterDef = synthChar('sh', { nspecial: { startup: 1, active: 1, endlag: 10, hitboxes: [], spawn: { frame: 1, kind: 0, x: f(20), y: 0 } } }, { projectiles: [shot] })
const wall: MoveDef = {
  startup: 1, active: 120, endlag: 5, hitboxes: [],
  reflect: { from: 1, to: 120, x: f(15), y: 0, w: f(20), h: f(50), damageMul: 384, speedMul: 486 },
}
const REF: CharacterDef = synthChar('ref', { dspecial: wall })
const DEFS = defsWith(SH, REF)

// Players on the main platform at the given x (px), facing the centre of the group; each listed
// reflector is put into its reflect move's active frames.
function scene(ids: string[], xs: number[], reflecting: number[]): GameState {
  const g = createGame(ids, 3, 1, { defs: DEFS, training: true })
  g.players.forEach((p, i) => {
    p.x = f(xs[i]); p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle'; p.facing = xs[i] <= 0 ? 1 : -1
  })
  for (const i of reflecting) { startMove(g.players[i], 'dspecial', NEUTRAL, DEFS.ref); g.players[i].statusFrame = 1 }
  return g
}
const shotAt = (owner: number, x: number, vx: number): Projectile =>
  ({ owner, charId: 'sh', kind: 0, x: f(x), y: f(-25), vx, vy: 0, facing: vx > 0 ? 1 : -1, life: 200, dmgScale: 256, reflected: 0 } as Projectile)

function run(s: GameState, n: number, until?: (s: GameState) => boolean): GameState {
  const neutral: FrameInput[] = s.players.map(() => NEUTRAL)
  for (let i = 0; i < n; i++) {
    s = step(s, neutral, neutral, MAIN_STAGE, DEFS)
    if (until?.(s)) break
  }
  return s
}

test('a projectile meeting an active reflect box flies back with 1.9x speed, credits the reflector and deals 1.5x damage to its shooter', () => {
  let s = scene(['sh', 'ref'], [0, 100], [1])
  s.projectiles.push(shotAt(0, 30, f(4)))
  s = run(s, 60, x => x.events.some(e => e.kind === 'reflect'))
  const ev = s.events.find(e => e.kind === 'reflect')!
  expect(ev.attacker).toBe(1)
  expect(ev.target).toBe(0)
  const pr = s.projectiles[0]
  expect(pr.owner).toBe(1)
  expect(pr.facing).toBe(-1)
  expect(pr.vx).toBe(-fmul(f(4), 486))
  expect(pr.dmgScale).toBe(384)
  expect(pr.reflected).toBe(1)
  expect(s.players[1].percent).toBe(0)
  s = run(s, 60, x => x.players[0].percent > 0)
  expect(s.players[0].percent).toBe(75)
})

test('no reflect outside the reflect window', () => {
  let s = scene(['sh', 'ref'], [0, 100], [])
  s.projectiles.push(shotAt(0, 30, f(4)))
  s = run(s, 60, x => x.players[1].percent > 0)
  expect(s.players[1].percent).toBe(50)
})

test('a reflected projectile still uses its original character stats after the owner changes', () => {
  let s = scene(['sh', 'ref'], [0, 100], [1])
  s.projectiles.push(shotAt(0, 30, f(4)))
  s = run(s, 60, x => x.events.some(e => e.kind === 'reflect'))
  expect(s.projectiles[0].charId).toBe('sh')
  expect(s.players[s.projectiles[0].owner].charId).toBe('ref') // REF has no projectiles of its own
})

test('reflected twice: damage compounds to 2.25x and life keeps counting down', () => {
  let s = scene(['sh', 'ref', 'ref'], [0, 60, -60], [1, 2])
  s.players[0].x = f(250)
  s.projectiles.push(shotAt(0, 0, f(4)))
  let frames = 0
  s = run(s, 120, x => { frames++; return x.projectiles[0]?.reflected === 2 })
  const pr = s.projectiles[0]
  expect(pr.reflected).toBe(2)
  expect(pr.owner).toBe(2)
  expect(pr.dmgScale).toBe(576)
  expect(pr.life).toBe(200 - frames)
})

test("the shooter's KO no longer removes a projectile someone else reflected; the reflector's KO does", () => {
  let s = scene(['sh', 'ref'], [0, 100], [1])
  s.projectiles.push(shotAt(0, 30, f(4)))
  s = run(s, 60, x => x.events.some(e => e.kind === 'reflect'))
  s.players[0].x = MAIN_STAGE.blast.left - f(10)
  s = run(s, 1)
  expect(s.projectiles).toHaveLength(1)
  s.players[1].x = MAIN_STAGE.blast.right + f(10)
  s = run(s, 1)
  expect(s.projectiles).toHaveLength(0)
})
