// Move frames below are statusFrames (doc frame - 1, characters/build.ts dhb).
import * as THREE from 'three'
import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { FxLedger } from '../src/render3d/fx/ledger'
import { predictKO } from '../src/render3d/fx/launch'
import { moveEffects } from '../src/render3d/fx/moves'
import { sparkSpec } from '../src/render3d/fx/sparks'
import { toFixed, toPx } from '../src/sim/fixed'
import { projectileStats } from '../src/sim/projectiles'
import { MAIN_STAGE } from '../src/sim/stage'
import { createGame } from '../src/sim/state'
import type { GameState, Projectile, SimEvent } from '../src/sim/types'

const f = toFixed
const E = CHARACTERS.ekansh
const ev = (kind: SimEvent['kind'], attacker: number, target: number, damage = 50): SimEvent => ({ kind, x: 0, y: 0, attacker, target, damage, angle: 45 })
const at = (frame: number, events: SimEvent[]): GameState => ({ ...createGame(['ekansh', 'marco'], 1, 1), frame, events })

test('FxLedger returns each event once', () => {
  const l = new FxLedger()
  const s = at(10, [ev('hit', 0, 1), ev('shield', 1, 0)])
  expect(l.take(s)).toHaveLength(2)
  expect(l.take(s)).toHaveLength(0) // the same frame rendered again
  expect(l.take(at(11, [ev('hit', 0, 1)]))).toHaveLength(1) // a new frame
})

test('FxLedger after a rewind of 4 frames does not re-emit events it saw, and emits events that are new in the re-simulated frames', () => {
  const l = new FxLedger()
  for (let fr = 1; fr <= 10; fr++) l.take(at(fr, fr === 8 ? [ev('hit', 0, 1)] : []))
  expect(l.take(at(6, []))).toHaveLength(0) // rewound to frame 6
  // The re-simulation confirms the same hit on frame 8: it already sparked, so it is not new (no double).
  expect(l.take(at(8, [ev('hit', 0, 1)]))).toHaveLength(0)
  // A hit the re-simulation produces differently is new.
  expect(l.take(at(9, [ev('hit', 1, 0)]))).toHaveLength(1)
})

test('FxLedger keys batched tick events by their own frame', () => {
  const l = new FxLedger()
  const s = { ...at(10, [ev('hit', 0, 1)]), tickEvents: [{ frame: 9, events: [ev('hit', 0, 1)] }, { frame: 10, events: [ev('hit', 0, 1)] }] }
  expect(l.take(s)).toHaveLength(2) // the same multi-hit on two ticks sparks twice
  expect(l.take(at(10, [ev('hit', 0, 1)]))).toHaveLength(0) // frame 10 already seen in the batch
})

test('sparkSpec scales with damage; shield sparks are smaller', () => {
  const weak = sparkSpec(ev('hit', 0, 1, 20)), strong = sparkSpec(ev('hit', 0, 1, 150))
  expect(weak.size).toBeCloseTo(8 + 20 * 0.12)
  expect(strong.size).toBeGreaterThan(weak.size)
  expect(strong.streaks).toBeGreaterThanOrEqual(weak.streaks)
  const sh = sparkSpec(ev('shield', 0, 1, 150))
  expect(sh.size).toBeCloseTo(strong.size / 2)
  expect(sh.color).not.toBe(strong.color)
})

test('predictKO: a strong upward launch near the top is a KO; a weak one is not', () => {
  const p = createGame(['ekansh', 'marco'], 1, 1).players[1]
  const def = CHARACTERS[p.charId]
  p.status = 'hitstun'; p.x = 0; p.y = f(-400); p.vx = 0; p.vy = f(-30); p.hitstun = 40
  expect(predictKO(p, def, MAIN_STAGE)).toBe(true)
  p.vy = f(-3); p.hitstun = 10
  expect(predictKO(p, def, MAIN_STAGE)).toBe(false)
  p.vy = f(-14); p.hitstun = 0 // not in hitstun any more
  expect(predictKO(p, def, MAIN_STAGE)).toBe(false)
})

function ekansh(moveId: string, statusFrame: number, facing: 1 | -1 = 1) {
  const p = createGame(['ekansh', 'marco'], 1, 1).players[0]
  p.x = 0; p.y = 0; p.facing = facing; p.status = 'attack'; p.moveId = moveId; p.statusFrame = statusFrame
  return p
}

