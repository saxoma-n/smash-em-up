import * as THREE from 'three'
import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { EKANSH } from '../src/characters/ekansh'
import { buildEkanshModel, JOINTS } from '../src/render3d/fighters/ekansh3d'
import { faceFor } from '../src/render3d/fighters/face'
import { fighterViews } from '../src/render3d/fighters/index'
import { hitlagShake, MOVE_POSES, poseFor, REST, withRest, type Pose } from '../src/render3d/fighters/pose'
import { createTrail } from '../src/render3d/fighters/trail'
import { toFixed } from '../src/sim/fixed'
import { checksum, createGame } from '../src/sim/state'
import type { PlayerState } from '../src/sim/types'

const ekansh = (over: Partial<PlayerState> = {}): PlayerState => ({ ...createGame(['ekansh', 'marco'], 3, 1).players[0], ...over })
const attack = (moveId: string, statusFrame: number, over: Partial<PlayerState> = {}) => ekansh({ status: 'attack', moveId, statusFrame, ...over })
const dist = (a: Pose, b: Pose) => {
  let d = 0
  for (const j of JOINTS) for (let k = 0; k < 3; k++) d += Math.abs((a[j]?.[k] ?? 0) - (b[j]?.[k] ?? 0))
  return d
}

test('poseFor holds anticipation through startup and snaps to strike on the first active frame', () => {
  expect(EKANSH.moves.fsmash.startup).toBe(16)
  const ant = withRest(MOVE_POSES.fsmash.anticipation), strike = withRest(MOVE_POSES.fsmash.strike)
  expect(poseFor(attack('fsmash', 0), EKANSH)).toEqual(ant)
  expect(poseFor(attack('fsmash', 15), EKANSH)).toEqual(ant)
  expect(poseFor(attack('fsmash', 16), EKANSH)).toEqual(strike)
})

test('endlag eases back toward rest monotonically', () => {
  const m = EKANSH.moves.ftilt
  const end = m.startup + m.active
  let prev = dist(poseFor(attack('ftilt', end - 1), EKANSH), REST)
  expect(prev).toBeGreaterThan(0.5)
  for (let f = end; f < end + m.endlag; f++) {
    const d = dist(poseFor(attack('ftilt', f), EKANSH), REST)
    expect(d).toBeLessThan(prev)
    prev = d
  }
  expect(prev).toBeLessThan(1e-9)
})

test('charging shakes around the anticipation pose', () => {
  const ant = withRest(MOVE_POSES.fsmash.anticipation)
  const cf = EKANSH.moves.fsmash.chargeFrame!
  const a = poseFor(attack('fsmash', cf, { charge: 5 }), EKANSH), b = poseFor(attack('fsmash', cf, { charge: 6 }), EKANSH)
  expect(a).not.toEqual(ant)
  expect(a).not.toEqual(b)
  for (const j of JOINTS) for (let k = 0; k < 3; k++) expect(Math.abs(a[j]![k] - ant[j]![k])).toBeLessThanOrEqual(0.03)
  // the stored-charge special shakes too while compiling
  const enter = EKANSH.moves.nspecial.chargeSpecial!.enter
  const n = poseFor(attack('nspecial', enter, { storedCharge: 7 }), EKANSH)
  expect(n).not.toEqual(withRest(MOVE_POSES.nspecial.anticipation))
  expect(dist(n, withRest(MOVE_POSES.nspecial.anticipation))).toBeLessThan(0.03 * JOINTS.length * 3)
})

test('every Ekansh move id has an entry in the pose table', () => {
  for (const id of Object.keys(EKANSH.moves)) {
    expect(MOVE_POSES[id], id).toBeDefined()
    expect(MOVE_POSES[id].anticipation).toBeDefined()
    expect(MOVE_POSES[id].strike).toBeDefined()
  }
})

test('non-move statuses each get their own pose', () => {
  const poses = (['idle', 'run', 'jumpsquat', 'jump', 'fall', 'freefall', 'landing', 'shield', 'dodge', 'ledge'] as const)
    .map(status => poseFor(ekansh({ status }), EKANSH))
  poses.push(poseFor(ekansh({ status: 'hitstun', hitstun: 10 }), EKANSH), poseFor(ekansh({ status: 'hitstun', hitstun: 40 }), EKANSH))
  for (let i = 0; i < poses.length; i++) for (let k = i + 1; k < poses.length; k++) expect(dist(poses[i], poses[k]), `${i} vs ${k}`).toBeGreaterThan(0.1)
})

test('faceFor: idle, attack, hurt, launched', () => {
  expect(faceFor(ekansh())).toBe('idle')
  expect(faceFor(attack('jab', 2))).toBe('attack')
  expect(faceFor(ekansh({ status: 'hitstun', hitstun: 12, vx: toFixed(3), vy: toFixed(-2) }))).toBe('hurt')
  expect(faceFor(ekansh({ status: 'hitstun', hitstun: 40, vx: toFixed(7), vy: toFixed(-6) }))).toBe('launched')
})

