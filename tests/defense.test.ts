import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { resolveHits, tickTimers } from '../src/sim/combat'
import { applyDefense, LEDGE_INVULN, LEDGE_MAX_HANG, LEDGE_REGRAB_COOLDOWN, ledges, SHIELD_BREAK_STUN, SHIELD_DRAIN, SHIELD_REGEN } from '../src/sim/defense'
import { FP, toFixed } from '../src/sim/fixed'
import { advanceMove, startMove } from '../src/sim/moves'
import { applyMovement } from '../src/sim/physics'
import { MAIN_STAGE } from '../src/sim/stage'
import { checksum, cloneState, createGame } from '../src/sim/state'
import { BTN, NEUTRAL, type FrameInput, type GameState, type PlayerState } from '../src/sim/types'

const def = CHARACTERS.tester
const st = def.stats
const f = toFixed
const inp = (buttons = 0, sx = 0, sy = 0): FrameInput => ({ buttons, sx, sy })
const SHIELD = inp(BTN.SHIELD)

// Two grounded, idle players on the main platform: p0 at x0 facing right, p1 at x1 facing left.
function duel(x0 = 0, x1 = f(26)): GameState {
  const g = createGame(['tester', 'tester'], 3, 1)
  g.players.forEach((p, i) => {
    p.x = i === 0 ? x0 : x1; p.y = 0
    p.grounded = true; p.onPlatform = 0; p.jumpsLeft = st.maxJumps; p.status = 'idle'
    p.facing = i === 0 ? 1 : -1
  })
  return g
}
// One defense frame for player i, with the previous frame's input.
function defend(g: GameState, i: number, input: FrameInput, prev: FrameInput = input) {
  applyDefense(g.players[i], input, prev, def, MAIN_STAGE, g.players)
}
function jabActive(p: PlayerState) {
  startMove(p, 'jab', NEUTRAL)
  for (let k = 0; k < def.moves.jab.startup; k++) advanceMove(p, def)
}

const main = MAIN_STAGE.platforms[0]
const halfW = st.width >> 1
// Hanging position at the main platform's left ledge: body just outside, top of body at the top.
const hangLeft = { x: main.x1 - halfW, y: main.y + st.height }
// A player falling just off the left ledge, inside the grab range.
function nearLeftLedge(g: GameState, i: number) {
  const p = g.players[i]
  p.x = hangLeft.x - f(10); p.y = hangLeft.y - f(10)
  p.grounded = false; p.onPlatform = -1; p.vx = 0; p.vy = 512; p.status = 'fall'
  return p
}

test('bruiser defense stats are positive integers in a sane relation', () => {
  for (const k of ['shieldMax', 'dodgeFrames', 'dodgeInvuln', 'ledgeRange'] as const) {
    expect(Number.isInteger(st[k]), k).toBe(true); expect(st[k], k).toBeGreaterThan(0)
  }
  expect(st.dodgeInvuln).toBeLessThanOrEqual(st.dodgeFrames)
})

test('only the solid main platform has grabbable ledges, one at each end', () => {
  const ls = ledges(MAIN_STAGE)
  expect(ls).toEqual([{ x: main.x1, y: main.y, side: 1 }, { x: main.x2, y: main.y, side: -1 }])
})

test('shield held drains and release regenerates, capped at shieldMax', () => {
  const g = duel(); const p = g.players[0]
  expect(p.shield).toBe(st.shieldMax)
  defend(g, 0, SHIELD, NEUTRAL)
  expect(p.status).toBe('shield'); expect(p.statusFrame).toBe(0)
  for (let k = 1; k < 10; k++) defend(g, 0, SHIELD)
  expect(p.shield).toBe(st.shieldMax - 10 * SHIELD_DRAIN)
  defend(g, 0, NEUTRAL, SHIELD)
  expect(p.status).toBe('idle')
  expect(p.shield).toBe(st.shieldMax - 10 * SHIELD_DRAIN + SHIELD_REGEN)
  for (let k = 0; k < 1000; k++) defend(g, 0, NEUTRAL)
  expect(p.shield).toBe(st.shieldMax)
  // Shielding stops run input: physics does not run or turn a shielding player.
  defend(g, 0, SHIELD, NEUTRAL)
  applyMovement(p, inp(BTN.SHIELD | BTN.LEFT), SHIELD, def, MAIN_STAGE)
  expect(p.vx).toBe(0); expect(p.facing).toBe(1); expect(p.status).toBe('shield')
})

test('shield blocks knockback but loses shield equal to damage', () => {
  const g = duel(); const [a, t] = g.players
  defend(g, 1, SHIELD, NEUTRAL)
  const before = t.shield
  jabActive(a); resolveHits(g, CHARACTERS)
  const dmg = def.moves.jab.hitboxes[0].damage
  expect(t.shield).toBe(before - Math.floor((dmg * FP) / 10)) // damage in tenths
  expect(t.percent).toBe(0); expect(t.vx).toBe(0); expect(t.vy).toBe(0); expect(t.hitstun).toBe(0)
  expect(t.status).toBe('shield'); expect(t.grounded).toBe(true)
})

