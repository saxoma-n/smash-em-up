import { expect, test } from 'vitest'
import { drawGame, focusView, gameCamera, limbPoints } from '../src/render/draw'
import { drawHud, MOVE_NAMES } from '../src/render/hud'
import { CHARACTERS } from '../src/characters'
import { MOVE_IDS } from '../src/characters/types'
import { toFixed, toPx } from '../src/sim/fixed'
import { MAIN_STAGE } from '../src/sim/stage'
import { cloneState, createGame, checksum } from '../src/sim/state'
import { step } from '../src/sim/step'
import { BTN, NEUTRAL, type FrameInput } from '../src/sim/types'

// A recording stand-in for CanvasRenderingContext2D: any method call is recorded, any property is settable.
function fakeCtx(width = 1280, height = 720) {
  const calls: string[] = []
  const target: Record<string, unknown> = { canvas: { width, height } }
  const ctx = new Proxy(target, {
    get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => { calls.push(`${k}(${a.join(',')})`) }),
    set: (t, k: string, v) => { t[k] = v; if (k === 'font') calls.push(`font=${v}`); return true },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, calls }
}

test('renderer draws players, platforms, HUD and debug boxes without touching state', () => {
  let s = createGame(['tester', 'tester', 'tester'], 3, 7)
  const atk: FrameInput = { buttons: BTN.ATTACK, sx: 0, sy: 0 }
  let prev: FrameInput = NEUTRAL
  for (let i = 0; i < 90; i++) {
    const inp = i % 20 === 0 ? atk : NEUTRAL
    s = step(s, [inp, NEUTRAL, NEUTRAL], [prev, NEUTRAL, NEUTRAL])
    prev = inp
  }
  const before = checksum(s)
  const snapshot = JSON.stringify(s)
  for (const debug of [false, true]) {
    const { ctx, calls } = fakeCtx()
    drawGame(ctx, s, MAIN_STAGE, debug)
    drawHud(ctx, s)
    expect(calls.filter(c => c.startsWith('fillRect')).length).toBeGreaterThan(8)
    expect(calls.some(c => c.startsWith('fillText(P1'))).toBe(true)
    expect(calls).toContain('fillRect(-300,0,600,60)') // solid slab drawn with the stage's depth
  }
  expect(checksum(s)).toBe(before)
  expect(JSON.stringify(s)).toBe(snapshot)
})

test('HUD banner: winner, draw', () => {
  const base = cloneState(createGame(['tester', 'tester'], 3, 1))
  for (const [winner, text] of [[1, 'Player 2 wins!'], [-1, 'Draw!']] as const) {
    const { ctx, calls } = fakeCtx()
    drawHud(ctx, { ...base, over: true, winner })
    expect(calls.some(c => c.includes(text))).toBe(true)
  }
  const { ctx, calls } = fakeCtx()
  drawHud(ctx, base)
  expect(calls.some(c => c.includes('wins') || c.includes('Draw'))).toBe(false)
})

test('world-space labels are sized in screen pixels (font divided by the camera scale)', () => {
  const s = createGame(['tester', 'tester'], 3, 1)
  const { ctx, calls } = fakeCtx(1280, 720)
  const scale = gameCamera(focusView(MAIN_STAGE, s), 1280, 720).scale
  expect(scale).not.toBe(1) // so an unscaled label would render at the wrong size
  drawGame(ctx, s, MAIN_STAGE, true)
  expect(calls).toContain(`font=${14 / scale}px "Lilita One", sans-serif`)
  expect(calls).toContain(`font=${11 / scale}px monospace`)
})

// A game with a gecko glob in flight.
function withGlob() {
  let s = createGame(['shooter', 'tester'], 1, 3, { training: true })
  const sp: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }
  for (let i = 0; i < 90; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL])
  s = step(s, [sp, NEUTRAL], [NEUTRAL, NEUTRAL])
  for (let i = 0; i < 30 && s.projectiles.length === 0; i++) s = step(s, [NEUTRAL, NEUTRAL], [NEUTRAL, NEUTRAL])
  expect(s.projectiles.length).toBe(1)
  return s
}

