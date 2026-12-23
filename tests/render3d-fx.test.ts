// Move frames below are statusFrames (doc frame - 1, characters/build.ts dhb).
import * as THREE from 'three'
import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { PREM_SCALE } from '../src/characters/prem'
import { TABLET_LIFE } from '../src/sim/items'
import { FxLedger } from '../src/render3d/fx/ledger'
import { predictKO } from '../src/render3d/fx/launch'
import { moveEffects } from '../src/render3d/fx/moves'
import { buriedEffect, marcoEffects } from '../src/render3d/fx/marco'
import { premEffects } from '../src/render3d/fx/prem'
import { projectileLook } from '../src/render3d/fx/projectiles'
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

// Prem and Marco (Task 7): effects are drawn from move data and state, never hitbox outlines.
const P = CHARACTERS.prem, M = CHARACTERS.marco
function fighter(charId: 'prem' | 'marco', moveId: string | null, statusFrame = 0, facing: 1 | -1 = 1) {
  const s = createGame([charId, charId === 'prem' ? 'marco' : 'prem'], 1, 1)
  const p = s.players[0]
  p.x = 0; p.y = 0; p.facing = facing; p.statusFrame = statusFrame
  if (moveId) { p.status = 'attack'; p.moveId = moveId }
  return { s, p }
}

test('the Ekansh effects (vents, code ball, hex reflector) never show on Prem or Marco', () => {
  for (const [c, id, fr] of [['prem', 'dsmash', 18], ['prem', 'nspecial', 10], ['marco', 'dsmash', 23], ['marco', 'dspecial', 10]] as const) {
    const { p } = fighter(c, id, fr)
    p.storedCharge = 60
    expect(moveEffects(p, CHARACTERS[c])).toEqual([])
  }
})

test('Prem: an energized stylus swing gives an electric slash over the live hit; plastic swings do not', () => {
  const { s, p } = fighter('prem', 'fsmash', 15)
  const e = premEffects(p, P, s)
  expect(e).toEqual([expect.objectContaining({ kind: 'slash', x: 50 * PREM_SCALE, y: 6 * PREM_SCALE, w: 80 * PREM_SCALE, h: 30 * PREM_SCALE, alpha: 1 })]) // his design boxes, scaled with him
  const left = fighter('prem', 'fsmash', 15, -1)
  expect(premEffects(left.p, P, left.s)[0].x).toBe(-50 * PREM_SCALE)
  p.statusFrame = 19 // two frames after the late hit: fading
  expect(premEffects(p, P, s)[0].alpha).toBeLessThan(1)
  p.statusFrame = 30
  expect(premEffects(p, P, s)).toEqual([])
  for (const id of ['fsmashPlastic', 'fair', 'ftilt']) {
    const pl = fighter('prem', id, 16)
    expect(premEffects(pl.p, P, pl.s)).toEqual([])
  }
  const air = fighter('prem', 'fairE', 11)
  expect(premEffects(air.p, P, air.s).map(x => x.kind)).toEqual(['slash'])
  air.p.tokenCooldown = 300 // in cooldown nothing is energized
  expect(premEffects(air.p, P, air.s)).toEqual([])
})

test('Prem: up special code pulses burst as each pulse shot fires, a fizzle shows when the budget runs dry', () => {
  const { s, p } = fighter('prem', 'uspecial', 7)
  expect(premEffects(p, P, s)).toEqual([expect.objectContaining({ kind: 'pulse', power: 1, y: -toPx(P.moves.uspecial.spawns![0].y) })])
  p.statusFrame = 8
  expect(premEffects(p, P, s)[0].power).toBe(0)
  p.statusFrame = 11 // past the first pulse's glow
  expect(premEffects(p, P, s)).toEqual([])
  p.statusFrame = 17
  expect(premEffects(p, P, s).some(x => x.kind === 'pulse' && x.power === 1)).toBe(true)
  p.statusFrame = 21
  expect(premEffects(p, P, s)).toEqual([])
  // Running dry drops the tablet: the fizzle lasts while it is fresh.
  const idle = fighter('prem', null)
  idle.p.tokens = 0; idle.p.tokenCooldown = 300
  idle.s.items.push({ kind: 'tablet', owner: idle.p.id, x: 0, y: 0, vx: 0, vy: 0, life: TABLET_LIFE, heldBy: -1 })
  expect(premEffects(idle.p, P, idle.s)).toEqual([expect.objectContaining({ kind: 'fizzle', alpha: 1 })])
  idle.s.items[0].life = TABLET_LIFE - 60
  expect(premEffects(idle.p, P, idle.s)).toEqual([])
})

test('Prem: the drain shows a prompt box over the lock window and tendrils to the held foe', () => {
  const { s, p } = fighter('prem', 'dspecial', 14)
  expect(premEffects(p, P, s)).toEqual([expect.objectContaining({ kind: 'promptBox', x: 33 * PREM_SCALE, y: 8 * PREM_SCALE, w: 36 * PREM_SCALE, h: 20 * PREM_SCALE, alpha: 1 })])
  p.statusFrame = 2
  expect(premEffects(p, P, s)).toEqual([])
  p.moveId = 'dspecialDrain'; p.statusFrame = 5; p.holding = 1
  const v = s.players[1]
  v.x = f(30); v.y = 0; v.status = 'held'; v.heldBy = 0
  const d = premEffects(p, P, s)
  // tx/ty: the held foe's body centre from Prem's (Prem is the taller one now: Marco's centre sits lower)
  expect(d).toEqual([expect.objectContaining({ kind: 'drain', tx: 30, ty: 28 - toPx(P.stats.height) / 2 })])
})

