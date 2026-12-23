import { expect, test } from 'vitest'
import { CHARACTERS } from '../src/characters'
import { controlsHtml } from '../src/render/controls'
import { startMove } from '../src/sim/moves'
import { BTN, NEUTRAL, type FrameInput } from '../src/sim/types'
import { onGround, runFrames } from './helpers/duel'

const D = CHARACTERS
const SP: FrameInput = { buttons: BTN.SPECIAL, sx: 0, sy: 0 }

test("a reflected hat is knocked to the floor: Marco can't throw a second hat, and the reflector never catches it", () => {
  const g = onGround(D, ['marco', 'ekansh'], [-100, 60])
  startMove(g.players[0], 'sspecial', NEUTRAL, D.marco)
  const ss = runFrames(g, D, 200, (i, k) => {
    if (i === 0 && k === 70) return { buttons: BTN.SPECIAL | BTN.RIGHT, sx: 0, sy: 0 }
    if (i === 1 && k === 22) return { buttons: BTN.SPECIAL | BTN.DOWN, sx: 0, sy: 0 }
    return NEUTRAL
  })
  const hats = (s: (typeof ss)[0]) => s.projectiles.filter(p => p.charId === 'marco' && D.marco.projectiles![p.kind]?.boomerang).length
  expect(Math.max(...ss.map(hats))).toBeLessThanOrEqual(1)
  expect(ss.some(s => s.events.some(e => e.kind === 'reflect'))).toBe(true)
  const after = ss.findIndex(s => s.events.some(e => e.kind === 'reflect'))
  expect(ss[after].players[0].hatOff).toBe(2) // knocked away: on the floor, side special locked
  expect(ss[after].items.some(it => it.kind === 'hat' && it.owner === 0)).toBe(true)
  expect(ss.slice(after).every(s => s.players[1].hatOff === 0)).toBe(true) // the reflector never "has" Marco's hat
})

test("holding the vacuum does not re-catch the meatball Marco just fired; it flies straight", () => {
  const g = onGround(D, ['marco', 'tester'], [-200, 300])
  const ss = runFrames(g, D, 80, (i) => (i === 0 ? SP : NEUTRAL))
  const ball = (s: (typeof ss)[0]) => s.projectiles.find(p => p.owner === 0)
  const k = ss.findIndex(s => ball(s) !== undefined)
  expect(k).toBeGreaterThanOrEqual(0)
  for (const s of ss.slice(k, k + 30)) {
    const b = ball(s)
    if (!b) continue
    expect(b.reflected).toBe(0)
  }
})

test('a projectile the vacuum does capture is re-fired straight forward by default (0°, not the victim launch angle)', () => {
  const g = onGround(D, ['marco', 'prem'], [-100, 200])
  // Prem's paragraph shot flying left into Marco's vacuum.
  g.players[1].storedCharge = 50
  const ss = runFrames(g, D, 120, (i, k) => (i === 0 ? SP : k === 20 ? SP : NEUTRAL))
  const cap = ss.findIndex(s => s.events.some(e => e.kind === 'reflect' && e.attacker === 0))
  expect(cap).toBeGreaterThan(0)
  const pr = ss[cap].projectiles.find(p => p.owner === 0 && p.charId === 'prem')!
  expect(pr.vy).toBe(0)
  expect(pr.vx).toBeGreaterThan(0)
})

test("a reflected sustained beam is not kept alive by the reflector's own hold", () => {
  const g = onGround(D, ['prem', 'ekansh'], [-200, -100])
  g.players[0].storedCharge = 140
  g.players[1].facing = -1
  startMove(g.players[1], 'dspecial', NEUTRAL, D.ekansh)
  g.players[1].statusFrame = 5
  const ss = runFrames(g, D, 400, (i, k) => (i === 0 ? (k === 0 ? SP : NEUTRAL) : SP)) // Ekansh holds his reflector
  const beam = (s: (typeof ss)[0]) => s.projectiles.some(p => p.charId === 'prem' && D.prem.projectiles![p.kind]?.sustain)
  expect(ss.filter(beam).length).toBeLessThanOrEqual(30)
})

test("Prem's controls row says to press SPECIAL again to fire (the sim fires on a press, not a release)", () => {
  const html = controlsHtml('prem')
  expect(html).not.toContain('release to fire')
  expect(html).toMatch(/again to fire/)
})