test('projectiles are drawn at their position; F3 overlay outlines their hitbox', () => {
  const s = withGlob()
  const pr = s.projectiles[0]
  const { w, h } = CHARACTERS.shooter.projectiles![0]
  const arc = `arc(${toPx(pr.x)},${toPx(pr.y)},${toPx(w) / 2},0,${Math.PI * 2})`
  const box = `strokeRect(${toPx(pr.x - w / 2)},${toPx(pr.y - h / 2)},${toPx(w)},${toPx(h)})`
  const plain = fakeCtx(); drawGame(plain.ctx, s, MAIN_STAGE, false)
  expect(plain.calls).toContain(arc)
  expect(plain.calls).not.toContain(box)
  const dbg = fakeCtx(); drawGame(dbg.ctx, s, MAIN_STAGE, true)
  expect(dbg.calls).toContain(arc)
  expect(dbg.calls).toContain(box)
})

test('training HUD: both percents, last hit name and damage, no stock icons, no banner', () => {
  const s = createGame(['shooter', 'tester'], 1, 1, { training: true })
  s.players[1].percent = 160
  s.lastHit = { attacker: 0, target: 1, move: 'fsmash', damage: 160 }
  const stockIcon = (c: string) => c.startsWith('fillRect')
  const { ctx, calls } = fakeCtx()
  drawHud(ctx, s)
  expect(calls.some(c => c.includes('Last hit: forward smash 16.0%'))).toBe(true)
  expect(calls.some(c => c.startsWith('fillText(0.0%'))).toBe(true)
  expect(calls.some(c => c.startsWith('fillText(16.0%'))).toBe(true)
  expect(calls.filter(stockIcon)).toEqual([])
  expect(calls.some(c => c.includes('wins') || c.includes('Draw'))).toBe(false)

  const none = fakeCtx(); drawHud(none.ctx, { ...s, lastHit: null })
  expect(none.calls.some(c => c.includes('Last hit: -'))).toBe(true)
  const raw = fakeCtx(); drawHud(raw.ctx, { ...s, lastHit: { attacker: 0, target: 1, move: 'mystery', damage: 30 } })
  expect(raw.calls.some(c => c.includes('Last hit: mystery 3.0%'))).toBe(true)
  // versus keeps stock icons and shows no last-hit line
  const vs = fakeCtx(); drawHud(vs.ctx, { ...s, training: false })
  expect(vs.calls.filter(stockIcon).length).toBe(2)
  expect(vs.calls.some(c => c.includes('Last hit'))).toBe(false)
})

test('MOVE_NAMES has a readable name for every MOVE_ID and dspecialLand', () => {
  for (const id of [...MOVE_IDS, 'smash', 'special', 'dspecialLand']) {
    expect(MOVE_NAMES[id], id).toMatch(/^[a-z][a-z ]+$/)
  }
  expect(MOVE_NAMES.fsmash).toBe('forward smash')
  expect(MOVE_NAMES.dspecialLand).toBe('ground pound shockwave')
  expect(new Set(Object.values(MOVE_NAMES)).size).toBe(Object.keys(MOVE_NAMES).length)
})

test('renderer never mutates state with projectiles live', () => {
  const s = withGlob()
  s.lastHit = { attacker: 0, target: 1, move: 'nair', damage: 2 }
  const snapshot = JSON.stringify(s)
  for (const debug of [false, true]) { const { ctx } = fakeCtx(); drawGame(ctx, s, MAIN_STAGE, debug); drawHud(ctx, s) }
  expect(JSON.stringify(s)).toBe(snapshot)
})