test('shield broken at 0 stuns for 60 frames', () => {
  expect(SHIELD_BREAK_STUN).toBe(60)
  // By drain.
  const g = duel(); const p = g.players[0]
  defend(g, 0, SHIELD, NEUTRAL)
  p.shield = SHIELD_DRAIN
  defend(g, 0, SHIELD)
  expect(p.shield).toBe(0); expect(p.status).toBe('hitstun'); expect(p.hitstun).toBe(60)
  for (let k = 0; k < 59; k++) { tickTimers(p); defend(g, 0, SHIELD) }
  expect(p.status).toBe('hitstun') // still stunned, cannot re-shield
  tickTimers(p)
  expect(p.status).toBe('idle')
  defend(g, 0, SHIELD)
  expect(p.status).toBe('shield')
  // By a hit: shield smaller than the hit's damage breaks, no knockback, no percent.
  const g2 = duel(); const [a, t] = g2.players
  defend(g2, 1, SHIELD, NEUTRAL)
  t.shield = 2 * FP // jab deals 3
  jabActive(a); resolveHits(g2, CHARACTERS)
  expect(t.shield).toBe(0); expect(t.status).toBe('hitstun'); expect(t.hitstun).toBe(60)
  expect(t.percent).toBe(0); expect(t.vx).toBe(0); expect(t.vy).toBe(0); expect(t.grounded).toBe(true)
})

test('dodge grants invuln for dodgeInvuln frames then ends', () => {
  const g = duel(); const p = g.players[0]
  p.vx = 300
  // SHIELD + stick down rising edge on the same frame.
  let prev = NEUTRAL
  const dodgeIn = inp(BTN.SHIELD, 0, 127)
  let invulnFrames = 0
  let dodgeFramesSeen = 0
  for (let k = 0; k < 60; k++) {
    const input = k === 0 ? dodgeIn : NEUTRAL
    defend(g, 0, input, prev)
    if (p.status === 'dodge') dodgeFramesSeen++
    if (p.invuln > 0) invulnFrames++ // hits resolve before tickTimers in a frame
    tickTimers(p)
    prev = input
  }
  expect(dodgeFramesSeen).toBe(st.dodgeFrames)
  expect(invulnFrames).toBe(st.dodgeInvuln)
  expect(p.status).toBe('idle')
  // Holding SHIELD then pressing a direction also dodges; a held direction does not repeat.
  const g2 = duel(); const q = g2.players[0]
  defend(g2, 0, SHIELD, NEUTRAL)
  defend(g2, 0, inp(BTN.SHIELD | BTN.RIGHT), SHIELD)
  expect(q.status).toBe('dodge'); expect(q.vx).toBe(0)
  for (let k = 0; k < st.dodgeFrames; k++) defend(g2, 0, inp(BTN.SHIELD | BTN.RIGHT))
  expect(q.status).toBe('shield') // dodge over, shield still held, direction not re-pressed
})

test('ledge grab snaps position and grants invuln; jump leaves ledge', () => {
  const g = duel(); const p = nearLeftLedge(g, 0)
  // Not holding toward the stage: no grab.
  defend(g, 0, NEUTRAL)
  expect(p.status).toBe('fall')
  defend(g, 0, inp(BTN.RIGHT))
  expect(p.status).toBe('ledge')
  expect(p.x).toBe(hangLeft.x); expect(p.y).toBe(hangLeft.y)
  expect(p.vx).toBe(0); expect(p.vy).toBe(0)
  expect(p.grounded).toBe(false); expect(p.onPlatform).toBe(-1)
  expect(p.facing).toBe(1); expect(p.jumpsLeft).toBe(st.maxJumps)
  expect(p.invuln).toBeGreaterThan(0)
  // Hanging: physics leaves the player in place (no gravity), invulnerable for the first LEDGE_INVULN frames.
  for (let k = 1; k < LEDGE_INVULN; k++) {
    defend(g, 0, NEUTRAL)
    applyMovement(p, NEUTRAL, NEUTRAL, def, MAIN_STAGE)
    expect(p.invuln).toBeGreaterThan(0)
    tickTimers(p)
  }
  expect(p.status).toBe('ledge'); expect(p.x).toBe(hangLeft.x); expect(p.y).toBe(hangLeft.y)
  // JUMP leaves with a jump (step order: defense, then movement) and keeps the air jump.
  const jump = inp(BTN.JUMP)
  defend(g, 0, jump, NEUTRAL)
  applyMovement(p, jump, NEUTRAL, def, MAIN_STAGE)
  expect(p.status).toBe('jump'); expect(p.vy).toBeLessThan(0); expect(p.jumpsLeft).toBe(st.maxJumps - 1)
  const jumpVy = p.vy
  // UP leaves the same way.
  const g2 = duel(); const q = nearLeftLedge(g2, 0)
  defend(g2, 0, inp(BTN.RIGHT))
  const up = inp(BTN.UP)
  defend(g2, 0, up, NEUTRAL)
  applyMovement(q, up, NEUTRAL, def, MAIN_STAGE)
  expect(q.status).toBe('jump'); expect(q.vy).toBe(jumpVy); expect(q.jumpsLeft).toBe(st.maxJumps - 1)
  // DOWN drops: falls under gravity and does not regrab while DOWN is held.
  const g3 = duel(); const r = nearLeftLedge(g3, 0)
  defend(g3, 0, inp(BTN.RIGHT))
  const down = inp(BTN.DOWN | BTN.RIGHT)
  for (let k = 0; k < 3; k++) { defend(g3, 0, down, k === 0 ? NEUTRAL : down); applyMovement(r, down, down, def, MAIN_STAGE) }
  expect(r.status).toBe('fall'); expect(r.vy).toBeGreaterThan(0); expect(r.y).toBeGreaterThan(hangLeft.y)
  expect(r.jumpsLeft).toBe(st.maxJumps)
})

