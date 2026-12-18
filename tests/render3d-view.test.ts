import * as THREE from 'three'
import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { toWorld } from '../src/render3d/coords'
import { createBoxFighters } from '../src/render3d/fighters/box'
import { toPx } from '../src/sim/fixed'
import { checksum, createGame } from '../src/sim/state'

test('createBoxFighters builds one mesh per player and moves it to toWorld(feet) + half height', () => {
  const world = new THREE.Group()
  const view = createBoxFighters({ world }, CHARACTERS)
  const s = createGame(['prem', 'marco'], 3, 1)
  const before = checksum(s)
  view.update(s, 0)
  expect(world.children).toHaveLength(2)
  s.players.forEach((p, i) => {
    const m = world.children[i]
    const w = toWorld(p.x, p.y)
    expect(m.position.x).toBeCloseTo(w.x)
    expect(m.position.y).toBeCloseTo(w.y + toPx(CHARACTERS[p.charId].stats.height) / 2)
    expect(m.position.z).toBe(0)
  })
  expect(checksum(s)).toBe(before) // rendering never writes to state
})

test('box fighters face their facing and hide when dead or waiting to respawn', () => {
  const world = new THREE.Group()
  const view = createBoxFighters({ world }, CHARACTERS)
  const s = createGame(['prem', 'marco'], 3, 1)
  s.players[0].facing = -1
  s.players[1].respawn = 10
  view.update(s, 0)
  expect(world.children[0].scale.x).toBeLessThan(0)
  expect(world.children[1].visible).toBe(false)
})

test('debug boxes match sim geometry', async () => {
  const { createDebug } = await import('../src/render3d/debug')
  const { startMove } = await import('../src/sim/moves')
  const { NEUTRAL } = await import('../src/sim/types')
  const fx = new THREE.Group()
  const dbg = createDebug({ fx })
  const s = createGame(['tester', 'tester'], 3, 1)
  const a = s.players[0]
  a.x = 0; a.y = 0; a.facing = -1; a.grounded = true; a.status = 'idle'
  const def = CHARACTERS.tester
  startMove(a, 'jab', NEUTRAL, def)
  a.statusFrame = def.moves.jab.hitboxes[0].activeFrom
  dbg.update(s, 0)
  expect(fx.children.filter(c => c.visible)).toHaveLength(0) // off until F3
  dbg.enabled = true
  dbg.update(s, 0)
  const red = fx.children.filter(c => c.visible && c.userData.kind === 'hitbox')
  expect(red).toHaveLength(1)
  const hb = def.moves.jab.hitboxes[0]
  const want = toWorld(a.x + a.facing * hb.x, a.y - (def.stats.height >> 1) + hb.y)
  expect(red[0].position.x).toBeCloseTo(want.x)
  expect(red[0].position.y).toBeCloseTo(want.y)
  expect(fx.children.filter(c => c.visible && c.userData.kind === 'hurtbox')).toHaveLength(2)
})
