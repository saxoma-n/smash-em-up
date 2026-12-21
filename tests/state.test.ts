import { expect, test } from 'vitest'
import { MAIN_STAGE } from '../src/sim/stage'
import { CHARACTERS } from '../src/characters'
import { checksum, cloneState, createGame } from '../src/sim/state'
import { spawnProjectiles, stepProjectiles } from '../src/sim/projectiles'
import { BTN, NEUTRAL, type Item, type Projectile } from '../src/sim/types'

test('createGame places N players at distinct spawns with given stocks', () => { const g = createGame(['tester','tester','tester'], 3, 1); expect(g.players).toHaveLength(3); expect(new Set(g.players.map(p => p.x)).size).toBe(3); expect(g.players.every(p => p.stocks === 3 && p.percent === 0)).toBe(true) })
test('cloneState is deep', () => { const g = createGame(['tester','tester'], 3, 1); const c = cloneState(g); c.players[0].x += 1; c.rng.s += 1; expect(g.players[0].x).not.toBe(c.players[0].x); expect(g.rng.s).not.toBe(c.rng.s) })
test('checksum equal for clones, differs after change', () => { const g = createGame(['tester','tester'], 3, 1); const c = cloneState(g); expect(checksum(c)).toBe(checksum(g)); c.players[1].percent = 5; expect(checksum(c)).not.toBe(checksum(g)) })
test('stage has one solid and three soft platforms', () => { expect(MAIN_STAGE.platforms.filter(p => p.solid)).toHaveLength(1); expect(MAIN_STAGE.platforms.filter(p => !p.solid)).toHaveLength(3) })
test('state survives a JSON round trip', () => { const g = createGame(['tester','tester','tester','tester'], 3, 7); expect(JSON.parse(JSON.stringify(g))).toEqual(g) })
test('createGame rejects fewer than 2 or more than 4 players', () => { expect(() => createGame(['a'], 3, 1)).toThrow(); expect(() => createGame(['a','a','a','a','a'], 3, 1)).toThrow() })
test('checksum is an unsigned 32-bit integer and covers rng, frame, hitIds', () => {
  const g = createGame(['tester','tester'], 3, 1); const base = checksum(g)
  expect(Number.isInteger(base) && base >= 0 && base <= 0xffffffff).toBe(true)
  for (const mut of [(s: typeof g) => { s.frame++ }, (s: typeof g) => { s.rng.s++ }, (s: typeof g) => { s.players[0].hitIds.push(1) }, (s: typeof g) => { s.over = true }, (s: typeof g) => { s.winner = 0 }]) { const c = cloneState(g); mut(c); expect(checksum(c)).not.toBe(base) }
})
test('players start airborne (falling) with spawns above the main platform', () => {
  const g = createGame(['tester','tester','tester','tester'], 3, 1); const main = MAIN_STAGE.platforms.find(p => p.solid)!
  expect(MAIN_STAGE.spawns).toHaveLength(4)
  for (const s of MAIN_STAGE.spawns) { expect(s.x).toBeGreaterThan(main.x1); expect(s.x).toBeLessThan(main.x2); expect(s.y).toBeLessThanOrEqual(main.y) }
  expect(g.players.every(p => p.onPlatform === -1 && !p.grounded && p.status === 'fall')).toBe(true)
})
test('input constants', () => { expect(BTN.SHIELD).toBe(128); expect(NEUTRAL).toEqual({ buttons: 0, sx: 0, sy: 0 }) })
test('checksum output is pinned (guards against accidental hash changes)', () => {
  // shield is zeroed so the pin (captured before shield started at shieldMax) still guards the hash.
  // Re-pinned when ledgeCooldown joined the hashed fields and when the spawn order changed.
  // re-pinned when projectiles joined the hash
  // re-pinned when upSpecialUsed joined the hash
  // re-pinned when training and lastHit joined the hash
  // re-pinned when charge joined the hash
  // re-pinned when armorDmg joined the hash
  // re-pinned when the fixture charId changed from 'bruiser' to 'tester' (charId is hashed)
  // re-pinned when events joined the hash
  // re-pinned when hitlag joined the hash
  // re-pinned when shieldstun joined the hash
  // re-pinned when lag joined the hash
  // re-pinned when airStallUsed and stallLeft joined the hash
  // re-pinned when storedCharge joined the hash
  // re-pinned when thrustAngle joined the hash
  // re-pinned when armorDmg left the hash and tokens, tokenCooldown, armorHp, armorWait, hatOff, heldBy,
  // holding, buried, item (players), hits (projectiles) and items (game) joined it
  const g = createGame(['tester','tester','tester'], 3, 42); g.players.forEach(p => { p.shield = 0 }); g.players[1].moveId = 'jab'; g.players[2].hitIds.push(0, 3); g.players[0].vx = -1234; g.winner = -1
  expect(checksum(g)).toBe(781389107) // re-pinned when the input buffer (bufIn/bufPrev/bufAge) joined the hash
})
test('changing any player field changes the checksum', () => {
  const g = createGame(['tester','tester'], 3, 1); const base = checksum(g)
  for (const k of Object.keys(g.players[0]) as (keyof typeof g.players[0])[]) {
    const c = cloneState(g); const p = c.players[0] as unknown as Record<string, unknown>; const v = p[k]
    p[k] = typeof v === 'number' ? v + 1 : typeof v === 'boolean' ? !v : Array.isArray(v) ? [...v, 9] : k === 'status' ? 'idle' : 'z'
    expect(checksum(c), k).not.toBe(base)
  }
})
test('checksum covers the projectile count and every projectile field', () => {
  const g = createGame(['tester','tester'], 3, 1)
  g.projectiles.push({ owner: 0, charId: 'tester', kind: 0, dmgScale: 256, reflected: 0, power: 0, age: 0, hits: [], x: 100, y: -200, vx: 300, vy: 0, facing: 1, life: 30 }); const base = checksum(g)
  for (const k of Object.keys(g.projectiles[0]) as (keyof Projectile)[]) {
    const c = cloneState(g); const pr = c.projectiles[0] as unknown as Record<string, number | number[]>
    const v = pr[k]
    pr[k] = Array.isArray(v) ? [...v, 9] : k === 'facing' ? -v : v + 1
    expect(checksum(c), k).not.toBe(base)
  }
  const c = cloneState(g); c.projectiles.push({ ...g.projectiles[0] }); expect(checksum(c)).not.toBe(base)
})
test('checksum covers the item count and every item field', () => {
  const g = createGame(['tester','tester'], 3, 1)
  g.items.push({ kind: 'tablet', owner: 0, x: 100, y: -200, vx: 3, vy: 4, life: 600, heldBy: -1 }); const base = checksum(g)
  for (const k of Object.keys(g.items[0]) as (keyof Item)[]) {
    const c = cloneState(g); const it = c.items[0] as unknown as Record<string, number | string>
    it[k] = k === 'kind' ? 'hat' : (it[k] as number) + 1
    expect(checksum(c), k).not.toBe(base)
  }
  const c = cloneState(g); c.items.push({ ...g.items[0] }); expect(checksum(c)).not.toBe(base)
})
test('state with live projectiles survives a JSON round trip (no -0)', () => {
  // A zero-speed, zero-offset shot fired facing left from x = 0 would hold -0 without normalising.
  const zero = { move: 'special', w: 256, h: 256, vx: 0, vy: 0, gravity: 0, life: 30, damage: 1, baseKb: 0, kbGrowth: 0, angle: 0, hitstun: 1 }
  const defs = { tester: { ...CHARACTERS.tester, moves: { ...CHARACTERS.tester.moves, special: { ...CHARACTERS.tester.moves.special, spawn: { frame: 0, kind: 0, x: 0, y: 0 } } }, projectiles: [zero] } }
  const g = createGame(['tester','tester'], 3, 1); const p = g.players[0]
  p.x = 0; p.facing = -1; p.status = 'attack'; p.moveId = 'special'; p.statusFrame = 0
  spawnProjectiles(g, defs); stepProjectiles(g, defs, MAIN_STAGE)
  expect(g.projectiles).toHaveLength(1)
  expect(JSON.parse(JSON.stringify(g))).toEqual(g)
})
test('players start with a full shield (stats.shieldMax)', () => {
  const g = createGame(['tester','tester'], 3, 1)
  expect(CHARACTERS.tester.stats.shieldMax).toBeGreaterThan(0)
  expect(g.players.every(p => p.shield === CHARACTERS.tester.stats.shieldMax)).toBe(true)
})
test('createGame rejects an unknown character id', () => { expect(() => createGame(['tester','nobody'], 3, 1)).toThrow(/nobody/) })
test('checksum covers ledgeCooldown, which starts at 0', () => {
  const g = createGame(['tester','tester'], 3, 1); expect(g.players.every(p => p.ledgeCooldown === 0)).toBe(true)
  const c = cloneState(g); c.players[1].ledgeCooldown = 60; expect(checksum(c)).not.toBe(checksum(g))
})
test('2-player spawns are mirrored about the stage centre, each facing the centre', () => {
  const [a, b] = createGame(['tester','tester'], 3, 1).players
  expect(a.x).toBe(-b.x); expect(a.y).toBe(b.y); expect(a.facing).toBe(1); expect(b.facing).toBe(-1)
})

test('createGame accepts defs', async () => {
  const { synthChar, TESTER } = await import('./fixtures/synth')
  const x = synthChar('x', { jab: TESTER.moves.jab })
  expect(createGame(['x', 'x'], 1, 1, { defs: { x } }).players[0].charId).toBe('x')
})
