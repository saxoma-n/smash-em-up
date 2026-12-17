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