test('Prem: the Prompt Generation charge shows its stage; the stage follows the stored charge', () => {
  const { s, p } = fighter('prem', 'nspecial', 10)
  for (const [charge, stage] of [[1, 0], [50, 1], [100, 2], [140, 3]]) {
    p.storedCharge = charge
    expect(premEffects(p, P, s)).toEqual([expect.objectContaining({ kind: 'promptCharge', power: stage, w: charge / 140, alpha: 1 })])
  }
  p.statusFrame = 5
  p.storedCharge = 0
  expect(premEffects(p, P, s)).toEqual([])
  p.status = 'idle'; p.moveId = null; p.storedCharge = 100 // stored: dimmer, while free
  expect(premEffects(p, P, s)[0]).toMatchObject({ kind: 'promptCharge', power: 2 })
  expect(premEffects(p, P, s)[0].alpha).toBeLessThan(1)
  p.respawn = 60
  expect(premEffects(p, P, s)).toEqual([])
})

test('Marco: vortex while sucking, rotor while rising, belly-flop shockwaves on the floor', () => {
  const { p } = fighter('marco', 'nspecial', 50)
  expect(marcoEffects(p, M)).toEqual([expect.objectContaining({ kind: 'vortex', x: 60, y: 4, w: 100 })])
  p.statusFrame = 30
  expect(marcoEffects(p, M)).toEqual([])
  p.moveId = 'uspecial'; p.statusFrame = 40
  expect(marcoEffects(p, M).map(e => e.kind)).toContain('rotor')
  p.moveId = 'dsmash'; p.statusFrame = 22
  const waves = marcoEffects(p, M).filter(e => e.kind === 'shockwave')
  expect(waves.filter(e => e.power === 1).map(e => e.x).sort((a, b) => a - b)).toEqual([-58, 58])
  for (const w of waves) expect(w.y).toBe(-28) // on the floor under his feet
  p.moveId = 'jab'; p.statusFrame = 4
  expect(marcoEffects(p, M)).toEqual([])
})

test('Marco: armor sheen only inside an armor window with armor left; dizzy while broken and stunned', () => {
  const { p } = fighter('marco', 'ftilt', 6)
  p.armorHp = 200
  expect(marcoEffects(p, M).map(e => e.kind)).toEqual(['sheen'])
  p.armorHp = 0
  expect(marcoEffects(p, M)).toEqual([])
  p.armorHp = 200; p.statusFrame = 20
  expect(marcoEffects(p, M)).toEqual([])
  p.status = 'hitstun'; p.moveId = null; p.armorHp = 0; p.hitstun = 100
  expect(marcoEffects(p, M).map(e => e.kind)).toEqual(['dizzy'])
  p.hitstun = 0
  expect(marcoEffects(p, M)).toEqual([])
})

test('a buried fighter gets a mound at its feet', () => {
  const { p } = fighter('prem', null)
  expect(buriedEffect(p, P)).toBeNull()
  p.status = 'buried'; p.buried = 30
  expect(buriedEffect(p, P)).toMatchObject({ y: -toPx(P.stats.height) / 2, w: 30 })
})

test('projectileLook names each Prem and Marco shot and the thrown tablet', () => {
  expect(P.projectiles!.map((_, k) => projectileLook(P, k))).toEqual(['token', 'paragraph', 'dataOrb', 'trap', 'beam', 'icon', 'pillar', 'orb', 'orb']) // up special pulses: green orbs
  expect(M.projectiles!.map((_, k) => projectileLook(M, k))).toEqual(['meatball', 'hat'])
  expect(projectileLook(M, -1)).toBe('tablet')
  expect(projectileLook(E, E.moves.nspecialFire.spawn!.kind)).toBe('codeBall')
  expect(projectileLook(E, E.moves.fair.spawn!.kind)).toBe('arrow')
})

test('Prem: the rapid jab shows twin text streams in front; the release pulse bursts, then fades', () => {
  const { s, p } = fighter('prem', 'jabRapid', 2)
  const h = P.moves.jabRapid.hitboxes[0]
  expect(premEffects(p, P, s)).toEqual([expect.objectContaining({ kind: 'stream', x: toPx(h.x), y: -toPx(h.y), w: toPx(h.w), h: toPx(h.h), power: 0, alpha: 1 })])
  const left = fighter('prem', 'jabRapid', 3, -1)
  expect(premEffects(left.p, P, left.s)[0].x).toBe(-toPx(h.x))
  const end = fighter('prem', 'jabRapidEnd', P.moves.jabRapidEnd.startup)
  expect(premEffects(end.p, P, end.s)).toEqual([expect.objectContaining({ kind: 'stream', power: 1, alpha: 1 })])
  end.p.statusFrame += 2
  expect(premEffects(end.p, P, end.s)[0].alpha).toBeLessThan(1)
  end.p.statusFrame += 6
  expect(premEffects(end.p, P, end.s)).toEqual([])
  end.p.statusFrame = 2 // before the release pulse
  expect(premEffects(end.p, P, end.s)).toEqual([])
})