test('ledge is not grabbed when rising, above range, or on a soft platform', () => {
  const g = duel(); const p = nearLeftLedge(g, 0)
  p.vy = -512; p.status = 'jump'
  defend(g, 0, inp(BTN.RIGHT)); expect(p.status).toBe('jump')
  nearLeftLedge(g, 0); p.y = hangLeft.y - st.ledgeRange - 1
  defend(g, 0, inp(BTN.RIGHT)); expect(p.status).toBe('fall')
  nearLeftLedge(g, 0); p.x = hangLeft.x - st.ledgeRange - 1
  defend(g, 0, inp(BTN.RIGHT)); expect(p.status).toBe('fall')
  const soft = MAIN_STAGE.platforms[1]
  nearLeftLedge(g, 0); p.x = soft.x1 - halfW; p.y = soft.y + st.height
  defend(g, 0, inp(BTN.RIGHT)); expect(p.status).toBe('fall')
})

test('second player cannot grab an occupied ledge', () => {
  const g = duel()
  nearLeftLedge(g, 0); nearLeftLedge(g, 1)
  defend(g, 0, inp(BTN.RIGHT)); defend(g, 1, inp(BTN.RIGHT))
  expect(g.players[0].status).toBe('ledge'); expect(g.players[1].status).toBe('fall')
  // The other ledge is free.
  const q = g.players[1]
  q.x = main.x2 + halfW + f(5); q.y = hangLeft.y
  defend(g, 1, inp(BTN.LEFT))
  expect(q.status).toBe('ledge'); expect(q.x).toBe(main.x2 + halfW); expect(q.facing).toBe(-1)
  // Once the holder leaves, the ledge can be grabbed again.
  const g2 = duel()
  nearLeftLedge(g2, 0); defend(g2, 0, inp(BTN.RIGHT))
  defend(g2, 0, inp(BTN.DOWN), NEUTRAL)
  expect(g2.players[0].status).toBe('fall')
  nearLeftLedge(g2, 1); defend(g2, 1, inp(BTN.RIGHT))
  expect(g2.players[1].status).toBe('ledge')
})

test('cannot shield or dodge during hitstun or attack', () => {
  const g = duel(); const p = g.players[0]
  p.status = 'hitstun'; p.hitstun = 10
  defend(g, 0, SHIELD, NEUTRAL); expect(p.status).toBe('hitstun')
  defend(g, 0, inp(BTN.SHIELD, 0, 127), SHIELD); expect(p.status).toBe('hitstun'); expect(p.invuln).toBe(0)
  const g2 = duel(); const q = g2.players[0]
  jabActive(q)
  defend(g2, 0, SHIELD, NEUTRAL); expect(q.status).toBe('attack')
  defend(g2, 0, inp(BTN.SHIELD, 0, 127), SHIELD); expect(q.status).toBe('attack'); expect(q.invuln).toBe(0)
  // Not in the air either.
  const g3 = duel(); const r = g3.players[0]
  r.grounded = false; r.onPlatform = -1; r.status = 'fall'; r.y = f(-50)
  defend(g3, 0, SHIELD, NEUTRAL); expect(r.status).toBe('fall')
})

