import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { toFixed } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { checksum, cloneState, createGame, resetDummy } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput, type GameState } from '../src/sim/types'

const f = toFixed
const N2 = [NEUTRAL, NEUTRAL]
const inp = (buttons = 0): FrameInput => ({ buttons, sx: 0, sy: 0 })

// P1 (gecko) and the dummy (bruiser) standing 20 px apart on the main platform, facing each other.
function closeUp(training = true): GameState {
  const s = createGame(['shooter', 'tester'], 1, 1, { training })
  const [p, t] = s.players
  for (const [q, x, facing] of [[p, -10, 1], [t, 10, -1]] as const) {
    q.x = f(x); q.y = 0; q.vx = 0; q.vy = 0; q.grounded = true; q.onPlatform = 0; q.status = 'idle'; q.facing = facing; q.jumpsLeft = 2
  }
  return s
}

test('training: KO never costs a stock, the player respawns at its spawn, the match never ends', () => {
  let s = createGame(['shooter', 'tester'], 1, 1, { training: true })
  for (let k = 0; k < 3; k++) {
    s.players[1].x = MAIN_STAGE.blast.right + f(10)
    s.players[1].respawn = 0
    s = step(s, N2, N2)
    expect(s.players[1].stocks).toBe(1)
    expect(s.players[1].status).toBe('fall')
    expect(s.players[1].x).toBe(MAIN_STAGE.spawns[1].x)
    expect(s.players[1].respawn).toBeGreaterThan(0)
    expect(s.over).toBe(false)
    expect(s.winner).toBeNull()
  }
  // versus with the same setup ends the match
  let v = createGame(['shooter', 'tester'], 1, 1)
  v.players[1].x = MAIN_STAGE.blast.right + f(10)
  v = step(v, N2, N2)
  expect(v.over).toBe(true)
})

test('createGame defaults to versus: training false, lastHit null', () => {
  const s = createGame(['shooter', 'tester'], 3, 1)
  expect(s.training).toBe(false)
  expect(s.lastHit).toBeNull()
  expect(createGame(['shooter', 'tester'], 3, 1, { training: true }).training).toBe(true)
})

test('lastHit records attacker, target, move and damage of the latest unshielded hit; projectile hits use ProjectileDef.move', () => {
  const jabBox = CHARACTERS.shooter.moves.jab.hitboxes[0]
  let s = closeUp()
  s = step(s, [inp(BTN.ATTACK), NEUTRAL], N2)
  for (let i = 0; i < 6 && s.lastHit === null; i++) s = step(s, N2, N2)
  expect(s.lastHit).toEqual({ attacker: 0, target: 1, move: 'jab', damage: jabBox.damage })

  // a shielded hit afterwards leaves lastHit unchanged
  const before = s.lastHit
  s = closeUp(); s.lastHit = before
  s.players[1].status = 'shield'
  const shieldHeld = inp(BTN.SHIELD)
  s = step(s, [inp(BTN.ATTACK), shieldHeld], [NEUTRAL, shieldHeld])
  for (let i = 0; i < 6; i++) s = step(s, [NEUTRAL, shieldHeld], [NEUTRAL, shieldHeld])
  expect(s.players[1].percent).toBe(0)
  expect(s.players[1].shield).toBeLessThan(CHARACTERS.tester.stats.shieldMax) // it really was hit, on shield
  expect(s.lastHit).toEqual(before)

  // projectile hit: move is ProjectileDef.move
  s = closeUp()
  s.players[1].x = f(140)
  s = step(s, [inp(BTN.SPECIAL), NEUTRAL], N2)
  for (let i = 0; i < 100 && s.lastHit === null; i++) s = step(s, N2, N2)
  const pd = CHARACTERS.shooter.projectiles![0]
  expect(s.lastHit).toEqual({ attacker: 0, target: 1, move: pd.move, damage: pd.damage })
})

test('resetDummy clears projectiles and lastHit; dummy equals a fresh dummy; P1, frame, rng untouched; input not mutated', () => {
  // mid-combo: live projectile, dummy in hitstun at 87% off-stage, P1 mid-nair with hitIds [1]
  let s = closeUp()
  s.players[1].x = f(140)
  s = step(s, [inp(BTN.SPECIAL), NEUTRAL], N2)
  for (let i = 0; i < 14 && s.projectiles.length === 0; i++) s = step(s, N2, N2)
  expect(s.projectiles.length).toBeGreaterThan(0)
  const d = s.players[1]
  d.percent = 87; d.hitstun = 20; d.status = 'hitstun'; d.x = f(400); d.y = f(80); d.grounded = false; d.onPlatform = -1; d.vx = f(5)
  const p = s.players[0]
  p.status = 'attack'; p.moveId = 'nair'; p.statusFrame = 6; p.hitIds = [1]; p.grounded = false
  s.lastHit = { attacker: 0, target: 1, move: 'jab', damage: 2 }
  const before = checksum(s)
  const snap = cloneState(s)

  const r = resetDummy(s)
  expect(r.projectiles).toEqual([])
  expect(r.lastHit).toBeNull()
  expect(r.players[1]).toEqual(createGame(['shooter', 'tester'], 1, 0, { training: true }).players[1])
  expect(r.players[0]).toEqual(s.players[0])
  expect(r.frame).toBe(s.frame)
  expect(r.rng).toEqual(s.rng)
  expect(r.training).toBe(true)
  expect(checksum(s)).toBe(before)
  expect(s).toEqual(snap)
  // the result is independent of the input (no shared mutable references)
  r.players[0].hitIds.push(9)
  expect(s.players[0].hitIds).toEqual([1])
})

test('checksum covers training and every lastHit field', () => {
  const s = createGame(['shooter', 'tester'], 3, 1)
  s.lastHit = { attacker: 0, target: 1, move: 'jab', damage: 2 }
  const base = checksum(s)
  const muts: ((g: GameState) => void)[] = [
    g => { g.training = true },
    g => { g.lastHit = null },
    g => { g.lastHit!.attacker = 1 },
    g => { g.lastHit!.target = 0 },
    g => { g.lastHit!.move = 'ftilt' },
    g => { g.lastHit!.damage = 3 },
  ]
  for (const m of muts) { const c = cloneState(s); m(c); expect(checksum(c)).not.toBe(base) }
})