test('hitlagShake is zero without hitlag and alternates with it', () => {
  expect(hitlagShake(ekansh({ hitlag: 0 }), 7)).toEqual({ x: 0, y: 0 })
  const a = hitlagShake(ekansh({ hitlag: 8 }), 10), b = hitlagShake(ekansh({ hitlag: 8 }), 11)
  expect(Math.abs(a.x)).toBeCloseTo(3)
  expect(b.x).toBeCloseTo(-a.x)
})

test('trail clears on KO', () => {
  const t = createTrail()
  for (let i = 0; i < 12; i++) t.push(i * 5, 10, 0, true)
  expect(t.mesh.visible).toBe(true)
  expect(t.mesh.geometry.drawRange.count).toBeGreaterThan(0)
  expect(t.mesh.geometry.drawRange.count).toBeLessThanOrEqual(8 * 6)
  t.push(0, 0, 0, false) // KO'd / respawning
  expect(t.mesh.visible).toBe(false)
  expect(t.mesh.geometry.drawRange.count).toBe(0)
  t.push(1, 1, 0, true) // a fresh trail starts from scratch, not from the old points
  expect(t.mesh.geometry.drawRange.count).toBe(0)
})

test('createEkansh3D builds every Joint as a named Object3D, 56 units tall, with the face states as four children of the head', () => {
  const m = buildEkanshModel()
  for (const j of JOINTS) expect(m.root.getObjectByName(j), j).toBeInstanceOf(THREE.Object3D)
  m.root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(m.root)
  expect(box.min.y).toBeGreaterThan(-1)
  expect(box.min.y).toBeLessThan(1)
  expect(box.max.y - box.min.y).toBeGreaterThan(55)
  expect(box.max.y - box.min.y).toBeLessThan(57)
  const head = m.root.getObjectByName('head')!
  expect(head.scale.x).toBeCloseTo(1.3)
  expect(m.root.getObjectByName('handR')!.scale.x).toBeCloseTo(1.4)
  expect(m.root.getObjectByName('footL')!.scale.x).toBeCloseTo(1.4)
  expect(head.children.filter(c => c.name.startsWith('face-'))).toHaveLength(4)
})

test('fighterViews poses Ekansh and leaves the others as boxes, without writing state', () => {
  const world = new THREE.Group(), fx = new THREE.Group()
  const v = fighterViews({ world, fx }, CHARACTERS)
  const s = createGame(['ekansh', 'marco'], 3, 1)
  const before = checksum(s)
  v.update(s, 0)
  expect(world.getObjectByName('ekansh')).toBeDefined()
  expect(world.children).toHaveLength(2) // Ekansh model + Marco's box
  expect(checksum(s)).toBe(before)
  s.players[0].respawn = 5
  v.update(s, 0.1)
  let shown = false // hidden while respawning: no mesh of the model is drawn (the root stays, for its light)
  world.getObjectByName('ekansh')!.traverseVisible(o => { if ((o as THREE.Mesh).isMesh) shown = true })
  expect(shown).toBe(false)
  v.dispose()
  expect(world.children).toHaveLength(0)
})

test('a slot switched to Ekansh drops its old box', () => {
  const world = new THREE.Group(), fx = new THREE.Group()
  const v = fighterViews({ world, fx }, CHARACTERS)
  const s = createGame(['marco', 'marco'], 3, 1)
  v.update(s, 0)
  expect(world.children).toHaveLength(2)
  v.update(createGame(['marco', 'ekansh'], 3, 1), 0)
  expect(world.children).toHaveLength(2) // Marco's box + Ekansh, no stale box
  expect(world.getObjectByName('ekansh')).toBeDefined()
})

test("Ekansh's screen light stays in the scene (intensity 0) while he is hidden, so a KO does not change the light count", () => {
  const world = new THREE.Group(), fx = new THREE.Group()
  const v = fighterViews({ world, fx }, CHARACTERS)
  const s = createGame(['ekansh', 'marco'], 3, 1)
  v.update(s, 0)
  const lit = () => {
    const out: THREE.PointLight[] = []
    world.traverseVisible(o => { if ((o as THREE.PointLight).isPointLight) out.push(o as THREE.PointLight) })
    return out
  }
  expect(lit()).toHaveLength(1)
  s.players[0].respawn = 30
  v.update(s, 0)
  expect(lit()).toHaveLength(1)
  expect(lit()[0].intensity).toBe(0)
  const meshes: THREE.Object3D[] = []
  world.traverseVisible(o => { if ((o as THREE.Mesh).isMesh && o.name !== '') meshes.push(o) })
  let ekanshVisibleMesh = false
  world.getObjectByName('ekansh')!.traverseVisible(o => { if ((o as THREE.Mesh).isMesh) ekanshVisibleMesh = true })
  expect(ekanshVisibleMesh).toBe(false)
})