test('moveEffects: up air and forward smash give a vent from the laptop across the active span, up for up air and sideways for forward smash', () => {
  const up = moveEffects(ekansh('uair', 16), E)
  expect(up).toHaveLength(1)
  expect(up[0]).toMatchObject({ kind: 'vent', dir: 'up', alpha: 1 })
  expect(up[0].y).toBeGreaterThan(0) // starts above the body centre (world y up) ...
  expect(up[0].w).toBeGreaterThan(up[0].h * 3) // ... and reaches far along its axis
  expect(moveEffects(ekansh('uair', 17), E)[0].alpha).toBeLessThan(1) // between ticks: weaker, still there
  const fin = moveEffects(ekansh('uair', 33), E)[0]
  expect(fin.power).toBe(1) // the final hit is the surge
  expect(fin.h).toBeGreaterThan(up[0].h)
  expect(moveEffects(ekansh('uair', 15), E)).toEqual([]) // before the span
  const side = moveEffects(ekansh('fsmash', 20, -1), E)
  expect(side[0]).toMatchObject({ kind: 'vent', dir: 'side', alpha: 1 })
  expect(side[0].x).toBeLessThan(0) // facing left: vents to the left
  // the far end reaches the hitbox's far end (76 + 124 / 2 = 138 px)
  expect(Math.abs(side[0].x) + side[0].w).toBeCloseTo(138)
  expect(moveEffects(ekansh('jab', 5), E)).toEqual([]) // ordinary hits have no move effect
})

test('up smash gives arcBursts along the arc, the live one at alpha 1, and an arcPop at the back end rising straight up', () => {
  const mid = moveEffects(ekansh('usmash', 18), E) // third burst live
  expect(mid.map(e => e.kind)).toEqual(['arcBurst', 'arcBurst', 'arcBurst'])
  expect(mid[2].alpha).toBe(1)
  expect(mid[0].alpha).toBeLessThan(mid[1].alpha)
  expect(mid.map(e => e.x)).toEqual([46, 30, 0]) // front to back along the arc
  const pop = moveEffects(ekansh('usmash', 26), E)
  const last = pop[pop.length - 1]
  expect(last).toMatchObject({ kind: 'arcPop', dir: 'up', alpha: 1, x: -46, y: 32 }) // from the back end, not above him
  const flipped = moveEffects(ekansh('usmash', 26, -1), E)
  expect(flipped[flipped.length - 1].x).toBe(46)
})

test('nspecial charging gives a chargeBall whose size matches projectileStats at the stored power', () => {
  const pd = E.projectiles![E.moves.nspecialFire.spawn!.kind]
  const p = ekansh('nspecial', 12)
  for (const stored of [0, 66, 132]) {
    p.storedCharge = stored
    const b = moveEffects(p, E)
    expect(b).toHaveLength(1)
    const power = Math.floor((stored * 256) / 132)
    const st = projectileStats(pd, { power, age: 0, dmgScale: 256 } as Projectile)
    expect(b[0]).toMatchObject({ kind: 'chargeBall', power, alpha: 1 })
    expect(b[0].w).toBeCloseTo(toPx(st.w))
  }
  expect(moveEffects(ekansh('nspecial', 5), E)).toEqual([]) // before the compile starts
  const fire = ekansh('nspecialFire', 1)
  fire.storedCharge = 132
  expect(moveEffects(fire, E)[0].kind).toBe('chargeBall') // held out until the shot leaves
  fire.statusFrame = 2
  expect(moveEffects(fire, E)).toEqual([])
})

test('a stored charge gives a 0.6x ball only while free', () => {
  const p = ekansh('nspecial', 12)
  p.storedCharge = 132
  const full = moveEffects(p, E)[0]
  p.status = 'idle'; p.moveId = null
  const b = moveEffects(p, E)[0]
  expect(b.kind).toBe('chargeBall')
  expect(b.w).toBeCloseTo(full.w * 0.6)
  expect(b.alpha).toBeLessThan(1)
  p.status = 'hitstun'
  expect(moveEffects(p, E)).toEqual([])
  p.status = 'attack'; p.moveId = 'jab'; p.statusFrame = 3
  expect(moveEffects(p, E)).toEqual([])
})

test('down special gives a reflector while its window is open', () => {
  expect(moveEffects(ekansh('dspecial', 3), E).map(e => e.kind)).toEqual(['reflector'])
  expect(moveEffects(ekansh('dspecial', 2), E)).toEqual([])
})

test("effects of a fighter KO'd this frame are dropped", () => {
  const p = ekansh('uair', 16)
  p.storedCharge = 100
  p.respawn = 60 // checkKOs parks a KO'd player with respawn > 0
  expect(moveEffects(p, E)).toEqual([])
  p.respawn = 0; p.status = 'dead'
  expect(moveEffects(p, E)).toEqual([])
})

test('the shield does not use transmission (it would re-render the scene every frame)', async () => {
  const { createShield } = await import('../src/render3d/fx/shield')
  const fx = new THREE.Group()
  const v = createShield({ fx })
  const s = createGame(['ekansh', 'marco'], 1, 1)
  s.players[1].status = 'shield'
  v.update(s, 0)
  const mats: THREE.Material[] = []
  fx.traverse(o => { const m = (o as THREE.Mesh).material; if (m) mats.push(...(Array.isArray(m) ? m : [m])) })
  expect(mats.length).toBeGreaterThan(0)
  for (const m of mats) expect((m as THREE.MeshPhysicalMaterial).transmission ?? 0).toBe(0)
})