test('attack limb: winds up behind, reaches each active hitbox, eases back, none when idle', () => {
  const def = CHARACTERS.shooter
  const p = createGame(['shooter', 'tester'], 1, 1).players[0]
  p.facing = 1
  expect(limbPoints(p, def)).toEqual([])
  const fs = def.moves.fsmash
  p.status = 'attack'; p.moveId = 'fsmash'
  p.statusFrame = fs.startup - 1
  const wind = limbPoints(p, def)
  expect(wind.length).toBe(1)
  expect(wind[0].x).toBeLessThan(0) // pulled back, away from the facing side
  p.statusFrame = fs.startup
  expect(limbPoints(p, def)).toEqual([{ x: toPx(fs.hitboxes[0].x), y: toPx(fs.hitboxes[0].y) }])
  p.facing = -1
  expect(limbPoints(p, def)[0].x).toBe(-toPx(fs.hitboxes[0].x)) // mirrored
  p.statusFrame = fs.startup + fs.active + fs.endlag - 1
  expect(Math.abs(limbPoints(p, def)[0].x)).toBeLessThan(toPx(fs.hitboxes[0].x)) // easing back
  // charging holds the wound-up pose
  p.facing = 1; p.statusFrame = fs.chargeFrame!; p.charge = 10
  expect(limbPoints(p, def)[0].x).toBeLessThan(0)
  // dsmash reaches both sides at once
  p.moveId = 'dsmash'; p.charge = 0; p.statusFrame = def.moves.dsmash.startup
  const ds = limbPoints(p, def)
  expect(ds.length).toBe(2)
  expect(Math.sign(ds[0].x)).toBe(-Math.sign(ds[1].x))
  // a projectile move points at its spawn point
  p.moveId = 'nspecial'; p.statusFrame = def.moves.nspecial.startup
  expect(limbPoints(p, def)).toEqual([{ x: toPx(def.moves.nspecial.spawn!.x), y: toPx(def.moves.nspecial.spawn!.y) }])
})

test('fighters without a def or without art (unknown, prem, marco, ekansh) draw in every status without throwing', () => {
  const statuses = ['idle', 'run', 'jump', 'fall', 'attack', 'hitstun', 'shield', 'dodge', 'ledge'] as const
  for (const id of ['nobody', 'prem', 'marco', 'ekansh', 'shooter', 'tester']) {
    for (const status of statuses) {
      const s = withGlob()
      s.players[0].charId = id // also owns the glob in flight
      Object.assign(s.players[0], { status, statusFrame: 1, moveId: status === 'attack' ? 'jab' : null, grounded: status !== 'jump' })
      Object.assign(s.players[1], { status: 'hitstun', statusFrame: 2, hitstun: 20, vx: 2048 })
      const { ctx, calls } = fakeCtx()
      expect(() => { drawGame(ctx, s, MAIN_STAGE, true); drawHud(ctx, s) }, `${id} ${status}`).not.toThrow()
      expect(calls.some(c => c.startsWith('fillText(P1'))).toBe(true)
    }
  }
})

test('attack visuals: swoosh on active frames, charge flare, burst ring, all without mutating state', () => {
  const s = createGame(['shooter', 'tester'], 1, 1, { training: true })
  const p = s.players[0]
  const cases: [string, number, number][] = [['fsmash', 4, 20], ['fsmash', 15, 20], ['nair', 6, 0], ['dsmash', 8, 0]]
  for (const [moveId, statusFrame, charge] of cases) {
    Object.assign(p, { status: 'attack', moveId, statusFrame, charge })
    const snapshot = JSON.stringify(s)
    const { ctx, calls } = fakeCtx()
    drawGame(ctx, s, MAIN_STAGE, false)
    expect(calls.some(c => c.startsWith('fill(') || c === 'fill()')).toBe(true)
    expect(JSON.stringify(s)).toBe(snapshot)
  }
})