test('defense output is integer, deterministic and survives a JSON round trip', () => {
  const run = () => {
    const g = duel(); nearLeftLedge(g, 1)
    defend(g, 0, SHIELD, NEUTRAL); defend(g, 1, inp(BTN.RIGHT))
    for (let k = 0; k < 5; k++) { defend(g, 0, SHIELD); defend(g, 1, NEUTRAL) }
    defend(g, 0, inp(BTN.SHIELD | BTN.LEFT), SHIELD); defend(g, 1, inp(BTN.UP), NEUTRAL)
    return g
  }
  const a = run(); const b = run()
  expect(checksum(a)).toBe(checksum(b))
  expect(JSON.parse(JSON.stringify(a))).toEqual(a)
  expect(cloneState(a)).toEqual(a)
  for (const p of a.players) for (const v of Object.values(p)) if (typeof v === 'number') expect(Number.isInteger(v)).toBe(true)
})

test('two same-frame hits on a shield: total cost, a break does not let the second hit launch', () => {
  for (const order of [[0, 1, 2], [2, 1, 0]]) {
    const g = createGame(['tester', 'tester', 'tester'], 3, 1)
    const xs = [f(-26), 0, f(26)]
    g.players.forEach((p, i) => {
      p.x = xs[i]; p.y = 0; p.grounded = true; p.onPlatform = 0; p.status = 'idle'; p.facing = i === 2 ? -1 : 1
    })
    const t = g.players[1]
    defend(g, 1, SHIELD, NEUTRAL)
    t.shield = 4 * FP // two jabs cost 6
    jabActive(g.players[0]); jabActive(g.players[2])
    g.players = order.map(i => g.players[i])
    resolveHits(g, CHARACTERS)
    expect(t.shield).toBe(0); expect(t.status).toBe('hitstun'); expect(t.hitstun).toBe(SHIELD_BREAK_STUN)
    expect(t.percent).toBe(0); expect(t.vx).toBe(0); expect(t.vy).toBe(0); expect(t.grounded).toBe(true)
  }
})

test('ledge hang: invulnerable for the first LEDGE_INVULN hang frames only, then an aerial can hit the hanger', () => {
  expect(LEDGE_INVULN).toBe(30)
  const g = duel(); const p = nearLeftLedge(g, 0)
  defend(g, 0, inp(BTN.RIGHT))
  expect(p.status).toBe('ledge')
  let invulnFrames = p.invuln > 0 ? 1 : 0 // hits resolve before tickTimers in a frame
  tickTimers(p)
  for (let k = 1; k < 100; k++) {
    defend(g, 0, NEUTRAL)
    if (p.invuln > 0) invulnFrames++
    tickTimers(p)
  }
  expect(invulnFrames).toBe(LEDGE_INVULN)
  expect(p.status).toBe('ledge')
  // An airborne attacker just off-stage next to the hanger: its nair reaches the hanging body.
  const a = g.players[1]
  Object.assign(a, { x: hangLeft.x - f(30), y: hangLeft.y, grounded: false, onPlatform: -1, status: 'fall', facing: 1 })
  startMove(a, 'nair', NEUTRAL)
  for (let k = 0; k < def.moves.nair.startup; k++) advanceMove(a, def)
  resolveHits(g, CHARACTERS)
  expect(p.status).toBe('hitstun'); expect(p.percent).toBeGreaterThan(0)
})

test('ledge hang is forced to release after LEDGE_MAX_HANG frames; no regrab until the cooldown ends', () => {
  expect(LEDGE_MAX_HANG).toBe(300); expect(LEDGE_REGRAB_COOLDOWN).toBe(60)
  const R = inp(BTN.RIGHT)
  const g = duel(); const p = nearLeftLedge(g, 0)
  expect(p.ledgeCooldown).toBe(0)
  defend(g, 0, R)
  let hang = 1 // the grab frame
  while (p.status === 'ledge' && hang < 1000) { tickTimers(p); defend(g, 0, R); if (p.status === 'ledge') hang++ }
  expect(hang).toBe(LEDGE_MAX_HANG)
  expect(p.status).toBe('fall'); expect(p.ledgeCooldown).toBe(LEDGE_REGRAB_COOLDOWN)
  tickTimers(p)
  // Put back in grab range every frame, holding toward the stage: blocked for the rest of the cooldown.
  let blocked = 0
  for (;;) {
    nearLeftLedge(g, 0); defend(g, 0, R)
    if (p.status === 'ledge' || blocked > 1000) break
    blocked++; tickTimers(p)
  }
  expect(blocked).toBe(LEDGE_REGRAB_COOLDOWN - 1) // + the release frame itself = 60 frames without a grab
  expect(p.status).toBe('ledge')
  // A voluntary release (DOWN) starts the cooldown too.
  defend(g, 0, inp(BTN.DOWN), NEUTRAL)
  expect(p.status).toBe('fall'); expect(p.ledgeCooldown).toBe(LEDGE_REGRAB_COOLDOWN)
  tickTimers(p); nearLeftLedge(g, 0); defend(g, 0, R)
  expect(p.status).toBe('fall')
})
