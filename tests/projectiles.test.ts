import { expect, test } from 'vitest'
import { TESTER as BRUISER } from './fixtures/tester'
import { validateCharacters } from '../src/characters'
import type { CharacterDef } from '../src/characters/types'
import { checkKOs, resolveHits } from '../src/sim/combat'
import { SHIELD_DRAIN } from '../src/sim/defense'
import { toFixed } from '../src/sim/fixed'
import { MAX_PROJECTILES, spawnProjectiles, stepProjectiles } from '../src/sim/projectiles'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState, type Projectile } from '../src/sim/types'

const f = toFixed
const shot = { move: 'special', w: f(10), h: f(10), vx: f(4), vy: 0, gravity: 0, life: 30, damage: 50, baseKb: f(2), kbGrowth: f(2), angle: 30, hitstun: 10 }
// Synthetic bruiser whose special fires kind 0 on frame 3. Kind 1 is an arcing copy for the gravity test.
const SHOOTER: CharacterDef = {
  ...BRUISER,
  moves: { ...BRUISER.moves, special: { ...BRUISER.moves.special, hitboxes: [], spawn: { frame: 3, kind: 0, x: f(20), y: 0 } } },
  projectiles: [shot, { ...shot, gravity: f(1) }],
}
const DEFS = { tester: SHOOTER }
const st = SHOOTER.stats
const h = st.height

// n grounded idle players on the main platform at the given x positions, facing right.
function field(xs: number[]): GameState {
  const g = createGame(xs.map(() => 'tester'), 3, 1)
  g.players.forEach((p, i) => { p.x = xs[i]; p.y = 0; p.grounded = true; p.onPlatform = 0; p.jumpsLeft = 2; p.status = 'idle'; p.facing = 1 })
  return g
}
function proj(over: Partial<Projectile> = {}): Projectile {
  return { owner: 0, charId: 'tester', kind: 0, dmgScale: 256, reflected: 0, power: 0, age: 0, hits: [], x: 0, y: -(h >> 1), vx: f(4), vy: 0, facing: 1, life: 30, ...over }
}
function run(s: GameState, frames: number, inputs: FrameInput[]): GameState {
  for (let i = 0; i < frames; i++) s = step(s, inputs, inputs, MAIN_STAGE, DEFS)
  return s
}

test('spawn fires one projectile on the spawn frame at body centre + mirrored offset', () => {
  for (const frame of [2, 3, 4]) {
    const s = field([f(50), f(200)])
    const p = s.players[0]
    p.facing = -1; p.status = 'attack'; p.moveId = 'special'; p.statusFrame = frame
    spawnProjectiles(s, DEFS)
    if (frame === 3) expect(s.projectiles).toEqual([{ owner: 0, charId: 'tester', kind: 0, dmgScale: 256, reflected: 0, power: 0, age: 0, x: p.x - f(20), y: p.y - (h >> 1), vx: -f(4), vy: 0, facing: -1, life: 30, hits: [] }])
    else expect(s.projectiles).toEqual([])
  }
})

test('projectile integrates vx/vy with gravity and is removed after life frames', () => {
  const s = field([f(-250), f(250)])
  const y0 = f(-300)
  s.projectiles.push(proj({ kind: 1, x: 0, y: y0, vx: f(1) }))
  stepProjectiles(s, DEFS, MAIN_STAGE); stepProjectiles(s, DEFS, MAIN_STAGE)
  expect(s.projectiles[0].vy).toBe(2 * f(1)); expect(s.projectiles[0].y).toBe(y0 + 3 * f(1)); expect(s.projectiles[0].x).toBe(f(2))
  expect(s.projectiles[0].life).toBe(28)

  const t = field([f(-250), f(250)])
  t.projectiles.push(proj({ x: 0, y: f(-300) }))
  for (let i = 0; i < 29; i++) stepProjectiles(t, DEFS, MAIN_STAGE)
  expect(t.projectiles).toHaveLength(1)
  stepProjectiles(t, DEFS, MAIN_STAGE)
  expect(t.projectiles).toEqual([])
})

test('projectile leaving the blast zone is removed', () => {
  const s = field([f(-250), f(250)])
  s.projectiles.push(proj({ x: MAIN_STAGE.blast.right - f(2) }), proj({ x: 0, y: f(-300), vx: 0 }))
  stepProjectiles(s, DEFS, MAIN_STAGE)
  expect(s.projectiles).toEqual([proj({ x: 0, y: f(-300), vx: 0, life: 29, age: 1 })])
})

test('spawn is skipped while MAX_PROJECTILES are live', () => {
  const s = field([f(50), f(200)])
  for (let i = 0; i < MAX_PROJECTILES; i++) s.projectiles.push(proj({ y: f(-300), vx: 0 }))
  const p = s.players[0]
  p.status = 'attack'; p.moveId = 'special'; p.statusFrame = 3
  spawnProjectiles(s, DEFS)
  expect(MAX_PROJECTILES).toBe(8)
  expect(s.projectiles).toHaveLength(8)
})