test('the Compile Blast charge ball grows with the stored charge and matches the fired shot', async () => {
  const { chargeBall } = await import('../src/render/draw')
  const def = CHARACTERS.ekansh
  const s = createGame(['ekansh', 'tester'], 1, 1, { training: true })
  const p = s.players[0]
  p.x = 0; p.y = 0; p.grounded = true; p.status = 'idle'; p.facing = 1
  expect(chargeBall(p, def)).toBeNull()
  p.status = 'attack'; p.moveId = 'nspecial'; p.statusFrame = 12
  p.storedCharge = 0
  const lo = chargeBall(p, def)!
  p.storedCharge = 132
  const hi = chargeBall(p, def)!
  expect(hi.r).toBeGreaterThan(lo.r * 2)
  const pd = def.projectiles![def.moves.nspecialFire.spawn!.kind]
  expect(lo.r).toBeCloseTo(toPx(pd.w) / 2)
  expect(hi.r).toBeCloseTo(toPx(pd.full!.w) / 2)
  expect(hi.x).toBeGreaterThan(0) // held out in front of the laptop
  p.statusFrame = 5 // still entering the charge: nothing to show yet
  expect(chargeBall(p, def)).toBeNull()
})

test('a fired Compile Blast is drawn at its power-scaled size', () => {
  const s = createGame(['ekansh', 'tester'], 1, 1, { training: true })
  const pd = CHARACTERS.ekansh.projectiles![0]
  const r = (power: number) => {
    const g = cloneState(s)
    g.projectiles.push({ owner: 0, charId: 'ekansh', kind: 0, x: 0, y: toFixed(-100), vx: 0, vy: 0, facing: 1, life: 30, dmgScale: 256, reflected: 0, power, age: 0 })
    const { ctx, calls } = fakeCtx()
    drawGame(ctx, g, MAIN_STAGE, false)
    return calls.filter(c => c.startsWith('arc(0,-100,')).map(c => Number(c.split(',')[2]))
  }
  expect(r(256)).toContain(toPx(pd.full!.w) / 2) // the core; a glow ring is drawn around it
  expect(r(0)).toContain(toPx(pd.w) / 2)
})

test('move effects: long thin hitboxes draw as beams, Ekansh up smash as a fading chain of bubbles', async () => {
  const { moveFx } = await import('../src/render/draw')
  const def = CHARACTERS.ekansh
  const p = createGame(['ekansh', 'tester'], 1, 1).players[0]
  p.x = 0; p.y = 0; p.facing = 1; p.status = 'attack'
  p.moveId = 'uair'; p.statusFrame = 16 // first tick
  const beam = moveFx(p, def)
  expect(beam).toHaveLength(1)
  expect(beam[0].kind).toBe('beam')
  expect(beam[0].h).toBeGreaterThan(beam[0].w * 3)
  p.statusFrame = 17 // between ticks: the beam stays up, dimmer
  expect(moveFx(p, def).map(f => [f.kind, f.alpha])).toEqual([['beam', 0.55]])
  p.moveId = 'fsmash'; p.statusFrame = 16
  expect(moveFx(p, def).map(f => f.kind)).toEqual(['beam'])
  p.moveId = 'usmash'; p.statusFrame = 18 // third burst live
  const bubbles = moveFx(p, def)
  expect(bubbles.map(f => f.kind)).toEqual(['bubble', 'bubble', 'bubble'])
  expect(bubbles[2].alpha).toBe(1)
  expect(bubbles[0].alpha).toBeLessThan(bubbles[1].alpha)
  p.moveId = 'jab'; p.statusFrame = 4
  expect(moveFx(p, def)).toEqual([]) // ordinary hits keep the swoosh
})

test('a stored charge shows as a smaller ball on the laptop while idle', async () => {
  const { chargeBall } = await import('../src/render/draw')
  const p = createGame(['ekansh', 'tester'], 1, 1).players[0]
  p.status = 'idle'; p.storedCharge = 132
  const b = chargeBall(p, CHARACTERS.ekansh)!
  expect(b.stored).toBe(true)
  p.storedCharge = 0
  expect(chargeBall(p, CHARACTERS.ekansh)).toBeNull()
})