test('projectile hit: damage, hitstun, launch along the projectile facing, projectile removed', () => {
  const s = field([f(-250), f(100)])
  const t = s.players[1]
  s.projectiles.push(proj({ x: f(105), facing: -1, vx: -f(4) }))
  resolveHits(s, DEFS)
  expect(t.percent).toBe(50)
  expect(t.status).toBe('hitstun'); expect(t.hitstun).toBeGreaterThanOrEqual(10)
  expect(Math.sign(t.vx)).toBe(-1)
  expect(t.vy).toBeLessThan(0)
  expect(s.projectiles).toEqual([])
})

test('owner is never hit by its own projectile; an invulnerable target lets it pass and it stays live', () => {
  const s = field([f(0), f(100)])
  s.projectiles.push(proj({ x: 0 }), proj({ owner: 0, x: f(100) }))
  s.players[1].invuln = 10
  resolveHits(s, DEFS)
  expect(s.players[0].percent).toBe(0); expect(s.players[1].percent).toBe(0)
  expect(s.projectiles).toHaveLength(2)
})

test('shielded target: shield -= damage*256, no percent or launch, projectile destroyed, player behind never hit', () => {
  // Owner at 0, shielder at 40 px, open target at 60 px; the projectile flies right from the owner's centre.
  let s = field([0, f(40), f(60)])
  s.projectiles.push(proj())
  s = run(s, 20, [NEUTRAL, { buttons: BTN.SHIELD, sx: 0, sy: 0 }, NEUTRAL])
  const [, shielder, behind] = s.players
  expect(shielder.percent).toBe(0); expect(shielder.vx).toBe(0); expect(shielder.status).toBe('shield')
  // The shield does not drain during its 6 frames of shield stun (shieldstunFor: 5.0% -> 6).
  expect(shielder.shield).toBe(st.shieldMax - 5 * 256 - (20 - 6) * SHIELD_DRAIN)
  expect(behind.percent).toBe(0)
  expect(s.projectiles).toEqual([])
})

test('owner KO-d: its projectiles vanish on the KO frame and never hit; other owners keep theirs', () => {
  // Direct: checkKOs removes only the KO'd owner's projectiles.
  const d = field([0, f(100)])
  d.players[0].x = MAIN_STAGE.blast.right + f(10)
  d.projectiles.push(proj({ owner: 0, y: f(-300) }), proj({ owner: 1, y: f(-300) }), proj({ owner: 0, y: f(-350) }))
  checkKOs(d, MAIN_STAGE)
  expect(d.projectiles).toEqual([proj({ owner: 1, y: f(-300) })])

  // Through step: owner 0's projectile is a few frames from p1 when 0 is KO'd, and never lands.
  let s = field([0, f(100), f(-200)])
  s.players[0].x = MAIN_STAGE.blast.left - f(10)
  s.projectiles.push(proj({ owner: 0, x: f(60) }), proj({ owner: 2, x: f(-200), y: f(-400), vx: 0 }))
  s = run(s, 1, [NEUTRAL, NEUTRAL, NEUTRAL])
  expect(s.players[0].respawn).toBeGreaterThan(0)
  expect(s.projectiles.map(p => p.owner)).toEqual([2])
  s = run(s, 20, [NEUTRAL, NEUTRAL, NEUTRAL])
  expect(s.players[1].percent).toBe(0)
})

test('through step: a fired projectile hits a target 100 px away', () => {
  let s = field([0, f(100)])
  const SPECIAL: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
  s = step(s, [SPECIAL, NEUTRAL], [NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
  let hitAt = -1
  for (let i = 1; i < 40 && hitAt < 0; i++) {
    s = step(s, [NEUTRAL, NEUTRAL], [i === 1 ? SPECIAL : NEUTRAL, NEUTRAL], MAIN_STAGE, DEFS)
    if (s.players[1].percent > 0) hitAt = i
  }
  const t = s.players[1]
  expect(hitAt).toBeGreaterThan(0)
  expect(t.percent).toBe(50)
  expect(t.vx).toBeGreaterThan(0)
  expect(s.projectiles).toEqual([])
})

test('validateCharacters throws when spawn.kind does not index projectiles', () => {
  expect(() => validateCharacters({ tester: SHOOTER })).not.toThrow()
  expect(() => validateCharacters({ tester: { ...SHOOTER, projectiles: undefined } })).toThrow(/spawn.kind/)
  const bad = { ...SHOOTER, moves: { ...SHOOTER.moves, special: { ...SHOOTER.moves.special, spawn: { frame: 3, kind: 2, x: 0, y: 0 } } } }
  expect(() => validateCharacters({ tester: bad })).toThrow(/spawn.kind/)
})
